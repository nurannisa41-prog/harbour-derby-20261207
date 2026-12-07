// render.js — canvas rendering for HARBOUR DERBY.
// Draws the floodlit harbour pitch, both teams, the HUD counters and
// the goal feedback bundle from simulation state. The render never
// feeds back into the sim; every numeral on screen comes from state.

import { MOUTH_HALF, PLAYER_R, BALL_R, clockLabel } from "./sim.js";

export const COLORS = {
  surround: "#0D1B2E",
  surroundDark: "#081222",
  pitchA: "#1E5C2A",
  pitchB: "#184E22",
  line: "#FFFFFF",
  harbour: "#E8A33D",
  harbourStripe: "#FFF6E0",
  tide: "#2AB5A0",
  tideBand: "#0B3C49",
  keeper: "#FFC94D",
  outline: "#0F1B2D",
  pill: "#0B1E26",
  text: "#FFF6E0",
  accent: "#FFC94D",
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawSurround(ctx, state) {
  ctx.fillStyle = COLORS.surround;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = COLORS.surroundDark;
  ctx.fillRect(0, 0, 1280, 132);
  drawTower(ctx);
  drawStringLights(ctx);
  drawCrowd(ctx, state);
}

function drawTower(ctx) {
  const x = 1152;
  const glow = ctx.createRadialGradient(x + 20, 52, 6, x + 20, 52, 150);
  glow.addColorStop(0, "rgba(255,201,77,0.85)");
  glow.addColorStop(1, "rgba(255,201,77,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x - 130, -80, 300, 300);
  ctx.strokeStyle = "#5B7A99";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(x, 150);
  ctx.lineTo(x + 12, 58);
  ctx.moveTo(x + 40, 150);
  ctx.lineTo(x + 28, 58);
  ctx.moveTo(x + 4, 108);
  ctx.lineTo(x + 36, 108);
  ctx.stroke();
  ctx.fillStyle = "#FFF3C4";
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.arc(x + 2 + i * 12, 48, 6, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = "#FFE9A8";
  ctx.fillRect(x - 6, 34, 52, 10);
}

function drawStringLights(ctx) {
  ctx.strokeStyle = "rgba(255,246,224,0.5)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(330, 22);
  ctx.quadraticCurveTo(640, 58, 950, 22);
  ctx.stroke();
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = 330 + t * 620;
    const y = 22 + Math.sin(t * Math.PI) * 24;
    ctx.fillStyle = i % 2 ? "#FFC94D" : "#FFF6E0";
    ctx.beginPath();
    ctx.arc(x, y + 5, 4, 0, 6.29);
    ctx.fill();
  }
  ctx.fillStyle = COLORS.surroundDark;
  ctx.beginPath();
  ctx.moveTo(20, 132);
  ctx.lineTo(70, 108);
  ctx.lineTo(120, 132);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(64, 78, 5, 34);
}

function drawCrowd(ctx, state) {
  const surge = state.crowd.state === "surge";
  const dim = state.crowd.state === "dim";
  const lift = surge ? -7 : 0;
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 46; i++) {
      const x = 250 + i * 17 + (row % 2) * 8;
      const y = 92 + row * 13 + lift * (row === 0 ? 1 : 0.4);
      const left = x < 640;
      ctx.fillStyle = dim ? "#3A4A5A" : left ? COLORS.harbour : COLORS.tide;
      if (surge && i % 3 === 0) ctx.fillStyle = COLORS.text;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, 6.29);
      ctx.fill();
    }
  }
  if (surge) {
    ctx.fillStyle = COLORS.harbour;
    roundRect(ctx, 490, 116, 300, 28, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.outline;
    ctx.font = "800 19px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("HARBOUR ROARS", 640, 131);
  }
}

