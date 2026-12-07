// sim.js — fixed-timestep match simulation for HARBOUR DERBY.
// Pure logic: no DOM, no wall clock, no unseeded randomness.
// The browser shell and the Node probes both drive this module, so a staged
// screenshot state and a probe result come from the same code path.

import { makeStreams, streamStates } from "./prng.js";
import { anchorPoint, FORMATION_NAMES } from "./formations.js";
import { decideCarrier, teamTargets, dist } from "./ai.js";

export const PITCH = { x: 80, y: 158, w: 1120, h: 486 };
export const MOUTH_HALF = 74;
export const PLAYER_R = 20;
export const BALL_R = 11;
export const HALF_SECONDS = 60;
export const TICK = 1 / 60;

export function saveProbability(height) {
  const p = 0.88 - height * 0.58;
  return Math.max(0.08, Math.min(0.95, p));
}

function makePlayer(team, role) {
  return {
    id: team * 5 + role,
    team,
    role,
    number: [1, 4, 7, 8, 9][role],
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    facing: team === 0 ? 1 : -1,
    dive: 0,
    armsUp: 0,
    lunge: 0,
    recover: 0,
    sprinting: false,
    pressing: false,
  };
}

export function createMatch(seed) {
  const streams = makeStreams(seed);
  const state = {
    seed,
    streams,
    pitch: PITCH,
    tick: 0,
    phase: "ready",
    phaseTimer: 1.0,
    half: 1,
    timeLeft: HALF_SECONDS,
    golden: false,
    dir0: 1,
    score: [0, 0],
    scorers: [],
    players: [],
    ball: {
      x: 0, y: 0, vx: 0, vy: 0, height: 0,
      owner: null, free: true, trail: [],
      lastTouchTeam: 0, passFrom: null, passTarget: null,
      shot: null,
    },
    activeId: 4,
    formation: "BALANCED",
    stamina: [100, 100],
    passChain: 0,
    lastRoute: "",
    charge: 0,
    charging: false,
    pressing: false,
    aim: { x: 0, y: 0 },
    crowd: { state: "calm", timer: 0, lastGoalTick: -10000, lastGoalTeam: -1 },
    fx: { confetti: [], flash: 0, goalTick: -10000, goalTeam: -1, delta: "", goalKickTick: -10000, goalKickTeam: -1 },
    events: [],
    autoHarbour: false,
    kickoffTeam: 0,
  };
  for (let team = 0; team < 2; team++) {
    for (let role = 0; role < 5; role++) state.players.push(makePlayer(team, role));
  }
  resetKickoff(state, 0);
  return state;
}

export function resetKickoff(state, concedingTeam) {
  state.kickoffTeam = concedingTeam;
  for (const p of state.players) {
    const dir = p.team === 0 ? state.dir0 : -state.dir0;
    const formation = p.team === 0 ? state.formation : "BALANCED";
    const a = anchorPoint(formation, p.role, state.pitch, dir);
    p.x = a.x;
    p.y = a.y;
    p.vx = 0;
    p.vy = 0;
    p.dive = 0;
    p.armsUp = 0;
    p.lunge = 0;
    p.recover = 0;
  }
  const cx = state.pitch.x + state.pitch.w / 2;
  const cy = state.pitch.y + state.pitch.h / 2;
  const taker = state.players[concedingTeam * 5 + 4];
  taker.x = cx - (concedingTeam === 0 ? state.dir0 : -state.dir0) * 26;
  taker.y = cy;
  state.ball.x = cx;
  state.ball.y = cy;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.height = 0;
  state.ball.owner = taker.id;
  state.ball.free = false;
  state.ball.trail = [];
  state.ball.shot = null;
  state.ball.passFrom = null;
  state.ball.passTarget = null;
  state.ball.lastTouchTeam = concedingTeam;
  state.passChain = 0;
  state.charge = 0;
  state.charging = false;
  state.activeId = concedingTeam === 0 ? taker.id : 4;
  state.phase = "ready";
  state.phaseTimer = 1.0;
}

function moveToward(p, tx, ty, speed, dt) {
  const d = dist(p.x, p.y, tx, ty);
  if (d < 2) return;
  const step = Math.min(d, speed * dt);
  p.x += ((tx - p.x) / d) * step;
  p.y += ((ty - p.y) / d) * step;
  p.facing = tx >= p.x ? 1 : -1;
}

