# HARBOUR DERBY · 5v5 · 2×60s Halves · 3 Formations · Golden Goal

![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)
![rank](https://make.fun/badge/best-soccer-game-20261207-1600/nurannisa41-prog/harbour-derby-20261207/rank.svg)
![reward](https://make.fun/badge/best-soccer-game-20261207-1600/nurannisa41-prog/harbour-derby-20261207/reward.svg)

Built for [make.fun](https://make.fun/c/best-soccer-game-20261207-1600).

A 2-minute floodlit 5-a-side derby on a harbour pitch: shape moves with passing and pressing, manage stamina, and settle a tied match with a golden goal while the harbour crowd roars.

## How to play

You are the Harbour Lights (amber). Move the ringed player with WASD or arrow keys.
Aim with the mouse. Pass with a click or J. Hold K to charge a shot — charge sets
height, so a low charge is a placed finish and a full charge rises toward the top
corner. Sprint with Shift, press with Q, switch player with Space, tackle with J
when defending. Keys 1, 2, 3 switch formations: BALANCED, PRESS, COUNTER.
Pause with P or Esc. Rematch with R on the full-time card.

## Match rules

Two 60-second halves with a half-time side swap. If the score is tied at full
time, golden goal decides it: the next goal wins. Side walls rebound the ball
(arcade keep-in-play rule). A ball behind the goal outside the posts gives the
defending keeper a goal kick. No fouls, offside, or set pieces in this version.

Depth comes from shaping moves: completed passes build a PASS chain, pressing
wins the ball back but drains stamina, and shots can be placed low or powered
high. The route of a goal is tagged POWER SHOT or PLACED FINISH in the score pill.

## Verification

Probes and determinism logs live in tests/. Screenshots are real renders of the
game reached by replaying a recorded input script through the simulation at a
fixed seed. Serve locally with `node serve.ts`, then open http://localhost:8080.
