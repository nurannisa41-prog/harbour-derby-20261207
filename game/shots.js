// shots.js — staging scripts for HARBOUR DERBY screenshots.
// A deterministic bot policy plays Harbour through the real sim at a
// fixed seed. Screenshot states are captured when the match honestly
// reaches them; the state hash at each capture is logged. Nothing
// here writes scoreboard values directly.

import { createMatch, step, hashState, clockLabel, TICK } from "./sim.js";
import { dist } from "./ai.js";

export const STAGE_SEED = 20261227;

function goalPoint(state, team) {
  const dir = team === 0 ? state.dir0 : -state.dir0;
  return {
    x: dir > 0 ? state.pitch.x + state.pitch.w : state.pitch.x,
    y: state.pitch.y + state.pitch.h / 2,
  };
}

function moveTo(state, player, tx, ty) {
  const dx = tx - player.x;
  const dy = ty - player.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 8) return { moveX: 0, moveY: 0 };
  return { moveX: dx / d, moveY: dy / d };
}

export function createScript() {
  const script = {
    stage: 0,
    passCooldown: 0,
    chargeTarget: 0,
    wantShoot: false,
    f2Armed: false,
    wp: 0,
    // Corner-play parameters, swept against the seeded arc: the
    // cutback waypoint height, the across-goal shot charge, and
    // the aim offset from goal centre.
    corner: { wy: 345, charge: 0.35, aim: 19 },
    shotAim: { x: 1200, y: 401 },
    log: [],
  };
  return script;
}

function nearestOpponent(state, player) {
  let best = 1e9;
  for (const p of state.players) {
    if (p.team === player.team || p.role === 0) continue;
    best = Math.min(best, dist(player.x, player.y, p.x, p.y));
  }
  return best;
}

function passToMate(state, carrier, preferForward) {
  const mates = state.players.filter(
    (p) => p.team === 0 && p.id !== carrier.id && p.role !== 0
  );
  const goal = goalPoint(state, 0);
  const openness = (m) => {
    let nearest = 1e9;
    for (const p of state.players) {
      if (p.team !== 1 || p.role === 0) continue;
      nearest = Math.min(nearest, dist(m.x, m.y, p.x, p.y));
    }
    return nearest;
  };
  mates.sort((a, b) => {
    const scoreA = openness(a) - (preferForward ? dist(a.x, a.y, goal.x, goal.y) * 0.25 : 0);
    const scoreB = openness(b) - (preferForward ? dist(b.x, b.y, goal.x, goal.y) * 0.25 : 0);
    return scoreB - scoreA;
  });
  return mates[0];
}

