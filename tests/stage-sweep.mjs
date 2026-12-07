// stage-sweep.mjs — golden-goal seed sweep for HARBOUR DERBY staging.
// Runs the recorded bot script through the real sim for many seeds
// and reports which seeds honestly reach every screenshot state.

import { runStaging } from "../game/shots.js";

const seeds = [];
for (let i = 0; i < 40; i++) seeds.push(20261207 + i);
let winners = 0;
for (const seed of seeds) {
  const { state, captures } = runStaging(seed);
  const names = Object.keys(captures);
  const full = names.length === 4;
  if (full) winners += 1;
  console.log(
    seed,
    "captures=" + names.join(","),
    "final=" + state.score[0] + "-" + state.score[1],
    "phase=" + state.phase,
    "golden=" + state.golden,
    full ? "FULL-ARC" : ""
  );
  if (full) {
    console.log(JSON.stringify(captures, null, 1));
  }
}
console.log("winners:", winners, "of", seeds.length);
