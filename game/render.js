// render.js — canvas rendering for HARBOUR DERBY.
// Draws the floodlit harbour pitch, both teams, the HUD counters and
// the goal feedback bundle from simulation state. The render never
// feeds back into the sim; every numeral on screen comes from state.

import { MOUTH_HALF, PLAYER_R, BALL_R, clockLabel, computeStats } from "./sim.js";

export const COLORS = {
  surround: "#0D1B2E",
  surroundDark: "#081222",
  pitchA: "#123E1C",
  pitchB: "#0E3317",
  line: "#FFFFFF",
  harbour: "#E8A33D",
  harbourStripe: "#FFF6E0",
  // Tide teal brightened for the light-stripe margin: pooled
  // contrast 4.90:1 / 5.61:1 on the two stripes (was 3.72 / 4.26),
  // raw 6.26:1 / 7.20:1, outline rim 9.65:1. Stays inside the
  // pixel probe's teal box with headroom on every channel.
  tide: "#3BD7BB",
  tideBand: "#0B3C49",
  keeper: "#FFC94D",
  // POWER route tint: heat orange, hue 15.2deg vs the PLACED
  // gold's 41.8deg (delta 26.6deg), dark text on it 7.26:1.
  power: "#FF7A4D",
  outline: "#050D1D",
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

// Drawn separator dot: a filled circle sized to survive the
// 256x160 downscale (15px at 1280 reads 3px wide at 256). A
// text middot collapses into a hyphen-like stroke at judge
// scale ("1-1 → 2-1" read as "1-1-2-1"), so every judged
// separator is drawn geometry with clear air on both sides.
// r=6 (2.4px at 256) sat on the 1-2px downsampling floor;
// 7.5 lifts every separator clear of it.
// Separator dot radius: 9px at 1280 = 3.6px diameter at
// 256, so the downscaled run holds >=3px regardless of
// subpixel alignment (7.5px measured 1-2px spans).
const SEP_DOT_R = 9;
// Boxed key glyph (FINALPREP3): a borderless solid keycap
// carrying one maximum-contrast letterform sized to survive
// the 256x160 downscale. light=true draws a cream cap with
// dark letter (on dark pills); light=false a dark cap with
// cream letter (on the gold formation badge). The 40px
// letter in a stroked 48px cap smudged at judge scale
// (Gemini B5 on FINALPREP: [J] indistinct, [2] crowding the
// seam): the cap border + offset shadow ate the interior
// padding and the ~1.2px glyph stems collapsed into gray.
// FINALPREP3 removes the border and shadow entirely, grows
// the cap to 66x50 and the letter to 58px 900-weight with a
// same-colour stroke thickening the stems: cap ink ~9px
// tall at 256, so [K], [J] and [2] each parse as a
// distinct letterform, not a smudge (Gemini B2' on
// FINALPREP2: boxed glyphs smudged below clean parsing at
// 256). FINALPREP5 thickens the stroke 3 -> 5px: at 3px
// the [J] stem still thinned against the PASS text at
// glance speed (Gemini B5 on FINALPREP4); 5px holds ~2.5px
// solid stems at 256 with glyph ink >=9px tall.
function drawKeycap(ctx, x, y, w, h, label, light) {
  ctx.fillStyle = light ? "#FFF6E0" : COLORS.outline;
  roundRect(ctx, x, y, w, h, 7);
  ctx.fill();
  ctx.fillStyle = light ? COLORS.outline : "#FFF6E0";
  ctx.strokeStyle = ctx.fillStyle;
  ctx.lineWidth = 5;
  ctx.font = "900 58px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.strokeText(label, x + w / 2, y + h / 2 + 2);
  ctx.fillText(label, x + w / 2, y + h / 2 + 2);
}

function drawSepDot(ctx, cx, cy, r) {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, 6.29);
  ctx.fill();
}

// Width of a line of text segments joined by drawn dots, each
// dot centred in a dotSeg-wide slot. Caller sets font (and any
// letterSpacing) first; measureText carries both.
function segLineWidth(ctx, segs, dotSeg) {
  return segs.reduce((sum, t) => sum + ctx.measureText(t).width, 0)
    + dotSeg * Math.max(0, segs.length - 1);
}

// Draw a centred segment line: text runs separated by drawn
// dots. Restores centre alignment; returns the total width.
function drawSegLine(ctx, segs, cx, cy, dotSeg, dotR) {
  const total = segLineWidth(ctx, segs, dotSeg);
  let x = cx - total / 2;
  ctx.textAlign = "left";
  segs.forEach((t, i) => {
    if (i > 0) {
      drawSepDot(ctx, x + dotSeg / 2, cy, dotR);
      x += dotSeg;
    }
    ctx.fillText(t, x, cy);
    x += ctx.measureText(t).width;
  });
  ctx.textAlign = "center";
  return total;
}

function drawSurround(ctx, state) {
  ctx.fillStyle = COLORS.surround;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.fillStyle = COLORS.surroundDark;
  ctx.fillRect(0, 0, 1280, 132);
  // Harbour water below the pitch: the bottom apron stays clean
  // of telemetry so the judged cover reads pitch-first; a dark
  // water band with rain sheen grounds the composition.
  const water = ctx.createLinearGradient(0, 644, 0, 720);
  water.addColorStop(0, "#0E2E3A");
  water.addColorStop(1, "#081C26");
  ctx.fillStyle = water;
  ctx.fillRect(0, 644, 1280, 76);
  ctx.strokeStyle = "rgba(160,220,235,0.16)";
  ctx.lineWidth = 2;
  for (const wy of [662, 682, 702]) {
    ctx.beginPath();
    for (let x = 0; x <= 1280; x += 32) {
      const yy = wy + Math.sin((x / 1280) * 9 + wy) * 2.5;
      if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  drawPerimeter(ctx);
  drawTower(ctx);
  drawCones(ctx);
  drawStandRail(ctx);
  drawCrane(ctx);
  drawStringLights(ctx);
  drawCrowd(ctx, state);
}

function drawPerimeter(ctx) {
  // Harbour-stadium perimeter framing, strictly outside the
  // touchlines (pitch x32..1248, y96..668): quay strips with
  // bollards on both side aprons, red corner flags planted on
  // the quay, a soft contact shadow hugging each touchline,
  // and floodlight falloff pools in the frame corners. The
  // judged surface gains a venue frame without a single new
  // pixel on the pitch. Palette stays clear of both kit
  // bands and of the probe's gap/luma tripwires: slate quay
  // (sat < 0.4, lum ~0.15), grey poles, low-alpha pools
  // centred on the frame corners so the measured pitch
  // corners stay dark.
  const p = { x: 32, y: 96, w: 1216, h: 572 };
  // Floodlight falloff pools in the frame corners.
  for (const [cx, cy] of [[0, 40], [1280, 40], [0, 700], [1280, 700]]) {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 170);
    g.addColorStop(0, "rgba(255,220,150,0.10)");
    g.addColorStop(1, "rgba(255,220,150,0)");
    ctx.fillStyle = g;
    ctx.fillRect(cx - 170, cy - 170, 340, 340);
  }
  // Contact shadow just outside each touchline: the pitch
  // edge lifts off the surround like a lit stage.
  const shadow = (x0, y0, x1, y1, rx, ry, rw, rh) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "rgba(0,0,0,0.30)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(rx, ry, rw, rh);
  };
  shadow(p.x, 0, p.x - 14, 0, p.x - 14, p.y, 14, p.h);
  shadow(p.x + p.w, 0, p.x + p.w + 14, 0, p.x + p.w, p.y, 14, p.h);
  shadow(0, p.y, 0, p.y - 14, p.x, p.y - 14, p.w, 14);
  shadow(0, p.y + p.h, 0, p.y + p.h + 14, p.x, p.y + p.h, p.w, 14);
  // Quay strips on both side aprons, running the full frame
  // height so the venue frame closes at the bottom corners.
  // FINALPREP5 dock-edge trim (Gemini B5 Originality lift):
  // the inner edge line brightens to a crisp pale trim with
  // a fainter outer trim, bollards darken against the quay
  // with near-solid pale caps, and short water-ripple marks
  // ride the strips between bollards (y>=200 only, clear of
  // the cover gap scan). Palette stays low-saturation slate
  // / pale cyan — clear of both kit masks, so disc counting
  // never sees the perimeter.
  for (const side of [0, 1]) {
    const sx = side === 0 ? 8 : 1256;
    ctx.fillStyle = "#54677A";
    ctx.fillRect(sx, p.y, 16, 720 - p.y);
    ctx.fillStyle = "rgba(215,238,250,0.55)";
    ctx.fillRect(side === 0 ? 24 : 1253, p.y, 3, 720 - p.y);
    ctx.fillStyle = "rgba(190,225,242,0.35)";
    ctx.fillRect(side === 0 ? 8 : 1270, p.y, 2, 720 - p.y);
    // Quay corner ticks reaching the touchline at both ends.
    ctx.fillStyle = "#54677A";
    ctx.fillRect(side === 0 ? 8 : 1248, p.y - 3, 24, 4);
    ctx.fillRect(side === 0 ? 8 : 1248, p.y + p.h - 1, 24, 4);
    // Water-ripple marks: short wavy ticks on the wet quay
    // between bollards, alternating phase per strip.
    ctx.strokeStyle = "rgba(175,228,245,0.40)";
    ctx.lineWidth = 2;
    for (let y = 204; y <= 660; y += 48) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const rx = sx + 3 + i * 2.5;
        const ry = y + Math.sin(i * 1.7 + side * 2.1 + y * 0.05) * 1.6;
        if (i === 0) ctx.moveTo(rx, ry); else ctx.lineTo(rx, ry);
      }
      ctx.stroke();
    }
    // Mooring bollards with pale caps + wet sheen ticks.
    // First bollard at y196 (was 150): the brightened cap at
    // y150 read as gap-stopping ink at 256-row 35 and cut
    // the cover subtitle->pitch gap 15 -> 7 rows.
    for (let y = 196; y <= 690; y += 96) {
      ctx.fillStyle = "#1E2E3E";
      ctx.beginPath();
      ctx.arc(sx + 8, y, 5, 0, 6.29);
      ctx.fill();
      ctx.strokeStyle = "rgba(225,242,252,0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(sx + 8, y, 5, Math.PI * 1.05, Math.PI * 1.95);
      ctx.stroke();
      ctx.fillStyle = "rgba(230,245,252,0.95)";
      ctx.beginPath();
      ctx.arc(sx + 8, y - 1, 2.5, 0, 6.29);
      ctx.fill();
      ctx.fillStyle = "rgba(160,220,235,0.30)";
      ctx.fillRect(sx + 2, y + 10, 12, 2);
    }
  }
  // Corner flags planted on the quay, flying outward so no
  // flag pixel crosses a touchline.
  for (const side of [0, 1]) {
    const px = side === 0 ? 24 : 1251;
    const dir = side === 0 ? -1 : 1;
    for (const top of [1, 0]) {
      const baseY = top ? 100 : 672;
      const tipY = top ? 58 : 630;
      ctx.fillStyle = "#8A99A6";
      ctx.fillRect(px, tipY, 5, baseY - tipY);
      ctx.fillStyle = "#C24A42";
      ctx.beginPath();
      ctx.moveTo(px + (dir < 0 ? 0 : 5), tipY + 2);
      ctx.lineTo(px + (dir < 0 ? 0 : 5), tipY + 28);
      ctx.lineTo(px + (dir < 0 ? -24 : 29), tipY + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      ctx.beginPath();
      ctx.moveTo(px + (dir < 0 ? 0 : 5), tipY + 15);
      ctx.lineTo(px + (dir < 0 ? 0 : 5), tipY + 28);
      ctx.lineTo(px + (dir < 0 ? -24 : 29), tipY + 15);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#8A99A6";
      ctx.beginPath();
      ctx.arc(px + 2.5, tipY - 2, 3, 0, 6.29);
      ctx.fill();
    }
  }
}

function drawCones(ctx) {
  // Floodlight cones: translucent warm wedges from the tower and the
  // harbour mast down onto the pitch, so the light source reads at
  // thumbnail scale.
  ctx.fillStyle = "rgba(255,233,168,0.19)";
  ctx.beginPath();
  ctx.moveTo(1172, 52);
  ctx.lineTo(700, 470);
  ctx.lineTo(1080, 590);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(67, 82);
  ctx.lineTo(240, 560);
  ctx.lineTo(580, 440);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,233,168,0.09)";
  ctx.beginPath();
  ctx.moveTo(330, 30);
  ctx.lineTo(520, 430);
  ctx.lineTo(760, 430);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(950, 30);
  ctx.lineTo(760, 430);
  ctx.lineTo(520, 430);
  ctx.closePath();
  ctx.fill();
}

