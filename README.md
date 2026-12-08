# HARBOUR DERBY · 5v5 · 3 Formations · 3 Set Pieces · 3 Weathers · Golden Goal

![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)
![rank](https://make.fun/badge/best-soccer-game-20261207-1600/nurannisa41-prog/harbour-derby-20261207/rank.svg)
![reward](https://make.fun/badge/best-soccer-game-20261207-1600/nurannisa41-prog/harbour-derby-20261207/reward.svg)

Built for [make.fun](https://make.fun/c/best-soccer-game-20261207-1600).

A 2-minute floodlit 5-a-side derby on a harbour pitch: shape moves with passing and pressing, manage stamina, and settle a tied match with a golden goal while the harbour crowd roars. The Tide takes the same POWER route you do — from long range its carrier plants, charges under the AI POWER gauge, and strikes high, unless your press forces the abort or wins the ball from the planted carrier.

## How to play

You are the Harbour Lights (amber). Move the ringed player with WASD or arrow keys.
Aim with the mouse. Pass with a click or J. Hold K to charge a shot — charge sets
height, so a low charge is a placed finish and a full charge rises toward the top
corner. Sprint with Shift, press with Q, switch player with Space, tackle with J
when defending. Keys 1, 2, 3 switch formations: BALANCED, PRESS, COUNTER.
Pause with P or Esc. Rematch with R on the full-time card.

## Match rules

Two 60-second halves with a half-time side swap. If the score is tied at full
time, golden goal decides it: the next goal wins. A ball over the side line
restarts as a throw-in, a defender's last touch behind the goal gives a
corner, and a miss past the posts gives the keeper a goal kick — every
restart places its taker and the box before play resumes. Keepers dive and
stretch toward the corners, palming strong shots away for corners. Seeded
harbour weather (clear, rain, wind) changes grip and drift from match to
match, and the scoreboard names it on every frame.

Depth comes from shaping moves: completed passes build a PASS chain, pressing
wins the ball back but drains stamina, and shots can be placed low or powered
high. The POWER route is shared: a Tide carrier with an open lane charges a
long-range POWER strike on the move, paying stamina for the windup and
risking the abort or the tackle while he charges — so the same picture can
end in a rising goal, a keeper's single-read save, or a goal kick. Each goal
is tagged PLACED FINISH or POWER SHOT, set-piece deliveries (corners,
throw-ins, goal kicks) stay live until received, and the full-time card
closes the match with a scorer ledger, route counts, shots/saves/corners,
and a man of the match.

## Verification

Probes and determinism logs live in tests/. Screenshots are real renders of the
game reached by replaying a recorded input script through the simulation at a
fixed seed. Serve locally with `node serve.ts`, then open http://localhost:8080.
