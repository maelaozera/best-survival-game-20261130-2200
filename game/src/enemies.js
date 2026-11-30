// The wolves of Emberwood: the night's threat.
//
// Wolves only come out after dark. They spawn at the edge of the dark,
// lope toward the survivor, and bite when they reach them — unless a
// campfire's light holds them off, or a palisade stands in their way.
// A wolf driven off by fire or felled by the axe drops meat: the night
// feeds the morning, if the survivor lives to cook it.

import {
  TILE,
  WORLD_W,
  WORLD_H,
  WOLF_SPEED,
  WOLF_BITE_DAMAGE,
  WOLF_BITE_COOLDOWN,
  WOLF_HEALTH,
  WOLF_MEAT_DROP,
  CAMPFIRE_WOLF_REPEL_RADIUS,
} from './config.js';
import { clamp } from './random.js';
import { isWalkable, nearestCampfire } from './world.js';
import { hurtPlayer } from './player.js';

/** One wolf: a position, a health, and a temper. */
export function createWolf(x, y) {
  return {
    x,
    y,
    health: WOLF_HEALTH,
    maxHealth: WOLF_HEALTH,
    // Seconds until it may bite again.
    biteCooldown: 0,
    // How long the hit flash lasts after the axe lands.
    hurtTimer: 0,
    // A per-wolf wobble so the pack does not move in lockstep.
    phase: Math.random() * Math.PI * 2,
    // The direction it last ran, for the sprite's facing.
    facingX: 0,
    facingY: 1,
    // True while it is circling a campfire, afraid to come closer.
    repelled: false,
  };
}

/**
 * Bring wolves in for the night: a couple at dusk, more as the days go
 * by. They appear just beyond the survivor's sight, in the dark.
 */
export function spawnNightWolves(wolves, player, day, count) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 520 + Math.random() * 180;
    const x = clamp(player.x + Math.cos(angle) * dist, TILE * 2, WORLD_W * TILE - TILE * 2);
    const y = clamp(player.y + Math.sin(angle) * dist, TILE * 2, WORLD_H * TILE - TILE * 2);
    wolves.push(createWolf(x, y));
  }
}

/**
 * Move every wolf one step: chase the survivor, shy away from firelight,
 * chew through palisades, and bite when close. Returns a report of what
 * the pack did, for sounds and the message log.
 */
export function updateWolves(wolves, world, player, dt, time) {
  const events = { bites: 0, fled: 0, died: 0 };
  const fire = nearestCampfire(world, player.x, player.y, CAMPFIRE_WOLF_REPEL_RADIUS + 60);

  for (let i = wolves.length - 1; i >= 0; i--) {
    const wolf = wolves[i];
    if (wolf.biteCooldown > 0) wolf.biteCooldown -= dt;
    if (wolf.hurtTimer > 0) wolf.hurtTimer -= dt;

    if (wolf.health <= 0) {
      // A felled wolf leaves meat behind and is gone from the pack.
      player.inventory.meat += WOLF_MEAT_DROP;
      events.died += 1;
      wolves.splice(i, 1);
      continue;
    }

    const dx = player.x - wolf.x;
    const dy = player.y - wolf.y;
    const dist = Math.hypot(dx, dy) || 1;

    // Firelight repels: a wolf inside a campfire's glow backs away from
    // the flame instead of closing on the survivor.
    const nearFire = fire !== null && Math.hypot(wolf.x - fire.x, wolf.y - fire.y) < CAMPFIRE_WOLF_REPEL_RADIUS;
    wolf.repelled = nearFire;
    if (nearFire) {
      const fx = wolf.x - fire.x;
      const fy = wolf.y - fire.y;
      const fd = Math.hypot(fx, fy) || 1;
      wolf.x += (fx / fd) * WOLF_SPEED * 0.8 * dt;
      wolf.y += (fy / fd) * WOLF_SPEED * 0.8 * dt;
      wolf.facingX = fx / fd;
      wolf.facingY = fy / fd;
      continue;
    }

    // Chase, with a slight sine wobble so the run looks alive.
    const wobble = Math.sin(time * 6 + wolf.phase) * 0.35;
    const mx = dx / dist + -dy / dist * wobble;
    const my = dy / dist + dx / dist * wobble;
    const ml = Math.hypot(mx, my) || 1;
    const step = WOLF_SPEED * dt;
    const nx = wolf.x + (mx / ml) * step;
    const ny = wolf.y + (my / ml) * step;
    if (isWalkable(world, nx, wolf.y)) wolf.x = nx;
    if (isWalkable(world, wolf.x, ny)) wolf.y = ny;
    wolf.facingX = dx / dist;
    wolf.facingY = dy / dist;

    // Chew a palisade that stands between wolf and survivor.
    for (const s of world.structures) {
      if (s.kind !== 'palisade') continue;
      if (Math.abs(s.x - wolf.x) < TILE * 0.7 && Math.abs(s.y - wolf.y) < TILE * 0.7) {
        s.health -= 25 * dt;
      }
    }

    // Bite when close enough, then wait out the cooldown.
    if (dist < TILE * 1.05 && wolf.biteCooldown <= 0) {
      hurtPlayer(player, WOLF_BITE_DAMAGE);
      wolf.biteCooldown = WOLF_BITE_COOLDOWN;
      events.bites += 1;
    }
  }

  // Palisades chewed to nothing fall away.
  for (let i = world.structures.length - 1; i >= 0; i--) {
    const s = world.structures[i];
    if (s.kind === 'palisade' && s.health <= 0) world.structures.splice(i, 1);
  }
  return events;
}

/** At dawn the pack melts back into the forest. */
export function clearWolves(wolves) {
  wolves.length = 0;
}
