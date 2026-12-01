// Two-phase Rubik's Cube solver (Kociemba's algorithm), built for make.fun's rubiks-cube-solver-01.
// Reads /input/<id>/cube.txt (54-letter facelet string, faces U R F D L B), writes /output/<id>/solution.txt.
// Deterministic: search budgets count nodes, never the clock, so two runs write the same bytes.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------- cubie model ----------------
// Corners: URF UFL ULB UBR DFR DLF DBL DRB (0..7). Edges: UR UF UL UB DR DF DL DB FR FL BL BR (0..11).
// A cube is {cp, co, ep, eo}. A move number m is face*3+power (faces U R F D L B; power 0 quarter, 1 half, 2 counter-quarter).
const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

function identityCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// c = c * b (corners only / edges only / both)
function mulCorners(c, b) {
  const cp = new Array(8), co = new Array(8);
  for (let to = 0; to < 8; to++) { const from = b.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + b.co[to]) % 3; }
  c.cp = cp; c.co = co;
}
function mulEdges(c, b) {
  const ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 12; to++) { const from = b.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + b.eo[to]) % 2; }
  c.ep = ep; c.eo = eo;
}
function applyMove(c, m) {
  const b = BASIC[(m / 3) | 0];
  for (let k = 0; k <= m % 3; k++) { mulCorners(c, b); mulEdges(c, b); }
}
function invertCube(c) {
  const inv = identityCube();
  for (let i = 0; i < 8; i++) { inv.cp[c.cp[i]] = i; inv.co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[c.ep[i]] = i; inv.eo[c.ep[i]] = c.eo[i]; }
  return inv;
}
const invertMove = (m) => ((m / 3) | 0) * 3 + (2 - (m % 3)) % 3;

// ---------------- facelet parsing (the kit's net: faces U R F D L B, nine facelets each, row by row) ----------------
const FACES = 'URFDLB';
const CORNER_FACELET = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGE_FACELET = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

function fromFacelets(s) {
  if (!/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = identityCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

// ---------------- coordinates ----------------
const C = [];
for (let n = 0; n <= 12; n++) { C.push(new Array(13).fill(0)); C[n][0] = 1; for (let k = 1; k <= n; k++) C[n][k] = (C[n - 1]?.[k - 1] ?? 0) + (C[n - 1]?.[k] ?? 0); }
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

function getTwist(c) { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + c.co[i]; return t; }
function setTwist(c, t) { let sum = 0; for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; } c.co[7] = (3 - (sum % 3)) % 3; }
function getFlip(c) { let f = 0; for (let i = 0; i < 11; i++) f = f * 2 + c.eo[i]; return f; }
function setFlip(c, f) { let sum = 0; for (let i = 10; i >= 0; i--) { c.eo[i] = f % 2; sum += c.eo[i]; f = (f / 2) | 0; } c.eo[11] = sum % 2; }
function getSlice(c) { let s = 0, k = 0; for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) { k++; s += C[i][k]; } return s; }
function setSlice(c, s) {
  const pos = [0, 0, 0, 0];
  let x = s;
  for (let k = 4; k >= 1; k--) { let p = k - 1; while (C[p + 1][k] <= x) p++; pos[k - 1] = p; x -= C[p][k]; }
  const isSlicePos = new Array(12).fill(false);
  for (const p of pos) isSlicePos[p] = true;
  let a = 0, b = 8;
  for (let i = 0; i < 12; i++) c.ep[i] = isSlicePos[i] ? b++ : a++;
}
function permIndex(p) {
  let idx = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) { let cnt = 0; for (let j = i + 1; j < n; j++) if (p[j] < p[i]) cnt++; idx = idx * (n - i) + cnt; }
  return idx;
}
function setPerm(p, idx) {
  const n = p.length;
  const avail = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const k = Math.floor(idx / f); idx -= k * f; p[i] = avail.splice(k, 1)[0]; }
}
const getCornerPerm = (c) => permIndex(c.cp);
const getUDEdgePerm = (c) => permIndex(c.ep.slice(0, 8));
const getSlicePerm = (c) => permIndex(c.ep.slice(8, 12).map((e) => e - 8));

// ---------------- tables ----------------
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U U2 U' D D2 D' R2 L2 F2 B2
let twistMove, flipMove, sliceMove, cornerMove, udEdgeMove, slicePermMove;
let prune1a, prune1b, prune2a, prune2b;
let cornerMove18, cornerDist;

