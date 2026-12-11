import { BALL_R, DIR_NAMES } from "./simulation";
import { COLS, ROWS, TILE, WORLD_H, WORLD_W } from "./parse";
import type { Dir, ParsedLevel, Vec } from "./types";

/** Pure drawing code: reads state, never mutates the simulation. */

export const COLORS = {
  bg: "#04050d",
  grid: "rgba(90, 140, 255, 0.055)",
  wallFill: "#0a0f2b",
  wallEdge: "#2fd8ff",
  cyan: "#22e4ff",
  blue: "#3b82f6",
  violet: "#a65bff",
  hazard: "#ff3d78",
  white: "#eaffff",
};

export interface FrameState {
  x: number;
  y: number;
  dir: Dir;
  alive: boolean;
  /** 0..1 progress of the win animation (ball being drawn into the exit). */
  win: number;
  /** Platform centres, in the same order as level.movers. */
  movers: Vec[];
  /** Seconds since the level started (render clock; independent of physics ticks). */
  time: number;
  /** Freeze ambient motion (pause). */
  frozen: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  drag: number;
}

const GRAV: Record<Dir, Vec> = { 0: { x: 0, y: 1 }, 1: { x: -1, y: 0 }, 2: { x: 0, y: -1 }, 3: { x: 1, y: 0 } };
const PAIR_COLORS = [COLORS.blue, COLORS.violet];
const MAX_PARTICLES = 320;