function clampPlayer(state, p) {
  const m = PLAYER_R;
  p.x = Math.max(state.pitch.x + m, Math.min(state.pitch.x + state.pitch.w - m, p.x));
  p.y = Math.max(state.pitch.y + m, Math.min(state.pitch.y + state.pitch.h - m, p.y));
}

function separatePlayers(state) {
  for (let i = 0; i < state.players.length; i++) {
    for (let j = i + 1; j < state.players.length; j++) {
      const a = state.players[i];
      const b = state.players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const minD = 36;
      if (d > 0.01 && d < minD) {
        const push = (minD - d) / 2;
        a.x -= (dx / d) * push;
        a.y -= (dy / d) * push;
        b.x += (dx / d) * push;
        b.y += (dy / d) * push;
      }
    }
  }
  for (const p of state.players) clampPlayer(state, p);
}

function playerSpeed(state, p, sprinting) {
  let speed = p.role === 0 ? 245 : 215;
  if (sprinting) speed *= 1.45;
  if (state.stamina[p.team] < 25) speed *= 0.75;
  if (p.recover > 0) speed *= 0.4;
  return speed;
}

function doPass(state, from, target) {
  const ball = state.ball;
  const lead = 0.35;
  const tx = target.x + target.vx * lead;
  const ty = target.y + target.vy * lead;
  const d = dist(ball.x, ball.y, tx, ty);
  const speed = 540;
  ball.vx = ((tx - ball.x) / Math.max(d, 1)) * speed;
  ball.vy = ((ty - ball.y) / Math.max(d, 1)) * speed;
  ball.height = 0;
  ball.owner = null;
  ball.free = true;
  ball.passFrom = from.id;
  ball.passTarget = target.id;
  ball.passOx = ball.x;
  ball.passOy = ball.y;
  ball.shot = null;
  ball.lastTouchTeam = from.team;
  state.events.push({ type: "pass", tick: state.tick, from: from.id, to: target.id });
}

function doShoot(state, shooter, charge, aimX, aimY) {
  const ball = state.ball;
  const dir = shooter.team === 0 ? state.dir0 : -state.dir0;
  const goalX = dir > 0 ? state.pitch.x + state.pitch.w : state.pitch.x;
  const dGoal = dist(shooter.x, shooter.y, goalX, state.pitch.y + state.pitch.h / 2);
  const route = dGoal > 380 ? "POWER SHOT" : "PLACED FINISH";
  const err = (state.streams.aim.next() - 0.5) * (route === "POWER SHOT" ? 70 : 34);
  const ty = aimY + err;
  const d = dist(ball.x, ball.y, aimX, ty);
  const speed = 680 + charge * 300;
  ball.vx = ((aimX - ball.x) / Math.max(d, 1)) * speed;
  ball.vy = ((ty - ball.y) / Math.max(d, 1)) * speed;
  ball.height = charge;
  ball.owner = null;
  ball.free = true;
  ball.passFrom = null;
  ball.passTarget = null;
  ball.shot = { by: shooter.id, team: shooter.team, route, height: charge, saved: false, ox: ball.x, oy: ball.y };
  ball.lastTouchTeam = shooter.team;
  state.events.push({ type: "shot", tick: state.tick, by: shooter.id, route, height: charge });
}

