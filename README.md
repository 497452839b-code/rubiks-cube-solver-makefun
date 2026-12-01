# Rubik's Cube solver (make.fun rubiks-cube-solver-01)

A symmetry-reduced Kociemba two-phase 3x3x3 Rubik's Cube solver in a single
dependency-free `main.ts`, built for make.fun's "Build the best Rubik's Cube
solver" bounty.

- Reads `/input/<id>/cube.txt` (54-letter facelet string, faces U R F D L B)
  and writes `/output/<id>/solution.txt` (move string, half-turn metric).
- Engine: min2phase by Shuang Chen (cs0x7f), ported to C and compiled to
  WebAssembly (embedded base64 in `main.ts`; original JavaScript port in
  csTimer, https://github.com/cs0x7f/cstimer, `src/js/lib/min2phase.js`;
  original Java: https://github.com/cs0x7f/min2phase), plus an improvement
  pass that enumerates exact-length phase-1 prefixes across 6 views,
  collects G1 candidates across all rounds, deduplicates them, ranks by a
  phase-2 lower-bound table, and finishes with optimal phase 2. Search is
  controlled by fixed probe/node budgets only (never the clock), so two
  runs write the same bytes. Licensed under GPLv3 (see LICENSE).
- Run: `node main.ts` (Node 22+). Local practice run:
  `MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts`

On the kit's practice set it scores 835,615 (house baseline two-phase 1.0.0:
about 565,000), with solutions of 15–19 moves; on 60 random scrambles it
averages 16.48 moves.
