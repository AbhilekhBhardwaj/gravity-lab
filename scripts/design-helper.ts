/**
 * Authoring aid (not part of the game). Proposes candidate maps for a given
 * theme so a designer can pick one and hand-polish it. Every candidate is
 * checked with the real physics solver, and each hazard/switch/portal must
 * actually change the optimal solution (so nothing is decoration).
 *
 *   npx tsx scripts/design-helper.ts --seed 1 --tries 400 --spikes 3 --switches 0 \
 *       --portals 0 --minpar 3 --maxpar 5 --walls 14 --strength 1
 */
import { solve } from "./solver";
import type { LevelDef, MoverDef } from "../lib/game/types";

function arg(name: string, def: number) {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : def;
}
const seed = arg("seed", 1);
const tries = arg("tries", 300);
const nSpikes = arg("spikes", 0);
const nSwitches = arg("switches", 0);
const nPortalPairs = arg("portals", 0);
const minPar = arg("minpar", 2);
const maxPar = arg("maxpar", 5);
const nWalls = arg("walls", 14);
const show = arg("show", 4);
const nMovers = arg("movers", 0);
const nGate = arg("gate", 0);
const settleOnly = arg("settle", 1) === 1;
const strengthArg = arg("strength", 1);
let curMovers: MoverDef[] = [];
let curGate: MoverDef | null = null;

let a = seed >>> 0;
function rnd() {
  a |= 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));

const R = 10;
const C = 14;

function gen(): string[][] {
  const g: string[][] = [];
  for (let r = 0; r < R; r++) {
    g.push([]);
    for (let c = 0; c < C; c++) g[r].push(r === 0 || c === 0 || r === R - 1 || c === C - 1 ? "#" : ".");
  }
  for (let i = 0; i < nWalls; i++) {
    // Clean geometry: chunky rectangles, often anchored to the outer wall.
    const w = ri(1, 4);
    const h = ri(1, 3);
    let r = ri(1, 8);
    let c = ri(1, 12);
    const anchor = ri(0, 3);
    if (anchor === 0) c = 1;
    else if (anchor === 1) c = 13 - w;
    else if (anchor === 2) r = 1;
    for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) if (rr >= 1 && rr <= 8 && cc >= 1 && cc <= 12) g[rr][cc] = "#";
  }
  curGate = null;
  if (nGate) {
    const c = ri(4, 9);
    const r = ri(1, 7);
    for (let rr = 1; rr <= 8; rr++) g[rr][c] = rr === r || rr === r + 1 ? "." : "#";
    const up = r >= 3;
    curGate = { x: c + 0.3, y: r, w: 0.4, h: 2, dx: 0, dy: up ? -2 : 2, period: 6, phase: ri(0, 3) / 4 };
  }
  const empties = () => {
    const out: [number, number][] = [];
    for (let r = 1; r <= 8; r++) for (let c = 1; c <= 12; c++) if (g[r][c] === ".") out.push([r, c]);
    return out;
  };
  const place = (ch: string) => {
    const e = empties();
    if (!e.length) return false;
    const [r, c] = e[ri(0, e.length - 1)];
    g[r][c] = ch;
    return true;
  };
  place("S");
  place("E");
  for (let i = 0; i < nSpikes; i++) {
    const e = empties().filter(([r, c]) => g[r + 1][c] === "#" || g[r - 1][c] === "#" || g[r][c + 1] === "#" || g[r][c - 1] === "#");
    if (!e.length) break;
    const [r, c] = e[ri(0, e.length - 1)];
    // Point away from an adjacent wall.
    const opts: string[] = [];
    if (g[r + 1][c] === "#") opts.push("^");
    if (g[r - 1][c] === "#") opts.push("v");
    if (g[r][c + 1] === "#") opts.push("<");
    if (g[r][c - 1] === "#") opts.push(">");
    g[r][c] = opts[ri(0, opts.length - 1)];
  }
  for (let i = 0; i < nSwitches; i++) place("UDLR"[ri(0, 3)]);
  for (let p = 0; p < nPortalPairs; p++) {
    place(p === 0 ? "1" : "3");
    place(p === 0 ? "2" : "4");
  }
  curMovers = curGate ? [curGate] : [];
  for (let i = 0; i < nMovers; i++) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const horizontalBar = rnd() < 0.5; // 2-tile bar; elevator-style if horizontal, piston-style if vertical
      const travel = ri(2, 4);
      const r = ri(1, 8);
      const c = ri(1, 12);
      const w = horizontalBar ? 2 : 0.4;
      const h = horizontalBar ? 0.4 : 2;
      const dx = horizontalBar ? 0 : travel;
      const dy = horizontalBar ? travel * (rnd() < 0.5 ? -1 : 1) : 0;
      const x0 = Math.min(c, c + dx);
      const x1 = Math.max(c + w, c + dx + w);
      const y0 = Math.min(r, r + dy);
      const y1 = Math.max(r + h, r + dy + h);
      let free = x0 >= 1 && y0 >= 1 && x1 <= 13 && y1 <= 9;
      for (let rr = Math.floor(y0); free && rr < Math.ceil(y1); rr++)
        for (let cc = Math.floor(x0); cc < Math.ceil(x1); cc++) if (g[rr][cc] !== ".") free = false;
      if (!free) continue;
      curMovers.push({ x: c, y: r, w, h, dx, dy, period: 3 + ri(0, 3), phase: ri(0, 3) / 4 });
      break;
    }
  }
  return g;
}