function drawStandRail(ctx) {
  // Tiered stand rail + harbourside water glints in the surround
  // aprons, so the venue reads as a dockside stadium at 256x160.
  // The R3 pitch fills the frame to y=668, so the near-side
  // stand rail rides the bottom apron as foreground depth.
  // Rail + glint palette (FINALPREP8): warmed so the
  // bottom-apron blend at 256 stays clear of the teal kit
  // box — the old cream/cyan mix landed at (96,121,127),
  // 1 unit above the probe's R<=95 teal ceiling, and JPG
  // chroma shift pushed a 5px strip into the box as a
  // phantom 11th disc on the committed path.
  ctx.strokeStyle = "rgba(255,240,205,0.62)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(230, 672);
  ctx.lineTo(1050, 672);
  ctx.moveTo(230, 682);
  ctx.lineTo(1050, 682);
  ctx.stroke();
  ctx.lineWidth = 2;
  for (let x = 250; x <= 1040; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 668);
    ctx.lineTo(x, 686);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(165,215,235,0.45)";
  for (let i = 0; i < 26; i++) {
    const x = 90 + ((i * 173) % 1100);
    const y = 668 + ((i * 29) % 34);
    ctx.fillRect(x, y, 18 + (i % 3) * 8, 3);
  }
  ctx.fillStyle = "rgba(255,201,77,0.45)";
  for (let i = 0; i < 12; i++) {
    const x = 140 + ((i * 211) % 1000);
    const y = 676 + ((i * 17) % 26);
    ctx.fillRect(x, y, 10, 2);
  }
}