function drawPitch(ctx, state) {
  const p = state.pitch;
  const bands = 10;
  for (let i = 0; i < bands; i++) {
    ctx.fillStyle = i % 2 ? COLORS.pitchB : COLORS.pitchA;
    ctx.fillRect(p.x + (p.w / bands) * i, p.y, p.w / bands + 1, p.h);
  }
  for (const lx of [p.x + 200, p.x + p.w / 2, p.x + p.w - 200]) {
    const g = ctx.createRadialGradient(lx, p.y + p.h / 2, 20, lx, p.y + p.h / 2, 300);
    g.addColorStop(0, "rgba(255,240,190,0.10)");
    g.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = g;
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 4;
  ctx.strokeRect(p.x, p.y, p.w, p.h);
  ctx.beginPath();
  ctx.moveTo(p.x + p.w / 2, p.y);
  ctx.lineTo(p.x + p.w / 2, p.y + p.h);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x + p.w / 2, p.y + p.h / 2, 78, 0, 6.29);
  ctx.stroke();
  ctx.fillStyle = COLORS.line;
  ctx.beginPath();
  ctx.arc(p.x + p.w / 2, p.y + p.h / 2, 6, 0, 6.29);
  ctx.fill();
  for (const side of [0, 1]) {
    const gx = side === 0 ? p.x : p.x + p.w;
    const inward = side === 0 ? 1 : -1;
    ctx.strokeRect(
      side === 0 ? gx : gx - 150,
      p.y + p.h / 2 - 140,
      150,
      280
    );
    ctx.strokeRect(
      side === 0 ? gx : gx - 64,
      p.y + p.h / 2 - 74,
      64,
      148
    );
    ctx.beginPath();
    ctx.arc(gx + inward * 104, p.y + p.h / 2, 5, 0, 6.29);
    ctx.fill();
    drawGoal(ctx, state, side);
  }
}

function drawGoal(ctx, state, side) {
  const p = state.pitch;
  const cy = p.y + p.h / 2;
  const gx = side === 0 ? p.x : p.x + p.w;
  const depth = side === 0 ? -34 : 34;
  ctx.fillStyle = "rgba(255,255,255,0.16)";
  ctx.fillRect(Math.min(gx, gx + depth), cy - MOUTH_HALF, 34, MOUTH_HALF * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(gx + (depth / 4) * i, cy - MOUTH_HALF);
    ctx.lineTo(gx + (depth / 4) * i, cy + MOUTH_HALF);
    ctx.stroke();
  }
  ctx.strokeStyle = COLORS.line;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(gx, cy - MOUTH_HALF);
  ctx.lineTo(gx + depth, cy - MOUTH_HALF);
  ctx.lineTo(gx + depth, cy + MOUTH_HALF);
  ctx.lineTo(gx, cy + MOUTH_HALF);
  ctx.stroke();
  if (state.fx.flash > 0.05 && state.fx.goalTeam >= 0) {
    const scoringSide = state.fx.goalTeam === 0
      ? (state.dir0 > 0 ? 1 : 0)
      : (state.dir0 > 0 ? 0 : 1);
    if (scoringSide === side) {
      ctx.strokeStyle = "rgba(255,201,77," + (0.35 + state.fx.flash * 0.6) + ")";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.arc(gx, cy, 86 + (1 - state.fx.flash) * 40, 0, 6.29);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255," + (0.25 + state.fx.flash * 0.55) + ")";
      ctx.lineWidth = 3;
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.arc(gx + depth * 0.55, cy, 14 + i * 11 + (1 - state.fx.flash) * 18, 0, 6.29);
        ctx.stroke();
      }
    }
  }
}

