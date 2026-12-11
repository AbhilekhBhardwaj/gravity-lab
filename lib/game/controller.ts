import { parseLevel, WORLD_H, WORLD_W } from "./parse";
import { COLORS, Renderer, type FrameState } from "./renderer";
import { DT, Simulation, type SimSnapshot } from "./simulation";
import { starsFor } from "./scoring";
import type { Dir, LevelDef, ParsedLevel, Vec } from "./types";

export type Phase = "playing" | "dead" | "failed" | "winning" | "won";

export interface HudState {
  moves: number;
  limit: number;
  par: number;
  dir: Dir;
  /** Cumulative quarter-turns, so the dial animates the short way round. */
  dialTurns: number;
  strength: number;
  phase: Phase;
  paused: boolean;
  canUndo: boolean;
}

export interface CompleteResult {
  moves: number;
  stars: number;
}

export interface ControllerCallbacks {
  onHud: (h: HudState) => void;
  onComplete: (r: CompleteResult) => void;
  /** Fired when the player tries to rotate with no moves left. */
  onDenied?: () => void;
}

interface HistoryEntry {
  snap: SimSnapshot;
  moves: number;
  dialTurns: number;
}

const WIN_ANIM_S = 0.95;
const STALL_FAIL_S = 5; // out of moves and still drifting (e.g. riding a platform): give up after this long

/**
 * Owns the simulation, the render loop, input and undo history for one level.
 * React never touches the canvas or the physics; it only receives HudState when
 * something discrete changes (a move, a death, pause...), never per frame.
 */
export class GameController {
  private level: ParsedLevel;
  private sim: Simulation;
  private renderer: Renderer;
  private raf = 0;
  private last = 0;
  private acc = 0;
  private renderTime = 0;
  private winT = 0;
  private sinceMove = 0;

  private phase: Phase = "playing";
  private paused = false;
  private moves = 0;
  private dialTurns: number;
  private lastDir: Dir;
  private history: HistoryEntry[] = [];
  private initial: SimSnapshot;
  private destroyed = false;