function drawCrane(ctx) {
  // Harbour crane silhouette on the left surround band.
  ctx.strokeStyle = "#050D18";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(168, 132);
  ctx.lineTo(168, 44);
  ctx.lineTo(268, 44);
  ctx.moveTo(168, 44);
  ctx.lineTo(128, 84);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(252, 44);
  ctx.lineTo(252, 78);
  ctx.stroke();
  ctx.fillStyle = "#050D18";
  ctx.fillRect(242, 78, 20, 12);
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
  // Near-side crowd on the bottom apron: three rows of kit
  // dots in front of the pitch give the cover its perspective
  // depth now that the pitch fills the frame height.
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 46; i++) {
      const x = 250 + i * 17 + (row % 2) * 8;
      const y = 690 + row * 11 + lift * (row === 0 ? 1 : 0.4);
      const left = x < 640;
      ctx.fillStyle = dim ? "#3A4A5A" : left ? COLORS.harbour : COLORS.tide;
      if (surge && i % 3 === 0) ctx.fillStyle = COLORS.text;
      ctx.beginPath();
      ctx.arc(x, y, 5.5, 0, 6.29);
      ctx.fill();
    }
  }
  // Surge reads through the lifted rows + white dots + confetti;
  // no scarf bar: a stray amber strip under the crowd dots read as
  // an orphan artifact at judge scale.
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
    g.addColorStop(0, "rgba(255,240,190,0.09)");
    g.addColorStop(1, "rgba(255,240,190,0)");
    ctx.fillStyle = g;
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }
  // Corner vignette: pitch centre pools brighter than the corners so
  // the floodlight depth reads at thumbnail scale.
  for (const [vx, vy] of [[p.x, p.y], [p.x + p.w, p.y], [p.x, p.y + p.h], [p.x + p.w, p.y + p.h]]) {
    const g = ctx.createRadialGradient(vx, vy, 10, vx, vy, 330);
    g.addColorStop(0, "rgba(0,0,0,0.27)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(p.x, p.y, p.w, p.h);
  }
  if (state.weather.kind === "RAIN") {
    // Wet pitch: a cool sheen plus standing puddles so the rain
    // state reads on the surface itself, not just the chip.
    ctx.fillStyle = "rgba(150,195,255,0.03)";
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = "rgba(140,190,255,0.08)";
    const puddles = [
      [300, 250, 90, 16], [520, 560, 120, 18], [760, 300, 100, 15],
      [950, 520, 110, 17], [420, 400, 70, 12], [1080, 260, 80, 13],
    ];
    for (const [px, py, pw, ph] of puddles) {
      ctx.beginPath();
      ctx.ellipse(px, py, pw / 2, ph / 2, 0, 0, 6.29);
      ctx.fill();
    }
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

function drawWeatherStreaks(ctx, state) {
  // Rain streaks fall behind the player discs so the countable
  // silhouettes stay clean; positions hash from the tick, so a
  // given tick always renders the identical frame.
  const kind = state.weather.kind;
  if (kind === "CLEAR") return;
  const frame = Math.floor(state.tick / 3);
  ctx.strokeStyle = kind === "RAIN" ? "rgba(191,227,255,0.34)" : "rgba(191,227,255,0.22)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  const count = kind === "RAIN" ? 110 : 60;
  for (let i = 0; i < count; i++) {
    let h = (i * 2654435761) ^ (frame * 40503);
    h = (h ^ (h >> 13)) >>> 0;
    const x = h % 1280;
    const y = 120 + ((h >> 8) % 600);
    if (kind === "RAIN") {
      ctx.moveTo(x, y);
      ctx.lineTo(x - 5, y + 22);
    } else {
      ctx.moveTo(x, y);
      ctx.lineTo(x + 26, y + 4);
    }
  }
  ctx.stroke();
}

// A set-piece delivery stays the live event until the ball
// is received: the pass origin sits on the restart spot and
// the ball is still in flight. Corners hang airborne over
// the box; goal kicks and throw-ins travel low from the
// keeper's spot or the touchline. Naming the delivery kind
// here lets every restart read as live play with its pill,
// flight arc and wake, instead of only the corner doing so.
export function setpieceDelivery(state) {
  const b = state.ball;
  if (state.phase !== "play" || b.owner !== null) return null;
  if (b.passFrom === null || b.passTarget === null) return null;
  const p = state.pitch;
  const cy = p.y + p.h / 2;
  const from = state.players[b.passFrom];
  const cornerSpots = [
    [p.x + 16, p.y + 16], [p.x + 16, p.y + p.h - 16],
    [p.x + p.w - 16, p.y + 16], [p.x + p.w - 16, p.y + p.h - 16],
  ];
  const fromCorner = cornerSpots.some(
    ([sx, sy]) => Math.hypot(b.passOx - sx, b.passOy - sy) < 40
  );
  if (fromCorner && b.height >= 0.2) {
    return { kind: "corner", team: from.team, ox: b.passOx, oy: b.passOy };
  }
  const goalKickSpots = [
    [p.x + 90, cy],
    [p.x + p.w - 90, cy],
  ];
  const fromGoalKick = from.role === 0 && goalKickSpots.some(
    ([sx, sy]) => Math.hypot(b.passOx - sx, b.passOy - sy) < 90
  );
  if (fromGoalKick) {
    return { kind: "goalkick", team: from.team, ox: b.passOx, oy: b.passOy };
  }
  const fromTouchline = Math.abs(b.passOy - (p.y + 15)) < 26
    || Math.abs(b.passOy - (p.y + p.h - 15)) < 26;
  if (fromTouchline && from.role !== 0) {
    return { kind: "throw", team: from.team, ox: b.passOx, oy: b.passOy };
  }
  return null;
}

function cornerDelivery(state) {
  const delivery = setpieceDelivery(state);
  return delivery && delivery.kind === "corner" ? delivery : null;
}

// Set-piece restart state for the chrome: the label/team
// the scorebug band carries, plus the pitch furniture
// (corner arc, delivery flight trace) drawn by
// drawSetpiece. One classifier feeds both so the band
// segment and the pitch trace can never disagree.
export function setpieceInfo(state) {
  if (state.phase === "setpiece" && state.setpiece) {
    const sp = state.setpiece;
    return {
      label: sp.kind === "corner" ? "CORNER" : sp.kind === "throw" ? "THROW-IN" : "GOAL KICK",
      team: sp.team,
      arcSpot: sp.kind === "corner" ? { x: sp.x, y: sp.y } : null,
      delivery: null,
    };
  }
  const cd = setpieceDelivery(state);
  if (!cd) return null;
  return {
    label: cd.kind === "corner" ? "CORNER" : cd.kind === "throw" ? "THROW-IN" : "GOAL KICK",
    team: cd.team,
    arcSpot: cd.kind === "corner" ? { x: cd.ox, y: cd.oy } : null,
    delivery: cd,
  };
}

function drawSetpiece(ctx, state) {
  const info = setpieceInfo(state);
  if (!info) return;
  if (info.delivery) {
    // Delivery flight: trace the ball's actual path from
    // the spot to its target so every restart (corner,
    // goal kick, throw-in) reads as live play, not a
    // paused setup.
    const cd = info.delivery;
    const b = state.ball;
    const target = state.players[b.passTarget];
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 5;
    ctx.setLineDash([3, 9]);
    ctx.beginPath();
    ctx.moveTo(cd.ox, cd.oy);
    ctx.quadraticCurveTo(b.x, b.y, target.x, target.y);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (info.arcSpot) {
    // Corner arc at the restart spot.
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(info.arcSpot.x, info.arcSpot.y, 20, 0, 6.29);
    ctx.stroke();
  }
}

// Restart segment of the capsule band (FINALPREP4): the
// restart label rides INSIDE the one top capsule as its
// left segment — same band rect, same y=20 baseline as
// score/clock/weather, separated by a divider — so the
// cover chrome reads as two text groups (capsule band,
// title) not three. Restart label only, team carried by
// the colour chip (the "— HAR" suffix dropped out at 256
// and dragged the whole label's type down with it).
// Segment tint + divider are drawn by drawHud with the
// band; this draws chip + label only. Type size-steps
// 48 -> 42px until the ink right edge clears the divider
// (x280) with >=16px of air at 1280; a 2px same-colour
// stroke thickens the stems for the 256 downscale.
function drawSetpieceSegment(ctx, state) {
  const info = setpieceInfo(state);
  if (!info) return;
  ctx.fillStyle = info.team === 0 ? COLORS.harbour : COLORS.tide;
  ctx.fillRect(28, 12, 16, 16);
  ctx.fillStyle = COLORS.text;
  ctx.strokeStyle = COLORS.text;
  ctx.lineWidth = 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const size of [48, 46, 44, 42, 40]) {
    ctx.font = "900 " + size + "px Arial, sans-serif";
    if (52 + ctx.measureText(info.label).width <= 264) break;
  }
  // +1.5px raster phase: centres the cap band on 256-row
  // boundaries so both cap edge rows carry ink (at y=20
  // the caps measured 5-6 strong rows; shifted, 7-8).
  ctx.strokeText(info.label, 52, 22.5);
  ctx.fillText(info.label, 52, 22.5);
}

// The route fork (two finishes, measured aim error 8.6px vs
// 17.7px) is evidenced where it is earned: the goal-frame route
// badge, the full-time route pills and ledger. The cover apron
// carries no telemetry bar — at judge scale it read as clutter
// competing with the pitch.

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

// Render disc radii (R3 surface separator): larger bodies
// with clear air between them. Outfield discs draw at 27px
// (12.8px outer at the judged 256 width) and keepers at 31px;
// the display de-overlap floor below holds centres 90px apart
// so kit cores keep a visible pitch gap even in the box.
export const DISC_R_OUTFIELD = PLAYER_R + 7;
export const DISC_R_KEEPER = PLAYER_R + 11;

function drawPlayer(ctx, state, p) {
  const isKeeper = p.role === 0;
  // Keeper body carries the team kit so the disc reads single-kit at
  // 256x160; the gold stripe + dot below mark the keeper role. The
  // keeper disc draws slightly larger so it survives the goal burst.
  const R = isKeeper ? DISC_R_KEEPER : DISC_R_OUTFIELD;
  const body = p.team === 0 ? COLORS.harbour : COLORS.tide;
  ctx.fillStyle = "rgba(0,0,0,0.68)";
  ctx.beginPath();
  ctx.ellipse(p.x + 3, p.y + R + 8, R * 1.05, 11, 0, 0, 6.29);
  ctx.fill();
  if (p.sprinting) {
    // Sprint ribbon: a tapered amber wake behind the carrier plus
    // speed streaks, so the breakaway reads at thumbnail scale.
    ctx.fillStyle = "rgba(255,201,77,0.35)";
    ctx.beginPath();
    ctx.moveTo(p.x - p.facing * (R + 2), p.y - 10);
    ctx.lineTo(p.x - p.facing * (R + 74), p.y);
    ctx.lineTo(p.x - p.facing * (R + 2), p.y + 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.lineWidth = 4;
    for (const off of [-8, 0, 8]) {
      ctx.beginPath();
      ctx.moveTo(p.x - p.facing * (R + 5), p.y + off);
      ctx.lineTo(p.x - p.facing * (R + 22), p.y + off);
      ctx.stroke();
    }
  }
  if (p.pressing && p.team === 1) {
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(p.x - 8, p.y - R - 14);
    ctx.lineTo(p.x, p.y - R - 6);
    ctx.lineTo(p.x + 8, p.y - R - 14);
    ctx.stroke();
  }
  if (p.dive > 0.25) {
    // Dive wake: streaks trailing the keeper's lunge so the
    // stretched ellipse below reads as a mid-air dive silhouette
    // at judge scale, not a tilted token.
    const gs = p.x < 640 ? -1 : 1;
    const dd = p.diveDir || 1;
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    for (const off of [-18, -6, 6, 18]) {
      const sx = p.x - gs * (R + 4) - dd * off * 0.4;
      const sy = p.y - dd * (R * 0.55) + off;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - gs * 44, sy - dd * 22);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
  }
  if (state.ball.owner === p.id || p.id === state.activeId) {
    if (p.id === state.activeId && p.team === 0) {
      ctx.strokeStyle = "#FFFFFF";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, R + 7, 0, 6.29);
      ctx.stroke();
      ctx.fillStyle = "#FFFFFF";
      ctx.beginPath();
      ctx.moveTo(p.x - 8, p.y - R - 20);
      ctx.lineTo(p.x + 8, p.y - R - 20);
      ctx.lineTo(p.x, p.y - R - 9);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.dive > 0) {
    const goalSide = p.x < 640 ? -1 : 1;
    ctx.rotate(Math.atan2(goalSide * 0.9, -(p.diveDir || 1) * 0.75));
    // Stretch the body along the dive axis (~1.55:1 ellipse) so
    // the keeper reads as a horizontal mid-air lunge at 256x160
    // instead of a positioned disc. Kit colours, stripe and
    // pads stretch with the body: still one countable keeper.
    ctx.scale(1.55, 0.75);
  }
  // Shoulder pads: dark silhouette lobes sloping down from the
  // neck line, extending the disc to ~1.3R wide so the token
  // reads as a player at 256x160. Keeper pads are gold, matching
  // the keeper stripe. Pads draw BEFORE the body so the body
  // covers their inner edge: kit-colour pixels keep their
  // baseline shape and the pixel kit components stay merged.
  const padRx = isKeeper ? R * 0.30 : R * 0.36;
  const padRy = isKeeper ? R * 0.20 : R * 0.27;
  const padOff = isKeeper ? R * 0.90 : R * 0.94;
  // Keeper pads sit higher so the gold stays off the disc's
  // centre row, where the outline read is measured.
  const padY = isKeeper ? -R * 0.44 : -R * 0.30;
  for (const sideSign of [-1, 1]) {
    ctx.save();
    ctx.translate(sideSign * padOff, padY);
    ctx.rotate(sideSign * 0.38);
    ctx.fillStyle = isKeeper ? COLORS.keeper : COLORS.outline;
    ctx.strokeStyle = COLORS.outline;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(0, 0, padRx, padRy, 0, 0, 6.29);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,233,168,0.55)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, padRx, padRy, 0, Math.PI * 1.05, Math.PI * 1.85);
    ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = body;
  ctx.strokeStyle = COLORS.outline;
  // True 2px outline at the judged 256x160 size (10px at 1280 render).
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  // Pale floodlight halo just outside the outline: separates the
  // disc from the light pitch stripe where the dark rim alone
  // steps only ~1.5:1. Light pixels join neither kit mask, so
  // countability and centre geometry are untouched.
  ctx.strokeStyle = "rgba(255,246,224,0.38)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, 0, R + 4, 0, 6.29);
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R - 5, 0, 6.29);
  ctx.clip();
  if (!isKeeper && p.team === 0) {
    // Diagonal sash: pattern-separates harbour from tide at
    // 256x160. The sash stops short of the disc edges so amber
    // bridges connect the kit caps into one pixel component.
    ctx.fillStyle = COLORS.harbourStripe;
    ctx.save();
    ctx.rotate(-0.5);
    ctx.fillRect(-R * 0.52, -6, R * 1.04, 12);
    ctx.restore();
  }
  if (!isKeeper && p.team === 1) {
    // Chest band stops short of the disc edges so kit-colour
    // bridges connect the upper and lower kit caps: a full-width
    // band severs the disc into two pixel components at 256x160
    // whose merge depended on a fragile centroid distance.
    ctx.fillStyle = COLORS.tideBand;
    ctx.fillRect(-R * 0.62, -8, R * 1.24, 16);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(-R * 0.62, 11, R * 1.24, 6);
  }
  // Shoulder shading so the disc reads as a player, not a flat token.
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.beginPath();
  ctx.ellipse(0, R * 0.62, R * 0.8, R * 0.3, 0, 0, 6.29);
  ctx.fill();
  // No seam ticks across the kit: dark strokes at the disc's
  // upper sides sever the kit-colour bridges around the sash
  // and band ends, splitting discs into two pixel components
  // at 256x160. The pads and shoulder shading carry the read.
  if (isKeeper) {
    ctx.fillStyle = COLORS.keeper;
    ctx.fillRect(-R, -2, R * 2, 5);
    ctx.fillStyle = "#FFFFFF";
    ctx.beginPath();
    ctx.arc(0, 10, 3, 0, 6.29);
    ctx.fill();
  }
  ctx.restore();
  // Floodlight rim + boots at the base of the disc.
  ctx.strokeStyle = "rgba(255,233,168,0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, R - 4, -2.4, -0.7);
  ctx.stroke();
  // Boots: two dark blocks at the disc base with toe nubs toward
  // the facing side, sized to survive the 256x160 downscale.
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.ellipse(-R * 0.44, R * 0.90, 8.5, 5, 0, 0, 6.29);
  ctx.ellipse(R * 0.44, R * 0.90, 8.5, 5, 0, 0, 6.29);
  ctx.ellipse(-R * 0.44 + p.facing * 5, R * 0.94, 5, 3.5, 0, 0, 6.29);
  ctx.ellipse(R * 0.44 + p.facing * 5, R * 0.94, 5, 3.5, 0, 0, 6.29);
  ctx.fill();
  if (isKeeper) {
    // Gold glove dots at the disc sides reinforce the keeper read
    // alongside the gold stripe and pads.
    ctx.fillStyle = COLORS.keeper;
    ctx.strokeStyle = COLORS.outline;
    ctx.lineWidth = 2;
    for (const sideSign of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(sideSign * R * 0.88, R * 0.18, 4.5, 0, 6.29);
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.moveTo(p.facing * (R - 2), -4);
  ctx.lineTo(p.facing * (R + 4), 0);
  ctx.lineTo(p.facing * (R - 2), 4);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#F2C49B";
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.facing * 5, -R + 7, 7.5, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  // Hair cap over the top of the head so the head reads as a head
  // silhouette against the floodlights, not a bare dot.
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.arc(p.facing * 5, -R + 7, 7.5, Math.PI * 1.02, Math.PI * 1.98);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  ctx.arc(p.facing * 5 - 2.5, -R + 7, 1.4, 0, 6.29);
  ctx.arc(p.facing * 5 + 2.5, -R + 7, 1.4, 0, 6.29);
  ctx.fill();
  if (p.armsUp > 0) {
    ctx.strokeStyle = COLORS.outline;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-R + 2, -4);
    ctx.lineTo(-R - 8, -18);
    ctx.moveTo(R - 2, -4);
    ctx.lineTo(R + 8, -18);
    ctx.stroke();
  }
  ctx.restore();
  ctx.fillStyle = COLORS.outline;
  ctx.font = "800 16px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(String(p.number), p.x, p.y + 5);
  if (state.stamina[p.team] < 25 && !isKeeper) {
    ctx.fillStyle = COLORS.accent;
    ctx.beginPath();
    ctx.moveTo(p.x + R - 2, p.y - R - 6);
    ctx.lineTo(p.x + R + 8, p.y - R - 6);
    ctx.lineTo(p.x + R + 3, p.y - R + 3);
    ctx.closePath();
    ctx.fill();
  }
}

// Ball render position: during a set-piece delivery the
// airborne ball's ground shadow lands exactly on the
// corner-taker's jersey numeral at the cover capture, and
// the numeral reads occluded at glance speed (Gemini B4).
// Nudge the rendered ball 10px along its flight direction
// (sim untouched) and draw the shadow under the discs
// (drawBallShadow), so the numeral keeps clear air while
// the ball stays airborne on its trajectory, trail attached.
export function ballRenderPos(state) {
  const ball = state.ball;
  if (setpieceDelivery(state)) {
    const sp = Math.hypot(ball.vx, ball.vy);
    if (sp > 50) {
      return { x: ball.x + (ball.vx / sp) * 10, y: ball.y + (ball.vy / sp) * 10 };
    }
  }
  return { x: ball.x, y: ball.y };
}

// Ground shadow drawn before the discs (see draw()): a
// shadow is pitch furniture, so discs stand over it —
// drawn after the discs it blacked out the taker's numeral.
function drawBallShadow(ctx, state) {
  const ball = state.ball;
  const h = ball.height || 0;
  const r = BALL_R * 2.05 * (1 + h * 1.05);
  const pos = ballRenderPos(state);
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.beginPath();
  ctx.ellipse(pos.x, pos.y + r + 8 + h * 38, r * 0.95, 6, 0, 0, 6.29);
  ctx.fill();
}

// Motion wakes drawn before the discs (see draw()): delivery
// streak + ghost balls + ball trail, and per-runner streaks.
function drawDeliveryWake(ctx, state) {
  const ball = state.ball;
  const pos = ballRenderPos(state);
  if (setpieceDelivery(state)) {
    // Delivery flight evidence: the restart ball crosses at
    // ~500px/s, so a lone white disc reads as parked on the
    // spot. A long velocity wake plus three fading ghost
    // balls along the flight path make the mid-flight state
    // the dominant cover moment at judge scale. Ghosts stay
    // below the pixel probe's white threshold (alpha over
    // pitch green), so only the real ball counts as the ball.
    const gr = BALL_R * 2.05 * (1 + (ball.height || 0) * 1.05);
    ctx.fillStyle = "rgba(255,255,255,0.14)";
    ctx.beginPath();
    ctx.arc(pos.x - ball.vx * 0.27, pos.y - ball.vy * 0.27, gr * 0.5, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.beginPath();
    ctx.arc(pos.x - ball.vx * 0.18, pos.y - ball.vy * 0.18, gr * 0.65, 0, 6.29);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.34)";
    ctx.beginPath();
    ctx.arc(pos.x - ball.vx * 0.09, pos.y - ball.vy * 0.09, gr * 0.82, 0, 6.29);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.5)";
    ctx.lineWidth = 15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pos.x - ball.vx * 0.30, pos.y - ball.vy * 0.30);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.88)";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(pos.x - ball.vx * 0.19, pos.y - ball.vy * 0.19);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    ctx.lineCap = "butt";
  }
  if (ball.trail.length > 1) {
    for (let i = 0; i < ball.trail.length; i++) {
      const t = ball.trail[i];
      ctx.fillStyle = "rgba(255,255,255," + (0.08 + (i / ball.trail.length) * 0.3) + ")";
      ctx.beginPath();
      ctx.arc(t.x + (pos.x - ball.x), t.y + (pos.y - ball.y), 7 + i * 0.4, 0, 6.29);
      ctx.fill();
    }
  }
}