function buildMoveTables() {
  twistMove = new Uint16Array(2187 * 18);
  for (let t = 0; t < 2187; t++) {
    const base = identityCube(); setTwist(base, t);
    for (let m = 0; m < 18; m++) { const c = cloneCube(base); applyMove(c, m); twistMove[t * 18 + m] = getTwist(c); }
  }
  flipMove = new Uint16Array(2048 * 18);
  for (let f = 0; f < 2048; f++) {
    const base = identityCube(); setFlip(base, f);
    for (let m = 0; m < 18; m++) { const c = cloneCube(base); applyMove(c, m); flipMove[f * 18 + m] = getFlip(c); }
  }
  sliceMove = new Uint16Array(495 * 18);
  for (let s = 0; s < 495; s++) {
    const base = identityCube(); setSlice(base, s);
    for (let m = 0; m < 18; m++) { const c = cloneCube(base); applyMove(c, m); sliceMove[s * 18 + m] = getSlice(c); }
  }
  cornerMove = new Uint16Array(40320 * 10);
  for (let p = 0; p < 40320; p++) {
    const base = identityCube(); setPerm(base.cp, p);
    for (let i = 0; i < 10; i++) { const c = cloneCube(base); applyMove(c, P2MOVES[i]); cornerMove[p * 10 + i] = getCornerPerm(c); }
  }
  udEdgeMove = new Uint16Array(40320 * 10);
  for (let p = 0; p < 40320; p++) {
    const base = identityCube(); const tmp = new Array(8); setPerm(tmp, p); for (let i = 0; i < 8; i++) base.ep[i] = tmp[i];
    for (let i = 0; i < 10; i++) { const c = cloneCube(base); applyMove(c, P2MOVES[i]); udEdgeMove[p * 10 + i] = getUDEdgePerm(c); }
  }
  slicePermMove = new Uint8Array(24 * 10);
  for (let p = 0; p < 24; p++) {
    const base = identityCube(); const tmp = new Array(4); setPerm(tmp, p); for (let i = 0; i < 4; i++) base.ep[8 + i] = tmp[i] + 8;
    for (let i = 0; i < 10; i++) { const c = cloneCube(base); applyMove(c, P2MOVES[i]); slicePermMove[p * 10 + i] = getSlicePerm(c); }
  }
  cornerMove18 = new Uint16Array(40320 * 18);
  for (let p = 0; p < 40320; p++) {
    const base = identityCube(); setPerm(base.cp, p);
    for (let m = 0; m < 18; m++) { const c = cloneCube(base); applyMove(c, m); cornerMove18[p * 18 + m] = getCornerPerm(c); }
  }
  cornerDist = bfsPrune(40320, 0, (idx, out) => {
    for (let m = 0; m < 18; m++) out[m] = cornerMove18[idx * 18 + m];
    return 18;
  });
}

function bfsPrune(size, start, next) {
  const table = new Uint8Array(size).fill(0xff);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  table[start] = 0; queue[tail++] = start;
  const out = new Int32Array(18);
  while (head < tail) {
    const idx = queue[head++];
    const d = table[idx] + 1;
    const n = next(idx, out);
    for (let i = 0; i < n; i++) {
      const j = out[i];
      if (table[j] === 0xff) { table[j] = d; queue[tail++] = j; }
    }
  }
  return table;
}

function buildPruneTables() {
  prune1a = bfsPrune(2187 * 495, 494, (idx, out) => {
    const t = (idx / 495) | 0, s = idx % 495;
    for (let m = 0; m < 18; m++) out[m] = twistMove[t * 18 + m] * 495 + sliceMove[s * 18 + m];
    return 18;
  });
  prune1b = bfsPrune(2048 * 495, 494, (idx, out) => {
    const f = (idx / 495) | 0, s = idx % 495;
    for (let m = 0; m < 18; m++) out[m] = flipMove[f * 18 + m] * 495 + sliceMove[s * 18 + m];
    return 18;
  });
  prune2a = bfsPrune(40320 * 24, 0, (idx, out) => {
    const p = (idx / 24) | 0, s = idx % 24;
    for (let i = 0; i < 10; i++) out[i] = cornerMove[p * 10 + i] * 24 + slicePermMove[s * 10 + i];
    return 10;
  });
  prune2b = bfsPrune(40320 * 24, 0, (idx, out) => {
    const p = (idx / 24) | 0, s = idx % 24;
    for (let i = 0; i < 10; i++) out[i] = udEdgeMove[p * 10 + i] * 24 + slicePermMove[s * 10 + i];
    return 10;
  });
}