  private prevBall: Vec;
  private prevMovers: Vec[];
  private ro: ResizeObserver | null = null;
  private reduced: boolean;
  private mq: MediaQueryList | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    def: LevelDef,
    private cb: ControllerCallbacks,
  ) {
    this.level = parseLevel(def);
    this.sim = new Simulation(this.level);
    this.mq = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    this.reduced = this.mq?.matches ?? false;
    this.renderer = new Renderer(canvas, this.level, this.reduced);
    this.initial = this.sim.snapshot();
    this.dialTurns = this.sim.dir;
    this.lastDir = this.sim.dir;
    this.prevBall = { x: this.sim.x, y: this.sim.y };
    this.prevMovers = this.sim.moverBodies.map((b) => ({ x: b.position.x, y: b.position.y }));
  }

  start() {
    const parent = this.canvas.parentElement ?? this.canvas;
    const fit = () => {
      const r = parent.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return;
      this.renderer.resize(r.width, r.height, Math.min(2, window.devicePixelRatio || 1));
    };
    fit();
    this.ro = new ResizeObserver(fit);
    this.ro.observe(parent);

    window.addEventListener("keydown", this.onKey);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.canvas.addEventListener("pointerdown", this.onPointer);
    this.mq?.addEventListener?.("change", this.onMotionPref);

    this.emitHud();
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener("keydown", this.onKey);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.canvas.removeEventListener("pointerdown", this.onPointer);
    this.mq?.removeEventListener?.("change", this.onMotionPref);
    this.sim.destroy();
    this.renderer.destroy();
  }

  // ---------- actions ----------

  rotate(step: 1 | -1) {
    if (this.paused || this.phase !== "playing") return;
    if (this.moves >= this.level.def.limit) {
      this.cb.onDenied?.();
      return;
    }
    this.history.push({ snap: this.sim.snapshot(), moves: this.moves, dialTurns: this.dialTurns });
    this.moves++;
    this.sinceMove = 0;
    this.sim.rotate(step);
    this.syncDial();
    this.renderer.triggerFlash(0.35);
    this.emitHud();
  }

  undo() {
    if (this.paused) return;
    if (this.phase === "winning" || this.phase === "won") return;
    const h = this.history.pop();
    if (!h) return;
    this.restoreTo(h.snap, h.moves, h.dialTurns);
  }

  reset() {
    this.history = [];
    this.restoreTo(this.initial, 0, this.initial.dir);
  }

  setPaused(p: boolean) {
    if (this.paused === p) return;
    if (p && (this.phase === "winning" || this.phase === "won")) return;
    this.paused = p;
    if (!p) this.last = performance.now();
    this.emitHud();
  }

  togglePause() {
    this.setPaused(!this.paused);
  }

  private restoreTo(snap: SimSnapshot, moves: number, dialTurns: number) {
    this.sim.restore(snap);
    this.moves = moves;
    this.dialTurns = dialTurns;
    this.lastDir = this.sim.dir;
    this.phase = "playing";
    this.winT = 0;
    this.sinceMove = 0;
    this.acc = 0;
    this.prevBall = { x: this.sim.x, y: this.sim.y };
    this.prevMovers = this.sim.moverBodies.map((b) => ({ x: b.position.x, y: b.position.y }));
    this.renderer.triggerFlash(0.25);
    this.emitHud();
  }

  // ---------- input ----------

  private onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case "ArrowLeft":
      case "a":
      case "A":
      case "q":
      case "Q":
        if (!e.repeat) this.rotate(-1);
        break;
      case "ArrowRight":
      case "d":
      case "D":
      case "e":
      case "E":
        if (!e.repeat) this.rotate(1);
        break;
      case "z":
      case "Z":
      case "u":
      case "U":
      case "Backspace":
        if (!e.repeat) this.undo();
        break;
      case "r":
      case "R":
        if (!e.repeat && !this.paused) this.reset();
        break;
      case "p":
      case "P":
      case "Escape":
      case " ":
        if (!e.repeat) this.togglePause();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const r = this.canvas.getBoundingClientRect();
    // Left half of the playfield turns gravity counter-clockwise, right half clockwise.
    this.rotate(e.clientX - r.left < r.width / 2 ? -1 : 1);
  };

  private onVisibility = () => {
    if (document.hidden) this.setPaused(true);
  };

  private onMotionPref = () => {
    this.reduced = this.mq?.matches ?? false;
  };

  // ---------- loop ----------

  private frame = (now: number) => {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0, (now - this.last) / 1000));
    this.last = now;

    if (!this.paused) {
      this.renderTime += dt;
      this.advance(dt);
    }
    this.render(dt);
  };

  private advance(dt: number) {
    const stepSec = DT / 1000;
    if (this.phase === "playing") {
      this.acc += dt;
      let n = 0;
      while (this.acc >= stepSec && n < 12 && this.phase === "playing") {
        this.prevBall = { x: this.sim.x, y: this.sim.y };
        this.prevMovers = this.sim.moverBodies.map((b) => ({ x: b.position.x, y: b.position.y }));
        this.sim.step();
        this.acc -= stepSec;
        n++;
        this.handleSimEvents();
      }
      if (n >= 12) this.acc = 0; // tab was throttled; drop the backlog rather than spiral
      this.sinceMove += dt;
      this.syncDial();
      this.checkOutOfMoves();
    } else if (this.phase === "winning") {
      this.winT = Math.min(1, this.winT + dt / WIN_ANIM_S);
      if (this.winT >= 1) {
        this.phase = "won";
        const stars = starsFor(this.moves, this.level.def.par);
        this.emitHud();
        this.cb.onComplete({ moves: this.moves, stars });
      }
    }
  }

  private handleSimEvents() {
    for (const ev of this.sim.drainEvents()) {
      switch (ev.type) {
        case "impact":
          this.renderer.impact(ev.at.x, ev.at.y, ev.speed);
          break;
        case "teleport":
          this.renderer.burst(ev.from.x, ev.from.y, COLORS.blue, 18, 120, 0.6);
          this.renderer.burst(ev.to.x, ev.to.y, COLORS.violet, 18, 120, 0.6);
          this.renderer.triggerFlash(0.25);
          break;
        case "switch":
          this.renderer.burst(ev.at.x, ev.at.y, COLORS.violet, 16, 110, 0.6);
          this.renderer.triggerFlash(0.4);
          break;
        case "dead":
          this.renderer.burst(ev.at.x, ev.at.y, COLORS.hazard, 46, 220, 0.9);
          this.renderer.burst(ev.at.x, ev.at.y, COLORS.white, 14, 140, 0.6);
          this.renderer.hitShake(8);
          this.phase = "dead";
          this.emitHud();
          break;
        case "won":
          this.renderer.burst(ev.at.x, ev.at.y, COLORS.cyan, 56, 240, 1.1);
          this.renderer.burst(ev.at.x, ev.at.y, COLORS.violet, 28, 160, 1.2);
          this.renderer.triggerFlash(0.7);
          this.phase = "winning";
          this.winT = 0;
          this.emitHud();
          break;
      }
    }
  }

  private syncDial() {
    if (this.sim.dir === this.lastDir) return;
    let d = (this.sim.dir - this.lastDir + 4) % 4;
    if (d === 3) d = -1;
    this.dialTurns += d;
    this.lastDir = this.sim.dir;
    this.emitHud();
  }

  private checkOutOfMoves() {
    if (this.phase !== "playing" || this.moves < this.level.def.limit) return;
    if (this.sim.settled || this.sinceMove > STALL_FAIL_S) {
      this.phase = "failed";
      this.emitHud();
    }
  }

  private render(dt: number) {
    const alpha = this.phase === "playing" && !this.paused ? Math.min(1, this.acc / (DT / 1000)) : 1;
    const lerp = (a: number, b: number) => a + (b - a) * alpha;
    const fs: FrameState = {
      x: lerp(this.prevBall.x, this.sim.x),
      y: lerp(this.prevBall.y, this.sim.y),
      dir: this.sim.dir,
      alive: this.phase !== "dead",
      win: this.phase === "winning" ? this.winT : this.phase === "won" ? 1 : 0,
      movers: this.sim.moverBodies.map((b, i) => ({
        x: lerp(this.prevMovers[i]?.x ?? b.position.x, b.position.x),
        y: lerp(this.prevMovers[i]?.y ?? b.position.y, b.position.y),
      })),
      time: this.renderTime,
      frozen: this.paused,
    };
    this.renderer.draw(fs, this.paused ? 0 : dt);
  }

  private emitHud() {
    this.cb.onHud({
      moves: this.moves,
      limit: this.level.def.limit,
      par: this.level.def.par,
      dir: this.sim.dir,
      dialTurns: this.dialTurns,
      strength: this.sim.strength,
      phase: this.phase,
      paused: this.paused,
      canUndo: this.history.length > 0 && this.phase !== "winning" && this.phase !== "won",
    });
  }

  get world() {
    return { w: WORLD_W, h: WORLD_H };
  }
}