export function scriptInput(state, script) {
  const input = {
    moveX: 0, moveY: 0,
    aim: { x: 900, y: 400 },
    pass: false, chargeHeld: false, sprint: false,
    press: false, switchPlayer: false, formation: null,
  };
  const ball = state.ball;
  const active = state.players[state.activeId];
  const carrier = ball.owner !== null ? state.players[ball.owner] : null;
  const harbourBall = carrier && carrier.team === 0;
  const goal = goalPoint(state, 0);
  if (script.passCooldown > 0) script.passCooldown -= 1;

  if (script.stage === 0 && state.score[0] >= 1) script.stage = 1;
  if (script.stage === 1 && state.half === 2) script.stage = 2;
  if (script.stage === 2 && state.score[1] >= 1 && state.score[0] === 1) script.stage = 3;
  if (script.stage === 3 && state.score[0] === 2 && state.score[1] === 1 && state.phase === "play") script.stage = 4;
  if (script.stage === 3 && state.score[0] >= 2 && state.score[1] >= 2) script.stage = 5;
  if (script.stage === 4 && state.score[1] === 2) script.stage = 5;
  if (script.stage === 5 && state.golden) script.stage = 6;
  if (state.golden && script.stage >= 3) script.stage = 6;

  const defend = (passive) => {
    if (passive) {
      const home = { x: state.pitch.x + state.pitch.w / 2, y: state.pitch.y + 90 };
      Object.assign(input, moveTo(state, active, home.x, home.y));
      input.aim = { x: ball.x, y: ball.y };
      return;
    }
    Object.assign(input, moveTo(state, active, ball.x, ball.y));
    input.sprint = dist(active.x, active.y, ball.x, ball.y) > 140;
    if (dist(active.x, active.y, ball.x, ball.y) < 54) input.pass = true;
    input.aim = { x: ball.x, y: ball.y };
  };

  const attack = (shootRange, charge) => {
    if (!harbourBall) {
      defend(false);
      return;
    }
    const dGoal = dist(carrier.x, carrier.y, goal.x, goal.y);
    const pressure = nearestOpponent(state, carrier);
    const keeper = state.players[5];
    input.aim = { x: goal.x, y: goal.y + (keeper.y < goal.y ? 56 : -56) };
    if (script.wantShoot) {
      input.chargeHeld = state.charge < script.chargeTarget;
      if (!input.chargeHeld) script.wantShoot = false;
      return;
    }
    if (dGoal < shootRange) {
      script.wantShoot = true;
      script.chargeTarget = charge;
      input.chargeHeld = true;
      return;
    }
    if (pressure < 84 && script.passCooldown <= 0) {
      const mate = passToMate(state, carrier, true);
      input.aim = { x: mate.x, y: mate.y };
      input.pass = true;
      script.passCooldown = 50;
      return;
    }
    Object.assign(input, moveTo(state, carrier, goal.x, goal.y + Math.sin(state.tick * 0.02) * 70));
    input.sprint = dGoal > 420;
  };

  const possess = (staminaTarget, passiveDefense) => {
    if (!harbourBall) {
      defend(passiveDefense);
      return;
    }
    if (passiveDefense) {
      let nearest = null;
      let nearestD = 1e9;
      for (const p of state.players) {
        if (p.team !== 1 || p.role === 0) continue;
        const d = dist(carrier.x, carrier.y, p.x, p.y);
        if (d < nearestD) { nearestD = d; nearest = p; }
      }
      input.aim = { x: nearest.x, y: nearest.y };
      Object.assign(input, moveTo(state, carrier, nearest.x, nearest.y));
      if (staminaTarget !== null && state.stamina[0] > staminaTarget) {
        input.sprint = true;
      }
      return;
    }
    const mate = passToMate(state, carrier, false);
    input.aim = { x: mate.x, y: mate.y };
    if (script.passCooldown <= 0) {
      input.pass = true;
      script.passCooldown = 95;
    }
    const mid = {
      x: state.pitch.x + state.pitch.w * (state.dir0 > 0 ? 0.42 : 0.58),
      y: state.pitch.y + state.pitch.h / 2,
    };
    const orbit = {
      x: mid.x + Math.cos(state.tick * 0.045) * 140,
      y: mid.y + Math.sin(state.tick * 0.045) * 100,
    };
    Object.assign(input, moveTo(state, carrier, orbit.x, orbit.y));
    if (staminaTarget !== null && state.stamina[0] > staminaTarget) {
      input.sprint = true;
    }
  };

  if (script.stage === 0) {
    input.formation = "BALANCED";
    // Opening choreography: circulate in the left-centre third so the
    // Tide block shifts left, then switch the pass to HAR #9, who
    // sprints the right-centre channel with a cutback across the
    // last defender. The cover frame is captured mid-breakaway.
    const TRIGGER = 600;
    if (state.tick > 1250) {
      attack(330, 0.3);
    } else if (!harbourBall) {
      defend(false);
    } else if (state.tick < TRIGGER) {
      const mate = passToMate(state, carrier, false);
      input.aim = { x: mate.x, y: mate.y };
      const pressure = nearestOpponent(state, carrier);
      if (script.passCooldown <= 0 && (pressure < 135 || state.tick % 50 === 0)) {
        input.pass = true;
        script.passCooldown = 55;
      }
      const orbit = {
        x: 400 + Math.cos(state.tick * 0.045) * 85,
        y: 401 + Math.sin(state.tick * 0.045) * 80,
      };
      Object.assign(input, moveTo(state, carrier, orbit.x, orbit.y));
      input.sprint = pressure < 160;
    } else if (carrier.id !== 4) {
      const nine = state.players[4];
      input.aim = { x: nine.x + 90, y: nine.y - 10 };
      // Launch the switch from deep left so the pressers trail the
      // ball flight and #9 receives sprinting into open channel.
      if (script.passCooldown <= 0 && (carrier.x < 385 || state.tick > 950)) {
        input.pass = true;
        script.passCooldown = 50;
      }
      Object.assign(input, moveTo(state, carrier, 340, 400));
      input.sprint = true;
    } else {
      const keeper = state.players[5];
      const dGoal = dist(carrier.x, carrier.y, goal.x, goal.y);
      const pressure = nearestOpponent(state, carrier);
      // Corner choreography: #9 drives the right channel to the
      // byline, cuts back across the keeper's tracking line, and
      // shoots across goal. The keeper, drawn toward the byline
      // ball, can only palm the shot behind at full stretch —
      // Harbour earns the corner the cover frame is captured on.
      // After the corner delivery #9 is in the box and finishes.
      const cp = script.corner;
      const waypoints = [[1120, 485], [1055, cp.wy]];
      if (script.wantShoot) {
        input.aim = script.shotAim;
        input.chargeHeld = state.charge < script.chargeTarget;
        // Keep sprinting the cutback while charging: the keeper's
        // tracking lags the lateral ball movement, so at release
        // he is off the shot line and can only palm it behind.
        if (state.stats.corners[0] === 0) {
          Object.assign(input, moveTo(state, carrier, waypoints[1][0], waypoints[1][1]));
          input.sprint = true;
        }
        if (!input.chargeHeld) {
          script.wantShoot = false;
          script.wp = 0;
        }
      } else if (state.stats.corners[0] >= 1 && dGoal < 170) {
        script.shotAim = { x: goal.x, y: goal.y + (keeper.y < goal.y ? 56 : -56) };
        script.wantShoot = true;
        script.chargeTarget = 0.3;
        input.aim = script.shotAim;
        input.chargeHeld = true;
      } else if (pressure < 30 && script.passCooldown <= 0 && state.stats.corners[0] === 0) {
        const mate = passToMate(state, carrier, true);
        input.aim = { x: mate.x, y: mate.y };
        input.pass = true;
        script.passCooldown = 50;
      } else {
        let [tx, ty] = waypoints[Math.min(script.wp, waypoints.length - 1)];
        if (dist(carrier.x, carrier.y, tx, ty) < 48 && script.wp < waypoints.length - 1) {
          script.wp += 1;
          [tx, ty] = waypoints[script.wp];
        }
        if (script.wp >= 1 && dist(carrier.x, carrier.y, tx, ty) < 150
          && state.stats.corners[0] === 0) {
          script.shotAim = { x: goal.x, y: goal.y + cp.aim };
          script.wantShoot = true;
          script.chargeTarget = cp.charge;
          input.aim = script.shotAim;
          input.chargeHeld = true;
          Object.assign(input, moveTo(state, carrier, tx, ty));
          input.sprint = true;
        } else {
          Object.assign(input, moveTo(state, carrier, tx, ty));
          input.sprint = true;
        }
      }
    }
  } else if (script.stage === 1) {
    input.formation = "BALANCED";
    possess(80, false);
  } else if (script.stage === 2) {
    input.formation = "BALANCED";
    possess(46, true);
  } else if (script.stage === 3) {
    input.formation = "PRESS";
    input.press = state.stamina[0] > 40;
    const dir = state.dir0;
    const spot = { x: goal.x - dir * 430, y: goal.y + 46 };
    const atSpot = harbourBall && dist(carrier.x, carrier.y, spot.x, spot.y) < 72;
    if (harbourBall && !script.wantShoot) {
      if (state.passChain >= 4 && atSpot && state.timeLeft <= 24.35) {
        script.wantShoot = true;
        script.chargeTarget = 0.85;
      } else if (state.timeLeft <= 22.8) {
        script.wantShoot = true;
        script.chargeTarget = 0.85;
      }
    }
    if (script.wantShoot && harbourBall) {
      const keeper = state.players[5];
      input.aim = { x: goal.x, y: goal.y + (keeper.y < goal.y ? 56 : -56) };
      input.chargeHeld = state.charge < script.chargeTarget;
      if (!input.chargeHeld) script.wantShoot = false;
    } else if (harbourBall && state.passChain >= 4) {
      input.sprint = state.stamina[0] > 40;
      input.aim = { x: goal.x, y: goal.y };
      Object.assign(input, moveTo(state, carrier, spot.x, spot.y));
    } else if (harbourBall) {
      input.sprint = state.stamina[0] > 40;
      const mate = passToMate(state, carrier, false);
      input.aim = { x: mate.x, y: mate.y };
      const pressure = nearestOpponent(state, carrier);
      if (script.passCooldown <= 0 && pressure < 200) {
        input.pass = true;
        script.passCooldown = 16;
      }
      Object.assign(input, moveTo(state, carrier, spot.x, spot.y + Math.sin(state.tick * 0.03) * 60));
    } else {
      defend(false);
    }
  } else if (script.stage === 4) {
    input.formation = "BALANCED";
    // Surrender in our own box: the carrier holds still until a
    // Tide presser closes on the ball side, then passes to a
    // mate beyond that presser so the lane crosses him and the
    // interception gives the Tide a point-blank chance. Harbour
    // parks its active player far from the scramble.
    if (!harbourBall) {
      const park = { x: state.pitch.x + state.pitch.w / 2, y: state.pitch.y + 32 };
      Object.assign(input, moveTo(state, active, park.x, park.y));
      input.aim = { x: ball.x, y: ball.y };
    } else {
      const ownGoalX = state.dir0 > 0 ? state.pitch.x : state.pitch.x + state.pitch.w;
      const front = { x: ownGoalX + (state.dir0 > 0 ? 120 : -120), y: goal.y };
      input.aim = { x: goal.x, y: goal.y };
      if (dist(carrier.x, carrier.y, front.x, front.y) > 30) {
        Object.assign(input, moveTo(state, carrier, front.x, front.y));
        input.sprint = true;
      } else {
        let presser = null;
        let presserD = 1e9;
        for (const p of state.players) {
          if (p.team !== 1 || p.role === 0) continue;
          const d = dist(p.x, p.y, carrier.x, carrier.y);
          if (d < presserD) { presserD = d; presser = p; }
        }
        const ballSide = presser && (presser.x - carrier.x) * state.dir0 > 0;
        if (ballSide && presserD < 55 && script.passCooldown <= 0) {
          const beyond = { x: carrier.x + state.dir0 * 170, y: carrier.y };
          const mates = state.players.filter(
            (p) => p.team === 0 && p.id !== carrier.id && p.role !== 0
          );
          mates.sort((a, b) => dist(a.x, a.y, beyond.x, beyond.y) - dist(b.x, b.y, beyond.x, beyond.y));
          input.aim = { x: mates[0].x, y: mates[0].y };
          input.pass = true;
          script.passCooldown = 30;
        }
      }
    }
  } else if (script.stage === 5) {
    input.formation = "BALANCED";
    possess(40, false);
  } else {
    input.formation = "PRESS";
    input.press = true;
    // Golden goal: Harbour sets up a long-range POWER strike so the
    // staged arc displays both finish routes. The carrier works to a
    // shooting spot well outside the placed-finish range, charges
    // while backpedalling to hold that range against the press, and
    // releases at the corner away from the keeper. A save or miss
    // simply restarts the set-up; the press wins the ball back.
    const GG_SPOT = 445;
    const GG_CHARGE = 1.0;
    const GG_AIM = 52;
    if (!harbourBall) {
      script.wantShoot = false;
      defend(false);
    } else {
      const keeper = state.players[5];
      const dGoal = dist(carrier.x, carrier.y, goal.x, goal.y);
      const pressure = nearestOpponent(state, carrier);
      const spot = { x: goal.x - state.dir0 * GG_SPOT, y: goal.y + 64 };
      input.aim = { x: goal.x, y: goal.y + (keeper.y < goal.y ? GG_AIM : -GG_AIM) };
      if (script.wantShoot) {
        input.chargeHeld = state.charge < GG_CHARGE;
        if (!input.chargeHeld) script.wantShoot = false;
        Object.assign(input, moveTo(state, carrier, spot.x - state.dir0 * 90, spot.y));
      } else if (dGoal > 405 && dGoal < 490 && dist(carrier.x, carrier.y, spot.x, spot.y) < 60) {
        script.wantShoot = true;
        script.chargeTarget = GG_CHARGE;
        input.chargeHeld = true;
      } else if (pressure < 84 && script.passCooldown <= 0 && dGoal >= 490) {
        const mate = passToMate(state, carrier, true);
        input.aim = { x: mate.x, y: mate.y };
        input.pass = true;
        script.passCooldown = 50;
      } else {
        Object.assign(input, moveTo(state, carrier, spot.x, spot.y));
        input.sprint = dGoal > 520;
      }
    }
  }
  return input;
}

