/**
 * Shared headless solver (see verify-levels.ts).
 * Original notes: Headless level verifier.
 *   npx tsx scripts/verify-levels.ts [levelId...]
 *
 * For each level it (1) BFS-searches gravity-rotation sequences using the real
 * Matter.js simulation, acting only once the ball has settled (plus optional
 * waits for moving platforms), (2) replays the best solution from a brand-new
 * simulation to prove it wins, and (3) checks the declared par / limit.
 */
import { parseLevel } from "../lib/game/parse";
import type { LevelDef, SimStatus } from "../lib/game/types";
import { Simulation, TICK_HZ, type SimSnapshot } from "../lib/game/simulation";

export interface Action {
  wait: number; // ticks to wait (after settling) before rotating
  rot: 1 | -1;
  atStart?: boolean; // acted before the opening fall settled
}

const MAX_SETTLE_TICKS = TICK_HZ * 24;

function runUntilSettled(sim: Simulation): void {
  let n = 0;
  while (sim.status === "playing" && !sim.settled && n < MAX_SETTLE_TICKS) {
    sim.step();
    n++;
  }
}

export function solve(def: LevelDef, maxDepth: number, opts: { settleOnly?: boolean } = {}) {
  const parsed = parseLevel(def);
  const sim = new Simulation(parsed);
  const hasMovers = parsed.movers.length > 0;
  // With movers the ball is "settled" only after standing still for a whole platform cycle,
  // so waiting on a gate is automatic. Act at four phases of the cycle.
  const cycle = hasMovers ? Math.round(Math.max(...parsed.movers.map((m) => m.period)) * TICK_HZ) : 1;
  const quarter = Math.max(1, Math.round(cycle / 4));
  const waits = hasMovers ? [0, quarter, 2 * quarter, 3 * quarter] : [0];

  // Two roots: acting instantly at tick 0, or after the opening fall has settled.
  const rootFresh = sim.snapshot();
  runUntilSettled(sim);
  if (sim.status === "won") return { solution: [] as Action[], states: 1, winsImmediately: true };
  const root = sim.snapshot();
  let frontier: { snap: SimSnapshot; path: Action[]; fresh?: boolean }[] = [
    ...(opts.settleOnly ? [] : [{ snap: rootFresh, path: [] as Action[], fresh: true }]),
    { snap: root, path: [] as Action[] },
  ];
  const seen = new Set<string>();
  const key = (s: SimSnapshot) =>
    `${Math.round(s.x)},${Math.round(s.y)},${s.dir},${hasMovers ? Math.floor((s.tick % cycle) / quarter) : 0}`;
  seen.add(key(root));
  let states = 1;

  for (let depth = 0; depth < maxDepth; depth++) {
    const next: typeof frontier = [];
    for (const node of frontier) {
      for (const wait of waits) {
        for (const rot of [1, -1] as const) {
          sim.restore(node.snap);
          for (let i = 0; i < wait && sim.status === "playing"; i++) sim.step();
          if (sim.status !== "playing") continue;
          sim.rotate(rot);
          runUntilSettled(sim);
          states++;
          const path = [...node.path, { wait, rot, ...(node.fresh && node.path.length === 0 ? { atStart: true } : {}) }];
          const st = sim.status as SimStatus;
          if (st === "won") return { solution: path, states };
          if (st === "dead") continue;
          const snap = sim.snapshot();
          const k = key(snap);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push({ snap, path });
        }
      }
    }
    frontier = next;
    if (!frontier.length) break;
  }
  sim.destroy();
  return { solution: null as Action[] | null, states };
}

/** Replay from scratch, no snapshots, exactly like a player acting after the ball settles. */
export function replay(def: LevelDef, actions: Action[]): { won: boolean; moves: number; firstGoalAfterMove: number } {
  const sim = new Simulation(parseLevel(def));
  if (!actions[0]?.atStart) runUntilSettled(sim);
  let moves = 0;
  for (const a of actions) {
    if (sim.status !== "playing") break;
    for (let i = 0; i < a.wait && sim.status === "playing"; i++) sim.step();
    if (sim.status !== "playing") break;
    sim.rotate(a.rot);
    moves++;
    runUntilSettled(sim);
  }
  const won = sim.status === "won";
  sim.destroy();
  return { won, moves, firstGoalAfterMove: moves };
}


/**
 * Timing tolerance for levels with moving parts. Each action is shifted later or
 * earlier by `delta` ticks (a human is never frame-exact); later actions are
 * re-timed to the same absolute moment. Returns the largest tested delta (ticks)
 * for which every action still wins when perturbed on its own, in both directions.
 */
