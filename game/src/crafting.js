// Crafting: turning what the forest gives into what the night fears.
//
// Three things the survivor can make, each answering a danger: a
// campfire (light, warmth and cooked food), a palisade (a wall the wolves
// must chew through), and a roast meal (a berry or a cut of meat cooked
// over a campfire's coals). Costs live in config.js; this module checks
// the purse, takes the payment and builds.

import { CAMPFIRE_COST, PALISADE_COST, TILE } from './config.js';
import { addStructure, findBuildTile, nearestCampfire } from './world.js';

// Every recipe, in the order the HUD lists them. The `key` is the key
// the player presses; `cost` is what the inventory pays.
export const RECIPES = [
  {
    id: 'campfire',
    key: '1',
    name: 'Campfire',
    cost: CAMPFIRE_COST,
    blurb: 'Light that holds the wolves back',
  },
  {
    id: 'palisade',
    key: '2',
    name: 'Palisade',
    cost: PALISADE_COST,
    blurb: 'A wooden wall the wolves must chew through',
  },
  {
    id: 'cook',
    key: '3',
    name: 'Cook meal',
    cost: {},
    blurb: 'Roast a berry or meat at a campfire',
  },
];

/** True when the inventory can pay a recipe's cost. */
export function canAfford(inventory, cost) {
  for (const [item, amount] of Object.entries(cost)) {
    if ((inventory[item] ?? 0) < amount) return false;
  }
  return true;
}

/** Take a recipe's cost out of the inventory. */
export function payCost(inventory, cost) {
  for (const [item, amount] of Object.entries(cost)) {
    inventory[item] -= amount;
  }
}

/** What a recipe still needs, for the HUD's greyed-out hint. */
export function missingFor(inventory, cost) {
  const missing = [];
  for (const [item, amount] of Object.entries(cost)) {
    const have = inventory[item] ?? 0;
    if (have < amount) missing.push(`${amount - have} more ${item}`);
  }
  return missing;
}

/**
 * Build a campfire on the tile in front of the player. Returns the new
 * campfire, or a reason it could not be built.
 */
export function buildCampfire(player, world) {
  if (!canAfford(player.inventory, CAMPFIRE_COST)) {
    return { ok: false, reason: 'need', missing: missingFor(player.inventory, CAMPFIRE_COST) };
  }
  const tile = findBuildTile(player, world);
  if (tile === null) {
    return { ok: false, reason: 'blocked' };
  }
  payCost(player.inventory, CAMPFIRE_COST);
  const fire = addStructure(world, 'campfire', tile.tx, tile.ty);
  return { ok: true, structure: fire };
}

/**
 * Build a palisade on the tile in front of the player. Returns the new
 * wall, or a reason it could not be built.
 */
export function buildPalisade(player, world) {
  if (!canAfford(player.inventory, PALISADE_COST)) {
    return { ok: false, reason: 'need', missing: missingFor(player.inventory, PALISADE_COST) };
  }
  const tile = findBuildTile(player, world);
  if (tile === null) {
    return { ok: false, reason: 'blocked' };
  }
  payCost(player.inventory, PALISADE_COST);
  const wall = addStructure(world, 'palisade', tile.tx, tile.ty);
  return { ok: true, structure: wall };
}

/**
 * Cook one meal at the nearest campfire: a cut of meat first, else a
 * berry, becomes a roast that fills the belly far better than raw food.
 * Returns the meal, or a reason nothing could be cooked.
 */
export function cookMeal(player, world) {
  const fire = nearestCampfire(world, player.x, player.y, TILE * 4);
  if (fire === null) {
    return { ok: false, reason: 'nofire' };
  }
  if (player.inventory.meat > 0) {
    player.inventory.meat -= 1;
    player.inventory.roast += 1;
    return { ok: true, from: 'meat' };
  }
  if (player.inventory.berry > 0) {
    player.inventory.berry -= 1;
    player.inventory.roast += 1;
    return { ok: true, from: 'berry' };
  }
  return { ok: false, reason: 'empty' };
}
