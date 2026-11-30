// Rendering for Emberwood: the world, its creatures and its HUD.
//
// Everything the player sees is drawn here on one canvas, in the same
// painterly style: the ground, the forest, the campfire's glow, the
// wolves, and a HUD that looks like it grew out of the same forest.
// Night is a dark sheet laid over the world with holes of warm light
// punched where the survivor and their fires stand.

import {
  TILE,
  WORLD_W,
  WORLD_H,
  VIEW_W,
  VIEW_H,
  CYCLE_SECONDS,
  DAY_FRACTION,
  DUSK_FRACTION,
  NIGHT_FRACTION,
  CAMPFIRE_LIGHT_RADIUS,
  PALETTE,
} from './config.js';
import { clamp, lerp, smoothstep, tileHash } from './random.js';
import { GROUND, groundAt, findBuildTile } from './world.js';
import { RECIPES } from './crafting.js';

// One offscreen canvas holds the night darkness, so light holes can be
// punched out of it before it is laid over the scene.
let darknessCanvas = null;
let darknessCtx = null;

/** Which part of the cycle the clock is in. */
export function phaseOf(cycleT) {
  if (cycleT < DAY_FRACTION) return 'day';
  if (cycleT < DUSK_FRACTION) return 'dusk';
  if (cycleT < NIGHT_FRACTION) return 'night';
  return 'dawn';
}

/** How bright the world is: 1 in full day, about 0.12 in deep night. */
export function brightnessOf(cycleT) {
  if (cycleT < DAY_FRACTION) return 1;
  if (cycleT < DUSK_FRACTION) return lerp(1, 0.15, smoothstep((cycleT - DAY_FRACTION) / (DUSK_FRACTION - DAY_FRACTION)));
  if (cycleT < NIGHT_FRACTION) return 0.12;
  return lerp(0.15, 1, smoothstep((cycleT - NIGHT_FRACTION) / (1 - NIGHT_FRACTION)));
}

/** A short label for the clock: the time of day in words. */
export function timeLabel(cycleT) {
  const phase = phaseOf(cycleT);
  if (phase === 'day') return 'Daytime — gather while it lasts';
  if (phase === 'dusk') return 'Dusk — the wolves are waking';
  if (phase === 'night') return 'Night — stay by the fire';
  return 'Dawn — you survived the night';
}

/** The camera: centred on the player, clamped inside the world. */
export function cameraFor(player) {
  const camX = clamp(player.x - VIEW_W / 2, 0, WORLD_W * TILE - VIEW_W);
  const camY = clamp(player.y - VIEW_H / 2, 0, WORLD_H * TILE - VIEW_H);
  return { x: camX, y: camY };
}

/** Draw one frame of the whole game. `state` carries everything. */
export function drawGame(ctx, state) {
  const { world, player, wolves, camera, time } = state;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(-Math.round(camera.x), -Math.round(camera.y));

  drawGround(ctx, world, camera);
  drawStructures(ctx, world, time);
  drawNodes(ctx, world, time);
  drawBuildPreview(ctx, world, player);
  drawWolves(ctx, wolves, time);
  drawPlayer(ctx, player, time);

  ctx.restore();

  // Night falls over everything, then light is punched back in.
  const bright = brightnessOf(state.cycleT);
  if (bright < 0.98) drawDarkness(ctx, state, bright);

  drawHud(ctx, state);

  if (state.screen === 'title') drawTitle(ctx, state);
  if (state.screen === 'over') drawGameOver(ctx, state);
  if (state.screen === 'paused') drawPaused(ctx);
}

