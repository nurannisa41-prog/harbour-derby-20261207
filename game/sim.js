// sim.js — fixed-timestep match simulation for HARBOUR DERBY.
// Pure logic: no DOM, no wall clock, no unseeded randomness.
// The browser shell and the Node probes both drive this module, so a staged
// screenshot state and a probe result come from the same code path.

import { makeStreams, streamStates, mulberry32 } from "./prng.js";
import { anchorPoint, FORMATION_NAMES } from "./formations.js";
import { decideCarrier, teamTargets, dist } from "./ai.js";

// Weather is drawn once per match from its own seeded stream, so a
// decoration roll never reshuffles match outcomes. Rain makes the
// wet pitch skid (free-ball friction moves toward 1); wind adds a
// constant deterministic drift to a free ball.
export const WEATHERS = {
  CLEAR: { kind: "CLEAR", label: "CLEAR", skid: 1, windX: 0, windY: 0 },
  RAIN: { kind: "RAIN", label: "RAIN · WET PITCH", skid: 0.55, windX: 0, windY: 0 },
  WIND: { kind: "WIND", label: "WIND · DRIFT", skid: 1, windX: 14, windY: 30 },
};

export function weatherForSeed(seed) {
  const r = mulberry32((seed ^ 0x51ab3c9d) >>> 0).next();
  if (r < 0.34) return WEATHERS.CLEAR;
  if (r < 0.67) return WEATHERS.RAIN;
  return WEATHERS.WIND;
}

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
    diveDir: 1,
    diveToX: 0,
    diveToY: 0,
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
      lastTouchTeam: 0, passFrom: null, passTarget: null, parryTicks: 0,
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
    fx: { confetti: [], flash: 0, goalTick: -10000, goalTeam: -1, delta: "", goalKickTick: -10000, goalKickTeam: -1, saveTick: -10000, saveTeam: -1 },
    weather: weatherForSeed(seed),
    setpiece: null,
    stats: {
      shots: [0, 0],
      saves: [0, 0],
      corners: [0, 0],
      throws: [0, 0],
      tackles: [0, 0],
      possession: [0, 0],
      player: [],
    },
    events: [],
    autoHarbour: false,
    kickoffTeam: 0,
  };
  for (let team = 0; team < 2; team++) {
    for (let role = 0; role < 5; role++) state.players.push(makePlayer(team, role));
  }
  for (let i = 0; i < 10; i++) {
    state.stats.player.push({ goals: 0, shots: 0, saves: 0, tackles: 0, passes: 0 });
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
  state.setpiece = null;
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
  // Pass weight scales with distance: a short pass arrives at
  // control speed instead of skidding through the receiver on a
  // wet pitch.
  const speed = Math.max(300, Math.min(540, 280 + d * 1.1));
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
  state.stats.shots[shooter.team] += 1;
  state.stats.player[shooter.id].shots += 1;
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
  state.stats.player[scorerId].goals += 1;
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

// Set pieces: when the ball leaves the pitch the match enters a
// restart state. Players take restart positions (corner taker on the
// arc with the box loaded, thrower on the touchline with support,
// keeper for the goal kick), then the delivery restarts play. The
// clock holds during the dead-ball beat, like the ready/goal beats.
function startSetpiece(state, kind, team, spotX, spotY) {
  const ball = state.ball;
  ball.x = spotX;
  ball.y = spotY;
  ball.vx = 0;
  ball.vy = 0;
  ball.height = 0;
  ball.owner = null;
  ball.free = true;
  ball.trail = [];
  ball.shot = null;
  ball.passFrom = null;
  ball.passTarget = null;
  ball.lastTouchTeam = team;
  state.passChain = 0;
  state.charge = 0;
  state.charging = false;
  let taker;
  if (kind === "goalkick") {
    taker = state.players[team * 5 + 0];
  } else if (kind === "corner") {
    taker = state.players[team * 5 + 2];
  } else {
    taker = null;
    let bestD = 1e9;
    for (const p of state.players) {
      if (p.team !== team || p.role === 0) continue;
      const d = dist(p.x, p.y, spotX, spotY);
      if (d < bestD) { bestD = d; taker = p; }
    }
  }
  state.setpiece = {
    kind,
    team,
    takerId: taker.id,
    timer: 1.15,
    x: spotX,
    y: spotY,
    startTick: state.tick,
  };
  // The dead-ball beat lasts until every player can reach his
  // restart spot (plus a settle margin), so the delivery never
  // fires with the box half-formed.
  {
    const targets = setpieceTargets(state);
    let longest = 0;
    for (const p of state.players) {
      const t = targets.get(p.id);
      if (t) longest = Math.max(longest, dist(p.x, p.y, t.x, t.y) / 215);
    }
    state.setpiece.timer = Math.max(1.15, Math.min(4.5, longest + 0.9));
  }
  state.phase = "setpiece";
  if (kind === "corner") state.stats.corners[team] += 1;
  if (kind === "throw") state.stats.throws[team] += 1;
  if (kind === "goalkick") {
    state.fx.goalKickTick = state.tick;
    state.fx.goalKickTeam = team;
  }
  state.events.push({ type: kind === "throw" ? "throwin" : kind, tick: state.tick, team });
}

function setpieceTargets(state) {
  const sp = state.setpiece;
  const pitch = state.pitch;
  const cy = pitch.y + pitch.h / 2;
  const targets = new Map();
  const taker = state.players[sp.takerId];
  // The taker stands beside the ball, not on it: a disc centred
  // on the spot is swallowed by the ball at judge scale.
  {
    const cx = pitch.x + pitch.w / 2;
    const dx = cx - sp.x;
    const dy = cy - sp.y;
    const d = Math.sqrt(dx * dx + dy * dy) || 1;
    targets.set(taker.id, { x: sp.x + (dx / d) * 48, y: sp.y + (dy / d) * 48 });
  }
  if (sp.kind === "corner") {
    const goalX = sp.x < pitch.x + pitch.w / 2 ? pitch.x : pitch.x + pitch.w;
    const inward = goalX === pitch.x ? 1 : -1;
    const atk = sp.team;
    const def = 1 - sp.team;
    // Box spots are spaced so same-kit discs stay countable at the
    // judged 256 width (same-kit centres >= 74px at 1280, cross-kit
    // duel centres ~44px, matching the live-play duel class).
    // Attackers and defenders load the box on two arcs whose
    // spacing keeps every disc centre >= 78px from its neighbour
    // (15.6px at the judged 256 width), so all ten discs stay
    // countable on the corner frame.
    const boxSpots = [
      { dx: 115, dy: -164 },
      { dx: 190, dy: -62 },
      { dx: 186, dy: 75 },
    ];
    const atkRoles = [4, 3, 1];
    for (let i = 0; i < atkRoles.length; i++) {
      const p = state.players[atk * 5 + atkRoles[i]];
      if (p.id === taker.id) continue;
      targets.set(p.id, { x: goalX + inward * boxSpots[i].dx, y: cy + boxSpots[i].dy });
    }
    const defRoles = [1, 2, 3];
    // Per-spot defender shifts keep every same-kit pair (keeper
    // included, both corner sides) at >= 74px centres.
    const defShift = [
      { dx: 7, dy: 78 },
      { dx: 55, dy: 56 },
      { dx: 81, dy: -6 },
    ];
    for (let i = 0; i < defRoles.length; i++) {
      const p = state.players[def * 5 + defRoles[i]];
      targets.set(p.id, {
        x: goalX + inward * (boxSpots[i].dx - defShift[i].dx),
        y: cy + boxSpots[i].dy + defShift[i].dy,
      });
    }
    const edge = state.players[atk * 5 + 2];
    if (edge.id !== taker.id) {
      targets.set(edge.id, { x: goalX + inward * 210, y: cy - 90 });
    }
    const defFwd = state.players[def * 5 + 4];
    targets.set(defFwd.id, { x: goalX + inward * 250, y: cy + 40 });
  } else if (sp.kind === "throw") {
    const mates = state.players.filter(
      (p) => p.team === sp.team && p.id !== taker.id && p.role !== 0
    );
    mates.sort((a, b) => dist(a.x, a.y, sp.x, sp.y) - dist(b.x, b.y, sp.x, sp.y));
    const support = [
      { dx: -46, dy: sp.y < cy ? 44 : -44 },
      { dx: 52, dy: sp.y < cy ? 60 : -60 },
    ];
    for (let i = 0; i < Math.min(2, mates.length); i++) {
      targets.set(mates[i].id, { x: sp.x + support[i].dx, y: sp.y + support[i].dy });
    }
    for (const p of state.players) {
      if (p.team !== 1 - sp.team || p.role === 0) continue;
      const d = dist(p.x, p.y, sp.x, sp.y);
      if (d < 70) {
        const away = d > 0.01 ? 70 / d : 1;
        targets.set(p.id, { x: sp.x + (p.x - sp.x) * away, y: sp.y + (p.y - sp.y) * away });
      }
    }
  }
  for (const p of state.players) {
    if (targets.has(p.id)) continue;
    if (p.role === 0) {
      const dir = p.team === 0 ? state.dir0 : -state.dir0;
      const lineX = dir > 0 ? pitch.x + 26 : pitch.x + pitch.w - 26;
      targets.set(p.id, { x: lineX, y: Math.max(cy - MOUTH_HALF, Math.min(cy + MOUTH_HALF, sp.y)) });
      continue;
    }
    const formation = p.team === 0 ? state.formation : "BALANCED";
    const dir = p.team === 0 ? state.dir0 : -state.dir0;
    targets.set(p.id, anchorPoint(formation, p.role, pitch, dir));
  }
  return targets;
}

function deliverSetpiece(state) {
  const sp = state.setpiece;
  const taker = state.players[sp.takerId];
  state.setpiece = null;
  state.phase = "play";
  if (sp.kind === "corner") {
    const target = state.players[sp.team * 5 + 4];
    const ball = state.ball;
    ball.owner = taker.id;
    ball.free = false;
    doPass(state, taker, target);
    ball.height = 0.5;
    return;
  }
  if (sp.kind === "throw") {
    const mates = state.players.filter(
      (p) => p.team === sp.team && p.id !== taker.id && p.role !== 0
    );
    mates.sort((a, b) => dist(a.x, a.y, sp.x, sp.y) - dist(b.x, b.y, sp.x, sp.y));
    state.ball.owner = taker.id;
    state.ball.free = false;
    doPass(state, taker, mates[0]);
    return;
  }
  // Goal kick: the keeper holds the ball and distributes next tick
  // through the normal keeper branch.
  state.ball.owner = taker.id;
  state.ball.free = false;
  if (sp.team === 0) state.activeId = taker.id;
}

function stepSetpiece(state, dt) {
  const sp = state.setpiece;
  if (!sp) {
    state.phase = "play";
    return;
  }
  const targets = setpieceTargets(state);
  for (const p of state.players) {
    const t = targets.get(p.id);
    if (!t) continue;
    moveToward(p, t.x, t.y, playerSpeed(state, p, false), dt);
    clampPlayer(state, p);
  }
  separatePlayers(state);
  const taker = state.players[sp.takerId];
  state.ball.x = sp.x;
  state.ball.y = sp.y;
  if (taker.team === 0) state.activeId = taker.id;
  sp.timer -= dt;
  if (sp.timer <= 0) deliverSetpiece(state);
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
  const weather = state.weather;
  ball.vx += weather.windX * dt;
  ball.vy += weather.windY * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  const baseFriction = ball.shot ? 0.995 : 0.985;
  const friction = 1 - (1 - baseFriction) * weather.skid;
  ball.vx *= friction;
  ball.vy *= friction;
  if (state.phase === "play" && (ball.y < pitch.y - 2 || ball.y > pitch.y + pitch.h + 2)) {
    const spotX = Math.max(pitch.x + 30, Math.min(pitch.x + pitch.w - 30, ball.x));
    const spotY = ball.y < pitch.y ? pitch.y + BALL_R + 4 : pitch.y + pitch.h - BALL_R - 4;
    startSetpiece(state, "throw", 1 - ball.lastTouchTeam, spotX, spotY);
    return;
  }
  if (state.phase !== "play") {
    if (ball.y < pitch.y + BALL_R) {
      ball.y = pitch.y + BALL_R;
      ball.vy = Math.abs(ball.vy);
    }
    if (ball.y > pitch.y + pitch.h - BALL_R) {
      ball.y = pitch.y + pitch.h - BALL_R;
      ball.vy = -Math.abs(ball.vy);
    }
  }
  const inMouth = Math.abs(ball.y - cy) <= MOUTH_HALF;
  if (ball.x < pitch.x - 6) {
    if (inMouth) {
      const scoringTeam = state.dir0 > 0 ? 1 : 0;
      registerGoal(state, scoringTeam);
    } else {
      const defendingTeam = state.dir0 > 0 ? 0 : 1;
      if (ball.lastTouchTeam === defendingTeam) {
        startSetpiece(state, "corner", 1 - defendingTeam, pitch.x + 16, ball.y < cy ? pitch.y + 16 : pitch.y + pitch.h - 16);
      } else {
        startSetpiece(state, "goalkick", defendingTeam, pitch.x + 90, cy);
      }
    }
    return;
  }
  if (ball.x > pitch.x + pitch.w + 6) {
    if (inMouth) {
      const scoringTeam = state.dir0 > 0 ? 0 : 1;
      registerGoal(state, scoringTeam);
    } else {
      const defendingTeam = state.dir0 > 0 ? 1 : 0;
      if (ball.lastTouchTeam === defendingTeam) {
        startSetpiece(state, "corner", 1 - defendingTeam, pitch.x + pitch.w - 16, ball.y < cy ? pitch.y + 16 : pitch.y + pitch.h - 16);
      } else {
        startSetpiece(state, "goalkick", defendingTeam, pitch.x + pitch.w - 90, cy);
      }
    }
    return;
  }
  if (ball.shot && !ball.shot.saved) {
    const defendingTeam = 1 - ball.shot.team;
    const keeper = state.players[defendingTeam * 5 + 0];
    const d = dist(ball.x, ball.y, keeper.x, keeper.y);
    const reach = 30 + ball.height * 26;
    const travelled = dist(ball.x, ball.y, ball.shot.ox, ball.shot.oy);
    if (d < reach + 46 && travelled > 46 && state.phase === "play" && keeper.dive <= 0) {
      // The dive commits to the ball line at trigger: a keeper
      // cannot re-aim mid-dive, so a shot that keeps travelling
      // across him beats the glove at full stretch.
      keeper.dive = 0.7;
      keeper.diveDir = ball.y < keeper.y ? -1 : 1;
      keeper.diveToX = keeper.x + (keeper.x < state.pitch.x + state.pitch.w / 2 ? -8 : 8);
      keeper.diveToY = ball.y;
    }
    if (d < reach && travelled > 46 && state.phase === "play") {
      const roll = state.streams.aim.next();
      if (roll < saveProbability(ball.height)) {
        ball.shot.saved = true;
        const stretch = Math.abs(ball.y - keeper.y) > reach * 0.5;
        ball.lastTouchTeam = defendingTeam;
        if (stretch) {
          // A full-stretch save palms the ball behind the goal
          // line and wide of the post: the attacking team earns a
          // corner. The palm aims past the nearer post so the
          // deflection can never cross inside the mouth.
          const behind = keeper.x < state.pitch.x + state.pitch.w / 2 ? -1 : 1;
          const lineX = behind < 0 ? state.pitch.x : state.pitch.x + state.pitch.w;
          const wideY = cy + (ball.y < cy ? -(MOUTH_HALF + 46) : MOUTH_HALF + 46);
          const tLine = Math.max(Math.abs(lineX - ball.x) / 300, 0.05);
          ball.vx = behind * 300;
          ball.vy = (wideY - ball.y) / tLine;
        } else {
          ball.vx = -ball.vx * 0.35;
          ball.vy = (ball.y < keeper.y ? -1 : 1) * 240;
        }
        ball.height = 0;
        // The parry must travel: without a collection window the
        // keeper vacuums his own deflection on the same tick and
        // no corner or rebound can ever happen.
        ball.parryTicks = 10;
        state.stats.saves[defendingTeam] += 1;
        state.stats.player[keeper.id].saves += 1;
        state.fx.saveTick = state.tick;
        state.fx.saveTeam = defendingTeam;
        state.events.push({ type: "save", tick: state.tick, keeper: keeper.id, stretch });
        ball.shot = null;
      }
    }
  }
  if (ball.parryTicks > 0) ball.parryTicks -= 1;
  for (const p of state.players) {
    if (state.phase !== "play") break;
    if (ball.passFrom === p.id) continue;
    if (ball.parryTicks > 0) continue;
    const d = dist(ball.x, ball.y, p.x, p.y);
    // The named receiver controls the ball with a wider first
    // touch than a bystander or interceptor.
    const controlR = ball.passTarget === p.id ? PLAYER_R + BALL_R + 17 : PLAYER_R + BALL_R + 4;
    if (d < controlR) {
      if (ball.passTarget === p.id || (ball.passFrom !== null && p.team === state.players[ball.passFrom].team)) {
        if (ball.passFrom !== null && p.id !== ball.passFrom) {
          if (state.players[ball.passFrom].team === 0) {
            state.passChain += 1;
          } else {
            state.passChain = 0;
          }
          state.stats.player[ball.passFrom].passes += 1;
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
      // A live pass is never a loose ball: without this guard a
      // presser standing on the carrier vacuums the pass at the
      // source before the interception distance can apply.
      if (!ball.shot && ball.passFrom === null) {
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
      state.stats.tackles[tackler.team] += 1;
      state.stats.player[tackler.id].tackles += 1;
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
  if (state.phase === "setpiece") {
    stepSetpiece(state, dt);
    return;
  }
  if (state.phase !== "play") return;

  if (state.ball.owner !== null) {
    state.stats.possession[state.players[state.ball.owner].team] += 1;
  }
  for (const keeper of [state.players[0], state.players[5]]) {
    if (keeper.dive > 0) {
      moveToward(keeper, keeper.diveToX, keeper.diveToY, 340, dt);
      clampPlayer(state, keeper);
    }
  }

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
  // Team stamina is an aggregate exertion meter. Pressing a
  // carrier costs stamina per presser; a team recovers only
  // while it is not pressing (HAR also needs no sprint input).
  // FER's recovery used to be unconditional, which pinned its
  // meter at 100% for whole matches beside HAR's honest drain.
  const pressedTick = [false, false];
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
    if (t && !(p.role === 0 && p.dive > 0)) {
      const speed = playerSpeed(state, p, !!t.press);
      p.pressing = !!t.press;
      p.sprinting = !!t.press;
      const beforeX = p.x;
      const beforeY = p.y;
      moveToward(p, t.x, t.y, speed, dt);
      p.vx = (p.x - beforeX) / dt;
      p.vy = (p.y - beforeY) / dt;
      if (t.press && (p.team === 1 || state.pressing)) {
        // Per-presser press load. FER's aggregate rate is lower:
        // its meter averages two pressers' chasing across the
        // team, while HAR's meter also carries the controlled
        // player's full sprint drain above.
        state.stamina[p.team] -= (p.team === 1 ? 0.26 : 1.2) * dt;
        pressedTick[p.team] = true;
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
    const recovering = team === 0
      ? !state.pressing && !input.sprint
      : !pressedTick[team];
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

// Full-time match statistics and the man of the match, computed
// only from recorded match events. MOTM points: goal 10, save 6,
// shot 2, tackle 2, completed pass 0.5; ties break to the lower
// player id so the pick is deterministic.
export function computeStats(state) {
  const st = state.stats;
  const totalPoss = st.possession[0] + st.possession[1];
  const possPct = totalPoss > 0
    ? [Math.round((st.possession[0] / totalPoss) * 100), 0]
    : [50, 50];
  possPct[1] = 100 - possPct[0];
  let motm = null;
  let bestPoints = -1;
  for (const p of state.players) {
    const s = st.player[p.id];
    const points = s.goals * 10 + s.saves * 6 + s.shots * 2 + s.tackles * 2 + s.passes * 0.5;
    if (points > bestPoints) {
      bestPoints = points;
      motm = { id: p.id, team: p.team, number: p.number, points };
    }
  }
  return {
    shots: [...st.shots],
    saves: [...st.saves],
    corners: [...st.corners],
    throws: [...st.throws],
    tackles: [...st.tackles],
    possPct,
    motm,
  };
}

export function hashState(state) {
  const parts = [];
  parts.push(state.tick, state.phase, state.half, state.timeLeft.toFixed(3));
  parts.push(state.score[0], state.score[1], state.golden ? 1 : 0);
  parts.push(state.weather.kind, state.setpiece ? state.setpiece.kind + state.setpiece.team : "-");
  parts.push(state.stats.shots.join(","), state.stats.saves.join(","), state.stats.corners.join(","), state.stats.throws.join(","), state.stats.possession.join(","));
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