function drawPlayer(ctx, state, p) {
  const isKeeper = p.role === 0;
  const body = isKeeper ? COLORS.keeper : p.team === 0 ? COLORS.harbour : COLORS.tide;
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_R + 5, PLAYER_R * 0.9, 6, 0, 0, 6.29);
  ctx.fill();
  if (p.sprinting) {
    ctx.strokeStyle = "rgba(255,255,255,0.55)";
    ctx.lineWidth = 3;
    for (const off of [-7, 0, 7]) {
      ctx.beginPath();
      ctx.moveTo(p.x - p.facing * (PLAYER_R + 5), p.y + off);
      ctx.lineTo(p.x - p.facing * (PLAYER_R + 19), p.y + off);
      ctx.stroke();
    }
  }
  if (p.pressing && p.team === 1) {
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y - PLAYER_R - 14);
    ctx.lineTo(p.x, p.y - PLAYER_R - 6);
    ctx.lineTo(p.x + 8, p.y - PLAYER_R - 14);
    ctx.stroke();
  }
  if (state.ball.owner === p.id || p.id === state.activeId) {
    if (p.id === state.activeId && p.team === 0) {
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, PLAYER_R + 8, 0, 6.29);
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - PLAYER_R - 20);
      ctx.lineTo(p.x + 8, p.y - PLAYER_R - 20);
      ctx.lineTo(p.x, p.y - PLAYER_R - 9);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.dive > 0) {
    const goalSide = p.x < 640 ? -1 : 1;
    ctx.rotate(Math.atan2(goalSide * 0.9, -(p.diveDir || 1) * 0.75));
  }
  ctx.fillStyle = body;
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, PLAYER_R - 2, 0, 6.29);
  ctx.clip();
  if (!isKeeper && p.team === 0) {
    ctx.fillStyle = COLORS.harbourStripe;
    ctx.fillRect(-PLAYER_R, -5, PLAYER_R * 2, 10);
  }
  if (!isKeeper && p.team === 1) {
    ctx.fillStyle = COLORS.tideBand;
    ctx.fillRect(-PLAYER_R, -6, PLAYER_R * 2, 12);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-PLAYER_R, 10, PLAYER_R * 2, 5);
  }
  if (isKeeper) {
    ctx.fillStyle = p.team === 0 ? COLORS.harbour : COLORS.tide;
    ctx.fillRect(-PLAYER_R, 8, PLAYER_R * 2, 9);
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, -3, 4, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.moveTo(p.facing * (PLAYER_R - 2), -4);
  ctx.lineTo(p.facing * (PLAYER_R + 4), 0);
  ctx.lineTo(p.facing * (PLAYER_R - 2), 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#F2C49B";
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.facing * 5, -PLAYER_R + 7, 7.5, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.arc(p.facing * 5 - 2.5, -PLAYER_R + 7, 1.4, 0, 6.29);
  ctx.arc(p.facing * 5 + 2.5, -PLAYER_R + 7, 1.4, 0, 6.29);
  ctx.fill();
  if (p.armsUp > 0) {
    ctx.strokeStyle = COLORS.outline;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-PLAYER_R + 2, -4);
    ctx.lineTo(-PLAYER_R - 8, -18);
    ctx.moveTo(PLAYER_R - 2, -4);
    ctx.lineTo(PLAYER_R + 8, -18);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = COLORS.outline;
  ctx.font = "800 13px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(p.number), p.x, p.y + 5);
  if (state.stamina[p.team] < 25 && !isKeeper) {
    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.moveTo(p.x + PLAYER_R - 2, p.y - PLAYER_R - 6);
    ctx.lineTo(p.x + PLAYER_R + 8, p.y - PLAYER_R - 6);
    ctx.lineTo(p.x + PLAYER_R + 3, p.y - PLAYER_R + 3);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  if (ball.trail.length > 1) {
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      ctx.fillStyle = "rgba(255,255,255," + (0.08 + (i / ball.trail.length) * 0.3) + ")";
      ctx.beginPath();
      ctx.arc(t.x, t.y, 5 + i * 0.3, 0, 6.29);
      ctx.fill();
    }
  }
  const h = ball.height || 0;
  const r = BALL_R * 1.3 * (1 + h * 0.75);
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + r + 6 + h * 22, r * 0.95, 5, 0, 0, 6.29);
  ctx.fill();
  if (ball.shot && h > 0.15) {
    ctx.fillStyle = "rgba(255,246,224,0.85)";
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      ctx.arc(ball.x - ball.vx * 0.03 * i, ball.y - ball.vy * 0.03 * i - h * 10 * i, 3.2, 0, 6.29);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.arc(ball.x, ball.y, r * 0.32, 0, 6.29);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ball.x - r * 0.55, ball.y - r * 0.4, r * 0.18, 0, 6.29);
  ctx.arc(ball.x + r * 0.55, ball.y + r * 0.4, r * 0.18, 0, 6.29);
  ctx.fill();
}