function registerGoal(state, scoringTeam) {
  const before = state.score[0] + "–" + state.score[1];
  state.score[scoringTeam] += 1;
  const after = state.score[0] + "–" + state.score[1];
  const shot = state.ball.shot;
  const scorerId = shot ? shot.by : state.ball.lastTouchTeam * 5 + 4;
  const scorer = state.players[scorerId];
  const stamp = state.golden ? "GG" : (state.half === 1 ? "1ST" : "2ND") + " " + Math.ceil(state.timeLeft);
  state.scorers.push({
    team: scoringTeam,
    number: scorer.number,
    stamp,
    route: shot ? shot.route : "DRIBBLE-IN",
    golden: state.golden,
  });
  state.lastRoute = shot ? shot.route : "";
  state.fx.delta = before + " → " + after;
  state.fx.goalTick = state.tick;
  state.fx.goalTeam = scoringTeam;
  state.fx.flash = 1;
  state.fx.confetti = [];
  for (let i = 0; i < 28; i++) {
    state.fx.confetti.push({
      x: state.ball.x + (state.streams.fx.next() - 0.5) * 160,
      y: state.ball.y + (state.streams.fx.next() - 0.5) * 160,
      vx: (state.streams.fx.next() - 0.5) * 160,
      vy: -60 - state.streams.fx.next() * 140,
      rot: state.streams.fx.next() * 6.28,
      c: i % 3,
    });
  }
  state.crowd.state = scoringTeam === 0 ? "surge" : "dim";
  state.crowd.timer = 3.2;
  state.crowd.lastGoalTick = state.tick;
  state.crowd.lastGoalTeam = scoringTeam;
  for (const p of state.players) {
    if (p.team === scoringTeam && p.role !== 0) p.armsUp = 2.2;
  }
  state.events.push({ type: "goal", tick: state.tick, team: scoringTeam, score: after });
  state.passChain = 0;
  if (state.golden) {
    state.phase = "fulltime";
    state.phaseTimer = 0;
  } else {
    state.phase = "goal";
    state.phaseTimer = 2.4;
  }
}

function goalKick(state, defendingTeam) {
  const keeper = state.players[defendingTeam * 5 + 0];
  state.ball.x = keeper.x;
  state.ball.y = keeper.y;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.ball.height = 0;
  state.ball.owner = keeper.id;
  state.ball.free = false;
  state.ball.shot = null;
  state.ball.passFrom = null;
  state.ball.passTarget = null;
  state.ball.lastTouchTeam = defendingTeam;
  state.passChain = 0;
  if (defendingTeam === 0) state.activeId = keeper.id;
  state.fx.goalKickTick = state.tick;
  state.fx.goalKickTeam = defendingTeam;
  state.events.push({ type: "goalkick", tick: state.tick, team: defendingTeam });
}