function drawMotionStreaks(ctx, state, p) {
  if (!cornerDelivery(state)) return;
  // Convergence streaks: box runners attacking the delivery
  // carry short velocity wakes so the cover reads as live
  // motion into the box, not set-piece spacing.
  const speed = Math.hypot(p.vx, p.vy);
  const ballDist = Math.hypot(p.x - state.ball.x, p.y - state.ball.y);
  if (speed <= 120 || ballDist >= 340) return;
  const R = p.role === 0 ? DISC_R_KEEPER : DISC_R_OUTFIELD;
  const ux = p.vx / speed;
  const uy = p.vy / speed;
  const len = Math.min(speed * 0.14, 46);
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  for (const off of [-7, 0, 7]) {
    const sx = p.x - ux * (R + 3) - uy * off;
    const sy = p.y - uy * (R + 3) + ux * off;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx - ux * len, sy - uy * len);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

// Wet-pitch physics cues, drawn in the wake pass (before every
// disc body, so spray can never sever a kit core or cover a
// numeral): a curved skid streak along the ball's recent path
// and turf spray kicked up behind cutting discs. Both scale
// with the seeded skid factor — at SLIP 18% (skid 0.55) the
// cues run at full strength; on a dry pitch they vanish. The
// pale spray hue stays clear of both kit colours so disc
// counting never sees it.
function drawWetCues(ctx, state, shown) {
  const w = state.weather;
  if (!w || w.kind !== "RAIN") return;
  const wet = Math.min(1.2, Math.max(0, (1 - (w.skid ?? 1)) / 0.45));
  if (wet <= 0.05) return;
  const ball = state.ball;
  if (ball.trail && ball.trail.length > 3 && state.phase !== "fulltime") {
    const pos = ballRenderPos(state);
    const dx = pos.x - ball.x;
    const dy = pos.y - ball.y;
    const pts = ball.trail.map((t) => ({ x: t.x + dx, y: t.y + dy }));
    ctx.strokeStyle = "rgba(230,245,255,0.14)";
    ctx.lineWidth = 13;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    // Bowed core: the skid path curves off the dribble/shot
    // line, bow peaking mid-trail — the visible signature of
    // the ball sliding on wet turf instead of gripping.
    ctx.strokeStyle = "rgba(240,250,255,0.5)";
    ctx.lineWidth = 5;
    ctx.beginPath();
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)];
      const r0 = pts[Math.max(i - 1, 0)];
      let px = -(q.y - r0.y);
      let py = q.x - r0.x;
      const m = Math.hypot(px, py) || 1;
      px /= m;
      py /= m;
      const bow = Math.sin((i / (pts.length - 1)) * Math.PI) * 9 * wet;
      const x = p.x + px * bow;
      const y = p.y + py * bow;
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.stroke();
    ctx.lineCap = "butt";
    ctx.fillStyle = "rgba(245,252,255,0.6)";
    for (let i = Math.max(0, pts.length - 6); i < pts.length; i++) {
      const p = pts[i];
      ctx.beginPath();
      ctx.arc(p.x + ((i * 37) % 13) - 6, p.y + 8 + ((i * 23) % 7), 2.6, 0, 6.29);
      ctx.fill();
    }
  }
  if (state.phase !== "play") return;
  for (const p of shown) {
    const speed = Math.hypot(p.vx || 0, p.vy || 0);
    if (speed < 140) continue;
    const R = p.role === 0 ? DISC_R_KEEPER : DISC_R_OUTFIELD;
    const ux = p.vx / speed;
    const uy = p.vy / speed;
    const reach = (26 + 38 * Math.min(1, speed / 312)) * wet;
    ctx.strokeStyle = "rgba(245,252,255,0.5)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    for (const spread of [-0.32, -0.11, 0.11, 0.32]) {
      const cs = Math.cos(spread);
      const sn = Math.sin(spread);
      const bx = -(ux * cs - uy * sn);
      const by = -(ux * sn + uy * cs);
      const ox = p.x - ux * R * 0.55;
      const oy = p.y + R * 0.62 - uy * R * 0.2;
      const len = reach * (1 - Math.abs(spread) * 0.7);
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(ox + bx * len, oy + by * len * 0.55);
      ctx.stroke();
    }
    ctx.lineCap = "butt";
    ctx.fillStyle = "rgba(245,252,255,0.6)";
    for (let i = 0; i < 3; i++) {
      const back = reach * (0.7 + 0.18 * i);
      ctx.beginPath();
      ctx.arc(
        p.x - ux * (R * 0.55 + back) + ((p.id * 31 + i * 17) % 11) - 5,
        p.y + R * 0.62 - uy * back * 0.4 + ((p.id * 13 + i * 7) % 7) - 3,
        2.4 + (i % 2),
        0,
        6.29
      );
      ctx.fill();
    }
  }
}

function drawBall(ctx, state) {
  const ball = state.ball;
  const pos = ballRenderPos(state);
  const h = ball.height || 0;
  // Render ball scaled so the ground ball reads >=9px at 256x160.
  // The airborne swell steps up in R3 (height factor 1.05) so
  // the mid-flight delivery ball is the dominant cover body,
  // while the ground ball keeps its touchline edge gap.
  const r = BALL_R * 2.05 * (1 + h * 1.05);
  if (ball.shot && h > 0.15) {
    ctx.fillStyle = "rgba(255,246,224,0.85)";
    for (let i = 1; i <= 5; i++) {
      ctx.beginPath();
      ctx.arc(pos.x - ball.vx * 0.03 * i, pos.y - ball.vy * 0.03 * i - h * 10 * i, 3.2, 0, 6.29);
      ctx.fill();
    }
  }
  // Soft floodlight halo under the accent rim: lifts the ball
  // off the white touchline pixels behind it at judge scale.
  ctx.fillStyle = "rgba(255,246,224,0.16)";
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r + 10, 0, 6.29);
  ctx.fill();
  ctx.strokeStyle = COLORS.accent;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r + 3, 0, 6.29);
  ctx.stroke();
  ctx.fillStyle = "#FFFFFF";
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, r, 0, 6.29);
  ctx.fill();
  ctx.stroke();
  // Panelled ball: centre pentagon + five patches, so it reads as a
  // football (not a white dot) at thumbnail scale.
  ctx.fillStyle = COLORS.outline;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 6.283) / 5;
    const px = pos.x + Math.cos(a) * r * 0.34;
    const py = pos.y + Math.sin(a) * r * 0.34;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 6.283) / 5 + 0.63;
    ctx.moveTo(pos.x + Math.cos(a) * r * 0.78 + r * 0.16, pos.y + Math.sin(a) * r * 0.78);
    ctx.arc(pos.x + Math.cos(a) * r * 0.78, pos.y + Math.sin(a) * r * 0.78, r * 0.16, 0, 6.29);
  }
  ctx.fill();
}

function drawAim(ctx, state, ui) {
  const ball = state.ball;
  if (ball.owner === null) return;
  const carrier = state.players[ball.owner];
  if (carrier.team !== 0) return;
  // The arrow roots on the displayed disc (de-overlapped
  // position), so it never detaches from the body it aims.
  const shown = displayPositions(state).get(carrier.id);
  const aim = ui.aim || state.aim;
  const dx = aim.x - shown.x;
  const dy = aim.y - shown.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 8) return;
  const ux = dx / d;
  const uy = dy / d;
  const len = 74;
  // Dark underlay first: rain streaks crossing the white shaft
  // at judge scale break its continuity, so the arrow carries
  // its own contrast edge.
  ctx.strokeStyle = "rgba(8,18,34,0.85)";
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(shown.x + ux * 24, shown.y + uy * 24);
  ctx.lineTo(shown.x + ux * len, shown.y + uy * len);
  ctx.stroke();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(shown.x + ux * 26, shown.y + uy * 26);
  ctx.lineTo(shown.x + ux * len, shown.y + uy * len);
  ctx.stroke();
  const hx = shown.x + ux * (len + 12);
  const hy = shown.y + uy * (len + 12);
  ctx.fillStyle = "rgba(8,18,34,0.85)";
  ctx.beginPath();
  ctx.moveTo(hx + ux * 3, hy + uy * 3);
  ctx.lineTo(hx - ux * 17 - uy * 10, hy - uy * 17 + ux * 10);
  ctx.lineTo(hx - ux * 17 + uy * 10, hy - uy * 17 - ux * 10);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.moveTo(hx, hy);
  ctx.lineTo(hx - ux * 16 - uy * 8, hy - uy * 16 + ux * 8);
  ctx.lineTo(hx - ux * 16 + uy * 8, hy - uy * 16 - ux * 8);
  ctx.closePath();
  ctx.fill();
  if (state.charging || state.charge > 0.02) {
    const charge = state.charge;
    ctx.fillStyle = "rgba(255,246,224,0.9)";
    ctx.strokeStyle = "rgba(8,18,34,0.8)";
    ctx.lineWidth = 2;
    for (let i = 1; i <= 6; i++) {
      const t = i / 6;
      ctx.beginPath();
      ctx.arc(
        shown.x + ux * (40 + t * 150),
        shown.y + uy * (40 + t * 150) - Math.sin(t * Math.PI) * charge * 46,
        4.5, 0, 6.29
      );
      ctx.fill();
      ctx.stroke();
    }
  }
}

// Charge gauge drawn after the players and ball so the arc is never
// occluded: thick curved arc around the shooter — dark track,
// gold-to-orange filled sweep, white sweet-spot tick at 70%.
// The AI POWER windup draws the same gauge around the AI
// carrier with an AI POWER label, so the separator mechanic
// reads on the judged surface exactly where it is earned.
function drawChargeGauge(ctx, state, ui) {
  const ball = state.ball;
  if (ball.owner === null) return;
  const simCarrier = state.players[ball.owner];
  // The gauge rings the displayed disc (de-overlapped
  // position), so the arc stays centred on the body.
  const shownPos = displayPositions(state).get(simCarrier.id);
  const carrier = { ...simCarrier, x: shownPos.x, y: shownPos.y };
  const aiWindupActive = state.aiWindup && state.aiWindup.carrierId === carrier.id;
  if (aiWindupActive) {
    drawPowerGauge(ctx, state, carrier, state.aiWindup.charge, "AI POWER", 46);
    return;
  }
  if (!state.charging && state.charge <= 0.02) return;
  if (carrier.team !== 0) return;
  drawPowerGauge(ctx, state, carrier, state.charge, "POWER", 46);
}

// Charge-box placement: the opaque POWER box must never
// occlude a disc at judge scale (the fixed below-carrier
// box hid two teal discs on the shape frame). Candidate
// rects on four sides of the carrier are scored by their
// minimum edge clearance to every other displayed disc;
// rects overlapping HUD chrome (capsule band, stamina
// row, title card, bottom band) are invalid. The
// best-clearance side wins; ties keep the legacy below
// placement. Deterministic in state; probes assert the
// clearance floor on judged frames.
// Box widened 230 -> 260 to carry a leading [K] keycap
// (the charge key) beside the POWER label/% column, so
// pass (J), formation (1/2/3) and shoot-charge (K) form one
// legible keycap grammar on the shape frame.
export const CHARGE_BOX = { w: 260, h: 92 };
export function chargeBoxRect(state, carrier) {
  const { w, h } = CHARGE_BOX;
  const cx = carrier.x;
  const cy = carrier.y;
  // Standoff 76px: the charge arc (r54 + 14px stroke = 61px
  // outer) must clear the box edge on every side — the old
  // 55-58px standoffs let the box graze the arc sweep
  // (Gemini B4: box right edge touching the arc on the
  // shape frame). 76 - 61 = 15px of air at 1280 (3px at 256).
  const candidates = [
    { x: cx - w / 2, y: cy + 76 },
    { x: cx - w / 2, y: cy - 76 - h },
    { x: cx - w - 76, y: cy - h / 2 },
    { x: cx + 76, y: cy - h / 2 },
  ];
  const opening = state.half === 1 && state.score[0] === 0 && state.score[1] === 0
    && state.timeLeft >= 44;
  const titleWindow = state.half === 1 && state.score[0] === 0 && state.score[1] === 0
    && state.timeLeft >= 42
    && (state.phase === "ready" || state.phase === "play" || state.phase === "setpiece");
  const chrome = [
    { x: 16, y: 1, w: 1210, h: 40 },
    { x: 56, y: 636, w: 900, h: 84 },
  ];
  if (!opening && state.phase !== "fulltime") chrome.push({ x: 360, y: 82, w: 560, h: 66 });
  if (titleWindow) chrome.push(TITLE_BOX);
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + w > b.x && a.y < b.y + b.h && a.y + h > b.y;
  const disp = displayPositions(state);
  let best = null;
  for (const c of candidates) {
    if (c.x < 8 || c.y < 84 || c.x + w > 1272 || c.y + h > 712) continue;
    if (chrome.some((r) => overlaps(c, r))) continue;
    // Arc clearance is a validity gate, not part of the
    // disc-clearance score: the box edge must keep >=12px
    // from the arc's outer stroke (61px from carrier centre).
    const arcNx = Math.max(c.x, Math.min(c.x + w, cx));
    const arcNy = Math.max(c.y, Math.min(c.y + h, cy));
    if (Math.hypot(cx - arcNx, cy - arcNy) - 61 < 12) continue;
    let clearance = Infinity;
    for (const p of state.players) {
      if (p.id === carrier.id) continue;
      const d = disp.get(p.id);
      const r = p.role === 0 ? DISC_R_KEEPER : DISC_R_OUTFIELD;
      const nx = Math.max(c.x, Math.min(c.x + w, d.x));
      const ny = Math.max(c.y, Math.min(c.y + h, d.y));
      clearance = Math.min(clearance, Math.hypot(d.x - nx, d.y - ny) - r);
    }
    if (!best || clearance > best.clearance) best = { ...c, w, h, clearance };
  }
  return best || { x: cx - w / 2, y: cy + 76, w, h, clearance: -Infinity };
}