export function timingTolerance(def: LevelDef, actions: Action[]): number {
  const deltas = [3, 6, 12, 18, 24, 36, 48, 60];
  const cycle = Math.round(Math.max(...(def.movers ?? []).map((m) => m.period), 1) * TICK_HZ);
  // Absolute action ticks in the reference run.
  const ref = new Simulation(parseLevel(def));
  const abs: number[] = [];
  if (!actions[0]?.atStart) runUntilSettled(ref);
  for (const a of actions) {
    for (let i = 0; i < a.wait && ref.status === "playing"; i++) ref.step();
    abs.push(ref.tick);
    ref.rotate(a.rot);
    runUntilSettled(ref);
  }
  ref.destroy();
  let best = 0;
  for (const d of deltas) {
    let allOk = true;
    for (let k = 0; k < actions.length && allOk; k++) {
      for (const sign of [1, -1]) {
        const sim = new Simulation(parseLevel(def));
        if (!actions[0]?.atStart) runUntilSettled(sim);
        for (let j = 0; j < actions.length && sim.status === "playing"; j++) {
          let target = abs[j] + (j === k ? sign * d : 0);
          while (target < sim.tick) target += cycle; // keep the same phase of the platform cycle
          if (j === k && target < sim.tick) target = sim.tick;
          while (sim.tick < target && sim.status === "playing") sim.step();
          if (sim.status !== "playing") break;
          sim.rotate(actions[j].rot);
          runUntilSettled(sim);
        }
        const won = sim.status === "won";
        sim.destroy();
        if (!won) {
          allOk = false;
          break;
        }
      }
    }
    if (!allOk) break;
    best = d;
  }
  return best;
}

/**
 * Scripted verification for the rider/elevator level, where "wait until the ball
 * stops" has no meaning because the ball rides a moving platform.
 * Policy (3 turns): fall out of the chute, turn right at tick T1, wait for the
 * ball to stop at the pit wall, turn down onto the platform, wait T2 ticks,
 * turn right. Two timing windows matter: T1 (the platform must be out of the
 * way) and T2 (the platform must be at the top). Both are swept over a full
 * platform cycle; the report gives each window's width at the best setting.
 */
export function elevatorWindow(def: LevelDef): { moves: number; window1Ms: number; window2Ms: number; winRatio: number } {
  const cycle = Math.round(def.movers![0].period * TICK_HZ);
  const s1 = 12;
  const s2 = 6;
  const cyclicRun = (wins: boolean[]) => {
    let best = 0;
    let run = 0;
    const n = wins.length;
    for (let i = 0; i < n * 2; i++) {
      run = wins[i % n] ? Math.min(n, run + 1) : 0;
      best = Math.max(best, run);
    }
    return best;
  };
  const settleCap = (sim: Simulation, cap: number) => {
    let n = 0;
    let still = 0;
    while (sim.status === "playing" && n++ < cap) {
      sim.step();
      still = sim.speed < 0.04 ? still + 1 : 0;
      if (still >= 24) return true;
    }
    return false;
  };

  const winGrid: boolean[][] = [];
  for (let T1 = 70; T1 < 70 + cycle; T1 += s1) {
    const sim = new Simulation(parseLevel(def));
    while (sim.tick < T1) sim.step();
    sim.rotate(-1); // right
    const row: boolean[] = [];
    if (sim.status === "playing" && settleCap(sim, 600) && sim.status === "playing") {
      sim.rotate(1); // down onto the platform
      const snap = sim.snapshot();
      for (let t = 0; t < cycle; t += s2) {
        sim.restore(snap);
        for (let i = 0; i < t && sim.status === "playing"; i++) sim.step();
        if (sim.status === "playing") {
          sim.rotate(-1); // right, off the platform
          settleCap(sim, 600);
        }
        row.push((sim.status as SimStatus) === "won");
      }
    }
    sim.destroy();
    winGrid.push(row.length ? row : new Array(Math.ceil(cycle / s2)).fill(false));
  }
  const col1 = winGrid.map((r) => r.some(Boolean));
  let bestWin2 = 0;
  for (const r of winGrid) bestWin2 = Math.max(bestWin2, cyclicRun(r));
  const total = winGrid.length * winGrid[0].length;
  const wins = winGrid.reduce((a, r) => a + r.filter(Boolean).length, 0);
  return {
    moves: 3,
    window1Ms: Math.round(((cyclicRun(col1) * s1) / TICK_HZ) * 1000),
    window2Ms: Math.round(((bestWin2 * s2) / TICK_HZ) * 1000),
    winRatio: wins / total,
  };
}