function stepBall(state, dt) {
  const ball = state.ball;
  const pitch = state.pitch;
  const cy = pitch.y + pitch.h / 2;
  if (ball.owner !== null) {
    const owner = state.players[ball.owner];
    ball.x = owner.x + owner.facing * (PLAYER_R + BALL_R - 4);
    ball.y = owner.y + 6;
    ball.vx = 0;
    ball.vy = 0;
    ball.height = 0;
    const mouthY = pitch.y + pitch.h / 2;
    if (state.phase === "play" && Math.abs(ball.y - mouthY) <= MOUTH_HALF) {
      if (ball.x < pitch.x - 6) {
        registerGoal(state, state.dir0 > 0 ? 1 : 0);
      } else if (ball.x > pitch.x + pitch.w + 6) {
        registerGoal(state, state.dir0 > 0 ? 0 : 1);
      }
    }
    return;
  }
  ball.trail.push({ x: ball.x, y: ball.y });
  if (ball.trail.length > 14) ball.trail.shift();
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const friction = ball.shot ? 0.995 : 0.985;
  ball.vx *= friction;
  ball.vy *= friction;
  if (ball.y < pitch.y + BALL_R) {
    ball.y = pitch.y + BALL_R;
    ball.vy = Math.abs(ball.vy);
  }
  if (ball.y > pitch.y + pitch.h - BALL_R) {
    ball.y = pitch.y + pitch.h - BALL_R;
    ball.vy = -Math.abs(ball.vy);
  }
  const inMouth = Math.abs(ball.y - cy) <= MOUTH_HALF;
  if (ball.x < pitch.x - 6) {
    if (inMouth) {
      const scoringTeam = state.dir0 > 0 ? 1 : 0;
      registerGoal(state, scoringTeam);
    } else {
      goalKick(state, state.dir0 > 0 ? 0 : 1);
    }
    return;
  }
  if (ball.x > pitch.x + pitch.w + 6) {
    if (inMouth) {
      const scoringTeam = state.dir0 > 0 ? 0 : 1;
      registerGoal(state, scoringTeam);
    } else {
      goalKick(state, state.dir0 > 0 ? 1 : 0);
    }
    return;
  }
  if (ball.shot && !ball.shot.saved) {
    const defendingTeam = 1 - ball.shot.team;
    const keeper = state.players[defendingTeam * 5 + 0];
    const d = dist(ball.x, ball.y, keeper.x, keeper.y);
    const reach = 30 + ball.height * 26;
    const travelled = dist(ball.x, ball.y, ball.shot.ox, ball.shot.oy);
    if (d < reach + 46 && travelled > 46 && state.phase === "play") {
      keeper.dive = 0.7;
      keeper.diveDir = ball.y < keeper.y ? -1 : 1;
    }
    if (d < reach && travelled > 46 && state.phase === "play") {
      const roll = state.streams.aim.next();
      if (roll < saveProbability(ball.height)) {
        ball.shot.saved = true;
        ball.vx = -ball.vx * 0.35;
        ball.vy = (ball.y < keeper.y ? -1 : 1) * 240;
        ball.height = 0;
        state.events.push({ type: "save", tick: state.tick, keeper: keeper.id });
        ball.shot = null;
      }
    }
  }
  for (const p of state.players) {
    if (state.phase !== "play") break;
    if (ball.passFrom === p.id) continue;
    const d = dist(ball.x, ball.y, p.x, p.y);
    if (d < PLAYER_R + BALL_R + 4) {
      if (ball.passTarget === p.id || (ball.passFrom !== null && p.team === state.players[ball.passFrom].team)) {
        if (ball.passFrom !== null && p.id !== ball.passFrom) {
          if (state.players[ball.passFrom].team === 0) {
            state.passChain += 1;
          } else {
            state.passChain = 0;
          }
          state.events.push({ type: "passcomplete", tick: state.tick, chain: state.passChain });
        }
        ball.owner = p.id;
        ball.free = false;
        ball.passFrom = null;
        ball.passTarget = null;
        ball.shot = null;
        ball.lastTouchTeam = p.team;
        if (p.team === 0) state.activeId = p.id;
        return;
      }
      const passTravelled = ball.passFrom !== null
        ? dist(ball.x, ball.y, ball.passOx || ball.x, ball.passOy || ball.y)
        : 999;
      if (ball.passFrom !== null && p.team !== state.players[ball.passFrom].team && passTravelled > 36) {
        ball.owner = p.id;
        ball.free = false;
        ball.passFrom = null;
        ball.passTarget = null;
        state.passChain = 0;
        if (p.team === 0) state.activeId = p.id;
        state.events.push({ type: "interception", tick: state.tick, by: p.id });
        return;
      }
      if (!ball.shot) {
        ball.owner = p.id;
        ball.free = false;
        ball.lastTouchTeam = p.team;
        if (p.team === 0) state.activeId = p.id;
        return;
      }
    }
  }
  const speed = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
  if (speed < 24 && state.phase === "play") {
    let best = null;
    let bestD = 1e9;
    for (const p of state.players) {
      const d = dist(ball.x, ball.y, p.x, p.y);
      if (d < bestD) { bestD = d; best = p; }
    }
    if (best && bestD < 90) {
      ball.owner = best.id;
      ball.free = false;
      ball.shot = null;
      ball.lastTouchTeam = best.team;
      if (best.team === 0) state.activeId = best.id;
    }
  }
}

function tryTackle(state, tackler) {
  const ball = state.ball;
  if (ball.owner === null) return;
  const carrier = state.players[ball.owner];
  if (carrier.team === tackler.team) return;
  const d = dist(tackler.x, tackler.y, carrier.x, carrier.y);
  tackler.lunge = 0.3;
  if (d < 52) {
    const roll = state.streams.ai.next();
    if (roll < 0.5) {
      ball.owner = tackler.id;
      ball.free = false;
      ball.lastTouchTeam = tackler.team;
      state.passChain = 0;
      if (tackler.team === 0) state.activeId = tackler.id;
      state.events.push({ type: "tackle", tick: state.tick, by: tackler.id });
    } else {
      tackler.recover = 0.7;
    }
  }
}

