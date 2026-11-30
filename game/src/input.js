// Input: keyboard and mouse, read by the game loop.
//
// The game polls this state every frame (held keys for movement) and
// drains one-shot events (clicks, key presses) once per frame, so a
// single press is never read twice and never lost between frames.

/** A fresh, empty input state. */
export function createInput() {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    // Mouse position in canvas pixels.
    mouseX: 0,
    mouseY: 0,
    // One-shot queues, drained by the game loop each frame.
    clicks: [],
    presses: [],
  };
}

/** True for the keys the game moves with (arrows and WASD alike). */
function isMoveKey(code) {
  return (
    code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight' ||
    code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD'
  );
}

/**
 * Wire the canvas and the window to an input state. Returns a function
 * that removes the listeners again. Arrow keys and space are prevented
 * from scrolling the page, so the game owns them.
 */
export function attachInput(input, canvas) {
  const keyDown = (event) => {
    if (isMoveKey(event.code) || event.code === 'Space') event.preventDefault();
    switch (event.code) {
      case 'ArrowUp':
      case 'KeyW':
        input.up = true;
        break;
      case 'ArrowDown':
      case 'KeyS':
        input.down = true;
        break;
      case 'ArrowLeft':
      case 'KeyA':
        input.left = true;
        break;
      case 'ArrowRight':
      case 'KeyD':
        input.right = true;
        break;
      default:
        break;
    }
    input.presses.push(event.code);
  };

  const keyUp = (event) => {
    switch (event.code) {
      case 'ArrowUp':
      case 'KeyW':
        input.up = false;
        break;
      case 'ArrowDown':
      case 'KeyS':
        input.down = false;
        break;
      case 'ArrowLeft':
      case 'KeyA':
        input.left = false;
        break;
      case 'ArrowRight':
      case 'KeyD':
        input.right = false;
        break;
      default:
        break;
    }
  };

  const mouseMove = (event) => {
    const rect = canvas.getBoundingClientRect();
    // Scale the CSS pixel position back into the canvas's own pixels.
    input.mouseX = ((event.clientX - rect.left) / rect.width) * canvas.width;
    input.mouseY = ((event.clientY - rect.top) / rect.height) * canvas.height;
  };

  const mouseDown = (event) => {
    mouseMove(event);
    input.clicks.push({ x: input.mouseX, y: input.mouseY, button: event.button });
  };

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousemove', mouseMove);
  canvas.addEventListener('mousedown', mouseDown);

  return () => {
    window.removeEventListener('keydown', keyDown);
    window.removeEventListener('keyup', keyUp);
    canvas.removeEventListener('mousemove', mouseMove);
    canvas.removeEventListener('mousedown', mouseDown);
  };
}

/** Take the queued clicks out, leaving the queue empty for next frame. */
export function drainClicks(input) {
  const clicks = input.clicks;
  input.clicks = [];
  return clicks;
}

/** Take the queued key presses out, leaving the queue empty. */
export function drainPresses(input) {
  const presses = input.presses;
  input.presses = [];
  return presses;
}

/** Release every held key: called when the window loses focus. */
export function releaseAllKeys(input) {
  input.up = false;
  input.down = false;
  input.left = false;
  input.right = false;
  input.clicks = [];
}
