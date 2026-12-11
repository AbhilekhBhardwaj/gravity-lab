/** Writes settle-only solutions (act once the ball has stopped) for the browser end-to-end test. */
import { writeFileSync } from "node:fs";
import { LEVELS } from "../lib/game/levels";
import { solve } from "./solver";

const out: Record<number, string[]> = {};
for (const def of LEVELS) {
  if (def.id === 6) continue; // rider level is tested separately
  const res = solve(def, 12, { settleOnly: true });
  if (!res.solution) throw new Error(`L${def.id}: no settle-only solution`);
  out[def.id] = res.solution.map((a) => (a.rot === 1 ? "CW" : "CCW"));
  console.log(def.id, out[def.id].join(" "), `(par ${def.par})`);
}
writeFileSync(process.argv[2] ?? "solutions.json", JSON.stringify(out));