// ---------------- search ----------------
let nodes = 0, nodeLimit = 0, aborted = false;
let bestMoves = null, bestLen = 31;
const sol1 = [];

function phase2Search(corner, ud, sp, depth, bound, prevFace, stack) {
  if (aborted) return false;
  if (++nodes > nodeLimit) { aborted = true; return false; }
  if (corner === 0 && ud === 0 && sp === 0) return true;
  if (depth === bound) return false;
  const cand = [];
  for (let i = 0; i < 10; i++) {
    const m = P2MOVES[i], face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face % 3 === prevFace % 3 && face < prevFace) continue;
    const nc = cornerMove[corner * 10 + i], nu = udEdgeMove[ud * 10 + i], ns = slicePermMove[sp * 10 + i];
    const nh = Math.max(prune2a[nc * 24 + ns], prune2b[nu * 24 + ns]);
    if (depth + 1 + nh <= bound) cand.push([nh, i, nc, nu, ns, face]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  for (const [, i, nc, nu, ns, face] of cand) {
    stack.push(P2MOVES[i]);
    if (phase2Search(nc, nu, ns, depth + 1, bound, face, stack)) return true;
    stack.pop();
    if (aborted) return false;
  }
  return false;
}

function solvePhase2(cube, maxDepth, prevFace) {
  const corner = getCornerPerm(cube), ud = getUDEdgePerm(cube), sp = getSlicePerm(cube);
  const h2 = Math.max(prune2a[corner * 24 + sp], prune2b[ud * 24 + sp]);
  for (let b = h2; b <= maxDepth && !aborted; b++) {
    const stack = [];
    if (phase2Search(corner, ud, sp, 0, b, prevFace, stack)) return stack;
  }
  return null;
}

function phase1Search(cube0, twist, flip, slice, corner, depth, bound, prevFace) {
  if (aborted) return;
  if (++nodes > nodeLimit) { aborted = true; return; }
  const h = Math.max(prune1a[twist * 495 + slice], prune1b[flip * 495 + slice]);
  if (depth + h > bound) return;
  if (depth + cornerDist[corner] >= bestLen) return;
  if (depth === bound) {
    if (twist === 0 && flip === 0 && slice === 494) {
      const cube = cloneCube(cube0);
      for (const m of sol1) applyMove(cube, m);
      const cPerm = getCornerPerm(cube), ud = getUDEdgePerm(cube), sp = getSlicePerm(cube);
      const h2 = Math.max(prune2a[cPerm * 24 + sp], prune2b[ud * 24 + sp]);
      if (depth + h2 < bestLen) {
        const p2 = solvePhase2(cube, bestLen - depth - 1, prevFace);
        if (p2 !== null) { bestMoves = sol1.concat(p2); bestLen = bestMoves.length; }
      }
    }
    return;
  }
  for (let m = 0; m < 18; m++) {
    const face = (m / 3) | 0;
    if (face === prevFace) continue;
    if (prevFace >= 0 && face % 3 === prevFace % 3 && face < prevFace) continue;
    sol1.push(m);
    phase1Search(cube0, twistMove[twist * 18 + m], flipMove[flip * 18 + m], sliceMove[slice * 18 + m], cornerMove18[corner * 18 + m], depth + 1, bound, face);
    sol1.pop();
    if (aborted) return;
  }
}

function solveOne(cube, budget) {
  nodes = 0; nodeLimit = budget; aborted = false;
  bestMoves = null; bestLen = 31;
  const twist = getTwist(cube), flip = getFlip(cube), slice = getSlice(cube);
  if (twist === 0 && flip === 0 && slice === 494) {
    const p2 = solvePhase2(cube, 30, -1);
    if (p2 !== null) { bestMoves = p2; bestLen = p2.length; }
    return bestMoves;
  }
  const lb = Math.max(prune1a[twist * 495 + slice], prune1b[flip * 495 + slice]);
  for (let d1 = lb; d1 <= 12 && d1 < bestLen && !aborted; d1++) {
    sol1.length = 0;
    phase1Search(cube, twist, flip, slice, getCornerPerm(cube), 0, d1, -1);
  }
  return bestMoves;
}

function mergeMoves(moves) {
  const out = [];
  for (const m of moves) {
    if (out.length > 0 && ((out[out.length - 1] / 3) | 0) === ((m / 3) | 0)) {
      const prev = out.pop();
      const sum = ((prev % 3) + 1 + (m % 3) + 1) % 4;
      if (sum !== 0) out.push(((m / 3) | 0) * 3 + (sum - 1));
    } else out.push(m);
  }
  return out;
}

function solve(cube, budget) {
  const half = Math.floor(budget / 2);
  let best = solveOne(cube, half);
  const inv = invertCube(cube);
  const invSol = solveOne(inv, budget - half);
  if (invSol !== null) {
    const cand = mergeMoves(invSol.slice().reverse().map(invertMove));
    if (best === null || cand.length < best.length) best = cand;
  }
  return best === null ? [] : mergeMoves(best);
}

// ---------------- axis variants (whole-cube rotations, conjugated) ----------------
// Facelet positions/normals in 3D, matching the net: U up, F toward viewer, R right.
const FACELET_POS = [];
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([c - 1, 1, r - 1, 0, 1, 0]); // U
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([1, 1 - r, 1 - c, 1, 0, 0]); // R
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([c - 1, 1 - r, 1, 0, 0, 1]); // F
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([c - 1, -1, 1 - r, 0, -1, 0]); // D
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([-1, 1 - r, c - 1, -1, 0, 0]); // L
for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) FACELET_POS.push([1 - c, 1 - r, -1, 0, 0, -1]); // B

