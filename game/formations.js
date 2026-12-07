// formations.js — anchor tables for the three HARBOUR formations.
// Anchors are in pitch fractions: x runs from own goal (0) to the
// attacked goal (1) for a team attacking right; the sim mirrors x for
// a team attacking left. Roles: 0 keeper, 1 defender, 2 midfielder,
// 3 midfielder, 4 forward.

export const FORMATIONS = {
  BALANCED: [
    { x: 0.04, y: 0.50 },
    { x: 0.22, y: 0.50 },
    { x: 0.42, y: 0.28 },
    { x: 0.42, y: 0.72 },
    { x: 0.64, y: 0.50 },
  ],
  PRESS: [
    { x: 0.06, y: 0.50 },
    { x: 0.44, y: 0.50 },
    { x: 0.60, y: 0.30 },
    { x: 0.60, y: 0.70 },
    { x: 0.76, y: 0.50 },
  ],
  COUNTER: [
    { x: 0.04, y: 0.50 },
    { x: 0.16, y: 0.38 },
    { x: 0.30, y: 0.62 },
    { x: 0.38, y: 0.30 },
    { x: 0.72, y: 0.50 },
  ],
};

export const FORMATION_NAMES = ["BALANCED", "PRESS", "COUNTER"];

export function anchorPoint(formation, role, pitch, dir) {
  const a = FORMATIONS[formation][role];
  const fx = dir > 0 ? a.x : 1 - a.x;
  return {
    x: pitch.x + fx * pitch.w,
    y: pitch.y + a.y * pitch.h,
  };
}
