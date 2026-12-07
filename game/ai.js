// ai.js — seeded team AI for HARBOUR DERBY.
// The Tide (team 1) always plays through this module. Harbour (team 0)
// teammates hold formation anchors; in AI-vs-AI soak matches Harbour
// also uses the full policy. Every stochastic choice draws from the
// ai or aim stream, so a seed fully determines a match.

import { anchorPoint } from "./formations.js";

export function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function nearestOutfielders(state, team, x, y, count) {
  const list = [];
  for (const p of state.players) {
    if (p.team !== team || p.role === 0) continue;
    list.push({ p, d: dist(p.x, p.y, x, y) });
  }
  list.sort((a, b) => a.d - b.d);
  return list.slice(0, count).map((e) => e.p);
}

export function keeperTarget(state, keeper) {
  const pitch = state.pitch;
  const dir = keeper.team === 0 ? state.dir0 : -state.dir0;
  const lineX = dir > 0 ? pitch.x + 26 : pitch.x + pitch.w - 26;
  const mouthHalf = 74;
  const cy = pitch.y + pitch.h / 2;
  const ty = Math.max(cy - mouthHalf, Math.min(cy + mouthHalf, state.ball.y));
  return { x: lineX, y: ty };
}

export function decideCarrier(state, carrier, streams) {
  const pitch = state.pitch;
  const dir = carrier.team === 0 ? state.dir0 : -state.dir0;
  const goalX = dir > 0 ? pitch.x + pitch.w : pitch.x;
  const goalY = pitch.y + pitch.h / 2;
  const dGoal = dist(carrier.x, carrier.y, goalX, goalY);
  const pressers = nearestOutfielders(state, 1 - carrier.team, carrier.x, carrier.y, 1);
  const pressure = pressers.length ? dist(pressers[0].x, pressers[0].y, carrier.x, carrier.y) : 999;
  if (dGoal < 360 && streams.aim.next() < 0.55) {
    const charge = dGoal > 260 ? 0.85 : 0.45;
    const corner = streams.aim.next() < 0.5 ? -52 : 52;
    return { type: "shoot", charge, aimX: goalX, aimY: goalY + corner + (streams.aim.next() - 0.5) * 20 };
  }
  if (pressure < 90 && streams.ai.next() < 0.7) {
    const mates = nearestOutfielders(state, carrier.team, carrier.x, carrier.y, 3)
      .filter((p) => p !== carrier);
    if (mates.length) {
      const target = mates[Math.floor(streams.ai.next() * mates.length)];
      return { type: "pass", target };
    }
  }
  return { type: "dribble", x: goalX, y: goalY + Math.sin(state.tick * 0.01 + carrier.role) * 60 };
}

export function teamTargets(state, team, formation, pressing) {
  const dir = team === 0 ? state.dir0 : -state.dir0;
  const targets = new Map();
  const ball = state.ball;
  const weHaveBall = ball.owner !== null && state.players[ball.owner].team === team;
  const blockShift = (ball.x - (state.pitch.x + state.pitch.w / 2)) * 0.12;
  for (const p of state.players) {
    if (p.team !== team) continue;
    if (p.role === 0) {
      targets.set(p.id, keeperTarget(state, p));
      continue;
    }
    if (ball.owner === p.id) continue;
    if (ball.passTarget === p.id) {
      targets.set(p.id, { x: ball.x + ball.vx * 0.18, y: ball.y + ball.vy * 0.18 });
      continue;
    }
    const anchor = anchorPoint(formation, p.role, state.pitch, dir);
    targets.set(p.id, { x: anchor.x + blockShift, y: anchor.y });
  }
  if (!weHaveBall) {
    const carrier = ball.owner !== null ? state.players[ball.owner] : null;
    const focusX = carrier ? carrier.x : ball.x;
    const focusY = carrier ? carrier.y : ball.y;
    const pressCount = pressing ? 2 : 1;
    for (const p of nearestOutfielders(state, team, focusX, focusY, pressCount)) {
      targets.set(p.id, { x: focusX, y: focusY, press: true });
    }
  }
  return targets;
}
