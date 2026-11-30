// Emberwood: Survive the Hollow Night — the game loop.
//
// This is the entry point the page loads. It owns the game state (the
// world, the survivor, the wolves, the clock) and the loop that ticks
// it: read input, move things, let the night come, and draw. Everything
// that knows how to do one job lives in its own module; this file only
// decides when each job runs.
//
// Screenshots: the page accepts ?autostart=1 to skip the title screen
// and ?time=day|dusk|night to open on that part of the cycle, so a
// screenshot can show the game at its best without waiting out a day.

import { VIEW_W, VIEW_H, CYCLE_SECONDS, DAY_FRACTION, WOLF_SPAWN_PER_NIGHT } from './config.js';
import { createWorld, updateWorld } from './world.js';
import {
  createPlayer,
  movePlayer,
  updateNeeds,
  isAlive,
  eatItem,
  gatherAt,
  attackAt,
  playerScore,
} from './player.js';
import { spawnNightWolves, updateWolves, clearWolves } from './enemies.js';
import { buildCampfire, buildPalisade, cookMeal } from './crafting.js';
import {
  createAudio,
  ensureAudio,
  toggleMute,
  playChop,
  playPickup,
  playBuild,
  playEat,
  playHurt,
  playWolfDown,
  playHowl,
  playDawn,
  playFire,
  playDenied,
} from './audio.js';
import { createInput, attachInput, drainClicks, drainPresses, releaseAllKeys } from './input.js';
import { drawGame, cameraFor, phaseOf } from './render.js';

/** The whole game in one object, so the loop can pass it around. */
function createState() {
  const params = new URLSearchParams(window.location.search);
  const startPhase = params.get('time');
  let cycleT = 0;
  if (startPhase === 'dusk') cycleT = 0.6;
  else if (startPhase === 'night') cycleT = 0.72;
  else if (startPhase === 'dawn') cycleT = 0.96;

  return {
    world: createWorld(),
    player: createPlayer(),
    wolves: [],
    audio: createAudio(),
    input: createInput(),
    // Screens: 'title' | 'playing' | 'paused' | 'over'.
    screen: params.get('autostart') === '1' ? 'playing' : 'title',
    // Seconds since the run began; drives animation.
    time: 0,
    // performance.now() of the previous frame; dt is measured from this
    // alone (see frameLoop) so the clock stays consistent.
    lastFrame: undefined,
    // Where the day stands: 0..1 across the cycle.
    cycleT,
    // The phase the last tick saw, so dawn and dusk fire exactly once.
    lastPhase: phaseOf(cycleT),
    // Wolves already brought in for this night.
    nightSpawned: startPhase === 'night',
    wolvesSlain: 0,
    score: 0,
    messages: [],
    camera: { x: 0, y: 0 },
    audioReady: false,
  };
}

/** Add a toast message, keeping the newest five on screen. */
function say(state, text) {
  state.messages.push({ text, ttl: 4 });
  if (state.messages.length > 5) state.messages.shift();
}

/** Start a fresh run: a new world, a new survivor, a new first day. */
function restart(state) {
  const fresh = createState();
  fresh.screen = 'playing';
  // Keep the same canvas listeners and audio context across restarts.
  fresh.audio = state.audio;
  fresh.input = state.input;
  Object.assign(state, fresh);
  state.audio = fresh.audio;
  state.input = fresh.input;
  say(state, 'A new day in Emberwood. Gather while the sun is up.');
}

/**
 * One tick of the living game: hunger, the clock, the wolves, and the
 * player's actions. Returns nothing; the state carries the news.
 */
