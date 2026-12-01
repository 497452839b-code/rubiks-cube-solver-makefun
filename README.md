# Rubik's Cube solver (make.fun rubiks-cube-solver-01)

A two-phase (Kociemba) 3x3x3 Rubik's Cube solver in a single dependency-free
`main.ts`, built for make.fun's "Build the best Rubik's Cube solver" bounty.

- Reads `/input/<id>/cube.txt` (54-letter facelet string, faces U R F D L B)
  and writes `/output/<id>/solution.txt` (move string, half-turn metric).
- Search: Kociemba two-phase with coordinate move/pruning tables generated at
  startup, improvement search over phase-1 depths with optimal phase-2,
  corner-permutation distance pruning, the inverse cube, and all three
  phase-1 axes (whole-cube rotations). Budgets count search nodes, never
  the clock, so two runs write the same bytes.
- Run: `node main.ts` (Node 22+). Local practice run:
  `MAKEFUN_INPUT_DIR=<kit>/practice/input MAKEFUN_OUTPUT_DIR=out node main.ts`

On the kit's practice set it scores about 715,000 (house baseline
two-phase 1.0.0: about 565,000).
