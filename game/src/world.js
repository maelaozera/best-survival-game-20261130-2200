// The world of Emberwood: terrain, resource nodes and player buildings.
//
// The map is a grid of ground tiles (grass, dirt, water) plus a list of
// gatherable nodes — trees, rocks and berry bushes — and a list of things
// the player builds: campfires and palisades. Everything the other
// modules need to ask the world lives here: what is solid, what is
// nearest, what a click hits.

import {
  TILE,
  WORLD_W,
  WORLD_H,
  WORLD_SEED,
  TREE_HITS,
  ROCK_HITS,
  BUSH_REGROW_SECONDS,
} from './config.js';
import { mulberry32, randInt, tileHash } from './random.js';

// Ground kinds. Water blocks movement; dirt is just a worn patch of grass.
export const GROUND = {
  GRASS: 0,
  DIRT: 1,
  WATER: 2,
};

/**
 * Grow a fresh world. A clearing sits at the centre for the player's
 * first campfire, a pond somewhere off-centre, and the forest, stones
 * and berry bushes are scattered by the seeded generator.
 */
export function createWorld() {
  const rng = mulberry32(WORLD_SEED);
  const ground = new Uint8Array(WORLD_W * WORLD_H);
  const nodes = [];
  const structures = [];

  // Base ground: mostly grass, with dirt patches where the forest thins.
  for (let y = 0; y < WORLD_H; y++) {
    for (let x = 0; x < WORLD_W; x++) {
      const h = tileHash(x, y);
      ground[y * WORLD_W + x] = h < 0.12 ? GROUND.DIRT : GROUND.GRASS;
    }
  }

  // One pond, placed away from the centre clearing.
  const pondX = randInt(rng, 8, WORLD_W - 18);
  const pondY = randInt(rng, 8, WORLD_H - 18);
  const pondR = randInt(rng, 4, 6);
  for (let y = pondY - pondR; y <= pondY + pondR; y++) {
    for (let x = pondX - pondR; x <= pondX + pondR; x++) {
      if (x < 1 || y < 1 || x >= WORLD_W - 1 || y >= WORLD_H - 1) continue;
      const dx = x - pondX;
      const dy = y - pondY;
      if (dx * dx + dy * dy <= pondR * pondR * 0.9) {
        ground[y * WORLD_W + x] = GROUND.WATER;
      }
    }
  }

  const centreX = WORLD_W / 2;
  const centreY = WORLD_H / 2;
  const farFromCentre = (x, y, tiles) => {
    const dx = x - centreX;
    const dy = y - centreY;
    return dx * dx + dy * dy > tiles * tiles;
  };

  // Scatter the forest, keeping the centre clearing open for the player.
  const scatter = (kind, count, minCentreDist) => {
    let placed = 0;
    let guard = 0;
    while (placed < count && guard < count * 40) {
      guard++;
      const x = randInt(rng, 2, WORLD_W - 3);
      const y = randInt(rng, 2, WORLD_H - 3);
      if (!farFromCentre(x, y, minCentreDist)) continue;
      if (ground[y * WORLD_W + x] === GROUND.WATER) continue;
      if (nodes.some((n) => n.tx === x && n.ty === y)) continue;
      nodes.push(makeNode(kind, x, y, rng));
      placed++;
    }
  };
  scatter('tree', 210, 4);
  scatter('rock', 64, 3);
  scatter('bush', 56, 3);

  return { ground, nodes, structures, time: 0 };
}

/** One gatherable node: a tree, a rock or a berry bush on a tile. */
function makeNode(kind, tx, ty, rng) {
  const hits = kind === 'tree' ? TREE_HITS : kind === 'rock' ? ROCK_HITS : 1;
  return {
    kind,
    tx,
    ty,
    // Pixel centre, so gathering and drawing share one position.
    x: tx * TILE + TILE / 2,
    y: ty * TILE + TILE / 2,
    hitsLeft: hits,
    maxHits: hits,
    // Bushes regrow their berries; trees and rocks are gone for good.
    regrowIn: 0,
    // A little per-node variation so no two trees look alike.
    variant: rng() * Math.PI * 2,
    scale: 0.85 + rng() * 0.35,
  };
}

/** The ground kind at a tile, or WATER outside the map (a wall). */
export function groundAt(world, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= WORLD_W || ty >= WORLD_H) return GROUND.WATER;
  return world.ground[ty * WORLD_W + tx];
}

