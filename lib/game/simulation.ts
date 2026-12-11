import Matter from "matter-js";
import { WORLD_H, WORLD_W, TILE } from "./parse";
import type { Dir, MoverDef, ParsedLevel, SimEvent, SimStatus, Vec } from "./types";

/**
 * Deterministic, DOM-free physics world. All coordinates are in a fixed logical
 * space (WORLD_W x WORLD_H) so behaviour is identical on every screen size.
 * The same class drives the game, the undo system and the headless level solver.
 */

export const TICK_HZ = 120;
export const DT = 1000 / TICK_HZ;
export const BALL_R = 10;
const GRAVITY_SCALE = 0.00072;
const MAX_SPEED = 11; // px per tick, far below the thinnest collider so nothing tunnels
const GOAL_R = 17;
const TRIGGER_R = 17;
const REARM_R = 27;
const SETTLE_SPEED = 0.04;
const SETTLE_TICKS = 24;
/** Platform cycles are 'waiting', not 'stuck': with movers the ball must be still for a whole cycle. */
const CYCLE_SLACK = 1.02;

const { Engine, Bodies, Body, Composite } = Matter;

const GRAV_VEC: Record<Dir, Vec> = {
  0: { x: 0, y: 1 },
  1: { x: -1, y: 0 },
  2: { x: 0, y: -1 },
  3: { x: 1, y: 0 },
};

export const DIR_NAMES = ["DOWN", "LEFT", "UP", "RIGHT"] as const;

export interface SimSnapshot {
  tick: number;
  dir: Dir;
  x: number;
  y: number;
  vx: number;
  vy: number;
  status: SimStatus;
  armed: boolean[];
  portalLock: number;
  settled: number;
}

export function moverPosition(m: MoverDef, tick: number): Vec {
  const t = tick / TICK_HZ / m.period + (m.phase ?? 0);
  const k = 0.5 - 0.5 * Math.cos(2 * Math.PI * t);
  return {
    x: (m.x + m.w / 2 + m.dx * k) * TILE,
    y: (m.y + m.h / 2 + m.dy * k) * TILE,
  };
}

export class Simulation {
  readonly level: ParsedLevel;
  readonly engine: Matter.Engine;
  readonly ball: Matter.Body;
  readonly moverBodies: Matter.Body[] = [];
  events: SimEvent[] = [];

  tick = 0;
  dir: Dir;
  status: SimStatus = "playing";
  /** Number of consecutive ticks the ball has been (nearly) motionless. */
  settledTicks = 0;

  private armed: boolean[];
  private portalLock = -1; // index of portal the ball just used; -1 = free
  private lastSpeed = 0;

  constructor(level: ParsedLevel) {
    this.level = level;
    this.dir = level.def.startDir ?? 0;
    this.engine = Engine.create({
      positionIterations: 10,
      velocityIterations: 8,
      enableSleeping: false,
    });
    this.armed = level.switches.map(() => true);

    const wallOpts = { isStatic: true, friction: 0, frictionStatic: 0, restitution: 0 };
    for (const w of level.walls) {
      Composite.add(this.engine.world, Bodies.rectangle(w.x + w.w / 2, w.y + w.h / 2, w.w, w.h, wallOpts));
    }
    for (const m of level.movers) {
      const p = moverPosition(m, 0);
      const b = Bodies.rectangle(p.x, p.y, m.w * TILE, m.h * TILE, wallOpts);
      this.moverBodies.push(b);
      Composite.add(this.engine.world, b);
    }
    this.ball = Bodies.circle(level.start.x, level.start.y, BALL_R, {
      restitution: 0,
      friction: 0,
      frictionStatic: 0,
      frictionAir: 0,
      slop: 0.02,
      density: 0.002,
      inertia: Infinity,
    }, 40);
    Composite.add(this.engine.world, this.ball);
    this.applyGravity();
  }

  get strength() {
    return this.level.def.strength ?? 1;
  }

  get x() {
    return this.ball.position.x;
  }
  get y() {
    return this.ball.position.y;
  }
  get speed() {
    return Math.hypot(this.ball.velocity.x, this.ball.velocity.y);
  }
  get settleNeeded() {
    if (!this.level.movers.length) return SETTLE_TICKS;
    return Math.ceil(Math.max(...this.level.movers.map((m) => m.period)) * TICK_HZ * CYCLE_SLACK);
  }
  get settled() {
    return this.settledTicks >= this.settleNeeded;
  }

  private applyGravity() {
    const g = GRAV_VEC[this.dir];
    this.engine.gravity.x = g.x;
    this.engine.gravity.y = g.y;
    this.engine.gravity.scale = GRAVITY_SCALE * this.strength;
  }

  setDir(dir: Dir) {
    this.dir = dir;
    this.settledTicks = 0;
    this.applyGravity();
  }

  /** +1 = clockwise, -1 = counter-clockwise */
  rotate(step: 1 | -1) {
    this.setDir((((this.dir + step) % 4) + 4) % 4 as Dir);
  }