function toDef(g: string[][], strength = strengthArg, movers = curMovers): LevelDef {
  return { id: 0, name: "cand", hint: "", map: g.map((r) => r.join("")), par: 0, limit: 99, strength, movers };
}

function strip(g: string[][], chars: string): string[][] {
  return g.map((r) => r.map((ch) => (chars.includes(ch) ? "." : ch)));
}

function parOf(g: string[][], depth: number): number | null {
  const res = solve(toDef(g), depth, { settleOnly });
  return res.solution ? res.solution.length : null;
}

let found = 0;
for (let t = 0; t < tries && found < show; t++) {
  const g = gen();
  let sol: ReturnType<typeof solve>;
  try {
    sol = solve(toDef(g), maxPar, { settleOnly });
  } catch {
    continue;
  }
  if (!sol.solution) continue;
  const par = sol.solution.length;
  if (par < minPar || par > maxPar) continue;
  // Every feature must matter.
  let ok = true;
  const probes: [number, string][] = [
    [nSpikes, "^v<>"],
    [nSwitches, "UDLR"],
    [nPortalPairs, "1234"],
  ];
  if (nMovers) {
    const saved = curMovers;
    const without = solve(toDef(g, strengthArg, []), maxPar + 2, { settleOnly });
    const wp = without.solution ? without.solution.length : null;
    if (wp === par) ok = false;
    curMovers = saved;
  }
  const gate = curGate as MoverDef | null;
  if (nGate && gate) {
    // A permanently closed gate must hurt: unsolvable or strictly longer.
    const closed = g.map((r) => [...r]);
    const gx = Math.floor(gate.x);
    for (let rr = Math.floor(gate.y); rr < Math.floor(gate.y) + 2; rr++) closed[rr][gx] = "#";
    const saved = curMovers;
    const res = solve(toDef(closed, strengthArg, []), maxPar + 2, { settleOnly });
    if (res.solution && res.solution.length <= par) ok = false;
    curMovers = saved;
  }
  for (const [n, chars] of probes) {
    if (!n) continue;
    const without = parOf(strip(g, chars), maxPar + 2);
    if (without === par) ok = false;
  }
  if (!ok) continue;
  found++;
  console.log(`--- candidate #${found} (try ${t}) par=${par}`);
  console.log(g.map((r) => r.join("")).join("\n"));
  if (curMovers.length) console.log("movers:", JSON.stringify(curMovers));
  console.log("solution:", sol.solution.map((x) => `${x.atStart ? "t0:" : ""}${x.wait ? `w${x.wait} ` : ""}${x.rot === 1 ? "CW" : "CCW"}`).join(", "));
}
if (!found) console.log("no candidates");