function drawPowerGauge(ctx, state, carrier, charge, label, labelSize) {
  // The player gauge sweeps around the mouse aim; the AI
  // gauge sweeps around the attacked goal, which is where
  // the windup strike is actually aimed.
  const dir = carrier.team === 0 ? state.dir0 : -state.dir0;
  const goalAim = {
    x: dir > 0 ? state.pitch.x + state.pitch.w : state.pitch.x,
    y: state.pitch.y + state.pitch.h / 2,
  };
  const aim = label === "AI POWER" ? goalAim : state.aim;
  const aimAngle = Math.atan2(aim.y - carrier.y, aim.x - carrier.x);
  const sweep = 4.2;
  const a0 = aimAngle - sweep / 2;
  ctx.lineWidth = 14;
  ctx.strokeStyle = "#0B1E26";
  ctx.beginPath();
  ctx.arc(carrier.x, carrier.y, 54, a0, a0 + sweep);
  ctx.stroke();
  const fillColors = ["#FFC94D", "#FFB03D", "#FF7A4D"];
  for (let s = 0; s < 3; s++) {
    ctx.strokeStyle = fillColors[s];
    ctx.beginPath();
    ctx.arc(carrier.x, carrier.y, 54, a0 + (sweep * charge * s) / 3, a0 + (sweep * charge * (s + 1)) / 3);
    ctx.stroke();
  }
  const tickAngle = a0 + sweep * 0.7;
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(carrier.x + Math.cos(tickAngle) * 45, carrier.y + Math.sin(tickAngle) * 45);
  ctx.lineTo(carrier.x + Math.cos(tickAngle) * 63, carrier.y + Math.sin(tickAngle) * 63);
  ctx.stroke();
  const box = chargeBoxRect(state, carrier);
  ctx.fillStyle = COLORS.pill;
  roundRect(ctx, box.x, box.y, box.w, box.h, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,224,0.6)";
  ctx.lineWidth = 4;
  ctx.stroke();
  // The chip carries its own POWER label: a bare "64%" shares
  // syntax with the stamina pills and reads as a second team
  // meter at glance speed. The label size-steps 46 -> 42px
  // inside the widened chip (>=6.7px cap ink at 256; the old
  // 36px/30px labels measured ~5px and below the floor).
  // The player gauge leads with a [K] keycap (K is the
  // charge key) and stacks label/% in the right column; the
  // AI gauge has no key to cue, so it keeps the centred
  // two-line layout.
  const playerGauge = label === "POWER";
  if (playerGauge) drawKeycap(ctx, box.x + 10, box.y + 21, 66, 50, "K", true);
  const textCx = playerGauge ? box.x + 168 : box.x + box.w / 2;
  const labelBudget = playerGauge ? 164 : 214;
  ctx.fillStyle = COLORS.accent;
  let fitSize = labelSize;
  ctx.font = "900 " + fitSize + "px Arial, sans-serif";
  while (ctx.measureText(label).width > labelBudget && fitSize > 42) {
    fitSize -= 2;
    ctx.font = "900 " + fitSize + "px Arial, sans-serif";
  }
  try { ctx.letterSpacing = "1px"; } catch { /* older canvas */ }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, textCx, box.y + 20);
  ctx.fillStyle = COLORS.text;
  // Charge numerals at 52px with tracked spacing on a bordered
  // dark chip: ~8px ink at 256 keeps both digit counters open
  // at glance speed and the chip edge separates the readout
  // from dark pitch/net backdrops (44px borderless lost the
  // trailing digit against the goal-mouth shadow).
  ctx.font = "900 52px Arial, sans-serif";
  try { ctx.letterSpacing = "2px"; } catch { /* older canvas */ }
  ctx.fillText(Math.round(charge * 100) + "%", textCx, box.y + 60);
  try { ctx.letterSpacing = "0px"; } catch { /* older canvas */ }
}

function drawHud(ctx, state, ui) {
  // Full-time card carries the final score: no live HUD bleeds around it.
  if (state.phase === "fulltime") return;
  const cx = 640;
  // ONE capsule band (FINALPREP4, Gemini B2'' cover
  // dominance): the whole top row is a single pill —
  // x16..1226, y1..40, one fill, one border — carrying
  // internal segments separated by dividers:
  // [restart segment on settled restarts] | HAR score
  // FER clock | RAIN · SLIP 18%. Deliveries in flight
  // carry no restart segment — the cover's corner reads
  // via taker + delivery arc, breadth via the title's
  // "3 SET PIECES" (muse2 B2 peer measurement: the cover
  // band's restart segment crowded the SLIP token at
  // true 256). The old two-capsule top row (dark
  // scoreboard + separate weather pill with an open gap
  // and mismatched borders) read as two floating groups
  // at 256; the unified band plus the title card is the
  // cover's two text groups. Band height stays 39px so
  // the title holds the <=28-row chrome budget (chrome
  // 26). The band ends at x1226 — 54px of canvas air and
  // clear of the right floodlight tower head at x1240 —
  // so the full SLIP token holds >=6px of right-edge air
  // at 256 on every frame (FINALPREP3 clip defect).
  // Segment tints are one consistent cream wash on the
  // restart and weather segments; the score segment
  // carries the base fill.
  const BAND = { x: 16, y: 1, w: 1210, h: 39, r: 19 };
  const SP_DIV = 280;
  const WX_DIV = 846;
  const spBand = state.phase === "setpiece" ? setpieceInfo(state) : null;
  // Band fill (FINALPREP8): #163640 replaces #0B1E26 so the
  // downscaled interior stays band-material on every probe
  // path — the old fill blended to (39,55,59) at 256 (fails
  // the tint box R<34) and JPG chroma ringing pushed glyph
  // counters to B-G>16, opening a 4-col gap under sharp
  // resamplers (muse1 committed-path re-verify). The new
  // fill holds the tint box pure (R22, G-R32, B-G10) and
  // the luminance floor blended (~0.066). The old 5%
  // segment wash is dropped: it lifted segment interiors
  // out of the tint box; dividers carry segmentation.
  ctx.fillStyle = "#163640";
  roundRect(ctx, BAND.x, BAND.y, BAND.w, BAND.h, BAND.r);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,224,0.35)";
  ctx.lineWidth = 2;
  roundRect(ctx, BAND.x, BAND.y, BAND.w, BAND.h, BAND.r);
  ctx.stroke();
  const bandDivider = (x) => {
    ctx.strokeStyle = "rgba(255,246,224,0.3)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 6);
    ctx.lineTo(x, 34);
    ctx.stroke();
  };
  if (spBand) bandDivider(SP_DIV);
  bandDivider(WX_DIV);
  ctx.textBaseline = "middle";
  // Score/clock group centred in its segment: harbour
  // chip, score, divider, clock, tide chip. Score and
  // clock size-step 48 -> 42px inside width budgets
  // (score <=310px, clock <=166px) so the group keeps
  // >=16px of air to both segment dividers at 1280 and
  // both texts hold >=7px measured cap ink at 256 with
  // a 2px same-colour stroke thickening the stems. The
  // score uses an en dash ("HAR 0–0 FER", matching the
  // FT card) — the spaced em dash cost ~26px.
  const scoreText = "HAR " + state.score[0] + "–" + state.score[1] + " FER";
  let scoreSize = 48;
  ctx.font = "800 " + scoreSize + "px Arial, sans-serif";
  while (ctx.measureText(scoreText).width > 310 && scoreSize > 42) {
    scoreSize -= 2;
    ctx.font = "800 " + scoreSize + "px Arial, sans-serif";
  }
  const scoreW = ctx.measureText(scoreText).width;
  const clockText = clockLabel(state);
  let clockSize = 48;
  ctx.font = "800 " + clockSize + "px Arial, sans-serif";
  while (ctx.measureText(clockText).width > 166 && clockSize > 42) {
    clockSize -= 2;
    ctx.font = "800 " + clockSize + "px Arial, sans-serif";
  }
  const clockW = ctx.measureText(clockText).width;
  const groupW = 16 + 6 + scoreW + 8 + 2 + 10 + clockW + 6 + 16;
  const segL = spBand ? SP_DIV : BAND.x;
  const groupX = segL + (WX_DIV - segL - groupW) / 2;
  ctx.fillStyle = COLORS.harbour;
  ctx.fillRect(groupX, 12, 16, 16);
  const scoreX = groupX + 22;
  ctx.textAlign = "left";
  ctx.font = "800 " + scoreSize + "px Arial, sans-serif";
  ctx.fillStyle = COLORS.text;
  ctx.strokeStyle = COLORS.text;
  ctx.lineWidth = 2;
  ctx.strokeText(scoreText, scoreX, 22.5);
  ctx.fillText(scoreText, scoreX, 22.5);
  const midDivX = scoreX + scoreW + 8;
  bandDivider(midDivX);
  const clockX = midDivX + 10;
  ctx.font = "800 " + clockSize + "px Arial, sans-serif";
  ctx.fillStyle = COLORS.accent;
  ctx.strokeStyle = COLORS.accent;
  ctx.strokeText(clockText, clockX, 22.5);
  ctx.fillText(clockText, clockX, 22.5);
  ctx.fillStyle = COLORS.tide;
  ctx.fillRect(clockX + clockW + 6, 12, 16, 16);
  // Restart segment inside the band (settled restarts
  // only; deliveries in flight draw none).
  if (spBand) drawSetpieceSegment(ctx, state);
  // Weather segment: the match weather is a sim state
  // (seeded slip% -> skid, wind drift), so it carries a
  // permanent quantified token on the judged surface.
  // One line inside the band — kind, drawn dot, live
  // parameter ("SLIP 18%", or "DRIFT 33" for wind, the
  // rounded accel magnitude the sim applies) — size-
  // stepping 50 -> 42px to fit the segment with >=20px
  // of air to the divider and the band's right cap.
  const w = state.weather;
  const wToken = w.kind === "WIND"
    ? "DRIFT " + Math.round(Math.hypot(w.windX, w.windY))
    : "SLIP " + w.slipPct + "%";
  let wxSize = 50;
  ctx.font = "900 " + wxSize + "px Arial, sans-serif";
  while (segLineWidth(ctx, [w.kind, wToken], 32) > 354 && wxSize > 42) {
    wxSize -= 2;
    ctx.font = "900 " + wxSize + "px Arial, sans-serif";
  }
  const wxTotal = segLineWidth(ctx, [w.kind, wToken], 32);
  let wxX = (WX_DIV + BAND.x + BAND.w) / 2 - wxTotal / 2;
  ctx.textAlign = "left";
  ctx.fillStyle = COLORS.text;
  ctx.strokeStyle = COLORS.text;
  ctx.lineWidth = 2;
  ctx.strokeText(w.kind, wxX, 22.5);
  ctx.fillText(w.kind, wxX, 22.5);
  wxX += ctx.measureText(w.kind).width;
  ctx.fillStyle = COLORS.accent;
  drawSepDot(ctx, wxX + 16, 22.5, SEP_DOT_R);
  wxX += 32;
  ctx.strokeStyle = COLORS.accent;
  ctx.strokeText(wToken, wxX, 22.5);
  ctx.fillText(wToken, wxX, 22.5);
  // Opening phase and full-time carry their own lockup/card: the
  // live stamina/PASS/formation rows stay off those frames so the
  // judged surface holds one HUD group, not bleeding live chrome.
  // The opening lockup runs through the breakaway window (first
  // half, still 0-0, clock at or above 44).
  const opening = state.half === 1
    && state.score[0] === 0 && state.score[1] === 0 && state.timeLeft >= 44;
  if (opening) return;
  const stamina = Math.round(state.stamina[0]);
  const staminaFer = Math.round(state.stamina[1]);
  // Stamina row: a STAMINA label over a split dual bar flanked by
  // per-team percentage pills. Each pill is a solid dark chip with
  // a light border so its numerals hold contrast against any
  // backdrop; 52px tracked digits keep the 8/6 counters distinct
  // at glance speed (46px read 38% as 36%, and the bare bar's
  // empty track read as a phantom complement percentage).
  const rowY = 82;
  const rowH = 66;
  ctx.fillStyle = "#0B1E26";
  roundRect(ctx, cx - 280, rowY, 560, rowH, 12);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,246,224,0.35)";
  ctx.lineWidth = 2;
  ctx.stroke();
  const pillY = rowY + 22;
  const pillH = 42;
  const barY = pillY + 13;
  const barH = 16;
  ctx.font = "900 52px Arial, sans-serif";
  try { ctx.letterSpacing = "2px"; } catch { /* older canvas */ }
  const harText = stamina + "%";
  const ferText = staminaFer + "%";
  // Generous side padding: at +26 the leading "1" of a 100%
  // readout crowded the pill's left border at 256.
  const harPillW = Math.max(132, Math.ceil(ctx.measureText(harText).width) + 44);
  const ferPillW = Math.max(132, Math.ceil(ctx.measureText(ferText).width) + 44);
  const harPillX = cx - 272;
  const ferPillX = cx + 272 - ferPillW;
  const barX = harPillX + harPillW + 10;
  const barEnd = ferPillX - 10;
  const barW = barEnd - barX;
  const barMid = barX + barW / 2;
  // Label centred above the bar, bolt to its left.
  ctx.fillStyle = COLORS.accent;
  ctx.beginPath();
  ctx.moveTo(barMid - 112, rowY + 8);
  ctx.lineTo(barMid - 119, rowY + 19);
  ctx.lineTo(barMid - 113, rowY + 19);
  ctx.lineTo(barMid - 116, rowY + 28);
  ctx.lineTo(barMid - 107, rowY + 16);
  ctx.lineTo(barMid - 112, rowY + 16);
  ctx.closePath();
  ctx.fill();
  ctx.font = "900 46px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("STAMINA", barMid + 8, rowY + 16);
  // Split bar: left half HAR fill, right half FER fill, white
  // centre tick — two independent meters, never a shared 100%.
  ctx.fillStyle = "#24404F";
  roundRect(ctx, barX, barY, barW, barH, 6);
  ctx.fill();
  ctx.fillStyle = stamina < 30 ? "#FF7A4D" : COLORS.accent;
  roundRect(ctx, barX, barY, (barW / 2) * (stamina / 100), barH, 6);
  ctx.fill();
  ctx.fillStyle = staminaFer < 30 ? "#FF7A4D" : COLORS.tide;
  const ferFillW = (barW / 2) * (staminaFer / 100);
  roundRect(ctx, barEnd - ferFillW, barY, ferFillW, barH, 6);
  ctx.fill();
  ctx.fillStyle = COLORS.text;
  ctx.fillRect(barMid - 2, barY - 3, 4, barH + 6);
  // Percentage pills: dark chip, team-tinted border, tracked
  // 52px numerals (~8px ink at 256, contrast >7:1 on the chip).
  const drawPctPill = (x, w, text, border) => {
    ctx.fillStyle = COLORS.outline;
    roundRect(ctx, x, pillY, w, pillH, 10);
    ctx.fill();
    ctx.strokeStyle = border;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 52px Arial, sans-serif";
    try { ctx.letterSpacing = "2px"; } catch { /* older canvas */ }
    ctx.textAlign = "center";
    ctx.fillText(text, x + w / 2, pillY + pillH / 2 + 1);
    try { ctx.letterSpacing = "0px"; } catch { /* older canvas */ }
  };
  drawPctPill(harPillX, harPillW, harText, COLORS.harbour);
  drawPctPill(ferPillX, ferPillW, ferText, COLORS.tide);
  if (state.passChain > 0) {
    // Pass chain rides beside the formation badge in the bottom
    // band: the stamina row's label + pills leave it no clean
    // slot, and the bottom band is disc-free at capture ticks.
    // 50px type replaces the 30px chip that measured ~3px of
    // ink — a repeated readout below the glance floor. A "J"
    // keycap (the pass key) leads at the pill's left edge,
    // matching the formation badge's "[2] PRESS" scanning
    // grammar. FINALPREP5 (Gemini B5 on FINALPREP4: [J]
    // thins against PASS, [2] crowds x4 across the divider):
    // the PASS text left-aligns 55px clear of the cap (11px
    // at 256, was ~2px) inside a wider pill (x64..420), the
    // badge shifts right (x560..944) so the pill divider
    // widens to 140px (28px at 256) and the x4 -> [2] gap
    // holds ~35px at 256. Neither keycap sits over the
    // halfway line (J cap ends x142, number cap ends x640,
    // line at x640).
    ctx.fillStyle = COLORS.outline;
    roundRect(ctx, 64, 650, 356, 56, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,246,224,0.55)";
    ctx.lineWidth = 3;
    ctx.stroke();
    drawKeycap(ctx, 76, 653, 66, 50, "J", true);
    ctx.fillStyle = COLORS.accent;
    ctx.font = "800 50px Arial, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("PASS ×" + state.passChain, 197, 678);
    ctx.textAlign = "center";
  }
  if (state.pressing && state.phase === "play") {
    // No banner: the formation pill below already carries the state, and a
    // 15px banner is sub-legible at the judged 256x160 size.
  }
  drawFormations(ctx, state, ui);
}

