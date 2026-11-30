// Emberwood: Survive the Hollow Night — tuning constants.
//
// Every number that shapes the game lives here, so balancing the hunt,
// the hunger clock and the night danger is a one-file job. Nothing in
// this file touches the DOM; the other modules read these values.

export const TILE = 32;

// The world is a square of grass tiles, big enough to get lost in but
// small enough that a campfire's light always feels like home.
export const WORLD_W = 64;
export const WORLD_H = 64;

// The canvas the game draws into. The page scales it with CSS, but the
// simulation always sees this size.
export const VIEW_W = 960;
export const VIEW_H = 600;

// One full day lasts four minutes: a long safe day to gather in, then a
// short, dangerous night. Time runs 0..1 across the cycle.
export const CYCLE_SECONDS = 240;
export const DAY_FRACTION = 0.58;
export const DUSK_FRACTION = 0.68;
export const NIGHT_FRACTION = 0.94;

// How fast the player walks, in pixels per second.
export const PLAYER_SPEED = 175;

// Hunger drains from full to empty in about three minutes of play.
export const HUNGER_DRAIN_PER_SECOND = 0.55;
export const HUNGER_STARVE_DAMAGE_PER_SECOND = 3;
export const HEALTH_REGEN_PER_SECOND = 2.5;
export const HEALTH_REGEN_MIN_HUNGER = 55;

// What one bite is worth.
export const BERRY_FOOD = 18;
export const MEAT_FOOD = 12;
export const ROAST_FOOD = 45;

// Gathering: how many hits a node takes and what it pays.
export const TREE_HITS = 3;
export const TREE_WOOD = 3;
export const ROCK_HITS = 3;
export const ROCK_STONE = 3;
export const BUSH_BERRIES = 2;
export const BUSH_REGROW_SECONDS = 45;

// How close the player must stand to gather, chop or strike, in pixels.
export const INTERACT_RANGE = 92;
export const ATTACK_RANGE = 96;

// Crafting costs, paid from the inventory.
export const CAMPFIRE_COST = { wood: 5, stone: 3 };
export const PALISADE_COST = { wood: 4 };
export const CAMPFIRE_LIGHT_RADIUS = 190;
export const CAMPFIRE_WOLF_REPEL_RADIUS = 170;
export const PALISADE_HEALTH = 60;

// Wolves: how they hunt.
export const WOLF_SPEED = 128;
export const WOLF_BITE_DAMAGE = 12;
export const WOLF_BITE_COOLDOWN = 1.1;
export const WOLF_HEALTH = 3;
export const WOLF_MEAT_DROP = 2;
export const WOLF_SPAWN_PER_NIGHT = 2;

// The world generator's fixed seed: every run grows the same Emberwood,
// so a screenshot can be found again.
export const WORLD_SEED = 20261130;

// Palette: one muted, painterly set shared by the world and the HUD.
export const PALETTE = {
  grassLight: '#7da95c',
  grassDark: '#6b9a4e',
  grassDry: '#8fae62',
  dirt: '#8a6b48',
  water: '#3f6f8e',
  waterDeep: '#335e7d',
  treeTrunk: '#6b4a2f',
  treeLeaf: '#3e7a3a',
  treeLeafDark: '#2f6130',
  rock: '#8d8d94',
  rockDark: '#6f6f76',
  berry: '#c94f6d',
  bush: '#4a7d3a',
  flower: '#e8c85a',
  playerCloak: '#b8452e',
  playerSkin: '#e8c49a',
  wolf: '#5a5a66',
  wolfDark: '#3c3c46',
  fireCore: '#ffd23e',
  fireMid: '#ff7a2e',
  fireEdge: '#d63c1e',
  nightTint: 'rgba(8, 12, 38, 0.82)',
  hudPanel: 'rgba(20, 26, 18, 0.78)',
  hudText: '#f2ead8',
  hudAccent: '#ffd23e',
};
