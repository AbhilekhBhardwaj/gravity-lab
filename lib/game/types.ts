/** Gravity directions, ordered clockwise on screen. 0 = down, 1 = left, 2 = up, 3 = right. */
export type Dir = 0 | 1 | 2 | 3;

export interface Vec {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A platform that slides back and forth along a smooth sine path. Units are tiles. */
export interface MoverDef {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Travel vector in tiles at the far end of the path. */
  dx: number;
  dy: number;
  /** Seconds for a full there-and-back cycle. */
  period: number;
  /** 0..1 offset into the cycle. */
  phase?: number;
}

export interface LevelDef {
  id: number;
  name: string;
  /** One-line teaching hint shown on the title card. */
  hint: string;
  /**
   * 14 columns x 10 rows.
   *  #  wall            S  ball start      E  exit portal
   *  ^ v < >  spikes pointing up/down/left/right
   *  U L D R  gravity switch (sets gravity up/left/down/right)
   *  1 2      teleport pair A      3 4      teleport pair B
   */
  map: string[];
  movers?: MoverDef[];
  /** Gravity strength multiplier (1 = normal). */
  strength?: number;
  startDir?: Dir;
  /** Best known number of gravity rotations (verified by the solver script). */
  par: number;
  /** Maximum gravity rotations allowed. */
  limit: number;
}

export interface SpikeDef {
  col: number;
  row: number;
  dir: "up" | "down" | "left" | "right";
  hit: Rect;
}

export interface SwitchDef {
  col: number;
  row: number;
  dir: Dir;
  cx: number;
  cy: number;
}

export interface PortalDef {
  pair: number;
  cx: number;
  cy: number;
}

export interface ParsedLevel {
  def: LevelDef;
  start: Vec;
  exit: Vec;
  walls: Rect[];
  spikes: SpikeDef[];
  switches: SwitchDef[];
  portals: PortalDef[];
  movers: MoverDef[];
}

export type SimStatus = "playing" | "won" | "dead";

export type SimEvent =
  | { type: "teleport"; from: Vec; to: Vec }
  | { type: "switch"; at: Vec; dir: Dir }
  | { type: "dead"; at: Vec }
  | { type: "won"; at: Vec }
  | { type: "impact"; at: Vec; speed: number };