/** The ground: grass with per-tile shade, dirt patches, a still pond. */
function drawGround(ctx, world, camera) {
  const x0 = Math.max(0, Math.floor(camera.x / TILE));
  const y0 = Math.max(0, Math.floor(camera.y / TILE));
  const x1 = Math.min(WORLD_W - 1, Math.ceil((camera.x + VIEW_W) / TILE));
  const y1 = Math.min(WORLD_H - 1, Math.ceil((camera.y + VIEW_H) / TILE));

  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const px = tx * TILE;
      const py = ty * TILE;
      const h = tileHash(tx, ty);
      const kind = groundAt(world, tx, ty);
      if (kind === GROUND.WATER) {
        ctx.fillStyle = h < 0.5 ? PALETTE.water : PALETTE.waterDeep;
        ctx.fillRect(px, py, TILE, TILE);
        // A slow shimmer across the pond's surface.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
        ctx.beginPath();
        ctx.moveTo(px + 6, py + 10 + h * 10);
        ctx.lineTo(px + TILE - 8, py + 10 + h * 10);
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = kind === GROUND.DIRT ? PALETTE.dirt : h < 0.5 ? PALETTE.grassLight : PALETTE.grassDark;
      ctx.fillRect(px, py, TILE, TILE);
      // Grass tufts and pebbles, placed by the tile's hash.
      if (kind === GROUND.GRASS) {
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
        ctx.beginPath();
        const gx = px + 6 + h * 18;
        const gy = py + 8 + ((h * 37) % 14);
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx + 2, gy - 6);
        ctx.moveTo(gx + 5, gy);
        ctx.lineTo(gx + 7, gy - 5);
        ctx.stroke();
        if (h > 0.86) {
          ctx.fillStyle = PALETTE.flower;
          ctx.beginPath();
          ctx.arc(px + 10 + h * 10, py + 12 + ((h * 53) % 10), 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

/** Campfires and palisades, in the order the world stores them. */
function drawStructures(ctx, world, time) {
  for (const s of world.structures) {
    if (s.kind === 'campfire') drawCampfire(ctx, s, time);
    else drawPalisade(ctx, s);
  }
}

/** A campfire: a ring of stones, crossed logs, and a living flame. */
function drawCampfire(ctx, fire, time) {
  // Stone ring.
  ctx.fillStyle = PALETTE.rockDark;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(fire.x + Math.cos(a) * 15, fire.y + Math.sin(a) * 11, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }
  // Crossed logs.
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(fire.x - 9, fire.y + 4);
  ctx.lineTo(fire.x + 9, fire.y - 4);
  ctx.moveTo(fire.x - 9, fire.y - 4);
  ctx.lineTo(fire.x + 9, fire.y + 4);
  ctx.stroke();
  // The flame: three nested teardrops that wobble with the flicker.
  const wobble = Math.sin(time * 9 + fire.flicker) * 2;
  const flame = (scale, colour) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.moveTo(fire.x + wobble * 0.4, fire.y - 22 * scale);
    ctx.quadraticCurveTo(fire.x + 11 * scale, fire.y - 4 * scale, fire.x, fire.y + 3);
    ctx.quadraticCurveTo(fire.x - 11 * scale, fire.y - 4 * scale, fire.x + wobble * 0.4, fire.y - 22 * scale);
    ctx.fill();
  };
  flame(1, PALETTE.fireEdge);
  flame(0.68, PALETTE.fireMid);
  flame(0.38, PALETTE.fireCore);
  // Embers rising off the fire.
  ctx.fillStyle = 'rgba(255, 190, 80, 0.8)';
  for (let i = 0; i < 3; i++) {
    const rise = ((time * 22 + i * 17 + fire.flicker * 8) % 34);
    ctx.beginPath();
    ctx.arc(fire.x + Math.sin(time * 3 + i * 2) * 7, fire.y - 8 - rise, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A palisade: a row of sharpened logs, with a health-worn lean. */
function drawPalisade(ctx, wall) {
  const lean = wall.health < 30 ? 2 : 0;
  for (let i = -1; i <= 1; i++) {
    const x = wall.x + i * 10;
    ctx.fillStyle = i === 0 ? '#7a5a38' : '#6b4a2f';
    ctx.beginPath();
    ctx.moveTo(x - 5, wall.y + 14);
    ctx.lineTo(x - 5, wall.y - 12 + lean);
    ctx.lineTo(x, wall.y - 18 + lean);
    ctx.lineTo(x + 5, wall.y - 12 + lean);
    ctx.lineTo(x + 5, wall.y + 14);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.fillRect(wall.x - 16, wall.y + 10, 32, 4);
}

/** The tile in front of the survivor, outlined so a build can be aimed. */
function drawBuildPreview(ctx, world, player) {
  const tile = findBuildTile(player, world);
  if (tile === null) return;
  ctx.strokeStyle = 'rgba(255, 210, 62, 0.65)';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(tile.tx * TILE + 2, tile.ty * TILE + 2, TILE - 4, TILE - 4);
  ctx.setLineDash([]);
}

/** Trees, rocks and berry bushes, skipping what has been spent. */
function drawNodes(ctx, world, time) {
  for (const node of world.nodes) {
    if (node.hitsLeft <= 0) continue;
    if (node.kind === 'tree') drawTree(ctx, node);
    else if (node.kind === 'rock') drawRock(ctx, node);
    else drawBush(ctx, node, time);
  }
}

function drawTree(ctx, node) {
  const s = node.scale;
  ctx.fillStyle = PALETTE.treeTrunk;
  ctx.fillRect(node.x - 3 * s, node.y - 2, 6 * s, 12);
  // Two layers of canopy, swaying almost imperceptibly.
  const sway = Math.sin(node.variant) * 1.5;
  ctx.fillStyle = PALETTE.treeLeafDark;
  ctx.beginPath();
  ctx.arc(node.x + sway, node.y - 12 * s, 15 * s, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.treeLeaf;
  ctx.beginPath();
  ctx.arc(node.x - 3 * s + sway, node.y - 18 * s, 12 * s, 0, Math.PI * 2);
  ctx.arc(node.x + 5 * s + sway, node.y - 15 * s, 10 * s, 0, Math.PI * 2);
  ctx.fill();
  // A few apples of light on the canopy.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath();
  ctx.arc(node.x - 5 * s, node.y - 20 * s, 4 * s, 0, Math.PI * 2);
  ctx.fill();
}

function drawRock(ctx, node) {
  const s = node.scale;
  ctx.fillStyle = PALETTE.rockDark;
  ctx.beginPath();
  ctx.moveTo(node.x - 13 * s, node.y + 8);
  ctx.lineTo(node.x - 9 * s, node.y - 8 * s);
  ctx.lineTo(node.x + 3 * s, node.y - 12 * s);
  ctx.lineTo(node.x + 13 * s, node.y - 2);
  ctx.lineTo(node.x + 10 * s, node.y + 8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = PALETTE.rock;
  ctx.beginPath();
  ctx.moveTo(node.x - 9 * s, node.y - 6 * s);
  ctx.lineTo(node.x + 2 * s, node.y - 10 * s);
  ctx.lineTo(node.x + 9 * s, node.y - 2);
  ctx.lineTo(node.x - 2 * s, node.y + 2);
  ctx.closePath();
  ctx.fill();
  // A glint of ore in the stone.
  ctx.fillStyle = 'rgba(255, 240, 180, 0.7)';
  ctx.fillRect(node.x - 2, node.y - 5, 3, 3);
  ctx.fillRect(node.x + 4, node.y - 2, 2, 2);
}

function drawBush(ctx, node, time) {
  const s = node.scale;
  ctx.fillStyle = PALETTE.bush;
  ctx.beginPath();
  ctx.arc(node.x - 7 * s, node.y + 2, 9 * s, 0, Math.PI * 2);
  ctx.arc(node.x + 7 * s, node.y + 2, 9 * s, 0, Math.PI * 2);
  ctx.arc(node.x, node.y - 4 * s, 10 * s, 0, Math.PI * 2);
  ctx.fill();
  // Berries, bright against the leaves, bobbing gently.
  const bob = Math.sin(time * 2 + node.variant) * 0.8;
  ctx.fillStyle = PALETTE.berry;
  const berries = [[-8, -2], [0, -8], [8, -1], [-3, 4], [5, 5]];
  for (const [bx, by] of berries) {
    ctx.beginPath();
    ctx.arc(node.x + bx * s, node.y + by * s + bob, 3 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The wolves: grey shapes with pale eyes, running low to the ground. */
function drawWolves(ctx, wolves, time) {
  for (const wolf of wolves) {
    const run = Math.sin(time * 11 + wolf.phase) * 2.5;
    const flash = wolf.hurtTimer > 0;
    ctx.save();
    ctx.translate(wolf.x, wolf.y);
    ctx.fillStyle = flash ? '#c9c9d4' : PALETTE.wolf;
    // Body, low and long, with a tail that flicks.
    ctx.beginPath();
    ctx.ellipse(0, 0, 17, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-15, -2);
    ctx.lineTo(-26, -6 + run);
    ctx.lineTo(-24, 2);
    ctx.closePath();
    ctx.fill();
    // Head, turned toward where it runs.
    const hx = wolf.facingX * 15;
    const hy = wolf.facingY * 15 - 3;
    ctx.beginPath();
    ctx.arc(hx, hy, 8, 0, Math.PI * 2);
    ctx.fill();
    // Ears.
    ctx.fillStyle = flash ? '#c9c9d4' : PALETTE.wolfDark;
    ctx.beginPath();
    ctx.moveTo(hx - 5, hy - 6);
    ctx.lineTo(hx - 3, hy - 13);
    ctx.lineTo(hx, hy - 6);
    ctx.moveTo(hx + 5, hy - 6);
    ctx.lineTo(hx + 7, hy - 12);
    ctx.lineTo(hx + 9, hy - 5);
    ctx.fill();
    // Legs, mid-stride.
    ctx.strokeStyle = flash ? '#c9c9d4' : PALETTE.wolfDark;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-8, 5);
    ctx.lineTo(-8 + run, 12);
    ctx.moveTo(8, 5);
    ctx.lineTo(8 - run, 12);
    ctx.stroke();
    // Eyes: two pale dots that glow after dark.
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.arc(hx - 3, hy - 1, 1.6, 0, Math.PI * 2);
    ctx.arc(hx + 3, hy - 1, 1.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    // Wounds show as small pips above a hurt wolf.
    if (wolf.health < wolf.maxHealth) {
      ctx.fillStyle = 'rgba(20, 20, 20, 0.6)';
      ctx.fillRect(wolf.x - 14, wolf.y - 28, 28, 5);
      ctx.fillStyle = '#d63c1e';
      ctx.fillRect(wolf.x - 13, wolf.y - 27, 26 * (wolf.health / wolf.maxHealth), 3);
    }
  }
}

/** The survivor: a small hooded figure with a red cloak and an axe. */
function drawPlayer(ctx, player, time) {
  const bob = player.moving ? Math.sin(time * 10) * 2 : Math.sin(time * 2) * 0.8;
  const flash = player.hurtTimer > 0 && Math.floor(time * 14) % 2 === 0;
  ctx.save();
  ctx.translate(player.x, player.y + bob * 0.4);
  if (flash) ctx.globalAlpha = 0.45;
  // Shadow on the grass.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 12, 11, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  // The cloak: a warm red shape, darker at the hem.
  ctx.fillStyle = PALETTE.playerCloak;
  ctx.beginPath();
  ctx.moveTo(0, -14);
  ctx.quadraticCurveTo(10, -4, 11, 10);
  ctx.lineTo(-11, 10);
  ctx.quadraticCurveTo(-10, -4, 0, -14);
  ctx.fill();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.2)';
  ctx.fillRect(-11, 6, 22, 4);
  // The face, shaded by the hood.
  ctx.fillStyle = PALETTE.playerSkin;
  ctx.beginPath();
  ctx.arc(player.facingX * 2, -8, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a3b22';
  ctx.beginPath();
  ctx.arc(player.facingX * 2, -11, 6.5, Math.PI, Math.PI * 2);
  ctx.fill();
  // Eyes, looking where the survivor faces.
  ctx.fillStyle = '#1c1c22';
  ctx.beginPath();
  ctx.arc(player.facingX * 3 - 2, -8, 1.1, 0, Math.PI * 2);
  ctx.arc(player.facingX * 3 + 2, -8, 1.1, 0, Math.PI * 2);
  ctx.fill();
  // The axe: it swings in an arc while the swing timer runs.
  const swing = player.swingTimer > 0 ? Math.sin((0.28 - player.swingTimer) / 0.28 * Math.PI) : 0;
  const ax = player.facingX * 12 + (player.facingX !== 0 ? swing * 10 : 0);
  const ay = 2 - swing * 14;
  ctx.strokeStyle = '#6b4a2f';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(player.facingX * 6, 2);
  ctx.lineTo(ax, ay);
  ctx.stroke();
  ctx.fillStyle = '#b9bec9';
  ctx.beginPath();
  ctx.moveTo(ax - 5, ay - 4);
  ctx.lineTo(ax + 5, ay - 2);
  ctx.lineTo(ax + 2, ay + 5);
  ctx.lineTo(ax - 6, ay + 3);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Night darkness, laid over the scene with warm holes of light around
 * the survivor and every campfire. The holes are punched out of a
 * separate canvas so the world beneath is never erased.
 */
function drawDarkness(ctx, state, bright) {
  if (darknessCanvas === null) {
    darknessCanvas = document.createElement('canvas');
    darknessCanvas.width = VIEW_W;
    darknessCanvas.height = VIEW_H;
    darknessCtx = darknessCanvas.getContext('2d');
  }
  const dctx = darknessCtx;
  dctx.clearRect(0, 0, VIEW_W, VIEW_H);
  dctx.globalCompositeOperation = 'source-over';
  dctx.fillStyle = PALETTE.nightTint;
  dctx.globalAlpha = 1 - bright;
  dctx.fillRect(0, 0, VIEW_W, VIEW_H);
  dctx.globalCompositeOperation = 'destination-out';

  const punchLight = (sx, sy, radius, strength) => {
    const g = dctx.createRadialGradient(sx, sy, 10, sx, sy, radius);
    g.addColorStop(0, `rgba(0, 0, 0, ${strength})`);
    g.addColorStop(0.7, `rgba(0, 0, 0, ${strength * 0.6})`);
    g.addColorStop(1, 'rgba(0, 0, 0, 0)');
    dctx.fillStyle = g;
    dctx.beginPath();
    dctx.arc(sx, sy, radius, 0, Math.PI * 2);
    dctx.fill();
  };

  const cam = state.camera;
  punchLight(state.player.x - cam.x, state.player.y - cam.y, 150, 0.85);
  for (const s of state.world.structures) {
    if (s.kind !== 'campfire') continue;
    const flicker = 1 + Math.sin(state.time * 9 + s.flicker) * 0.06;
    punchLight(s.x - cam.x, s.y - cam.y, CAMPFIRE_LIGHT_RADIUS * flicker, 0.95);
  }
  ctx.drawImage(darknessCanvas, 0, 0);
}

// ---------------------------------------------------------------- the HUD

/** A rounded panel, the HUD's shared shape. */
function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.hudPanel;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(242, 234, 216, 0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** A labelled bar: health in red, hunger in amber. */
function drawBar(ctx, x, y, w, label, value, max, colour, icon) {
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${icon} ${label}`, x, y + 8);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.beginPath();
  ctx.roundRect(x + 74, y, w - 74, 16, 8);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x + 74, y, (w - 74) * clamp(value / max, 0, 1), 16, 8);
  ctx.fill();
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.ceil(value)}`, x + 74 + (w - 74) / 2, y + 8);
}

/** The whole HUD: vitals, the clock, the score and the inventory. */
function drawHud(ctx, state) {
  const { player } = state;
  ctx.textBaseline = 'middle';

  // Top-left: the day, the clock and the vitals.
  panel(ctx, 12, 12, 250, 108);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`Day ${player.days}  ·  ${timeLabel(state.cycleT).split(' — ')[0]}`, 24, 30);
  drawClockArc(ctx, 232, 30, state.cycleT);
  drawBar(ctx, 24, 46, 226, 'Health', player.health, player.maxHealth, '#c94f4f', '♥');
  drawBar(ctx, 24, 70, 226, 'Hunger', player.hunger, player.maxHunger, '#e8a33d', '🍗');
  ctx.fillStyle = 'rgba(242, 234, 216, 0.75)';
  ctx.font = '11px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(timeLabel(state.cycleT), 24, 106);

  // Top-right: the score.
  panel(ctx, VIEW_W - 172, 12, 160, 52);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(`Score ${state.score}`, VIEW_W - 24, 30);
  ctx.fillStyle = 'rgba(242, 234, 216, 0.8)';
  ctx.font = '11px Georgia, serif';
  ctx.fillText(`${state.wolvesSlain} wolves driven off`, VIEW_W - 24, 50);

  // Bottom: the inventory and what can be built with it.
  drawInventory(ctx, state);

  // Messages, fading above the inventory bar.
  drawMessages(ctx, state);
}

/** A small sun-and-moon arc showing where the day stands. */
function drawClockArc(ctx, cx, cy, cycleT) {
  ctx.strokeStyle = 'rgba(242, 234, 216, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy + 6, 11, Math.PI, 0);
  ctx.stroke();
  const angle = Math.PI + cycleT * Math.PI;
  const px = cx + Math.cos(angle) * 11;
  const py = cy + 6 - Math.sin(angle) * 11;
  const isDay = phaseOf(cycleT) === 'day' || phaseOf(cycleT) === 'dawn';
  ctx.fillStyle = isDay ? PALETTE.hudAccent : '#cdd6f4';
  ctx.beginPath();
  ctx.arc(px, py, 4.5, 0, Math.PI * 2);
  ctx.fill();
}

/** The inventory strip: five slots, then the three craft keys. */
function drawInventory(ctx, state) {
  const inv = state.player.inventory;
  const slots = [
    ['🪵', 'wood', inv.wood],
    ['🪨', 'stone', inv.stone],
    ['🫐', 'berry', inv.berry],
    ['🍖', 'meat', inv.meat],
    ['🍲', 'roast', inv.roast],
  ];
  const barW = 660;
  const barX = (VIEW_W - barW) / 2;
  const barY = VIEW_H - 74;
  panel(ctx, barX, barY, barW, 62);

  let x = barX + 12;
  ctx.textAlign = 'center';
  for (const [icon, name, count] of slots) {
    ctx.fillStyle = count > 0 ? PALETTE.hudText : 'rgba(242, 234, 216, 0.35)';
    ctx.font = '16px Georgia, serif';
    ctx.fillText(icon, x + 14, barY + 22);
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText(String(count), x + 14, barY + 40);
    x += 44;
  }

  // The craft keys, one row each so the full description stays readable.
  ctx.textAlign = 'left';
  ctx.font = '11px Georgia, serif';
  let cy = barY + 13;
  for (const recipe of RECIPES) {
    const affordable = recipe.id === 'cook' || canAffordNow(state, recipe);
    const head = `[${recipe.key}] ${recipe.name} — `;
    ctx.fillStyle = affordable ? PALETTE.hudAccent : 'rgba(242, 234, 216, 0.45)';
    ctx.fillText(head, barX + 244, cy);
    ctx.fillStyle = 'rgba(242, 234, 216, 0.65)';
    ctx.fillText(recipe.blurb, barX + 244 + ctx.measureText(head).width, cy);
    cy += 18;
  }
}

/** True when the player can pay a recipe right now (cook needs a fire). */
function canAffordNow(state, recipe) {
  if (recipe.id === 'cook') return state.player.inventory.berry > 0 || state.player.inventory.meat > 0;
  const inv = state.player.inventory;
  return Object.entries(recipe.cost).every(([item, amount]) => (inv[item] ?? 0) >= amount);
}

/** Toast messages above the inventory, newest last, fading out. */
function drawMessages(ctx, state) {
  ctx.textAlign = 'center';
  let y = VIEW_H - 84;
  for (let i = state.messages.length - 1; i >= 0; i--) {
    const msg = state.messages[i];
    const alpha = clamp(msg.ttl / 1.2, 0, 1);
    ctx.fillStyle = `rgba(242, 234, 216, ${0.92 * alpha})`;
    ctx.font = '13px Georgia, serif';
    ctx.fillText(msg.text, VIEW_W / 2, y);
    y -= 20;
  }
}

/** The title screen: the game's name, its promise, and its controls. */
function drawTitle(ctx, state) {
  ctx.fillStyle = 'rgba(8, 14, 10, 0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('EMBERWOOD', VIEW_W / 2, 130);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'italic 20px Georgia, serif';
  ctx.fillText('Survive the Hollow Night', VIEW_W / 2, 166);
  ctx.font = '15px Georgia, serif';
  ctx.fillStyle = 'rgba(242, 234, 216, 0.9)';
  const lines = [
    'Gather wood, stone and berries by day. Build a campfire before dark.',
    'When night falls the wolves come — firelight holds them back.',
    'Eat to stay alive. See how many dawns you can greet.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, VIEW_W / 2, 216 + i * 24));
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillStyle = PALETTE.hudText;
  ctx.fillText('WASD / arrows — move      Click — chop, mine, pick, strike', VIEW_W / 2, 316);
  ctx.fillText('1 — Campfire    2 — Palisade    3 — Cook at a fire', VIEW_W / 2, 342);
  ctx.fillText('F — Eat berry    G — Eat roast    M — Mute    P — Pause', VIEW_W / 2, 368);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 19px Georgia, serif';
  ctx.fillText(state.audioReady ? 'Click to begin' : 'Click to begin  (sound on)', VIEW_W / 2, 428);
}

/** The end of a run: days lived, score, and the key that starts again. */
function drawGameOver(ctx, state) {
  ctx.fillStyle = 'rgba(12, 6, 6, 0.78)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#d63c1e';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText('The Hollow Night claims you', VIEW_W / 2, 200);
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = '18px Georgia, serif';
  ctx.fillText(`You survived ${state.player.days} ${state.player.days === 1 ? 'day' : 'days'} in Emberwood.`, VIEW_W / 2, 248);
  ctx.fillText(`Score ${state.score}  ·  ${state.wolvesSlain} wolves driven off`, VIEW_W / 2, 280);
  ctx.fillStyle = PALETTE.hudAccent;
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('Press R to try again', VIEW_W / 2, 336);
}

/** A quiet pause veil. */
function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(8, 14, 10, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.hudText;
  ctx.font = 'bold 28px Georgia, serif';
  ctx.fillText('Paused — press P to carry on', VIEW_W / 2, VIEW_H / 2);
}