export function step(state, input, dt) {
  dt = dt || TICK;
  state.tick += 1;
  state.aim = input.aim || state.aim;
  if (input.formation && FORMATION_NAMES.includes(input.formation)) {
    state.formation = input.formation;
  }
  state.pressing = !!input.press;
  for (const p of state.players) {
    if (p.dive > 0) p.dive = Math.max(0, p.dive - dt);
    if (p.armsUp > 0) p.armsUp -= dt;
    if (p.lunge > 0) p.lunge -= dt;
    if (p.recover > 0) p.recover -= dt;
    p.vx = 0;
    p.vy = 0;
    p.sprinting = false;
    p.pressing = false;
  }
  if (state.fx.flash > 0) state.fx.flash = Math.max(0, state.fx.flash - dt * 1.6);
  for (const c of state.fx.confetti) {
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.vy += 260 * dt;
    c.rot += dt * 4;
  }
  if (state.crowd.timer > 0) {
    state.crowd.timer -= dt;
    if (state.crowd.timer <= 0.000001) {
      state.crowd.timer = 0;
      state.crowd.state = "calm";
    }
  }

  if (state.phase === "ready") {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) state.phase = "play";
    return;
  }
  if (state.phase === "goal") {
    state.phaseTimer -= dt;
    stepBallCelebration(state, dt);
    if (state.phaseTimer <= 0) {
      resetKickoff(state, 1 - state.fx.goalTeam);
    }
    return;
  }
  if (state.phase === "halftime") {
    state.phaseTimer -= dt;
    if (state.phaseTimer <= 0) {
      state.half = 2;
      state.timeLeft = HALF_SECONDS;
      state.dir0 = -state.dir0;
      resetKickoff(state, 1);
    }
    return;
  }
  if (state.phase === "fulltime") return;
  if (state.phase !== "play") return;

  if (!state.golden) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      if (state.half === 1) {
        state.phase = "halftime";
        state.phaseTimer = 2.0;
        state.events.push({ type: "halftime", tick: state.tick });
        return;
      }
      if (state.score[0] === state.score[1]) {
        state.golden = true;
        state.events.push({ type: "goldengoal", tick: state.tick });
        resetKickoff(state, 0);
        return;
      }
      state.phase = "fulltime";
      state.events.push({ type: "fulltime", tick: state.tick });
      return;
    }
  }

  const active = state.players[state.activeId];
  const ball = state.ball;
  const harbourHasBall = ball.owner !== null && state.players[ball.owner].team === 0;

  if (!state.autoHarbour) {
    if (input.switchPlayer) {
      const near = state.players
        .filter((p) => p.team === 0 && p.role !== 0)
        .sort((a, b) => dist(a.x, a.y, ball.x, ball.y) - dist(b.x, b.y, ball.x, ball.y));
      if (near.length) state.activeId = near[0].id;
    }
    const mx = input.moveX || 0;
    const my = input.moveY || 0;
    if (mx !== 0 || my !== 0) {
      const len = Math.sqrt(mx * mx + my * my);
      const speed = playerSpeed(state, active, !!input.sprint);
      active.vx = (mx / len) * speed;
      active.vy = (my / len) * speed;
      active.x += active.vx * dt;
      active.y += active.vy * dt;
      active.facing = mx >= 0 ? 1 : -1;
      active.sprinting = !!input.sprint;
      if (input.sprint) state.stamina[0] -= 4.2 * dt;
    }
    if (harbourHasBall && ball.owner === active.id) {
      if (input.pass) {
        const mates = state.players.filter((p) => p.team === 0 && p.id !== active.id && p.role !== 0);
        let best = mates[0];
        let bestScore = -1e9;
        for (const m of mates) {
          const toAim = -dist(m.x, m.y, state.aim.x, state.aim.y);
          if (toAim > bestScore) { bestScore = toAim; best = m; }
        }
        if (best) doPass(state, active, best);
      }
      if (input.chargeHeld) {
        state.charging = true;
        state.charge = Math.min(1, state.charge + dt * 1.6);
      } else if (state.charging) {
        state.charging = false;
        const goalX = state.dir0 > 0 ? state.pitch.x + state.pitch.w : state.pitch.x;
        const aimY = state.aim.y || state.pitch.y + state.pitch.h / 2;
        doShoot(state, active, Math.max(state.charge, 0.12), goalX, aimY);
        state.charge = 0;
      }
    } else {
      state.charging = false;
      state.charge = 0;
      if (input.pass && !harbourHasBall) tryTackle(state, active);
    }
  }

  const tideTargets = teamTargets(state, 1, "BALANCED", true);
  const harbourTargets = teamTargets(state, 0, state.formation, state.pressing || state.formation === "PRESS");
  for (const p of state.players) {
    if (!state.autoHarbour && p.id === state.activeId) {
      clampPlayer(state, p);
      continue;
    }
    const targets = p.team === 1 ? tideTargets : harbourTargets;
    const t = targets.get(p.id);
    const isCarrier = ball.owner === p.id;
    const aiControlled = p.team === 1 || state.autoHarbour;
    if (isCarrier && aiControlled && p.role === 0) {
      const mates = state.players.filter((m) => m.team === p.team && m.role !== 0);
      mates.sort((a, b) => dist(a.x, a.y, p.x, p.y) - dist(b.x, b.y, p.x, p.y));
      if (mates.length) doPass(state, p, mates[0]);
      clampPlayer(state, p);
      continue;
    }
    if (isCarrier && aiControlled) {
      const decision = decideCarrier(state, p, state.streams);
      if (decision.type === "shoot") {
        doShoot(state, p, decision.charge, decision.aimX, decision.aimY);
      } else if (decision.type === "pass") {
        doPass(state, p, decision.target);
      } else {
        const speed = playerSpeed(state, p, false);
        moveToward(p, decision.x, decision.y, speed, dt);
        p.vx = speed;
      }
      clampPlayer(state, p);
      continue;
    }
    if (t) {
      const speed = playerSpeed(state, p, !!t.press);
      p.pressing = !!t.press;
      p.sprinting = !!t.press;
      const beforeX = p.x;
      const beforeY = p.y;
      moveToward(p, t.x, t.y, speed, dt);
      p.vx = (p.x - beforeX) / dt;
      p.vy = (p.y - beforeY) / dt;
      if (t.press && (p.team === 1 || state.pressing)) {
        state.stamina[p.team] -= 1.2 * dt;
        if (ball.owner !== null && state.players[ball.owner].team !== p.team) {
          if (dist(p.x, p.y, ball.x, ball.y) < 46 && state.streams.ai.next() < 0.006) {
            tryTackle(state, p);
          }
        }
      }
    }
    clampPlayer(state, p);
  }

  if (state.pressing) state.stamina[0] -= 0.8 * dt;
  for (let team = 0; team < 2; team++) {
    const recovering = team === 0 ? !state.pressing && !input.sprint : true;
    if (recovering) state.stamina[team] += 3.0 * dt;
    state.stamina[team] = Math.max(0, Math.min(100, state.stamina[team]));
  }

  separatePlayers(state);

  stepBall(state, dt);
}

