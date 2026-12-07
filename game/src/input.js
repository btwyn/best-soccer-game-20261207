// Keyboard and mouse state, sampled once per fixed step by the match.
// Held keys live in `down`; `pressed` holds this step's fresh key-downs.
export function createInput(canvas) {
  const input = {
    down: new Set(),
    pressed: new Set(),
    mouse: { x: 640, y: 400, down: false, rightDown: false, movedAt: -99 },
    click: null, // {x, y, button} consumed by the game each step
    now: 0,
  };
  const track = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((e.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((e.clientY - rect.top) / rect.height) * canvas.height;
    input.mouse.movedAt = input.now;
  };
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (!e.repeat) input.pressed.add(k);
    input.down.add(k);
  });
  window.addEventListener('keyup', (e) => input.down.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => input.down.clear());
  canvas.addEventListener('mousemove', track);
  canvas.addEventListener('mousedown', (e) => {
    track(e);
    if (e.button === 0) input.mouse.down = true;
    if (e.button === 2) input.mouse.rightDown = true;
    input.click = { x: input.mouse.x, y: input.mouse.y, button: e.button };
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) input.mouse.down = false;
    if (e.button === 2) input.mouse.rightDown = false;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  return input;
}

/** Movement wish as a unit-ish vector from WASD / arrows. */
export function moveVector(input) {
  let x = 0;
  let y = 0;
  if (input.down.has('a') || input.down.has('arrowleft')) x -= 1;
  if (input.down.has('d') || input.down.has('arrowright')) x += 1;
  if (input.down.has('w') || input.down.has('arrowup')) y -= 1;
  if (input.down.has('s') || input.down.has('arrowdown')) y += 1;
  const len = Math.hypot(x, y);
  return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
}

export const held = (input, ...keys) => keys.some((k) => input.down.has(k));
export const tapped = (input, ...keys) => keys.some((k) => input.pressed.has(k));