function drawAim(ctx, state, ui) {
  const ball = state.ball;
  if (ball.owner === null) return;
  const carrier = state.players[ball.owner];
  if (carrier.team !== 0) return;
  const aim = ui.aim || state.aim;
  const dx = aim.x - carrier.x;
  const dy = aim.y - carrier.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 8) return;
  const ux = dx / d;
  const uy = dy / d;
  const len = 74;
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(carrier.x + ux * 26, carrier.y + uy * 26);
  ctx.lineTo(carrier.x + ux * len, carrier.y + uy * len);
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  const hx = carrier.x + ux * (len + 12);
  const hy = carrier.y + uy * (len + 12);
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - ux * 16 - uy * 8, hy - uy * 16 + ux * 8);
  ctx.lineTo(hx - ux * 16 + uy * 8, hy - uy * 16 - ux * 8);
  ctx.closePath();
  ctx.fill();
  if (state.charging || state.charge > 0.02) {
    const charge = state.charge;
    ctx.fillStyle = "rgba(255,246,224,0.9)";
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      ctx.beginPath();
      ctx.arc(
        carrier.x + ux * (40 + t * 150),
        carrier.y + uy * (40 + t * 150) - Math.sin(t * Math.PI) * charge * 46,
        3.4, 0, 6.29
      );
      ctx.fill();
    }
    const bw = 92;
    ctx.fillStyle = COLORS.pill;
    roundRect(ctx, carrier.x - bw / 2, carrier.y + PLAYER_R + 12, bw, 16, 6);
    ctx.fill();
    ctx.fillStyle = charge > 0.65 ? "#FF7A4D" : COLORS.accent;
    roundRect(ctx, carrier.x - bw / 2 + 3, carrier.y + PLAYER_R + 15, (bw - 6) * charge, 10, 4);
    ctx.fill();
  }
}

