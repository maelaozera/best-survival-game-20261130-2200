// Small deterministic random helpers for Emberwood.
//
// The world generator and the wolf spawner both draw from mulberry32, a
// tiny seeded generator, so the same seed always grows the same forest.
// Gameplay randomness (drops, flicker) uses Math.random instead, because
// nobody needs to reproduce a coin flip.

/** A seeded 32-bit generator: call it, get a float in [0, 1). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** An integer in [min, max], drawn from the given generator. */
export function randInt(rng, min, max) {
  return min + Math.floor(rng() * (max - min + 1));
}

/** Pick one element of an array, drawn from the given generator. */
export function randPick(rng, items) {
  return items[Math.floor(rng() * items.length)];
}

/**
 * A stable 0..1 hash of a tile coordinate. The renderer uses it to vary
 * grass shades and pebble placement without storing anything per tile.
 */
export function tileHash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (((h ^ (h >>> 16)) >>> 0) % 1000) / 1000;
}

/** Clamp a number into [min, max]. */
export function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** Linear interpolation between a and b. */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Smoothstep easing: 0 below 0, 1 above 1, an S-curve between. */
export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}
