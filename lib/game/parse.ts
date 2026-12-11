import type { Dir, ParsedLevel, LevelDef, Rect, SpikeDef, SwitchDef, PortalDef } from "./types";

export const TILE = 48;
export const COLS = 14;
export const ROWS = 10;
export const WORLD_W = COLS * TILE;
export const WORLD_H = ROWS * TILE;

const SWITCH_DIR: Record<string, Dir> = { D: 0, L: 1, U: 2, R: 3 };

function spikeHit(col: number, row: number, dir: SpikeDef["dir"]): Rect {
  const x = col * TILE;
  const y = row * TILE;
  // Hazard region = the triangle's bounding box, slightly inset so grazing a base is forgiving.
  switch (dir) {
    case "up":
      return { x: x + 8, y: y + 14, w: TILE - 16, h: TILE - 14 };
    case "down":
      return { x: x + 8, y, w: TILE - 16, h: TILE - 14 };
    case "left":
      return { x: x + 14, y: y + 8, w: TILE - 14, h: TILE - 16 };
    case "right":
      return { x, y: y + 8, w: TILE - 14, h: TILE - 16 };
  }
}

/** Merge solid tiles into as few rectangles as possible (avoids seams that snag a rolling ball). */
function mergeWalls(solid: boolean[][]): Rect[] {
  const runs: { c0: number; c1: number; r0: number; r1: number }[] = [];
  const open: Map<string, number> = new Map();
  for (let r = 0; r < ROWS; r++) {
    const rowRuns: [number, number][] = [];
    let c = 0;
    while (c < COLS) {
      if (solid[r][c]) {
        const c0 = c;
        while (c < COLS && solid[r][c]) c++;
        rowRuns.push([c0, c - 1]);
      } else c++;
    }
    const nextOpen = new Map<string, number>();
    for (const [c0, c1] of rowRuns) {
      const key = `${c0}:${c1}`;
      const idx = open.get(key);
      if (idx !== undefined) {
        runs[idx].r1 = r;
        nextOpen.set(key, idx);
      } else {
        runs.push({ c0, c1, r0: r, r1: r });
        nextOpen.set(key, runs.length - 1);
      }
    }
    open.clear();
    nextOpen.forEach((v, k) => open.set(k, v));
  }
  return runs.map((q) => ({
    x: q.c0 * TILE,
    y: q.r0 * TILE,
    w: (q.c1 - q.c0 + 1) * TILE,
    h: (q.r1 - q.r0 + 1) * TILE,
  }));
}

export function parseLevel(def: LevelDef): ParsedLevel {
  if (def.map.length !== ROWS) throw new Error(`Level ${def.id}: expected ${ROWS} rows, got ${def.map.length}`);
  const solid: boolean[][] = [];
  const spikes: SpikeDef[] = [];
  const switches: SwitchDef[] = [];
  const portalCells: Record<string, PortalDef[]> = {};
  let start: ParsedLevel["start"] | null = null;
  let exit: ParsedLevel["exit"] | null = null;

  for (let r = 0; r < ROWS; r++) {
    const line = def.map[r];
    if (line.length !== COLS) throw new Error(`Level ${def.id} row ${r}: expected ${COLS} cols, got ${line.length}`);
    solid.push([]);
    for (let c = 0; c < COLS; c++) {
      const ch = line[c];
      const cx = c * TILE + TILE / 2;
      const cy = r * TILE + TILE / 2;
      solid[r].push(ch === "#");
      if (ch === "S") start = { x: cx, y: cy };
      else if (ch === "E") exit = { x: cx, y: cy };
      else if (ch === "^") spikes.push({ col: c, row: r, dir: "up", hit: spikeHit(c, r, "up") });
      else if (ch === "v") spikes.push({ col: c, row: r, dir: "down", hit: spikeHit(c, r, "down") });
      else if (ch === "<") spikes.push({ col: c, row: r, dir: "left", hit: spikeHit(c, r, "left") });
      else if (ch === ">") spikes.push({ col: c, row: r, dir: "right", hit: spikeHit(c, r, "right") });
      else if (ch in SWITCH_DIR) switches.push({ col: c, row: r, dir: SWITCH_DIR[ch], cx, cy });
      else if ("1234".includes(ch)) {
        const pair = ch === "1" || ch === "2" ? 0 : 1;
        (portalCells[pair] ??= []).push({ pair, cx, cy });
      } else if (ch !== "." && ch !== "#") {
        throw new Error(`Level ${def.id}: unknown tile '${ch}' at ${r},${c}`);
      }
    }
  }
  if (!start) throw new Error(`Level ${def.id}: missing start`);
  if (!exit) throw new Error(`Level ${def.id}: missing exit`);
  const portals: PortalDef[] = [];
  for (const k of Object.keys(portalCells)) {
    if (portalCells[k].length !== 2) throw new Error(`Level ${def.id}: portal pair ${k} needs exactly 2 cells`);
    portals.push(...portalCells[k]);
  }
  return {
    def,
    start,
    exit,
    walls: mergeWalls(solid),
    spikes,
    switches,
    portals,
    movers: def.movers ?? [],
  };
}