function drawHud(ctx, state, ui) {
  const cx = 640;
  ctx.fillStyle = "#0B1E26";
  roundRect(ctx, cx - 280, 10, 560, 70, 14);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,224,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = COLORS.harbour;
  ctx.fillRect(cx - 266, 27, 16, 16);
  ctx.fillStyle = COLORS.tide;
  ctx.fillRect(cx + 252, 27, 16, 16);
  ctx.strokeStyle = "rgba(255,246,224,0.3)";
  ctx.beginPath();
  ctx.moveTo(cx + 108, 20);
  ctx.lineTo(cx + 108, 70);
  ctx.stroke();
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.text;
  ctx.font = "800 42px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("HAR " + state.score[0] + " — " + state.score[1] + " FER", cx - 72, 38);
  ctx.font = "800 34px Arial, sans-serif";
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(clockLabel(state), cx + 182, 38);
  if (state.lastRoute) {
    ctx.font = "700 13px Arial, sans-serif";
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = "right";
    ctx.fillText(state.lastRoute, cx + 268, 67);
    ctx.textAlign = "center";
  }
  const stamina = Math.round(state.stamina[0]);
  ctx.fillStyle = "#0B1E26";
  roundRect(ctx, cx - 280, 86, 312, 32, 10);
  ctx.fill();
  ctx.fillStyle = COLORS.text;
  ctx.font = "800 15px Arial, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("STAMINA", cx - 268, 103);
  ctx.fillStyle = "#24404F";
  roundRect(ctx, cx - 180, 94, 122, 14, 6);
  ctx.fill();
  ctx.fillStyle = stamina < 30 ? "#FF7A4D" : COLORS.accent;
  roundRect(ctx, cx - 180, 94, 122 * (stamina / 100), 14, 6);
  ctx.fill();
  ctx.fillStyle = COLORS.text;
  ctx.font = "800 20px Arial, sans-serif";
  ctx.fillText(stamina + "%", cx - 48, 103);
  ctx.fillStyle = "#0B1E26";
  roundRect(ctx, cx + 42, 86, 238, 32, 10);
  ctx.fill();
  ctx.fillStyle = COLORS.accent;
  ctx.font = "800 22px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("PASS ×" + state.passChain, cx + 161, 103);
  if (state.pressing && state.phase === "play") {
    ctx.fillStyle = "#FF7A4D";
    roundRect(ctx, cx - 280, 124, 150, 26, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.outline;
    ctx.font = "800 15px Arial, sans-serif";
    ctx.fillText("PRESSING", cx - 205, 138);
  }
  drawFormations(ctx, state, ui);
}

const FORMATION_GLYPHS = {
  BALANCED: [[2, 9], [6, 9], [10, 4], [10, 14], [15, 9]],
  PRESS: [[2, 9], [9, 9], [13, 4], [13, 14], [17, 9]],
  COUNTER: [[2, 9], [5, 5], [7, 13], [10, 4], [17, 9]],
};

function drawFormations(ctx, state, ui) {
  const names = ["BALANCED", "PRESS", "COUNTER"];
  const widths = [172, 132, 162];
  let x = 640 - (widths[0] + widths[1] + widths[2] + 24) / 2;
  ctx.textBaseline = "middle";
  for (let i = 0; i < 3; i++) {
    const active = state.formation === names[i];
    ctx.fillStyle = active ? COLORS.accent : "#0B1E26";
    roundRect(ctx, x, 660, widths[i], 40, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,246,224,0.4)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = active ? COLORS.outline : COLORS.text;
    for (const [gx, gy] of FORMATION_GLYPHS[names[i]]) {
      ctx.beginPath();
      ctx.arc(x + 10 + gx, 671 + gy, 2.4, 0, 6.29);
      ctx.fill();
    }
    ctx.font = "800 20px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(names[i], x + widths[i] / 2 + 12, 681);
    if (ui) ui.pillRects = ui.pillRects || [];
    if (ui) ui.pillRects[i] = { x, y: 660, w: widths[i], h: 40, name: names[i] };
    x += widths[i] + 12;
  }
}

function drawGoalBundle(ctx, state) {
  if (state.phase !== "goal" && !(state.phase === "fulltime" && state.fx.goalTeam >= 0)) return;
  if (state.fx.flash > 0.05 && state.fx.goalTeam >= 0) {
    const p = state.pitch;
    const scoringSide = state.fx.goalTeam === 0
      ? (state.dir0 > 0 ? 1 : 0)
      : (state.dir0 > 0 ? 0 : 1);
    const gx = scoringSide === 0 ? p.x : p.x + p.w;
    const gy = p.y + p.h / 2;
    const g = ctx.createRadialGradient(gx, gy, 10, gx, gy, 230);
    g.addColorStop(0, "rgba(255,201,77," + (state.fx.flash * 0.4) + ")");
    g.addColorStop(1, "rgba(255,201,77,0)");
    ctx.fillStyle = g;
    ctx.fillRect(gx - 230, gy - 230, 460, 460);
  }
  const colors = ["#FFC94D", "#E8A33D", "#FFF6E0"];
  for (const c of state.fx.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = colors[c.c];
    ctx.fillRect(-6, -3, 12, 6);
    ctx.restore();
  }
  if (state.phase === "goal") {
    ctx.font = "900 72px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = COLORS.outline;
    ctx.strokeText("GOAL!", 640, 252);
    ctx.fillStyle = COLORS.accent;
    ctx.fillText("GOAL!", 640, 252);
    const last = state.scorers[state.scorers.length - 1];
    ctx.fillStyle = "#0B1E26";
    roundRect(ctx, 640 - 235, 290, 470, 52, 12);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = "800 26px Arial, sans-serif";
    const scorerText = last
      ? (last.team === 0 ? "HARBOUR" : "TIDE") + " #" + last.number + " · " + last.route
      : "";
    ctx.fillText(state.fx.delta + "   " + scorerText, 640, 317);
  }
}

function drawCards(ctx, state) {
  if (state.phase === "halftime") {
    card(ctx, "HALF TIME", "Sides swap — second half next", state.score[0] + " — " + state.score[1]);
    return;
  }
  if (state.golden && state.phase === "play") {
    ctx.fillStyle = COLORS.accent;
    roundRect(ctx, 640 - 170, 120, 340, 34, 10);
    ctx.fill();
    ctx.fillStyle = COLORS.outline;
    ctx.font = "900 22px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GOLDEN GOAL — NEXT GOAL WINS", 640, 138);
  }
  if (state.phase === "fulltime") {
    const winner = state.score[0] > state.score[1] ? "HARBOUR" : "TIDE";
    ctx.fillStyle = "rgba(8,18,34,0.97)";
    roundRect(ctx, 640 - 330, 196, 660, 356, 18);
    ctx.fill();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 30px Arial, sans-serif";
    ctx.fillText("FULL TIME", 640, 236);
    ctx.fillStyle = COLORS.accent;
    ctx.font = "900 38px Arial, sans-serif";
    ctx.fillText(state.golden ? "GOLDEN GOAL" : "DECIDED IN REGULATION", 640, 276);
    ctx.font = "900 48px Arial, sans-serif";
    ctx.fillText(winner + " WINS " + state.score[0] + "–" + state.score[1], 640, 322);
    ctx.fillStyle = COLORS.text;
    ctx.font = "700 24px Arial, sans-serif";
    let y = 366;
    for (const s of state.scorers) {
      ctx.fillText(
        (s.team === 0 ? "HAR" : "FER") + " #" + s.number + "  " + s.stamp + "  " + s.route,
        640, y
      );
      y += 32;
    }
    ctx.font = "800 20px Arial, sans-serif";
    ctx.fillStyle = COLORS.accent;
    ctx.fillText("R — REMATCH", 640, 528);
  }
  if (state.phase === "ready") {
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 34px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("READY", 640, 300);
  }
  if (state.phase === "play" && state.tick - state.fx.goalKickTick < 72 && state.fx.goalKickTeam >= 0) {
    const keeper = state.players[state.fx.goalKickTeam * 5];
    const inward = keeper.x < 640 ? 1 : -1;
    ctx.fillStyle = "#0B1E26";
    roundRect(ctx, keeper.x + inward * 30 - 62, keeper.y - 56, 124, 28, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = "800 16px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GOAL KICK", keeper.x + inward * 30, keeper.y - 41);
  }
}