function stepBallCelebration(state, dt) {
  const ball = state.ball;
  ball.x += ball.vx * dt * 0.3;
  ball.y += ball.vy * dt * 0.3;
  ball.vx *= 0.9;
  ball.vy *= 0.9;
  ball.x = Math.max(state.pitch.x - 30, Math.min(state.pitch.x + state.pitch.w + 30, ball.x));
  ball.y = Math.max(state.pitch.y + BALL_R, Math.min(state.pitch.y + state.pitch.h - BALL_R, ball.y));
  if (ball.x < state.pitch.x || ball.x > state.pitch.x + state.pitch.w) {
    const cy = state.pitch.y + state.pitch.h / 2;
    ball.y = Math.max(cy - MOUTH_HALF + 8, Math.min(cy + MOUTH_HALF - 8, ball.y));
  }
}

export function clockLabel(state) {
  if (state.phase === "fulltime") return "FT";
  if (state.golden) return "GG";
  const half = state.half === 1 ? "1ST" : "2ND";
  return half + " " + Math.ceil(state.timeLeft);
}

export function hashState(state) {
  const parts = [];
  parts.push(state.tick, state.phase, state.half, state.timeLeft.toFixed(3));
  parts.push(state.score[0], state.score[1], state.golden ? 1 : 0);
  parts.push(state.stamina[0].toFixed(2), state.stamina[1].toFixed(2), state.passChain);
  for (const p of state.players) {
    parts.push(p.x.toFixed(2), p.y.toFixed(2));
  }
  parts.push(state.ball.x.toFixed(2), state.ball.y.toFixed(2), state.ball.owner);
  parts.push(streamStates(state.streams).join(","));
  const s = parts.join("|");
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