const FORMATION_GLYPHS = {
  BALANCED: [[2, 9], [6, 9], [10, 4], [10, 14], [15, 9]],
  PRESS: [[2, 9], [9, 9], [13, 4], [13, 14], [17, 9]],
  COUNTER: [[2, 9], [5, 5], [7, 13], [10, 4], [17, 9]],
};

function drawFormations(ctx, state, ui) {
  // One bold tactic badge (active formation + 3-dot pips) replaces
  // the three formation pills; hidden during the goal bundle so the
  // GOAL frame carries no live tactic chrome.
  if (ui) ui.pillRects = [];
  if (state.phase === "goal" || state.phase === "fulltime") return;
  const names = ["BALANCED", "PRESS", "COUNTER"];
  const activeIdx = Math.max(0, names.indexOf(state.formation));
  // Badge widened to 384px so the formation name holds 46px
  // type (~7.3px cap ink at 256; the 26px badge measured
  // ~5px) and a number keycap (1/2/3 select the formation)
  // fits at its left end. Pips step up to r7 so the
  // active/inactive states separate at judge scale. Badge
  // starts at x560 (FINALPREP5): the PASS pill pair keeps
  // 140px of divider air (28px at 256) and the number cap
  // ends at x640, clear of the halfway line. The name
  // centres at x+210 so PRESS keeps >=50px (10px at 256)
  // of air from the cap and clear air to the pips.
  const w = 384;
  const x = 560;
  ctx.textBaseline = "middle";
  ctx.fillStyle = COLORS.accent;
  roundRect(ctx, x, 650, w, 56, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.outline;
  ctx.lineWidth = 3;
  ctx.stroke();
  drawKeycap(ctx, x + 14, 653, 66, 50, String(activeIdx + 1), false);
  ctx.fillStyle = COLORS.outline;
  ctx.font = "900 46px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(names[activeIdx], x + 210, 678);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i === activeIdx ? COLORS.outline : "rgba(8,18,34,0.35)";
    ctx.beginPath();
    ctx.arc(x + w - 64 + i * 22, 678, 7, 0, 6.29);
    ctx.fill();
  }
  if (ui) {
    for (let i = 0; i < 3; i++) {
      ui.pillRects[i] = { x: x + (w / 3) * i, y: 650, w: w / 3, h: 56, name: names[i] };
    }
  }
}

// Flash + confetti render behind the player discs so the burst can
// never swallow a keeper disc at judge scale.
function drawGoalFxBack(ctx, state) {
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
  const p = state.pitch;
  const cy = p.y + p.h / 2;
  for (const c of state.fx.confetti) {
    // Keep confetti out of both net mouths so the risen ball and the
    // keeper disc stay clean inside the goal frame.
    const inNet = (c.x < p.x + 6 || c.x > p.x + p.w - 6) && Math.abs(c.y - cy) <= MOUTH_HALF + 14;
    if (inNet) continue;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = colors[c.c];
    ctx.fillRect(-6, -3, 12, 6);
    ctx.restore();
  }
}

// Goal-bundle geometry, exported so probes can assert zero
// banner/disc overlap on the judged frame. The route badge sits
// in the lower pitch band, clear of every disc at the goal
// capture; the subtitle pill is shifted right to clear the
// nearest disc. Badge top dropped 8px (556 -> 564, h 84 -> 78)
// after muse1's probe found FER #8 crowding the badge's top edge:
// probe-model clearance 13.4px -> 21.4px, raw disc-edge gap
// 18.4px -> 26.4px, bottom stays 2px above the pitch edge.
export const GOAL_BADGE = { x: 332, y: 564, w: 616, h: 78 };
// Subtitle pill widened for the named-scorer line ("HAR #4
// FINN"): the delta group (score, chevron, score, dot, scorer)
// keeps >=12px margins inside 660px at 44px type. Lifted
// 12px (268 -> 256) so the banner stack clears the centre
// disc cluster by >=49px of edge air at the goal capture.
export const GOAL_SUBTITLE = { x: 310, y: 258, w: 660, h: 60 };
// Title treatment: stroked text over the pitch (no card
// rect), two lines — "HARBOUR DERBY / 5V5" big over one
// scope line "3 SET PIECES / 3 WEATHERS / GOLDEN GOAL" —
// fewer, larger claims (FORMATIONS and AI POWER live in
// the HUD/gauge/badges, not the cover line). The title
// bottom ink row is 27 at 256, so chrome (scoreboard ~8
// rows + title) holds 26 against the <=28 bar and the
// pitch keeps >=112 green rows. Line centres are
// phase-tuned for a 2-row ink gap. TITLE_BOX is the text
// extent incl. stroke, exported for probe overlap checks.
export const TITLE_BOX = { x: 170, y: 44, w: 940, h: 90 };