function card(ctx, title, line, score) {
  ctx.fillStyle = "rgba(8,18,34,0.97)";
  roundRect(ctx, 640 - 280, 258, 560, 200, 18);
  ctx.fill();
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.fillStyle = COLORS.accent;
  ctx.font = "900 44px Arial, sans-serif";
  ctx.fillText(title, 640, 312);
  ctx.fillStyle = COLORS.text;
  ctx.font = "800 36px Arial, sans-serif";
  ctx.fillText(score, 640, 362);
  ctx.font = "700 20px Arial, sans-serif";
  ctx.fillText(line, 640, 404);
}

export function draw(ctx, state, ui) {
  ui = ui || {};
  drawSurround(ctx, state);
  drawPitch(ctx, state);
  drawAim(ctx, state, ui);
  const sorted = [...state.players].sort((a, b) => a.y - b.y);
  for (const p of sorted) drawPlayer(ctx, state, p);
  drawBall(ctx, state);
  drawGoalBundle(ctx, state);
  drawCards(ctx, state);
  drawHud(ctx, state, ui);
  if (ui.paused) {
    ctx.fillStyle = "rgba(8,18,34,0.82)";
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 48px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PAUSED", 640, 320);
    ctx.font = "700 20px Arial, sans-serif";
    ctx.fillText("WASD move · mouse aim · click/J pass · hold K shoot · Shift sprint · Q press · Space switch · 1/2/3 formations", 640, 368);
    ctx.fillText("P resume · R rematch", 640, 400);
  }
}