  step() {
    if (this.status !== "playing") return;
    this.tick++;
    const g = GRAV_VEC[this.dir];
    this.level.movers.forEach((m, i) => {
      const p = moverPosition(m, this.tick);
      const b = this.moverBodies[i];
      const mx = p.x - b.position.x;
      const my = p.y - b.position.y;
      // Contact friction is disabled world-wide (ice), so carry a resting rider by hand:
      // if the ball is pressed onto this platform along gravity, it inherits the
      // platform's motion perpendicular to gravity (gravity handles the parallel part).
      const rider = this.isResting(i, g);
      Body.setPosition(b, p);
      if (rider) {
        const along = mx * g.x + my * g.y;
        Body.translate(this.ball, { x: mx - along * g.x, y: my - along * g.y });
      }
    });

    Engine.update(this.engine, DT);

    const v = this.ball.velocity;
    const sp = Math.hypot(v.x, v.y);
    if (sp > MAX_SPEED) Body.setVelocity(this.ball, { x: (v.x / sp) * MAX_SPEED, y: (v.y / sp) * MAX_SPEED });

    // Landing impact (for juice only).
    const nowSpeed = this.speed;
    if (this.lastSpeed - nowSpeed > 3.5) this.events.push({ type: "impact", at: { x: this.x, y: this.y }, speed: this.lastSpeed });
    this.lastSpeed = nowSpeed;

    this.checkTriggers();
    if (this.speed < SETTLE_SPEED) this.settledTicks++;
    else this.settledTicks = 0;
  }

  /** True if the ball is sitting on mover `i`: touching its surface with gravity pressing it on. */
  private isResting(i: number, g: Vec): boolean {
    const m = this.level.movers[i];
    const c = this.moverBodies[i].position;
    const hw = (m.w * TILE) / 2;
    const hh = (m.h * TILE) / 2;
    const { x, y } = this.ball.position;
    const nx = Math.max(c.x - hw, Math.min(x, c.x + hw));
    const ny = Math.max(c.y - hh, Math.min(y, c.y + hh));
    const dx = nx - x;
    const dy = ny - y;
    const d = Math.hypot(dx, dy);
    if (d > BALL_R + 2.5 || d === 0) return d === 0;
    return (dx * g.x + dy * g.y) / d > 0.7;
  }

  private checkTriggers() {
    const { x, y } = this.ball.position;
    const lv = this.level;

    if (x < -20 || y < -20 || x > WORLD_W + 20 || y > WORLD_H + 20) return this.kill();

    for (const s of lv.spikes) {
      if (circleRect(x, y, BALL_R - 2, s.hit)) return this.kill();
    }

    if (Math.hypot(x - lv.exit.x, y - lv.exit.y) < GOAL_R) {
      this.status = "won";
      this.events.push({ type: "won", at: { x: lv.exit.x, y: lv.exit.y } });
      return;
    }

    lv.switches.forEach((s, i) => {
      const d = Math.hypot(x - s.cx, y - s.cy);
      if (this.armed[i] && d < TRIGGER_R) {
        this.armed[i] = false;
        if (this.dir !== s.dir) this.setDir(s.dir);
        this.events.push({ type: "switch", at: { x: s.cx, y: s.cy }, dir: s.dir });
      } else if (!this.armed[i] && d > REARM_R) {
        this.armed[i] = true;
      }
    });

    const P = lv.portals;
    if (this.portalLock >= 0) {
      const a = P[this.portalLock];
      const b = partner(P, this.portalLock);
      if (Math.hypot(x - a.cx, y - a.cy) > REARM_R && Math.hypot(x - b.cx, y - b.cy) > REARM_R) this.portalLock = -1;
    } else {
      for (let i = 0; i < P.length; i++) {
        if (Math.hypot(x - P[i].cx, y - P[i].cy) < TRIGGER_R) {
          const to = partner(P, i);
          const j = P.indexOf(to);
          // Keep the same offset from the portal centre so entry/exit feel continuous.
          Body.setPosition(this.ball, { x: to.cx + (x - P[i].cx), y: to.cy + (y - P[i].cy) });
          this.portalLock = j;
          this.events.push({ type: "teleport", from: { x: P[i].cx, y: P[i].cy }, to: { x: to.cx, y: to.cy } });
          break;
        }
      }
    }
  }

  private kill() {
    this.status = "dead";
    this.events.push({ type: "dead", at: { x: this.x, y: this.y } });
  }

  drainEvents(): SimEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  snapshot(): SimSnapshot {
    return {
      tick: this.tick,
      dir: this.dir,
      x: this.ball.position.x,
      y: this.ball.position.y,
      vx: this.ball.velocity.x,
      vy: this.ball.velocity.y,
      status: this.status,
      armed: [...this.armed],
      portalLock: this.portalLock,
      settled: this.settledTicks,
    };
  }

  restore(s: SimSnapshot) {
    Matter.Pairs.clear(this.engine.pairs); // drop cached contact pairs so restores are exact
    this.tick = s.tick;
    this.dir = s.dir;
    this.status = s.status;
    this.armed = [...s.armed];
    this.portalLock = s.portalLock;
    this.settledTicks = s.settled;
    this.events = [];
    this.level.movers.forEach((m, i) => {
      const p = moverPosition(m, s.tick);
      const b = this.moverBodies[i];
      Body.setPosition(b, p);
      Body.setVelocity(b, { x: 0, y: 0 });
    });
    Body.setPosition(this.ball, { x: s.x, y: s.y });
    Body.setVelocity(this.ball, { x: s.vx, y: s.vy });
    this.lastSpeed = Math.hypot(s.vx, s.vy);
    this.applyGravity();
  }

  destroy() {
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
    this.events = [];
  }
}

function partner<T extends { pair: number }>(P: T[], i: number): T {
  const pair = P[i].pair;
  return P.find((p, j) => j !== i && p.pair === pair)!;
}

function circleRect(cx: number, cy: number, r: number, rect: { x: number; y: number; w: number; h: number }) {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