export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private bgLayer: HTMLCanvasElement | null = null;
  private fgLayer: HTMLCanvasElement | null = null;
  private scale = 1;
  private particles: Particle[] = [];
  private motes: { x: number; y: number; s: number; a: number }[] = [];
  private trail: Vec[] = [];
  private shake = 0;
  private flash = 0;
  private cssW = 0;
  private cssH = 0;
  private dpr = 1;

  constructor(
    private canvas: HTMLCanvasElement,
    private level: ParsedLevel,
    private reducedMotion: boolean,
  ) {
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("2D canvas unsupported");
    this.ctx = ctx;
    let seed = 12345 + level.def.id * 977;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const n = reducedMotion ? 0 : 36;
    for (let i = 0; i < n; i++) this.motes.push({ x: rnd() * WORLD_W, y: rnd() * WORLD_H, s: 0.6 + rnd() * 1.6, a: 0.08 + rnd() * 0.2 });
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(cssW * dpr));
    this.canvas.height = Math.max(1, Math.round(cssH * dpr));
    this.scale = this.canvas.width / WORLD_W;
    this.buildStatic();
  }

  /** Walls, grid and spikes never move: render once per resize. */
  private buildStatic() {
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    const g = c.getContext("2d")!;
    g.scale(this.scale, this.scale);

    g.fillStyle = COLORS.bg;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    const vg = g.createRadialGradient(WORLD_W / 2, WORLD_H / 2, 40, WORLD_W / 2, WORLD_H / 2, WORLD_W * 0.7);
    vg.addColorStop(0, "rgba(40, 70, 190, 0.20)");
    vg.addColorStop(1, "rgba(4, 5, 13, 0)");
    g.fillStyle = vg;
    g.fillRect(0, 0, WORLD_W, WORLD_H);

    g.strokeStyle = COLORS.grid;
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 0; x <= COLS; x++) {
      g.moveTo(x * TILE + 0.5, 0);
      g.lineTo(x * TILE + 0.5, WORLD_H);
    }
    for (let y = 0; y <= ROWS; y++) {
      g.moveTo(0, y * TILE + 0.5);
      g.lineTo(WORLD_W, y * TILE + 0.5);
    }
    g.stroke();
    this.bgLayer = c;

    // Foreground (walls + spikes) is drawn after moving platforms so they can slide into walls.
    const fc = document.createElement("canvas");
    fc.width = this.canvas.width;
    fc.height = this.canvas.height;
    const f = fc.getContext("2d")!;
    f.scale(this.scale, this.scale);
    this.drawForeground(f);
    this.fgLayer = fc;
  }

  private drawForeground(g: CanvasRenderingContext2D) {
    for (const w of this.level.walls) {
      const grad = g.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
      grad.addColorStop(0, "#0d1440");
      grad.addColorStop(1, "#070a22");
      g.fillStyle = grad;
      g.fillRect(w.x, w.y, w.w, w.h);
    }
    g.save();
    g.shadowColor = COLORS.cyan;
    g.shadowBlur = 14;
    g.strokeStyle = "rgba(47, 216, 255, 0.85)";
    g.lineWidth = 2;
    for (const w of this.level.walls) g.strokeRect(w.x + 1, w.y + 1, w.w - 2, w.h - 2);
    g.restore();
    // Inner hairline for depth
    g.strokeStyle = "rgba(166, 91, 255, 0.22)";
    g.lineWidth = 1;
    for (const w of this.level.walls) g.strokeRect(w.x + 6.5, w.y + 6.5, w.w - 13, w.h - 13);

    // Spikes
    g.save();
    g.shadowColor = COLORS.hazard;
    g.shadowBlur = 12;
    g.fillStyle = COLORS.hazard;
    for (const s of this.level.spikes) {
      const cx = s.col * TILE + TILE / 2;
      const cy = s.row * TILE + TILE / 2;
      const rot = { up: 0, right: Math.PI / 2, down: Math.PI, left: -Math.PI / 2 }[s.dir];
      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      // 3 teeth, base on the bottom edge, points up
      for (let i = 0; i < 3; i++) {
        const bx = -TILE / 2 + 4 + i * ((TILE - 8) / 3);
        const bw = (TILE - 8) / 3;
        g.beginPath();
        g.moveTo(bx, TILE / 2);
        g.lineTo(bx + bw / 2, TILE / 2 - 30);
        g.lineTo(bx + bw, TILE / 2);
        g.closePath();
        g.fill();
      }
      g.restore();
    }
    g.restore();
  }

  burst(x: number, y: number, color: string, count: number, speed: number, life = 0.8) {
    const n = this.reducedMotion ? Math.ceil(count / 4) : count;
    for (let i = 0; i < n && this.particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: life * (0.6 + Math.random() * 0.6),
        max: life,
        size: 1.2 + Math.random() * 2.4,
        color,
        drag: 2.2,
      });
    }
  }

  impact(x: number, y: number, speed: number) {
    this.burst(x, y, COLORS.cyan, Math.min(10, Math.round(speed)), 60, 0.4);
    if (!this.reducedMotion) this.shake = Math.max(this.shake, Math.min(4, speed * 0.35));
  }

  triggerFlash(amount = 1) {
    if (!this.reducedMotion) this.flash = amount;
  }

  hitShake(amount: number) {
    if (!this.reducedMotion) this.shake = Math.max(this.shake, amount);
  }

  draw(f: FrameState, dt: number) {
    const ctx = this.ctx;
    const t = this.reducedMotion ? 0 : f.time;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (this.bgLayer) ctx.drawImage(this.bgLayer, 0, 0);

    ctx.save();
    ctx.scale(this.scale, this.scale);
    if (this.shake > 0.05) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
      if (!f.frozen) this.shake *= Math.pow(0.001, dt);
    }

    this.drawMotes(ctx, f, dt);
    this.drawSwitches(ctx, t);
    this.drawPortals(ctx, t);
    this.drawExit(ctx, t, f.win);
    this.drawMovers(ctx, f);
    if (this.fgLayer) ctx.drawImage(this.fgLayer, 0, 0, WORLD_W, WORLD_H);
    this.drawBall(ctx, f, dt);
    this.updateParticles(ctx, dt, f.frozen);

    ctx.restore();

    if (this.flash > 0.01) {
      ctx.fillStyle = `rgba(160, 240, 255, ${this.flash * 0.35})`;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
      if (!f.frozen) this.flash *= Math.pow(0.0005, dt);
    }
  }

  private drawMotes(ctx: CanvasRenderingContext2D, f: FrameState, dt: number) {
    if (!this.motes.length) return;
    const g = GRAV[f.dir];
    ctx.fillStyle = COLORS.cyan;
    for (const m of this.motes) {
      if (!f.frozen) {
        m.x += g.x * 14 * m.s * dt;
        m.y += g.y * 14 * m.s * dt;
        if (m.x < 0) m.x += WORLD_W;
        if (m.x > WORLD_W) m.x -= WORLD_W;
        if (m.y < 0) m.y += WORLD_H;
        if (m.y > WORLD_H) m.y -= WORLD_H;
      }
      ctx.globalAlpha = m.a;
      ctx.fillRect(m.x, m.y, 1.5 * m.s, 1.5 * m.s);
    }
    ctx.globalAlpha = 1;
  }

  private drawExit(ctx: CanvasRenderingContext2D, t: number, win: number) {
    const { x, y } = this.level.exit;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalCompositeOperation = "lighter";
    const pulse = 1 + Math.sin(t * 3) * 0.06 + win * 0.8;
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 40 * pulse);
    glow.addColorStop(0, "rgba(120, 255, 240, 0.75)");
    glow.addColorStop(0.35, "rgba(34, 228, 255, 0.28)");
    glow.addColorStop(1, "rgba(34, 228, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 40 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) {
      const r = (8 + i * 6) * pulse;
      ctx.strokeStyle = i === 1 ? COLORS.violet : COLORS.cyan;
      ctx.globalAlpha = 0.95 - i * 0.2;
      ctx.beginPath();
      const a0 = t * (i % 2 ? -2.2 : 2.6) + i;
      ctx.arc(0, 0, r, a0, a0 + Math.PI * 1.35);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPortals(ctx: CanvasRenderingContext2D, t: number) {
    for (const p of this.level.portals) {
      const col = PAIR_COLORS[p.pair % 2];
      ctx.save();
      ctx.translate(p.cx, p.cy);
      ctx.globalCompositeOperation = "lighter";
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
      glow.addColorStop(0, col + "aa");
      glow.addColorStop(1, col + "00");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 2; i++) {
        ctx.globalAlpha = 1 - i * 0.35;
        ctx.beginPath();
        const a0 = t * (i ? -3 : 3.4) + i * 2;
        ctx.ellipse(0, 0, 17 - i * 6, 17 - i * 6, 0, a0, a0 + Math.PI * 1.5);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawSwitches(ctx: CanvasRenderingContext2D, t: number) {
    // arrow pointing along each pad's gravity direction
    const rot: Record<Dir, number> = { 0: 0, 1: Math.PI / 2, 2: Math.PI, 3: -Math.PI / 2 };
    for (const s of this.level.switches) {
      ctx.save();
      ctx.translate(s.cx, s.cy);
      ctx.strokeStyle = COLORS.violet;
      ctx.shadowColor = COLORS.violet;
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.roundRect(-15, -15, 30, 30, 8);
      ctx.stroke();
      ctx.rotate(rot[s.dir]);
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const off = Math.sin(t * 4) * 2;
      for (let i = 0; i < 2; i++) {
        ctx.globalAlpha = 0.95 - i * 0.4;
        ctx.beginPath();
        ctx.moveTo(-7, -4 + i * 7 + off);
        ctx.lineTo(0, 3 + i * 7 + off);
        ctx.lineTo(7, -4 + i * 7 + off);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawMovers(ctx: CanvasRenderingContext2D, f: FrameState) {
    this.level.movers.forEach((m, i) => {
      const c = f.movers[i];
      if (!c) return;
      const w = m.w * TILE;
      const h = m.h * TILE;
      ctx.save();
      ctx.translate(c.x, c.y);
      const grad = ctx.createLinearGradient(-w / 2, 0, w / 2, 0);
      grad.addColorStop(0, "#3b4bff");
      grad.addColorStop(1, "#a65bff");
      ctx.shadowColor = COLORS.violet;
      ctx.shadowBlur = 16;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, Math.min(6, h / 2));
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(220, 235, 255, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    });
  }

  private drawBall(ctx: CanvasRenderingContext2D, f: FrameState, dt: number) {
    if (!f.alive) {
      this.trail.length = 0;
      return;
    }
    let { x, y } = f;
    let scale = 1;
    if (f.win > 0) {
      const k = 1 - Math.pow(1 - f.win, 3);
      x += (this.level.exit.x - x) * k;
      y += (this.level.exit.y - y) * k;
      scale = 1 - k;
    }
    if (!this.reducedMotion && !f.frozen) {
      this.trail.push({ x, y });
      if (this.trail.length > 16) this.trail.shift();
    }
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = 0; i < this.trail.length; i++) {
      const p = this.trail[i];
      const k = i / this.trail.length;
      ctx.globalAlpha = k * 0.22;
      ctx.fillStyle = COLORS.cyan;
      ctx.beginPath();
      ctx.arc(p.x, p.y, BALL_R * (0.35 + k * 0.6) * scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const r = BALL_R * scale;
    const glow = ctx.createRadialGradient(x, y, 1, x, y, r * 3.4);
    glow.addColorStop(0, "rgba(120, 240, 255, 0.55)");
    glow.addColorStop(1, "rgba(34, 228, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const core = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, 1, x, y, r);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.55, "#9defff");
    core.addColorStop(1, "#2bb8ff");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    ctx.fill();
    void dt;
  }

  private updateParticles(ctx: CanvasRenderingContext2D, dt: number, frozen: boolean) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    const ps = this.particles;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      if (!frozen) {
        p.life -= dt;
        if (p.life <= 0) {
          ps[i] = ps[ps.length - 1];
          ps.pop();
          continue;
        }
        const d = Math.exp(-p.drag * dt);
        p.vx *= d;
        p.vy *= d;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  get gravityLabel() {
    return DIR_NAMES;
  }

  destroy() {
    this.bgLayer = null;
    this.fgLayer = null;
    this.particles.length = 0;
    this.trail.length = 0;
  }

  /** Size the renderer last used (css px); handy for hit-testing. */
  get size() {
    return { w: this.cssW, h: this.cssH, dpr: this.dpr };
  }
}