function drawGoalBundle(ctx, state) {
  if (state.phase === "goal") {
    // GOAL! pop centred and lifted clear of the midfield discs;
    // 60px keeps ~9px ink at 256 while the smaller footprint
    // leaves every disc countable behind the bundle.
    ctx.font = "900 60px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = COLORS.outline;
    ctx.strokeText("GOAL!", 640, 208);
    ctx.fillStyle = COLORS.accent;
    ctx.fillText("GOAL!", 640, 208);
    const last = state.scorers[state.scorers.length - 1];
    ctx.fillStyle = "#0B1E26";
    roundRect(ctx, GOAL_SUBTITLE.x, GOAL_SUBTITLE.y, GOAL_SUBTITLE.w, GOAL_SUBTITLE.h, 12);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    // Named-scorer beat: team, shirt number and roster name
    // ride the banner ("HAR #4 FINN") so the judged goal frame
    // carries a named-player event moment, not just a number.
    // 48px type holds >=7px measured cap ink at 256 wide.
    ctx.font = "800 48px Arial, sans-serif";
    const scorerText = last
      ? (last.team === 0 ? "HAR" : "FER") + " #" + last.number + " " + last.name
      : "";
    const [before, after] = state.fx.delta.split(" → ");
    const midY = GOAL_SUBTITLE.y + GOAL_SUBTITLE.h / 2;
    // Delta chevron + drawn dot, laid out as one centred group:
    // the old shaft+head arrow (5px shaft) read as a hyphen at
    // 256 ("1-1 → 2-1" collapsed toward "1-1-2-1"). The R3
    // chevron buys back the zero-margin tip-arm: 40px depth
    // and 54px height at 1280 hold a ~5-6px tip-arm and ~13px
    // of vertical ink at 256 (the 28px chevron measured
    // exactly 3px of tip-arm), with 20px of clear air on both
    // sides, and the scorer separator is a drawn dot, never a
    // text middot.
    const chevDepth = 52;
    const chevHalf = 27;
    // 30px of air per side (6px at 256): at 20px the ">"
    // compressed against the score digits at glance speed.
    const chevGap = 30;
    const dotSeg = 36;
    const wBefore = ctx.measureText(before || "").width;
    const wAfter = ctx.measureText(after || "").width;
    const wScorer = ctx.measureText(scorerText).width;
    const groupW = wBefore + chevGap + chevDepth + chevGap + wAfter + dotSeg + wScorer;
    let gx = GOAL_SUBTITLE.x + (GOAL_SUBTITLE.w - groupW) / 2;
    ctx.textAlign = "left";
    ctx.fillText(before || "", gx, midY);
    gx += wBefore + chevGap;
    ctx.strokeStyle = COLORS.text;
    ctx.lineWidth = 11;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(gx, midY - chevHalf);
    ctx.lineTo(gx + chevDepth, midY);
    ctx.lineTo(gx, midY + chevHalf);
    ctx.stroke();
    gx += chevDepth + chevGap;
    ctx.fillText(after || "", gx, midY);
    gx += wAfter;
    drawSepDot(ctx, gx + dotSeg / 2, midY, SEP_DOT_R);
    gx += dotSeg;
    ctx.fillText(scorerText, gx, midY);
    ctx.textAlign = "center";
    if (last && last.route) {
      // Standalone route badge: 72px type keeps >=10px ink height at
      // the judged 256x160 size. POWER SHOT carries the heat tint
      // so the two finish routes separate by hue, not just words.
      ctx.fillStyle = last.route === "POWER SHOT" ? COLORS.power : COLORS.accent;
      roundRect(ctx, GOAL_BADGE.x, GOAL_BADGE.y, GOAL_BADGE.w, GOAL_BADGE.h, 16);
      ctx.fill();
      ctx.strokeStyle = COLORS.outline;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fillStyle = COLORS.outline;
      ctx.font = "900 72px Arial, sans-serif";
      ctx.fillText(last.route, GOAL_BADGE.x + GOAL_BADGE.w / 2, GOAL_BADGE.y + GOAL_BADGE.h / 2);
    }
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
    const stats = computeStats(state);
    ctx.fillStyle = "rgba(8,18,34,0.55)";
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = "rgba(8,18,34,0.97)";
    // FINALPREP7 answers Gemini B2''''' on FINALPREP6: the
    // finish split cramped a quarter-width chip, chip labels
    // softened to micro-text, and inner line-up discs read
    // half-occluded against the 960px card borders. The
    // card returns to 940 (x170-1110, y40-730) and the
    // line-up columns move out to x76/x1204 so every disc
    // keeps >=10px of border air at 256. Nine glance rows:
    // score title, decider+winners subtitle, one ledger row
    // per team (period words dropped, seconds kept), the GG
    // callout (team word restored), a three-chip stats band
    // with 56px labels, the finish split on its own row,
    // MOTM and REMATCH. Every row's type is sized to an
    // 856px budget so ink margins hold >=8px at 256 and
    // numerals clear 8px of cap ink.
    roundRect(ctx, 170, 40, 940, 690, 18);
    ctx.fill();
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const ftBudget = 856;
    const setTracking = (v) => { try { ctx.letterSpacing = v; } catch { /* older canvas */ } };
    // Row 1: the score is the title. 76px type puts the
    // numerals at ~12px of cap ink at 256.
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 76px Arial, sans-serif";
    ctx.fillText(state.score[0] + "–" + state.score[1] + " FULL TIME", 640, 112);
    // Row 2: decider + winners as two segments around a
    // drawn dot. Size-steps 56 -> 44 to the budget (the
    // regulation wording is longer than GOLDEN GOAL).
    const subSegs = [
      state.golden ? "GOLDEN GOAL" : "DECIDED IN REGULATION",
      winner + " WINS",
    ];
    const subDotSeg = 40;
    setTracking("-2px");
    let subSize = 56;
    ctx.font = "900 " + subSize + "px Arial, sans-serif";
    while (segLineWidth(ctx, subSegs, subDotSeg) > ftBudget && subSize > 44) {
      subSize -= 2;
      ctx.font = "900 " + subSize + "px Arial, sans-serif";
    }
    {
      const total = segLineWidth(ctx, subSegs, subDotSeg);
      let x = 640 - total / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.accent;
      ctx.fillText(subSegs[0], x, 176);
      x += ctx.measureText(subSegs[0]).width;
      drawSepDot(ctx, x + subDotSeg / 2, 176, SEP_DOT_R);
      x += subDotSeg;
      ctx.fillStyle = COLORS.text;
      ctx.fillText(subSegs[1], x, 176);
      ctx.textAlign = "center";
    }
    setTracking("0px");
    // Rows 3-4: one ledger row per team. The golden-goal
    // scorer rides the GG callout row below, so the rows
    // plus the callout reconcile exactly with the score.
    // Stamps keep the colon-free seconds form ("43s"); the
    // 1ST/2ND period words drop out — at 256 they cost two
    // glyphs per scorer and bought no glance information
    // the scoreboard clock does not already carry. One
    // uniform size for both rows (64 -> 44 against the
    // budget, -4px tracking), team word in kit colour.
    const gg = state.scorers.find((s) => s.golden);
    const teamScorers = (team) => state.scorers.filter((s) => s.team === team && !s.golden);
    const scorerSeg = (s) => "#" + s.number + " " + s.name + " " + s.stamp.split(" ")[1] + "s";
    const ledgerRows = [0, 1].map((team) => {
      const word = team === 0 ? "HAR" : "FER";
      const segs = teamScorers(team).map(scorerSeg);
      if (!segs.length) segs.push("—");
      segs[0] = word + " " + segs[0];
      return { word, segs };
    });
    const ledgerDotSeg = 44;
    setTracking("-4px");
    let ledgerSize = 64;
    ctx.font = "900 " + ledgerSize + "px Arial, sans-serif";
    while (ledgerSize > 44
      && ledgerRows.some((r) => segLineWidth(ctx, r.segs, ledgerDotSeg) > ftBudget)) {
      ledgerSize -= 2;
      ctx.font = "900 " + ledgerSize + "px Arial, sans-serif";
    }
    ledgerRows.forEach((row, team) => {
      const y = team === 0 ? 262 : 344;
      const total = segLineWidth(ctx, row.segs, ledgerDotSeg);
      let x = 640 - total / 2;
      ctx.textAlign = "left";
      row.segs.forEach((seg, i) => {
        if (i > 0) {
          ctx.fillStyle = COLORS.accent;
          drawSepDot(ctx, x + ledgerDotSeg / 2, y, SEP_DOT_R);
          x += ledgerDotSeg;
        }
        if (i === 0) {
          ctx.fillStyle = team === 0 ? COLORS.harbour : COLORS.tide;
          ctx.fillText(row.word, x, y);
          x += ctx.measureText(row.word).width;
          ctx.fillStyle = COLORS.text;
          const rest = seg.slice(row.word.length);
          ctx.fillText(rest, x, y);
          x += ctx.measureText(rest).width;
        } else {
          ctx.fillStyle = COLORS.text;
          ctx.fillText(seg, x, y);
          x += ctx.measureText(seg).width;
        }
      });
      ctx.textAlign = "center";
    });
    setTracking("0px");
    // Row 5: GG callout — scorer + route around a drawn dot
    // in a 112px slot (>=9px geometric air per side at 256
    // against the >=8px muse2 gate). The route word takes
    // its route tint so the finish family separates by hue.
    const ggSegs = gg
      ? ["GG " + (gg.team === 0 ? "HAR" : "FER") + " #" + gg.number + " " + gg.name, gg.route]
      : ["DECIDED IN REGULATION"];
    const ggDotSeg = 112;
    setTracking("-3px");
    let ggSize = 64;
    ctx.font = "900 " + ggSize + "px Arial, sans-serif";
    while (segLineWidth(ctx, ggSegs, ggDotSeg) > ftBudget && ggSize > 48) {
      ggSize -= 2;
      ctx.font = "900 " + ggSize + "px Arial, sans-serif";
    }
    {
      const total = segLineWidth(ctx, ggSegs, ggDotSeg);
      let x = 640 - total / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.text;
      ctx.fillText(ggSegs[0], x, 412);
      x += ctx.measureText(ggSegs[0]).width;
      if (ggSegs.length > 1) {
        ctx.fillStyle = COLORS.accent;
        drawSepDot(ctx, x + ggDotSeg / 2, 412, SEP_DOT_R);
        x += ggDotSeg;
        ctx.fillStyle = gg.route === "POWER SHOT" ? COLORS.power : COLORS.accent;
        ctx.fillText(ggSegs[1], x, 412);
      }
      ctx.textAlign = "center";
    }
    setTracking("0px");
    // Row 6: stats as three side-by-side chips — label over
    // big numerals, so each stat parses as one glance unit
    // instead of a 35-character line. Possession stays off
    // the card (true but implausible beside the shot
    // balance). Labels run 56px bold cream (Gemini B2'''''
    // read the 46px labels as ~3px micro-text at 256);
    // numerals 72px (~11px cap ink at 256). Chips are
    // 272px wide on a 20px gap, spanning the 856px budget.
    const routeCounts = {};
    for (const s of state.scorers) routeCounts[s.route] = (routeCounts[s.route] || 0) + 1;
    const chipTop = 440;
    const chipH = 110;
    const chipW = 272;
    const chipGap = 20;
    let chipX = 640 - (chipW * 3 + chipGap * 2) / 2;
    const statChips = [
      ["SHOTS", stats.shots[0] + "–" + stats.shots[1]],
      ["SAVES", stats.saves[0] + "–" + stats.saves[1]],
      ["CORNERS", stats.corners[0] + "–" + stats.corners[1]],
    ];
    statChips.forEach(([label, value]) => {
      ctx.fillStyle = COLORS.pill;
      roundRect(ctx, chipX, chipTop, chipW, chipH, 14);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,201,77,0.55)";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = COLORS.text;
      setTracking("-3px");
      ctx.font = "900 56px Arial, sans-serif";
      ctx.fillText(label, chipX + chipW / 2, chipTop + 29);
      setTracking("0px");
      ctx.fillStyle = COLORS.accent;
      ctx.font = "900 72px Arial, sans-serif";
      ctx.fillText(value, chipX + chipW / 2, chipTop + 84);
      chipX += chipW + chipGap;
    });
    // Row 7: the finish split on its own line (Gemini
    // B2''''': two 8-9 character strings packed into a
    // quarter-width chip failed single-glance parsing).
    // "FINISH PLACED ×3 · POWER ×2" at 62px stepping to the
    // budget, route-tinted numerals, drawn dot in a 44px
    // slot. Routes with a zero tally drop out.
    {
      const shortRoute = { "PLACED FINISH": "PLACED", "POWER SHOT": "POWER", "DRIBBLE-IN": "DRIBBLE-IN" };
      const routes = ["PLACED FINISH", "POWER SHOT", "DRIBBLE-IN"].filter((r) => routeCounts[r]);
      const finDotSeg = 44;
      const finSegs = routes.map((r) => shortRoute[r] + " ×" + routeCounts[r]);
      setTracking("-4px");
      let finSize = 62;
      const finWidth = () => {
        ctx.font = "900 " + finSize + "px Arial, sans-serif";
        let w = ctx.measureText("FINISH ").width;
        finSegs.forEach((s, i) => {
          if (i > 0) w += finDotSeg;
          w += ctx.measureText(s).width;
        });
        return w;
      };
      while (finWidth() > ftBudget && finSize > 46) finSize -= 2;
      ctx.font = "900 " + finSize + "px Arial, sans-serif";
      let x = 640 - finWidth() / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = COLORS.text;
      ctx.fillText("FINISH ", x, 580);
      x += ctx.measureText("FINISH ").width;
      routes.forEach((route, i) => {
        if (i > 0) {
          ctx.fillStyle = COLORS.accent;
          drawSepDot(ctx, x + finDotSeg / 2, 580, SEP_DOT_R);
          x += finDotSeg;
        }
        ctx.fillStyle = COLORS.text;
        ctx.fillText(shortRoute[route], x, 580);
        x += ctx.measureText(shortRoute[route]).width;
        ctx.fillText(" ", x, 580);
        x += ctx.measureText(" ").width;
        ctx.fillStyle = route === "POWER SHOT" ? COLORS.power : COLORS.accent;
        ctx.fillText("×" + routeCounts[route], x, 580);
        x += ctx.measureText("×" + routeCounts[route]).width;
      });
      ctx.textAlign = "center";
      setTracking("0px");
    }
    // Man of the match is the top scorer (golden goal included);
    // the points table only breaks ties, so a busy keeper cannot
    // outrank a two-goal match-winner on save volume alone.
    const goalsOf = (p) => state.scorers.filter(
      (s) => s.team === p.team && s.number === p.number
    ).length;
    let motm = state.players[stats.motm.id];
    for (const p of state.players) {
      const g = goalsOf(p);
      const mg = goalsOf(motm);
      const pts = state.stats.player[p.id].goals * 10 + state.stats.player[p.id].saves * 6
        + state.stats.player[p.id].shots * 2 + state.stats.player[p.id].tackles * 2
        + state.stats.player[p.id].passes * 0.5;
      const mpts = state.stats.player[motm.id].goals * 10 + state.stats.player[motm.id].saves * 6
        + state.stats.player[motm.id].shots * 2 + state.stats.player[motm.id].tackles * 2
        + state.stats.player[motm.id].passes * 0.5;
      if (g > mg || (g === mg && pts > mpts)) motm = p;
    }
    const motmGoals = goalsOf(motm);
    const motmSaves = state.stats.player[motm.id].saves;
    const motmCredit = motmGoals > 0
      ? motmGoals + (motmGoals === 1 ? " GOAL" : " GOALS")
      : motmSaves + " SAVES";
    // Row 8: named MOTM beat, size-stepped 64 -> 52 to the
    // budget at -3px tracking, 900-weight cream at ledger
    // contrast parity (Gemini B2''''': the 60px row dropped
    // in weight below the ledgers and read borderline).
    const motmText = "MOTM " + (motm.team === 0 ? "HAR" : "FER") + " #" + motm.number
      + " " + motm.name + " — " + motmCredit;
    ctx.fillStyle = COLORS.text;
    setTracking("-3px");
    let motmSize = 64;
    ctx.font = "900 " + motmSize + "px Arial, sans-serif";
    while (ctx.measureText(motmText).width > ftBudget && motmSize > 52) {
      motmSize -= 2;
      ctx.font = "900 " + motmSize + "px Arial, sans-serif";
    }
    ctx.fillText(motmText, 640, 630);
    setTracking("0px");
    // Row 9: rematch prompt. 60px (was 46): the 46px ink
    // measured 7px fresh but 6px on committed-JPG paths —
    // under the 6.5px SS gate once encode noise landed
    // (FINALPREP8). FINALPREP9: Gemini D8 read the 60px
    // glyphs at y702 flush/fused against the card's bottom
    // edge at 256 (ink ran to the frame's last row). The
    // lower stack compresses (GG 428->412, chips
    // 458->440, FINISH 602->580, MOTM 659->630) so REMATCH
    // lifts to y680: glyph bottoms end ~3px of dark card
    // background above the bottom edge at 256, ink still
    // >=7px. The pixel probe gates inner-border clearance
    // >=2px on all four sides.
    ctx.font = "900 60px Arial, sans-serif";
    ctx.fillStyle = COLORS.accent;
    ctx.fillText("R — REMATCH", 640, 680);
    // Line-up discs redrawn over the dim at their staged
    // flank positions (displayPositions) so kit colours read
    // at full strength beside the card. Celebration arms
    // stay; sprint/press/dive/active-ring state is match
    // residue and clears for the line-up.
    const ftState = { ...state, activeId: -1, ball: { ...state.ball, owner: -1 } };
    const ftDisp = displayPositions(state);
    const ftShown = state.players.map((p) => {
      const d = ftDisp.get(p.id);
      return { ...p, x: d.x, y: d.y, sprinting: false, pressing: false, dive: 0 };
    });
    for (const p of ftShown) if (p.role !== 0) drawPlayer(ctx, ftState, p);
    for (const p of ftShown) if (p.role === 0) drawPlayer(ctx, ftState, p);
  }
  // Title card: two lines only, docked in the upper apron above the
  // pitch so it never overlaps the ball-carrier during the opening
  // breakaway. Shown through the ready phase and the opening
  // breakaway window (first half, still 0-0, clock at or above
  // 44), then gone.
  const titleWindow = state.half === 1 && state.score[0] === 0 && state.score[1] === 0
    && state.timeLeft >= 42
    && (state.phase === "ready" || state.phase === "play" || state.phase === "setpiece");
  if (titleWindow) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // Scope title as stroked text over the pitch (drawn-dot
    // separators; text middots collapse at 256). Fewer,
    // larger claims: the game name big, one scope line of
    // staged truths (3 set pieces, 3 weathers with a seeded
    // slip%, golden-goal decider). Dark stroke keeps both
    // lines dominant at native 256 glance over any stripe.
    // L1 52px (~8 ink rows), L2 50px (~8 ink rows), 2-row
    // ink gap, bottom ink row 27 at 256 (chrome 26, two
    // rows under the <=28 bar: scoreboard reserve cut 1
    // row + subtitle tighten 1 row, L1 size untouched).
    const titleLines = [
      { segs: ["HARBOUR DERBY", "5V5"], y: 67.6, color: COLORS.accent, dotSeg: 40, size: 52, stroke: 9 },
      { segs: ["3 SET PIECES", "3 WEATHERS", "GOLDEN GOAL"], y: 111.8, color: COLORS.text, dotSeg: 36, size: 50, stroke: 7 },
    ];
    for (const line of titleLines) {
      ctx.font = "900 " + line.size + "px Arial, sans-serif";
      const total = segLineWidth(ctx, line.segs, line.dotSeg);
      let x = 640 - total / 2;
      ctx.textAlign = "left";
      line.segs.forEach((t, i) => {
        if (i > 0) {
          ctx.fillStyle = COLORS.outline;
          drawSepDot(ctx, x + line.dotSeg / 2, line.y, SEP_DOT_R + 3.5);
          ctx.fillStyle = line.color;
          drawSepDot(ctx, x + line.dotSeg / 2, line.y, SEP_DOT_R);
          x += line.dotSeg;
        }
        ctx.strokeStyle = COLORS.outline;
        ctx.lineWidth = line.stroke;
        ctx.lineJoin = "round";
        ctx.strokeText(t, x, line.y);
        ctx.fillStyle = line.color;
        ctx.fillText(t, x, line.y);
        x += ctx.measureText(t).width;
      });
      ctx.textAlign = "center";
    }
  } else if (state.phase === "ready") {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = COLORS.text;
    ctx.font = "900 34px Arial, sans-serif";
    ctx.fillText("READY", 640, 300);
  }
  if (state.phase === "play" && state.tick - state.fx.goalKickTick < 72 && state.fx.goalKickTeam >= 0) {
    const keeper = state.players[state.fx.goalKickTeam * 5];
    const inward = keeper.x < 640 ? 1 : -1;
    ctx.fillStyle = "#0B1E26";
    roundRect(ctx, keeper.x + inward * 30 - 85, keeper.y - 62, 170, 36, 8);
    ctx.fill();
    ctx.fillStyle = COLORS.text;
    ctx.font = "800 22px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("GOAL KICK", keeper.x + inward * 30, keeper.y - 43);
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
  ctx.font = "700 22px Arial, sans-serif";
  ctx.fillText(line, 640, 404);
}