/** True when a pixel position can be walked on. */
export function isWalkable(world, px, py) {
  const tx = Math.floor(px / TILE);
  const ty = Math.floor(py / TILE);
  if (groundAt(world, tx, ty) === GROUND.WATER) return false;
  // Standing trees and rocks block the way; bushes are soft and passable.
  for (const node of world.nodes) {
    if (node.kind === 'bush' || node.hitsLeft <= 0) continue;
    if (Math.abs(node.x - px) < TILE * 0.62 && Math.abs(node.y - py) < TILE * 0.62) {
      return false;
    }
  }
  // Palisades are walls; campfires are walked around.
  for (const s of world.structures) {
    if (s.kind === 'palisade' && Math.abs(s.x - px) < TILE * 0.6 && Math.abs(s.y - py) < TILE * 0.6) {
      return false;
    }
    if (s.kind === 'campfire' && Math.abs(s.x - px) < TILE * 0.5 && Math.abs(s.y - py) < TILE * 0.5) {
      return false;
    }
  }
  return true;
}

/**
 * The nearest living node of any kind to a pixel position, with its
 * distance, or null when nothing is in range. Used for click-to-gather.
 */
export function nearestNode(world, px, py, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const node of world.nodes) {
    if (node.hitsLeft <= 0) continue;
    const dx = node.x - px;
    const dy = node.y - py;
    const d = Math.hypot(dx, dy);
    if (d < bestDist) {
      bestDist = d;
      best = node;
    }
  }
  return best === null ? null : { node: best, dist: bestDist };
}

/** The nearest campfire to a pixel position, or null when none is close. */
export function nearestCampfire(world, px, py, maxDist) {
  let best = null;
  let bestDist = maxDist;
  for (const s of world.structures) {
    if (s.kind !== 'campfire') continue;
    const d = Math.hypot(s.x - px, s.y - py);
    if (d < bestDist) {
      bestDist = d;
      best = s;
    }
  }
  return best;
}

/**
 * Tick the world forward: berry bushes regrow, campfire flames flicker
 * (their phase is what the renderer reads), and nothing else — the
 * world itself is patient; the danger comes from the clock.
 */
export function updateWorld(world, dt) {
  for (const node of world.nodes) {
    if (node.kind === 'bush' && node.hitsLeft <= 0 && node.regrowIn > 0) {
      node.regrowIn -= dt;
      if (node.regrowIn <= 0) {
        node.hitsLeft = node.maxHits;
        node.regrowIn = 0;
      }
    }
  }
  for (const s of world.structures) {
    if (s.kind === 'campfire') s.flicker = Math.random() * Math.PI * 2;
  }
}

/** Plant a structure on a tile, snapped to the tile centre. */
export function addStructure(world, kind, tx, ty) {
  const structure = {
    kind,
    tx,
    ty,
    x: tx * TILE + TILE / 2,
    y: ty * TILE + TILE / 2,
    health: kind === 'palisade' ? 60 : Infinity,
    flicker: 0,
  };
  world.structures.push(structure);
  return structure;
}

/** True when a tile is free to build on: dry ground, no node, no wall. */
export function canBuildAt(world, tx, ty) {
  if (groundAt(world, tx, ty) === GROUND.WATER) return false;
  for (const node of world.nodes) {
    if (node.hitsLeft > 0 && node.tx === tx && node.ty === ty) return false;
  }
  for (const s of world.structures) {
    if (s.tx === tx && s.ty === ty) return false;
  }
  return true;
}

/** Remove a dead structure (a palisade chewed through by wolves). */
export function removeStructure(world, structure) {
  const i = world.structures.indexOf(structure);
  if (i >= 0) world.structures.splice(i, 1);
}

/**
 * Where a build would land for a player: the tile in front first, then
 * the tiles to its left and right, then two tiles ahead. The player's
 * own tile is never offered — a campfire there would trap them inside
 * its own blocking radius. Returns { tx, ty } or null when nowhere near
 * the player is free. The renderer draws this same tile as its preview.
 */
export function findBuildTile(player, world) {
  const fx = Math.floor((player.x + player.facingX * TILE * 1.2) / TILE);
  const fy = Math.floor((player.y + player.facingY * TILE * 1.2) / TILE);
  // The perpendicular: left and right of the direction faced.
  const px = player.facingY;
  const py = player.facingX;
  const candidates = [
    [fx, fy],
    [Math.floor(fx + px), Math.floor(fy + py)],
    [Math.floor(fx - px), Math.floor(fy - py)],
    [Math.floor(fx + player.facingX), Math.floor(fy + player.facingY)],
  ];
  for (const [tx, ty] of candidates) {
    if (canBuildAt(world, tx, ty)) return { tx, ty };
  }
  return null;
}

/** Count the living nodes of one kind — a quiet score of the forest. */
export function countNodes(world, kind) {
  let n = 0;
  for (const node of world.nodes) {
    if (node.kind === kind && node.hitsLeft > 0) n++;
  }
  return n;
}
