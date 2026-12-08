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
    corner: { wy: 330, charge: 0.35, aim: 58 },
    // Stage-3 charge-play parameters, swept against the arc.
    // The charge trigger sits at 2ND 24.7 so the 0.58-0.82
    // charge band crosses inside the 2ND 24 capture second.
    s3: { spot: 330, charge: 0.75, aim: 44, trig: 24.5, fall: 24.35, buildAt: 36, laneMin: 30, pressAt: 39 },
    shotAim: { x: 1248, y: 382 },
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
  // The sim routes input to the active player; after a tackle or
  // interception regain the script must switch control to the
  // carrier or its passes and charges never fire.
  if (harbourBall && state.activeId !== carrier.id) input.switchPlayer = true;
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

  // Surrender in our own box: the carrier holds still in front
  // of goal until a Tide presser closes on the ball side, then
  // passes to a mate beyond that presser so the lane crosses him
  // and the interception gives the Tide a point-blank chance.
  const surrenderInBox = (st, sc, inp, car, gl) => {
    const ownGoalX = st.dir0 > 0 ? st.pitch.x : st.pitch.x + st.pitch.w;
    const front = { x: ownGoalX + (st.dir0 > 0 ? 120 : -120), y: gl.y };
    inp.aim = { x: gl.x, y: gl.y };
    if (dist(car.x, car.y, front.x, front.y) > 30) {
      Object.assign(inp, moveTo(st, car, front.x, front.y));
      inp.sprint = true;
      return;
    }
    let presser = null;
    let presserD = 1e9;
    for (const p of st.players) {
      if (p.team !== 1 || p.role === 0) continue;
      const d = dist(p.x, p.y, car.x, car.y);
      if (d < presserD) { presserD = d; presser = p; }
    }
    const ballSide = presser && (presser.x - car.x) * st.dir0 > 0;
    if (ballSide && presserD < 55 && sc.passCooldown <= 0) {
      const beyond = { x: car.x + st.dir0 * 170, y: car.y };
      const mates = st.players.filter(
        (p) => p.team === 0 && p.id !== car.id && p.role !== 0
      );
      mates.sort((a, b) => dist(a.x, a.y, beyond.x, beyond.y) - dist(b.x, b.y, beyond.x, beyond.y));
      inp.aim = { x: mates[0].x, y: mates[0].y };
      inp.pass = true;
      sc.passCooldown = 30;
    }
  };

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
    const TRIGGER = 420;
    if (state.tick > 1250) {
      attack(330, 0.3);
    } else if (!harbourBall) {
      defend(false);
    } else if (state.tick < TRIGGER) {
      const mate = passToMate(state, carrier, false);
      input.aim = { x: mate.x, y: mate.y };
      const pressure = nearestOpponent(state, carrier);
      // Release well before the presser reaches tackle range and
      // keep the orbit tight and deep, so the Tide press never
      // steals the circulation before the switch.
      if (script.passCooldown <= 0 && (pressure < 200 || state.tick % 30 === 0)) {
        input.pass = true;
        script.passCooldown = 16;
      }
      const orbit = {
        x: 370 + Math.cos(state.tick * 0.045) * 55,
        y: 382 + Math.sin(state.tick * 0.045) * 50,
      };
      Object.assign(input, moveTo(state, carrier, orbit.x, orbit.y));
      input.sprint = pressure < 210;
    } else if (carrier.id !== 4) {
      const nine = state.players[4];
      input.aim = { x: nine.x + 90, y: nine.y - 10 };
      // Launch the switch from deep left so the pressers trail the
      // ball flight and #9 receives sprinting into open channel.
      if (script.passCooldown <= 0 && (carrier.x < 385 || state.tick > 950)) {
        input.pass = true;
        script.passCooldown = 50;
      }
      Object.assign(input, moveTo(state, carrier, 340, 382));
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
      const waypoints = [[1175, 470], [1100, cp.wy]];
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
    // Equaliser surrender: burn stamina sprinting in our own
    // third, then give the ball away across a closing presser in
    // front of our box so the Tide finish point-blank. Rain skid
    // makes passive possession too safe to concede from, so the
    // giveaway is explicit (same mechanism as stage 4).
    if (!harbourBall) {
      const park = { x: state.pitch.x + state.pitch.w / 2, y: state.pitch.y + 32 };
      Object.assign(input, moveTo(state, active, park.x, park.y));
      input.aim = { x: ball.x, y: ball.y };
    } else if (state.timeLeft > 46) {
      // Hold possession at midfield until the equaliser window:
      // quick passes away from pressure (rain skid punishes slow
      // circulation near our box), stamina burned to the F2 band.
      // The surrender at 2ND 46 leaves stage 3 its runway to
      // the 2ND 24 charge frame.
      const mate = passToMate(state, carrier, false);
      input.aim = { x: mate.x, y: mate.y };
      const pressure = nearestOpponent(state, carrier);
      if (script.passCooldown <= 0 && (pressure < 165 || state.tick % 45 === 0)) {
        input.pass = true;
        script.passCooldown = 42;
      }
      const mid = {
        x: state.pitch.x + state.pitch.w * (state.dir0 > 0 ? 0.44 : 0.56),
        y: goal.y,
      };
      const lap = {
        x: mid.x + Math.cos(state.tick * 0.05) * 110,
        y: mid.y + Math.sin(state.tick * 0.05) * 95,
      };
      Object.assign(input, moveTo(state, carrier, lap.x, lap.y));
      input.sprint = state.stamina[0] > 48;
    } else if (state.stamina[0] > 48) {
      const mate = passToMate(state, carrier, false);
      input.aim = { x: mate.x, y: mate.y };
      if (script.passCooldown <= 0) {
        input.pass = true;
        script.passCooldown = 60;
      }
      const ownGoalX = state.dir0 > 0 ? state.pitch.x : state.pitch.x + state.pitch.w;
      const lap = {
        x: ownGoalX + state.dir0 * 300 + Math.cos(state.tick * 0.05) * 120,
        y: goal.y + Math.sin(state.tick * 0.05) * 110,
      };
      Object.assign(input, moveTo(state, carrier, lap.x, lap.y));
      input.sprint = true;
    } else {
      surrenderInBox(state, script, input, carrier, goal);
    }
  } else if (script.stage === 3) {
    input.formation = "PRESS";
    // Timed charge play. The R3 arc reaches 1-1 early (the
    // Tide equaliser can arrive in the first half), so stage 3
    // runs three beats against the clock: safe circulation
    // while the clock is high, a brisk chain build from
    // 2ND 32, then the charge at the spot so the PASS chain,
    // the stamina band and the charge band all land together
    // inside the 2ND 24 frame. Building the chain early only
    // loses it again to the press before the frame arrives.
    const buildingChain = state.timeLeft <= script.s3.buildAt;
    input.press = buildingChain
      ? state.stamina[0] > script.s3.pressAt
      : state.stamina[0] > 50;
    const dir = state.dir0;
    // Shot spot inside the placed-finish range so the 2-1 goal
    // reads PLACED FINISH (the POWER route is saved for the
    // golden-goal winner, keeping both routes on the ledger).
    const spot = { x: goal.x - dir * script.s3.spot, y: goal.y + 46 };
    const atSpot = harbourBall && dist(carrier.x, carrier.y, spot.x, spot.y) < 72;
    if (harbourBall && !script.wantShoot) {
      if (state.passChain >= 4 && atSpot && state.timeLeft <= script.s3.trig) {
        script.wantShoot = true;
        script.chargeTarget = script.s3.charge;
      } else if (state.timeLeft <= script.s3.fall) {
        script.wantShoot = true;
        script.chargeTarget = script.s3.charge;
      }
    }
    if (script.wantShoot && harbourBall) {
      const keeper = state.players[5];
      input.aim = { x: goal.x, y: goal.y + (keeper.y < goal.y ? script.s3.aim : -script.s3.aim) };
      input.chargeHeld = state.charge < script.chargeTarget;
      if (!input.chargeHeld) script.wantShoot = false;
    } else if (harbourBall) {
      // One-touch possession on clear lanes: the pass goes to
      // the mate whose lane no Tide player can step into, and
      // the carrier repositions toward the shot spot between
      // touches. Dribbling into the presser is what resets the
      // chain, so the ball moves early and often.
      const laneClear = (mate) => {
        let best = 1e9;
        for (const p of state.players) {
          if (p.team !== 1 || p.role === 0) continue;
          const vx = mate.x - carrier.x;
          const vy = mate.y - carrier.y;
          const len2 = vx * vx + vy * vy || 1;
          let t = ((p.x - carrier.x) * vx + (p.y - carrier.y) * vy) / len2;
          t = Math.max(0, Math.min(1, t));
          best = Math.min(best, dist(p.x, p.y, carrier.x + vx * t, carrier.y + vy * t));
        }
        return best;
      };
      const mates = state.players.filter(
        (p) => p.team === 0 && p.id !== carrier.id && p.role !== 0
      );
      mates.sort((a, b) => laneClear(b) - laneClear(a));
      const mate = mates[0];
      input.aim = { x: mate.x, y: mate.y };
      const pressure = nearestOpponent(state, carrier);
      if (!buildingChain) {
        // Safe circulation beat: keep the ball on clear lanes
        // in midfield, sprint only to escape a close presser,
        // and let stamina settle above the charge band. The
        // chain built here would only be pressed away again.
        input.sprint = pressure < 120 && state.stamina[0] > 48;
        if (script.passCooldown <= 0
          && (pressure < 130 || state.tick % 50 === 0)) {
          input.pass = true;
          script.passCooldown = 30;
        }
        const hold = {
          x: state.pitch.x + state.pitch.w * (state.dir0 > 0 ? 0.46 : 0.54),
          y: goal.y,
        };
        const orbit = {
          x: hold.x + Math.cos(state.tick * 0.04) * 90,
          y: hold.y + Math.sin(state.tick * 0.04) * 80,
        };
        Object.assign(input, moveTo(state, carrier, orbit.x, orbit.y));
      } else {
        // Chain-build beat: brisk one-touch passes on the
        // clearest lane while the carrier works to the spot,
        // so the chain reaches four with the carrier settled
        // and the charge trigger armed for 2ND 24. A pass is
        // only released into a genuinely clear lane: forcing
        // the ball across a presser is what kept resetting
        // the chain to zero in the build window. With every
        // lane blocked the carrier dribbles wide of the
        // presser toward the spot instead of donating the
        // interception.
        const bestLane = laneClear(mate);
        const laneOpen = bestLane >= script.s3.laneMin;
        const settled = state.passChain >= 4
          && dist(carrier.x, carrier.y, spot.x, spot.y) < 90;
        input.sprint = state.stamina[0] > 42
          && (pressure < 110 || dist(carrier.x, carrier.y, spot.x, spot.y) > 260);
        if (script.passCooldown <= 0 && laneOpen
          && (pressure < (settled ? 95 : 140)
            || (!settled && state.passChain < 4 && state.tick % 20 === 0))) {
          input.pass = true;
          script.passCooldown = 12;
        }
        const dSpot = dist(carrier.x, carrier.y, spot.x, spot.y);
        if (dSpot < 90) {
          Object.assign(input, moveTo(state, carrier,
            spot.x + Math.cos(state.tick * 0.04) * 24,
            spot.y + Math.sin(state.tick * 0.04) * 24));
        } else if (!laneOpen && pressure < 120) {
          let presser = null;
          let presserD = 1e9;
          for (const p of state.players) {
            if (p.team !== 1 || p.role === 0) continue;
            const d = dist(p.x, p.y, carrier.x, carrier.y);
            if (d < presserD) { presserD = d; presser = p; }
          }
          const wideY = presser && presser.y < carrier.y
            ? Math.min(state.pitch.y + state.pitch.h - 70, spot.y + 150)
            : Math.max(state.pitch.y + 70, spot.y - 150);
          Object.assign(input, moveTo(state, carrier, spot.x, wideY));
          input.sprint = state.stamina[0] > 45;
        } else {
          Object.assign(input, moveTo(state, carrier, spot.x, spot.y));
        }
      }
    } else {
      defend(false);
    }
  } else if (script.stage === 4) {
    input.formation = "BALANCED";
    // Surrender in our own box (see surrenderInBox): the
    // interception gives the Tide a point-blank chance at 2-2.
    if (!harbourBall) {
      const park = { x: state.pitch.x + state.pitch.w / 2, y: state.pitch.y + 32 };
      Object.assign(input, moveTo(state, active, park.x, park.y));
      input.aim = { x: ball.x, y: ball.y };
    } else {
      surrenderInBox(state, script, input, carrier, goal);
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
    staminaFer: Math.round(state.stamina[1]),
    passChain: state.passChain,
    formation: state.formation,
    phase: state.phase,
    route: state.lastRoute,
    weather: state.weather.kind,
    setpiece: state.setpiece ? state.setpiece.kind : null,
    corners: [...state.stats.corners],
    saves: [...state.stats.saves],
    powerShots: [...state.stats.powerShots],
    aiWindupCharge: state.aiWindup ? +state.aiWindup.charge.toFixed(3) : 0,
    aiWindupCarrier: state.aiWindup ? state.aiWindup.carrierId : -1,
    ballHeight: +(state.ball.height || 0).toFixed(3),
    ballTrail: state.ball.trail.length,
  };
}