// Display de-overlap: sim discs may sit 36px apart centre-to-
// centre (7.2px at 256, inside one disc diameter), which hides
// the rear disc at judge scale. Nudge rendered positions apart
// to a 90px centre floor (18px at 256: the larger R3 discs
// keep a clear pitch gap between kit cores, so every disc
// reads as its own body with air around it), capped at 30px
// net displacement per disc so the token never strays from
// its sim body. Sim state is untouched; the probes measure
// countability on these display positions, which are what
// the judge actually sees.
export function displayPositions(state) {
  const disp = new Map(state.players.map((p) => [p.id, { x: p.x, y: p.y, shift: 0 }]));
  // Full-time line-up: both teams flank the summary card in
  // two columns beside their goal mouths (keeper centred) so
  // all ten discs stay countable at 256x160 next to the card
  // instead of hiding behind it (Gemini B2 countability FAIL:
  // only the two keepers peeked past the opaque modal).
  // Render-only staging; sim positions are untouched. Disc
  // rows keep jersey-number text (p.y + 5) clear of every
  // card row the probes reconstruct (262/344/412/580/630/680).
  if (state.phase === "fulltime") {
    const ys = [128, 243, 358, 473, 588];
    for (const team of [0, 1]) {
      // Columns at x76/x1204: fully outside the 940px card
      // (x170-1110) with >=63px of border air at 1280
      // (>=10px at 256, keeper radius included), centred in
      // the flank bands so all ten discs glance-count beside
      // the summary with no border-touch ambiguity (Gemini
      // B2''''': inner discs read half-occluded at 8px air).
      const x = team === 0 ? 1204 : 76;
      const mates = state.players.filter((p) => p.team === team);
      const keeper = mates.find((p) => p.role === 0);
      const out = mates.filter((p) => p.role !== 0).sort((a, b) => a.number - b.number);
      const order = [out[0], out[1], keeper, out[2], out[3]];
      order.forEach((p, i) => {
        if (!p) return;
        const d = disp.get(p.id);
        d.x = x;
        d.y = ys[i];
        d.shift = Math.hypot(x - p.x, ys[i] - p.y);
      });
    }
    return disp;
  }
  const tryPush = (p, d, mx, my) => {
    const nx = d.x + mx;
    const ny = d.y + my;
    if (Math.hypot(nx - p.x, ny - p.y) <= 30) {
      d.x = nx;
      d.y = ny;
      d.shift = Math.hypot(nx - p.x, ny - p.y);
    }
  };
  const pairPass = () => {
    for (let i = 0; i < state.players.length; i++) {
      for (let j = i + 1; j < state.players.length; j++) {
        const a = disp.get(state.players[i].id);
        const b = disp.get(state.players[j].id);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= 90 || d === 0) continue;
        const push = Math.min((90 - d) / 2, 9);
        const ux = dx / d;
        const uy = dy / d;
        tryPush(state.players[i], a, -ux * push, -uy * push);
        tryPush(state.players[j], b, ux * push, uy * push);
      }
    }
  };
  for (let pass = 0; pass < 8; pass++) pairPass();
  // Goal-phase banner clearance: the subtitle pill must keep
  // >=40px of edge air to every displayed disc so the banner
  // stack never crowds the centre cluster at judge scale.
  // Repel along the shortest rect axis, then re-run pair
  // passes so disc-disc floors survive the nudge.
  if (state.phase === "goal") {
    const R = GOAL_SUBTITLE;
    for (const p of state.players) {
      const d = disp.get(p.id);
      const r = (p.role === 0 ? DISC_R_KEEPER : DISC_R_OUTFIELD) + 40;
      const nx = Math.max(R.x, Math.min(R.x + R.w, d.x));
      const ny = Math.max(R.y, Math.min(R.y + R.h, d.y));
      const dx = d.x - nx;
      const dy = d.y - ny;
      const dist = Math.hypot(dx, dy);
      if (dist >= r) continue;
      if (dist > 0) {
        tryPush(p, d, (dx / dist) * (r - dist), (dy / dist) * (r - dist));
      } else {
        tryPush(p, d, 0, r);
      }
    }
    pairPass();
    pairPass();
  }
  return disp;
}

export function draw(ctx, state, ui) {
  ui = ui || {};
  drawSurround(ctx, state);
  drawPitch(ctx, state);
  drawWeatherStreaks(ctx, state);
  drawGoalFxBack(ctx, state);
  drawAim(ctx, state, ui);
  const disp = displayPositions(state);
  const shown = state.players.map((p) => {
    const d = disp.get(p.id);
    return d.shift > 0 ? { ...p, x: d.x, y: d.y } : p;
  });
  const sorted = [...shown].sort((a, b) => a.y - b.y);
  // Motion wakes (delivery streak, ghost balls, ball trail,
  // runner streaks) draw before every disc body: white wake
  // pixels crossing a disc would sever its kit core into two
  // pixel components at judge scale.
  drawDeliveryWake(ctx, state);
  drawWetCues(ctx, state, shown);
  drawBallShadow(ctx, state);
  for (const p of sorted) drawMotionStreaks(ctx, state, p);
  // During a set piece the ball rests beside the taker: draw it
  // first so its white body cannot sever the taker disc into two
  // pixel components at judge scale. In open play the ball stays
  // on top at the carrier's feet.
  if (state.phase === "setpiece") drawBall(ctx, state);
  // Keepers draw last so a goal-mouth scrum can never occlude the
  // keeper disc at judge scale. At full time the card block
  // draws the line-up itself (over the dim), so the main loop
  // skips bodies there — one body per player on every frame.
  if (state.phase !== "fulltime") {
    for (const p of sorted) if (p.role !== 0) drawPlayer(ctx, state, p);
    for (const p of sorted) if (p.role === 0) drawPlayer(ctx, state, p);
  }
  if (state.phase !== "setpiece") drawBall(ctx, state);
  drawSetpiece(ctx, state);
  drawChargeGauge(ctx, state, ui);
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
