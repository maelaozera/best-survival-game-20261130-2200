// The survivor: movement, hunger, health and hands.
//
// The player is one small state object: where they stand, how hungry and
// hurt they are, and what they carry. This module moves them, feeds
// them, and lets them gather and strike — but it never draws them and
// never decides what a recipe costs; that is crafting's job.

import {
  TILE,
  WORLD_W,
  WORLD_H,
  PLAYER_SPEED,
  HUNGER_DRAIN_PER_SECOND,
  HUNGER_STARVE_DAMAGE_PER_SECOND,
  HEALTH_REGEN_PER_SECOND,
  HEALTH_REGEN_MIN_HUNGER,
  BERRY_FOOD,
  MEAT_FOOD,
  ROAST_FOOD,
  TREE_WOOD,
  ROCK_STONE,
  BUSH_BERRIES,
  BUSH_REGROW_SECONDS,
  INTERACT_RANGE,
  ATTACK_RANGE,
} from './config.js';
import { clamp } from './random.js';
import { isWalkable, nearestNode } from './world.js';

/** A fresh survivor, standing in the centre clearing at full strength. */
export function createPlayer() {
  return {
    x: (WORLD_W / 2) * TILE + TILE / 2,
    y: (WORLD_H / 2) * TILE + TILE / 2,
    // Facing: the direction the sprite looks, for the axe swing.
    facingX: 0,
    facingY: 1,
    moving: false,
    // A short timer after each swing, so the axe reads on screen.
    swingTimer: 0,
    health: 100,
    maxHealth: 100,
    hunger: 100,
    maxHunger: 100,
    // What the survivor carries. Small on purpose: every slot matters.
    inventory: { wood: 0, stone: 0, berry: 0, meat: 0, roast: 0 },
    // Days survived, counted when dawn breaks.
    days: 1,
    // How long since the last hurt — the red flash fades with it.
    hurtTimer: 0,
  };
}

/**
 * Move the player with the held keys, one axis at a time so sliding
 * along a tree trunk feels natural. Movement is blocked by water, trees,
 * rocks and walls, never by berry bushes.
 */
export function movePlayer(player, world, input, dt) {
  let dx = 0;
  let dy = 0;
  if (input.left) dx -= 1;
  if (input.right) dx += 1;
  if (input.up) dy -= 1;
  if (input.down) dy += 1;
  if (dx === 0 && dy === 0) {
    player.moving = false;
    return;
  }
  const len = Math.hypot(dx, dy);
  dx /= len;
  dy /= len;
  player.facingX = dx;
  player.facingY = dy;
  player.moving = true;

  const step = PLAYER_SPEED * dt;
  const radius = TILE * 0.36;
  const tryMove = (nx, ny) => {
    // Check the corners of the player's small body, not just the centre.
    return (
      isWalkable(world, nx - radius, ny - radius) &&
      isWalkable(world, nx + radius, ny - radius) &&
      isWalkable(world, nx - radius, ny + radius) &&
      isWalkable(world, nx + radius, ny + radius)
    );
  };
  if (tryMove(player.x + dx * step, player.y)) player.x += dx * step;
  if (tryMove(player.x, player.y + dy * step)) player.y += dy * step;
  player.x = clamp(player.x, TILE, WORLD_W * TILE - TILE);
  player.y = clamp(player.y, TILE, WORLD_H * TILE - TILE);
}

/**
 * The hunger clock: hunger always falls; a full belly slowly heals, an
 * empty one eats health instead. Returns a note for the message log
 * when the survivor crosses into starving.
 */
export function updateNeeds(player, dt) {
  player.hunger = clamp(player.hunger - HUNGER_DRAIN_PER_SECOND * dt, 0, player.maxHunger);
  if (player.hunger <= 0) {
    player.health = clamp(player.health - HUNGER_STARVE_DAMAGE_PER_SECOND * dt, 0, player.maxHealth);
  } else if (player.hunger >= HEALTH_REGEN_MIN_HUNGER && player.health < player.maxHealth) {
    player.health = clamp(player.health + HEALTH_REGEN_PER_SECOND * dt, 0, player.maxHealth);
  }
  if (player.hurtTimer > 0) player.hurtTimer -= dt;
  if (player.swingTimer > 0) player.swingTimer -= dt;
}

/** True while the survivor still stands. */
export function isAlive(player) {
  return player.health > 0;
}

/**
 * Eat one item from the inventory. Berries and meat are eaten raw;
 * roast is the cooked meal a campfire makes. Returns what was eaten,
 * or null when there was nothing to eat.
 */
export function eatItem(player, kind) {
  const food = kind === 'berry' ? BERRY_FOOD : kind === 'meat' ? MEAT_FOOD : ROAST_FOOD;
  if (player.inventory[kind] <= 0) return null;
  player.inventory[kind] -= 1;
  player.hunger = clamp(player.hunger + food, 0, player.maxHunger);
  return { kind, food };
}

/**
 * Swing at the nearest node: a tree gives wood, a rock gives stone, a
 * bush gives berries and then needs time to regrow. Returns a small
 * report of what happened, or null when nothing was in reach.
 */
export function gatherAt(player, world) {
  const found = nearestNode(world, player.x, player.y, INTERACT_RANGE);
  if (found === null) return null;
  const node = found.node;
  player.swingTimer = 0.28;
  node.hitsLeft -= 1;
  if (node.hitsLeft > 0) {
    return { kind: node.kind, hit: true, hitsLeft: node.hitsLeft, gained: null };
  }
  // The node is spent. Pay out, and let bushes promise a regrow.
  if (node.kind === 'tree') {
    player.inventory.wood += TREE_WOOD;
    return { kind: 'tree', hit: false, hitsLeft: 0, gained: { wood: TREE_WOOD } };
  }
  if (node.kind === 'rock') {
    player.inventory.stone += ROCK_STONE;
    return { kind: 'rock', hit: false, hitsLeft: 0, gained: { stone: ROCK_STONE } };
  }
  player.inventory.berry += BUSH_BERRIES;
  node.regrowIn = BUSH_REGROW_SECONDS;
  return { kind: 'bush', hit: false, hitsLeft: 0, gained: { berry: BUSH_BERRIES } };
}

/**
 * Strike the nearest wolf within reach. Returns the wolf that was hit,
 * or null when no wolf stood close enough to reach.
 */
export function attackAt(player, wolves) {
  let best = null;
  let bestDist = ATTACK_RANGE;
  for (const wolf of wolves) {
    const d = Math.hypot(wolf.x - player.x, wolf.y - player.y);
    if (d < bestDist) {
      bestDist = d;
      best = wolf;
    }
  }
  if (best === null) return null;
  player.swingTimer = 0.28;
  best.health -= 1;
  best.hurtTimer = 0.25;
  return best;
}

/** Hurt the survivor by an amount, starting the red flash. */
export function hurtPlayer(player, amount) {
  player.health = clamp(player.health - amount, 0, player.maxHealth);
  player.hurtTimer = 0.5;
}

/** The survivor's score: days lived, plus a point per item carried. */
export function playerScore(player) {
  const inv = player.inventory;
  return (player.days - 1) * 100 + inv.wood + inv.stone + inv.berry + inv.meat + inv.roast * 2;
}
