// main.js — browser shell for HARBOUR DERBY.
// Runs the fixed-timestep sim with a requestAnimationFrame
// accumulator, or replays a staging shot when ?shot= is present
// and exposes window.__ready for screenshot capture.

import { createMatch, step, TICK } from "./sim.js";
import { draw } from "./render.js";
import { createInput } from "./input.js";
import {
  runStaging,
  stageAiPowerWindup,
  stageGoalKickSetPiece,
  stageThrowInSetPiece,
  STAGE_SEED,
} from "./shots.js";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
canvas.width = 1280;
canvas.height = 720;

const params = new URLSearchParams(window.location.search);
const shot = params.get("shot");
const seed = Number(params.get("seed") || STAGE_SEED);

if (shot) {
  // "setpiece" aliases the cover capture: the cover frame is
  // the corner set piece. The R3 family adds the goal-kick,
  // throw-in and AI POWER windup pictures from their
  // dedicated staging runs, plus the golden-goal charge.
  const stopAt = {
    cover: "cover", setpiece: "cover", shape: "shape", goal: "goal",
    fulltime: "fulltime", charge: "charge",
  }[shot];
  const result = shot === "goalkick"
    ? stageGoalKickSetPiece(seed)
    : shot === "throwin"
      ? stageThrowInSetPiece(seed)
      : shot === "aipower"
        ? stageAiPowerWindup(seed)
        : runStaging(seed, stopAt);
  const ui = { aim: result.state.aim, pillRects: [] };
  draw(ctx, result.state, ui);
  window.__captures = result.captures;
  window.__ready = true;
} else {
  const input = createInput(canvas);
  let state = createMatch(seed);
  const ui = { aim: { x: 900, y: 400 }, pillRects: [], paused: false };
  let last = performance.now();
  let accumulator = 0;
  function frame(now) {
    const elapsed = Math.min((now - last) / 1000, 0.25);
    last = now;
    ui.paused = input.paused;
    if (input.consumeRematch() && state.phase === "fulltime") {
      state = createMatch(seed + state.tick);
    }
    if (!ui.paused) {
      accumulator += elapsed;
      while (accumulator >= TICK) {
        const sampled = input.sample(ui.pillRects);
        ui.aim = sampled.aim;
        step(state, sampled, TICK);
        accumulator -= TICK;
      }
    }
    draw(ctx, state, ui);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.__ready = true;
}