function captureInfo(state) {
  return {
    tick: state.tick,
    hash: hashState(state),
    score: state.score[0] + "–" + state.score[1],
    clock: clockLabel(state),
    stamina: Math.round(state.stamina[0]),
    passChain: state.passChain,
    formation: state.formation,
    phase: state.phase,
    route: state.lastRoute,
    weather: state.weather.kind,
    setpiece: state.setpiece ? state.setpiece.kind : null,
    corners: [...state.stats.corners],
    saves: [...state.stats.saves],
  };
}

export function runStaging(seed, stopAt) {
  const state = createMatch(seed);
  const script = createScript();
  const captures = {};
  const maxTicks = 60 * 60 * 6;
  let goalTick21 = -1;
  for (let i = 0; i < maxTicks; i++) {
    const input = scriptInput(state, script);
    step(state, input, TICK);
    if (!captures.cover) {
      // Cover is the corner set piece: Harbour's taker on the arc,
      // the box loaded with countable discs, the keeper set, rain
      // over the harbour pitch, 0-0 in the opening window, and no
      // disc under the title card.
      const sp = state.setpiece;
      let sameMin = Infinity;
      let bannerOverlap = 0;
      for (let i = 0; i < state.players.length; i++) {
        for (let j = i + 1; j < state.players.length; j++) {
          const a = state.players[i];
          const b = state.players[j];
          if (a.team === b.team) sameMin = Math.min(sameMin, dist(a.x, a.y, b.x, b.y));
        }
      }
      for (const p of state.players) {
        const r = (p.role === 0 ? 31 : 27) + 5;
        const nx = Math.max(390, Math.min(890, p.x));
        const ny = Math.max(86, Math.min(152, p.y));
        if (dist(p.x, p.y, nx, ny) < r) bannerOverlap += 1;
      }
      const taker = sp ? state.players[sp.takerId] : null;
      const nine = state.players[4];
      const ok = state.phase === "setpiece"
        && sp && sp.kind === "corner" && sp.team === 0
        && state.half === 1
        && state.score[0] === 0 && state.score[1] === 0
        && state.timeLeft >= 44
        && sp.timer <= 0.62 && sp.timer >= 0.2
        && taker && dist(taker.x, taker.y, sp.x, sp.y) < 70
        && dist(nine.x, nine.y, 1200 - 120, 401 - 52) < 60
        && sameMin >= 74
        && bannerOverlap === 0;
      if (ok) {
        captures.cover = captureInfo(state);
        if (stopAt === "cover") return { state, captures };
      }
    }
    if (captures.cover && !captures.shape) {
      const ok = state.half === 2
        && state.score[0] === 1 && state.score[1] === 1
        && Math.ceil(state.timeLeft) === 24
        && state.passChain >= 4
        && state.stamina[0] >= 38 && state.stamina[0] <= 58
        && state.formation === "PRESS"
        && state.phase === "play"
        && state.charging
        && state.pressing
        && state.ball.trail.length >= 6
        && state.charge >= 0.58 && state.charge <= 0.82;
      if (ok) {
        captures.shape = captureInfo(state);
        if (stopAt === "shape") return { state, captures };
      }
    }
    if (goalTick21 < 0 && state.score[0] === 2 && state.score[1] === 1) {
      goalTick21 = state.tick;
    }
    if (captures.shape && !captures.goal && goalTick21 > 0) {
      if (state.tick >= goalTick21 + 10 && state.phase === "goal") {
        captures.goal = captureInfo(state);
        if (stopAt === "goal") return { state, captures };
      }
    }
    if (captures.goal && !captures.fulltime) {
      if (state.phase === "fulltime" && state.score[0] === 3 && state.score[1] === 2 && state.golden) {
        captures.fulltime = captureInfo(state);
        if (stopAt === "fulltime") return { state, captures };
        break;
      }
    }
    if (state.phase === "fulltime") break;
  }
  return { state, captures };
}
