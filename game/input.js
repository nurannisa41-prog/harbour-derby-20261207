// input.js — keyboard and mouse input for HARBOUR DERBY.
// Converts DOM events into the plain input object the sim consumes
// each tick: movement, aim point, pass, charge, sprint, press,
// switch and formation changes.

export function createInput(canvas) {
  const keys = new Set();
  const input = {
    moveX: 0,
    moveY: 0,
    aim: { x: 900, y: 400 },
    pass: false,
    chargeHeld: false,
    sprint: false,
    press: false,
    switchPlayer: false,
    formation: null,
    paused: false,
    rematch: false,
  };
  let passQueued = false;
  let switchQueued = false;

  function toCanvas(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * 1280,
      y: ((event.clientY - rect.top) / rect.height) * 720,
    };
  }

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    keys.add(key);
    if (key === "j") passQueued = true;
    if (key === " ") {
      switchQueued = true;
      event.preventDefault();
    }
    if (key === "1") input.formation = "BALANCED";
    if (key === "2") input.formation = "PRESS";
    if (key === "3") input.formation = "COUNTER";
    if (key === "p" || key === "escape") input.paused = !input.paused;
    if (key === "r") input.rematch = true;
  });
  window.addEventListener("keyup", (event) => {
    keys.delete(event.key.toLowerCase());
  });
  canvas.addEventListener("mousemove", (event) => {
    input.aim = toCanvas(event);
  });
  canvas.addEventListener("mousedown", (event) => {
    input.aim = toCanvas(event);
    if (event.button === 0) passQueued = true;
    if (event.button === 2) switchQueued = true;
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  return {
    sample(pillRects) {
      input.moveX = (keys.has("d") || keys.has("arrowright") ? 1 : 0)
        - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
      input.moveY = (keys.has("s") || keys.has("arrowdown") ? 1 : 0)
        - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
      input.sprint = keys.has("shift");
      input.press = keys.has("q");
      input.chargeHeld = keys.has("k");
      input.pass = passQueued;
      input.switchPlayer = switchQueued;
      passQueued = false;
      switchQueued = false;
      if (pillRects) {
        canvas.onclick = (event) => {
          const pos = toCanvas(event);
          for (const rect of pillRects) {
            if (pos.x >= rect.x && pos.x <= rect.x + rect.w && pos.y >= rect.y && pos.y <= rect.y + rect.h) {
              input.formation = rect.name;
            }
          }
        };
      }
      const snapshot = { ...input, aim: { ...input.aim } };
      input.formation = null;
      return snapshot;
    },
    get paused() {
      return input.paused;
    },
    consumeRematch() {
      const value = input.rematch;
      input.rematch = false;
      return value;
    },
  };
}