function tickPlaying(state, dt) {
  const { player, world } = state;
  state.time += dt;

  // The clock turns; a full turn is one day.
  state.cycleT += dt / CYCLE_SECONDS;
  if (state.cycleT >= 1) {
    state.cycleT -= 1;
    player.days += 1;
    state.nightSpawned = false;
  }

  const phase = phaseOf(state.cycleT);
  // Dawn breaks: the pack leaves, the survivor is told they lived.
  if (phase === 'dawn' && state.lastPhase !== 'dawn') {
    clearWolves(state.wolves);
    playDawn(state.audio);
    say(state, `Dawn of day ${player.days} — you survived the night.`);
  }
  // Dusk falls: the howl, and the wolves come in.
  if (phase === 'dusk' && state.lastPhase !== 'dusk' && !state.nightSpawned) {
    state.nightSpawned = true;
    const count = WOLF_SPAWN_PER_NIGHT + Math.floor(player.days / 2);
    spawnNightWolves(state.wolves, player, player.days, count);
    playHowl(state.audio);
    say(state, 'Night is coming — the wolves are out. Stay by the fire!');
  }
  state.lastPhase = phase;

  movePlayer(player, world, state.input, dt);
  updateNeeds(player, dt);
  updateWorld(world, dt);
  const events = updateWolves(state.wolves, world, player, dt, state.time);
  if (events.bites > 0) {
    playHurt(state.audio);
    say(state, 'A wolf bit you! Drive it off or run to the fire.');
  }
  if (events.died > 0) {
    state.wolvesSlain += events.died;
    playWolfDown(state.audio);
    say(state, `Wolf driven off — +${events.died * 2} meat.`);
  }

  // A click is a swing: at a wolf first, else at the nearest node.
  for (const click of drainClicks(state.input)) {
    handleClick(state, click);
  }
  // Keys that act once per press, not while held.
  for (const code of drainPresses(state.input)) {
    handleKey(state, code);
  }

  // Messages fade; the score follows the survivor's fortunes.
  for (let i = state.messages.length - 1; i >= 0; i--) {
    state.messages[i].ttl -= dt;
    if (state.messages[i].ttl <= 0) state.messages.splice(i, 1);
  }
  state.score = playerScore(player);
  state.camera = cameraFor(player);

  if (!isAlive(player)) {
    state.screen = 'over';
    say(state, 'The Hollow Night claims you.');
  }
}

/** A mouse click: strike the nearest wolf, else gather the nearest node. */
function handleClick(state, click) {
  const { player, world, audio } = state;
  // The click is in canvas pixels; the world lies under the camera.
  const wx = click.x + state.camera.x;
  const wy = click.y + state.camera.y;
  const wolf = nearestWolfTo(player, state.wolves, wx, wy);
  if (wolf !== null) {
    attackAt(player, state.wolves);
    playChop(audio);
    return;
  }
  const result = gatherAt(player, world);
  if (result === null) {
    say(state, 'Nothing to gather here — walk up to a tree, rock or bush.');
    return;
  }
  if (result.hit) {
    playChop(audio);
    say(state, hitLine(result));
  } else if (result.gained !== null) {
    playPickup(audio);
    say(state, gainLine(result));
  }
}

/** The wolf nearest the click, if one stands within striking reach. */
function nearestWolfTo(player, wolves, wx, wy) {
  let best = null;
  let bestDist = 110;
  for (const wolf of wolves) {
    const d = Math.hypot(wolf.x - wx, wolf.y - wy);
    if (d < bestDist) {
      bestDist = d;
      best = wolf;
    }
  }
  return best;
}

/** A short line for a swing that has not finished the job yet. */
function hitLine(result) {
  if (result.kind === 'tree') return `Chop… ${result.hitsLeft} more swing${result.hitsLeft === 1 ? '' : 's'} until the tree falls.`;
  if (result.kind === 'rock') return `Crack… ${result.hitsLeft} more swing${result.hitsLeft === 1 ? '' : 's'} until the stone breaks.`;
  return 'Picking berries…';
}

/** A short line for a node that just paid out. */
function gainLine(result) {
  if (result.kind === 'tree') return `+${result.gained.wood} wood — the tree is down.`;
  if (result.kind === 'rock') return `+${result.gained.stone} stone — the rock is broken.`;
  return `+${result.gained.berry} berries — sweet and safe to eat raw.`;
}