export function runStaging(seed, stopAt, params) {
  const state = createMatch(seed);
  const script = createScript();
  if (params) {
    if (params.corner) script.corner = params.corner;
    if (params.s3) script.s3 = params.s3;
  }
  const captures = {};
  const maxTicks = 60 * 60 * 6;
  let goalTick21 = -1;
  let deliveryTick = -1;
  let deliveryTaker = -1;
  for (let i = 0; i < maxTicks; i++) {
    const input = scriptInput(state, script);
    const prevPhase = state.phase;
    step(state, input, TICK);
    if (!captures.cover) {
      // Cover is the corner delivery in flight: the taker has
      // struck the ball off the arc, it hangs over the loaded
      // box with its trail behind it, and the keeper and his
      // defender converge under it — live action, 0-0 in the
      // opening window, 10 countable discs, no disc under the
      // title card. (The paused set-piece setup read as a
      // static card at judge scale; the flight is the cover.)
      const b = state.ball;
      if (deliveryTick < 0 && prevPhase === "setpiece" && state.phase === "play"
        && b.passFrom !== null && b.passTarget === 4) {
        deliveryTick = state.tick;
        deliveryTaker = b.passFrom;
      }
      if (deliveryTick > 0) {
        let sameMin = Infinity;
        let crossMin = Infinity;
        let bannerOverlap = 0;
        for (let i = 0; i < state.players.length; i++) {
          for (let j = i + 1; j < state.players.length; j++) {
            const a = state.players[i];
            const c = state.players[j];
            const d = dist(a.x, a.y, c.x, c.y);
            if (a.team === c.team) sameMin = Math.min(sameMin, d);
            else crossMin = Math.min(crossMin, d);
          }
        }
        for (const p of state.players) {
          const r = (p.role === 0 ? 31 : 27) + 5;
          const nx = Math.max(246, Math.min(1034, p.x));
          const ny = Math.max(86, Math.min(184, p.y));
          if (dist(p.x, p.y, nx, ny) < r) bannerOverlap += 1;
        }
        const travelled = dist(b.x, b.y, b.passOx, b.passOy);
        const lineClear = Math.min(
          b.x - state.pitch.x, state.pitch.x + state.pitch.w - b.x,
          b.y - state.pitch.y, state.pitch.y + state.pitch.h - b.y
        );
        // R3 cover dominance: the capture sits deeper into
        // the flight (travelled, trail and line clearance all
        // step up from R2) while the larger discs still hold
        // their separation, so the mid-flight ball is the
        // dominant body and every disc stays countable.
        const ok = state.phase === "play"
          && b.owner === null && b.passFrom === deliveryTaker
          && b.height >= 0.45
          && state.half === 1
          && state.score[0] === 0 && state.score[1] === 0
          && state.timeLeft >= 42
          && travelled >= 100
          && lineClear >= 38
          && sameMin >= 60
          && crossMin >= 70
          && b.trail.length >= 11
          && bannerOverlap === 0;
        if (ok) {
          captures.cover = captureInfo(state);
          if (stopAt === "cover") return { state, captures };
        }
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
    // R3 frame-family captures: recorded whenever the arc
    // honestly reaches them (the dedicated staging runs
    // below guarantee the family even when the main arc
    // does not visit a restart).
    if (!captures.aipower) {
      const windup = state.aiWindup;
      const carrier = windup && windup.carrierId >= 0
        ? state.players[windup.carrierId]
        : null;
      if (carrier && carrier.team === 1 && windup.charge >= 0.55 && windup.charge <= 0.85
        && state.phase === "play" && state.ball.owner === carrier.id) {
        captures.aipower = captureInfo(state);
        if (stopAt === "aipower") return { state, captures };
      }
    }
    if (!captures.goalkick) {
      if (state.phase === "setpiece" && state.setpiece?.kind === "goalkick"
        && state.setpiece.timer <= 0.45) {
        captures.goalkick = captureInfo(state);
        if (stopAt === "goalkick") return { state, captures };
      }
    }
    if (!captures.throwin) {
      if (state.phase === "setpiece" && state.setpiece?.kind === "throw"
        && state.setpiece.timer <= 0.45) {
        captures.throwin = captureInfo(state);
        if (stopAt === "throwin") return { state, captures };
      }
    }
    if (!captures.charge) {
      if (state.golden && state.phase === "play" && state.charging
        && state.charge >= 0.58 && state.charge <= 0.82
        && state.ball.owner !== null
        && state.players[state.ball.owner].team === 0) {
        captures.charge = captureInfo(state);
        if (stopAt === "charge") return { state, captures };
      }
    }
    if (state.phase === "fulltime") break;
  }
  return { state, captures };
}

// ------------------------------------------------------------------
// R3 dedicated set-piece staging. Each run drives the real sim
// with scripted inputs only (no state writes): a wide miss
// earns the goal kick, a wide shot over the touchline earns
// the throw-in, and an AI-vs-AI soak reaches the AI POWER
// windup. Captures land when the restart picture has settled
// (players on their restart spots, delivery still to come),
// so the frames stage the set piece itself, not the transit.

function neutralStagingInput() {
  return {
    moveX: 0, moveY: 0,
    aim: { x: 900, y: 400 },
    pass: false, chargeHeld: false, sprint: false,
    press: false, switchPlayer: false, formation: null,
  };
}

function advanceToPlay(state) {
  let guard = 0;
  while (state.phase !== "play" && guard < 600) {
    step(state, neutralStagingInput(), TICK);
    guard += 1;
  }
}

export function stageGoalKickSetPiece(seed, stopAt) {
  const state = createMatch(seed);
  advanceToPlay(state);
  const captures = {};
  const cy = state.pitch.y + state.pitch.h / 2;
  const spot = { x: state.pitch.x + state.pitch.w - 330, y: cy + 80 };
  let charging = false;
  let shotFired = false;
  let shotTick = -10000;
  for (let i = 0; i < 60 * 30; i++) {
    const input = neutralStagingInput();
    const ball = state.ball;
    const carrier = ball.owner !== null ? state.players[ball.owner] : null;
    if (carrier && carrier.team === 0 && state.activeId !== carrier.id) {
      input.switchPlayer = true;
    }
    // A saved or tackled attempt restarts once Harbour has
    // the ball back: the staging retries until the wide
    // miss honestly earns the goal kick.
    if (shotFired && carrier && carrier.team === 0 && state.tick > shotTick + 90) {
      shotFired = false;
      charging = false;
    }
    if (carrier && carrier.team === 0 && !shotFired) {
      // Aim well wide of the far post so the miss gives the
      // defending keeper his goal kick. The low charge and
      // the wide line keep the ball outside the keeper's
      // reach at the goal line, so no save roll can turn
      // the miss into a parry the keeper recollected.
      input.aim = { x: state.pitch.x + state.pitch.w, y: cy + 190 };
      if (dist(carrier.x, carrier.y, spot.x, spot.y) > 40 && !charging) {
        Object.assign(input, moveTo(state, carrier, spot.x, spot.y));
        input.sprint = true;
      } else {
        charging = true;
        input.chargeHeld = state.charge < 0.5;
        if (!input.chargeHeld) {
          shotFired = true;
          shotTick = state.tick;
        }
      }
    } else if (!carrier || carrier.team !== 0) {
      charging = false;
      const active = state.players[state.activeId];
      Object.assign(input, moveTo(state, active, ball.x, ball.y));
      input.sprint = dist(active.x, active.y, ball.x, ball.y) > 140;
      if (dist(active.x, active.y, ball.x, ball.y) < 54) input.pass = true;
      input.aim = { x: ball.x, y: ball.y };
    }
    step(state, input, TICK);
    if (!captures.goalkick && state.phase === "setpiece"
      && state.setpiece?.kind === "goalkick" && state.setpiece.timer <= 0.45) {
      captures.goalkick = captureInfo(state);
      if (stopAt === "goalkick") return { state, captures };
    }
    if (captures.goalkick && !captures.goalkickDelivery) {
      if (state.phase === "play" && state.ball.owner !== null
        && state.players[state.ball.owner].role === 0) {
        captures.goalkickDelivery = captureInfo(state);
        break;
      }
    }
    if (state.phase === "fulltime") break;
  }
  return { state, captures };
}

export function stageThrowInSetPiece(seed, stopAt) {
  const state = createMatch(seed);
  advanceToPlay(state);
  const captures = {};
  const spot = { x: state.pitch.x + state.pitch.w - 220, y: state.pitch.y + 70 };
  let charging = false;
  let shotFired = false;
  for (let i = 0; i < 60 * 30; i++) {
    const input = neutralStagingInput();
    const ball = state.ball;
    const carrier = ball.owner !== null ? state.players[ball.owner] : null;
    if (carrier && carrier.team === 0 && state.activeId !== carrier.id) {
      input.switchPlayer = true;
    }
    if (carrier && carrier.team === 0 && !shotFired) {
      // Drive to the touchline channel and shoot across the
      // line: the free ball leaves over the side line before
      // the goal line, which restarts as the throw-in.
      input.aim = { x: state.pitch.x + state.pitch.w, y: state.pitch.y - 60 };
      if (dist(carrier.x, carrier.y, spot.x, spot.y) > 40 && !charging) {
        Object.assign(input, moveTo(state, carrier, spot.x, spot.y));
        input.sprint = true;
      } else {
        charging = true;
        input.chargeHeld = state.charge < 0.3;
        if (!input.chargeHeld) shotFired = true;
      }
    } else if (!carrier || carrier.team !== 0) {
      const active = state.players[state.activeId];
      Object.assign(input, moveTo(state, active, ball.x, ball.y));
      input.aim = { x: ball.x, y: ball.y };
    }
    step(state, input, TICK);
    if (!captures.throwin && state.phase === "setpiece"
      && state.setpiece?.kind === "throw" && state.setpiece.timer <= 0.45) {
      captures.throwin = captureInfo(state);
      if (stopAt === "throwin") return { state, captures };
    }
    if (captures.throwin && !captures.throwinDelivery) {
      if (state.phase === "play" && state.ball.owner !== null
        && state.players[state.ball.owner].team === 1) {
        captures.throwinDelivery = captureInfo(state);
        break;
      }
    }
    if (state.phase === "fulltime") break;
  }
  return { state, captures };
}

export function stageAiPowerWindup(seed) {
  // Sweep forward deterministically from the given seed until
  // a Tide carrier is caught mid-windup: the first hit is the
  // staged frame, so the same seed always stages the same
  // picture.
  for (let offset = 0; offset < 40; offset++) {
    const state = createMatch(seed + offset);
    state.autoHarbour = true;
    const captures = {};
    for (let i = 0; i < 60 * 60 * 4; i++) {
      step(state, neutralStagingInput(), TICK);
      const windup = state.aiWindup;
      if (windup.carrierId >= 0) {
        const carrier = state.players[windup.carrierId];
        if (carrier.team === 1 && windup.charge >= 0.55 && windup.charge <= 0.85
          && state.phase === "play" && state.ball.owner === carrier.id) {
          captures.aipower = captureInfo(state);
          captures.aipower.seed = seed + offset;
          return { state, captures };
        }
      }
      if (state.phase === "fulltime") break;
    }
  }
  const state = createMatch(seed);
  return { state, captures: {} };
}
