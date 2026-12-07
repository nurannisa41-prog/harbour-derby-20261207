// prng.js — seeded pseudo-random streams for HARBOUR DERBY.
// One mulberry32 stream per concern (ai, aim, fx) so a decoration roll
// never reshuffles match outcomes. No unseeded randomness in the sim.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return {
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    state() {
      return a >>> 0;
    },
  };
}

export function makeStreams(seed) {
  return {
    ai: mulberry32(seed ^ 0x9e3779b9),
    aim: mulberry32(seed ^ 0x85ebca6b),
    fx: mulberry32(seed ^ 0xc2b2ae35),
  };
}

export function streamStates(streams) {
  return [streams.ai.state(), streams.aim.state(), streams.fx.state()];
}