/** One key press: build, cook, eat, mute or pause. */
function handleKey(state, code) {
  const { player, world, audio } = state;
  switch (code) {
    case 'Digit1': {
      const built = buildCampfire(player, world);
      if (built.ok) {
        playBuild(audio);
        playFire(audio);
        say(state, 'Campfire lit! Its light holds the wolves back.');
      } else {
        playDenied(audio);
        say(state, built.reason === 'need' ? `A campfire needs ${built.missing.join(', ')}.` : 'No room to build there.');
      }
      break;
    }
    case 'Digit2': {
      const built = buildPalisade(player, world);
      if (built.ok) {
        playBuild(audio);
        say(state, 'Palisade raised — the wolves will have to chew through it.');
      } else {
        playDenied(audio);
        say(state, built.reason === 'need' ? `A palisade needs ${built.missing.join(', ')}.` : 'No room to build there.');
      }
      break;
    }
    case 'Digit3': {
      const cooked = cookMeal(player, world);
      if (cooked.ok) {
        playFire(audio);
        say(state, cooked.from === 'meat' ? 'Roast meat, hot off the coals. (+45 hunger)' : 'Roast berries, warm and filling. (+45 hunger)');
      } else {
        playDenied(audio);
        say(
          state,
          cooked.reason === 'nofire'
            ? 'Cooking needs a campfire nearby — build one first (key 1).'
            : 'Nothing to cook — gather berries or hunt a wolf first.',
        );
      }
      break;
    }
    case 'KeyF': {
      const eaten = eatItem(player, 'berry');
      if (eaten !== null) {
        playEat(audio);
        say(state, `Ate a berry. (+${eaten.food} hunger)`);
      } else {
        playDenied(audio);
        say(state, 'No berries to eat — pick a bush first.');
      }
      break;
    }
    case 'KeyG': {
      const eaten = eatItem(player, 'roast');
      if (eaten !== null) {
        playEat(audio);
        say(state, `Ate a roast meal. (+${eaten.food} hunger)`);
      } else {
        playDenied(audio);
        say(state, 'No roast meals — cook one at a campfire (key 3).');
      }
      break;
    }
    case 'KeyM': {
      const muted = toggleMute(audio);
      say(state, muted ? 'Sound muted.' : 'Sound on.');
      break;
    }
    case 'KeyP': {
      state.screen = 'paused';
      break;
    }
    case 'KeyR': {
      if (state.screen === 'over') restart(state);
      break;
    }
    default:
      break;
  }
}

/** The frame loop: advance the game, then draw it. */
function frameLoop(state, ctx) {
  const now = performance.now();
  // dt is measured from performance.now() alone: the rAF timestamp does
  // not share a clock with it in headless Chromium, so mixing the two
  // made the game run ~50x slow there. The previous frame time lives on
  // the state; the first frame advances by 0.
  const dt = state.lastFrame === undefined ? 0 : Math.min(0.05, (now - state.lastFrame) / 1000);
  state.lastFrame = now;
  if (state.screen === 'playing') {
    tickPlaying(state, dt);
  } else {
    // On the title and end screens the world still breathes behind the veil.
    state.time += dt;
    drainClicks(state.input);
    drainPresses(state.input);
  }
  drawGame(ctx, state);
  requestAnimationFrame(() => frameLoop(state, ctx));
}

/** Boot the game once the page is ready. */
function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const state = createState();
  attachInput(state.input, canvas);
  state.camera = cameraFor(state.player);

  // The first click anywhere wakes the audio and starts the game. The
  // click that starts it is spent on the title screen: it must not also
  // swing the axe the moment play begins.
  canvas.addEventListener('mousedown', () => {
    state.audioReady = ensureAudio(state.audio);
    if (state.screen === 'title') {
      state.screen = 'playing';
      state.input.clicks = [];
      say(state, 'A new day in Emberwood. Gather while the sun is up.');
    }
  });
  window.addEventListener('keydown', (event) => {
    if (event.code === 'KeyP' && state.screen === 'paused') state.screen = 'playing';
    if (event.code === 'KeyR' && state.screen === 'over') restart(state);
  });
  window.addEventListener('blur', () => releaseAllKeys(state.input));

  // A handle for play-testing and screenshots, nothing the game needs.
  window.__emberwood = state;
  requestAnimationFrame(() => frameLoop(state, ctx));
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot);
} else {
  boot();
}