function makeRotation(rot) {
  const key = (p) => p.join(',');
  const indexByKey = new Map(FACELET_POS.map((p, i) => [key(p), i]));
  const perm = new Array(54); // perm[dest] = source
  for (let i = 0; i < 54; i++) {
    const [x, y, z, nx, ny, nz] = FACELET_POS[i];
    const [x2, y2, z2] = rot([x, y, z]);
    const [nx2, ny2, nz2] = rot([nx, ny, nz]);
    perm[indexByKey.get(key([x2, y2, z2, nx2, ny2, nz2]))] = i;
  }
  // relabel letters so centres sit on their own faces again; faceBack maps a rotated-frame face index to the original face index
  const relabel = {};
  const faceBack = new Array(6);
  for (let f = 0; f < 6; f++) {
    const centreSrc = 9 * f + 4;
    const dest = perm.indexOf(centreSrc);
    const destFace = (dest / 9) | 0;
    relabel[FACES[f]] = FACES[destFace];
    faceBack[destFace] = f;
  }
  return { perm, relabel, faceBack };
}

const ROTATIONS = [
  null, // identity: UD axis
  makeRotation(([x, y, z]) => [x, -z, y]), // U->F: solver's UD axis = original FB axis
  makeRotation(([x, y, z]) => [y, -x, z]), // U->R: solver's UD axis = original RL axis
];

function solveString(s, budget) {
  let best = null;
  const perVariant = Math.floor(budget / ROTATIONS.length);
  for (const rot of ROTATIONS) {
    if (best !== null && best.length <= 14) break; // par is at least 14, so 14 moves already scores full points
    let s2 = s;
    if (rot !== null) {
      const out = new Array(54);
      for (let j = 0; j < 54; j++) out[j] = rot.relabel[s[rot.perm[j]]];
      s2 = out.join('');
    }
    const cube = fromFacelets(s2);
    if (cube === null) continue;
    let moves = solve(cube, perVariant);
    if (rot !== null) moves = moves.map((m) => rot.faceBack[(m / 3) | 0] * 3 + (m % 3));
    moves = mergeMoves(moves);
    if (best === null || moves.length < best.length) best = moves;
  }
  return best === null ? [] : best;
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------- main ----------------
const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const NODE_BUDGET = 35000000;
buildMoveTables();
buildPruneTables();
for (const id of readdirSync(I).sort()) {
  const s = readFileSync(join(I, id, 'cube.txt'), 'utf8').trim();
  if (fromFacelets(s) === null) throw new Error(`${id}/cube.txt names no cube`);
  const moves = solveString(s, NODE_BUDGET);
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
