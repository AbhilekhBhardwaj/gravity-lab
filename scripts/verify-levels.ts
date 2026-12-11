/**
 * Headless level verifier.
 *   npx tsx scripts/verify-levels.ts [levelId...]
 *
 * For each level it BFS-searches gravity-rotation sequences with the real
 * Matter.js simulation (see solver.ts), replays the best solution from a fresh
 * simulation to prove it wins, and checks the declared par / limit.
 */
import { LEVELS } from "../lib/game/levels";
import { solve, replay, timingTolerance, elevatorWindow } from "./solver";

/** Levels whose key mechanic is a rider on a moving platform: verified by a scripted policy instead of the search. */
const SCRIPTED = new Set([6]);

const ids = process.argv.slice(2).map(Number);
let failed = 0;
for (let i = 0; i < LEVELS.length; i++) {
  const def = LEVELS[i];
  if (ids.length && !ids.includes(def.id)) continue;
  const t0 = Date.now();
  if (SCRIPTED.has(def.id)) {
    const r = elevatorWindow(def);
    const ok = r.window1Ms >= 800 && r.window2Ms >= 800 && r.moves === def.par;
    if (!ok) failed++;
    console.log(
      `L${def.id} "${def.name}": ${ok ? "OK " : "FAIL"} scripted moves=${r.moves} par=${def.par} firstTurnWindow=${r.window1Ms}ms liftOffWindow=${r.window2Ms}ms (cycle ${def.movers![0].period * 1000}ms, ${(r.winRatio * 100).toFixed(0)}% of timing pairs win) ${Date.now() - t0}ms`,
    );
    continue;
  }
  const depth = Math.max(def.par + 2, 10);
  // par = optimum for a player who acts once the ball has stopped (reproducible by hand).
  const res = solve(def, depth, { settleOnly: true });
  if (!res.solution) {
    console.log(`L${def.id} "${def.name}": UNSOLVABLE (searched ${res.states} states)`);
    failed++;
    continue;
  }
  const fast = solve(def, depth); // may also act during the opening fall
  const rp = replay(def, res.solution);
  const desc = res.solution.map((a) => `${a.wait ? `wait${a.wait} ` : ""}${a.rot === 1 ? "CW" : "CCW"}`).join(", ");
  const tol = def.movers?.length ? timingTolerance(def, res.solution) : null;
  const tolTxt = tol === null ? "" : ` timing=±${Math.round((tol / 120) * 1000)}ms`;
  const parOk = res.solution.length === def.par;
  const limitOk = def.limit >= def.par + 2;
  const ok = rp.won && parOk && limitOk;
  if (!ok) failed++;
  console.log(
    `L${def.id} "${def.name}": ${ok ? "OK " : "FAIL"} settle-optimal=${res.solution.length} (instant-start optimal=${fast.solution?.length ?? "-"}) par=${def.par} limit=${def.limit} replayWon=${rp.won} states=${res.states}${tolTxt} ${Date.now() - t0}ms\n    solution: ${desc}`,
  );
}
console.log(failed ? `\n${failed} level(s) failed` : "\nAll levels verified");
process.exit(failed ? 1 : 0);
