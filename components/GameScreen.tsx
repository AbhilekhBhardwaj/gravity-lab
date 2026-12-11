"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ChevronLeft, Grid3X3, Home, Pause, Play, RefreshCcw, RotateCcw, RotateCw, Trophy, Undo2, ArrowRight } from "lucide-react";
import { GameController, type CompleteResult, type HudState } from "@/lib/game/controller";
import { DIR_NAMES } from "@/lib/game/simulation";
import type { LevelDef } from "@/lib/game/types";
import { recordResult } from "@/lib/storage";
import { NeonButton } from "./ui";

interface Props {
  level: LevelDef;
  hasNext: boolean;
  onNext: () => void;
  onLevels: () => void;
  onMenu: () => void;
}

const INTRO_MS = 1700;

export default function GameScreen({ level, hasNext, onNext, onLevels, onMenu }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ctrlRef = useRef<GameController | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [result, setResult] = useState<CompleteResult | null>(null);
  const [intro, setIntro] = useState(true);
  const [denied, setDenied] = useState(0);
  const reduced = useReducedMotion();

  // One controller per mounted level. Everything it owns is torn down on unmount.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctrl = new GameController(canvas, level, {
      onHud: setHud,
      onComplete: (r) => {
        recordResult(level.id, r.stars, r.moves);
        setResult(r);
      },
      onDenied: () => setDenied((n) => n + 1),
    });
    ctrlRef.current = ctrl;
    ctrl.start();
    ctrl.setPaused(true); // hold the ball while the title card shows
    const t = window.setTimeout(() => {
      setIntro(false);
      ctrl.setPaused(false);
    }, INTRO_MS);
    return () => {
      window.clearTimeout(t);
      ctrl.destroy();
      ctrlRef.current = null;
    };
  }, [level]);

  const skipIntro = useCallback(() => {
    setIntro(false);
    ctrlRef.current?.setPaused(false);
  }, []);

  const cw = useCallback(() => ctrlRef.current?.rotate(1), []);
  const ccw = useCallback(() => ctrlRef.current?.rotate(-1), []);
  const undo = useCallback(() => ctrlRef.current?.undo(), []);
  const reset = useCallback(() => {
    setResult(null);
    ctrlRef.current?.reset();
  }, []);
  const pause = useCallback(() => ctrlRef.current?.togglePause(), []);
  const resume = useCallback(() => ctrlRef.current?.setPaused(false), []);

  // Space can unpause during the title card; derive visibility instead of syncing state in an effect.
  const showIntro = intro && (hud?.paused ?? true);
  const phase = hud?.phase ?? "playing";
  const showPause = !!hud?.paused && !showIntro && phase !== "won" && phase !== "winning";
  const movesLeft = hud ? hud.limit - hud.moves : level.limit;

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col px-3 pb-4 pt-3 sm:px-6">
      <header className="flex items-center justify-between gap-3 pb-3">
        <NeonButton size="icon" onClick={onLevels} aria-label="Level select">
          <ChevronLeft size={20} />
        </NeonButton>
        <div className="min-w-0 text-center">
          <p className="font-display text-[11px] uppercase tracking-[0.3em] text-neon/80">Level {String(level.id).padStart(2, "0")}</p>
          <h1 className="truncate font-display text-lg font-bold uppercase tracking-[0.12em] text-white sm:text-xl">{level.name}</h1>
        </div>
        <NeonButton size="icon" onClick={pause} aria-label={hud?.paused ? "Resume" : "Pause"}>
          {hud?.paused ? <Play size={18} /> : <Pause size={18} />}
        </NeonButton>
      </header>

      <div className="flex flex-1 flex-col items-center justify-center gap-4">
        {/* Board: aspect ratio matches the 14x10 world so the canvas never letterboxes. */}
        <div
          className="relative w-full overflow-hidden rounded-2xl border border-neon/25 shadow-[0_0_60px_-12px_rgba(34,228,255,0.4)]"
          style={{ aspectRatio: "14 / 10", maxWidth: "min(100%, calc((100dvh - 14.5rem) * 1.4))" }}
        >
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full cursor-pointer" aria-label="Game board. Tap left half to turn gravity counter-clockwise, right half for clockwise." />

          {/* Minimal HUD */}
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-2 sm:p-3">
            <GravityDial dir={hud?.dir ?? 0} turns={hud?.dialTurns ?? 0} strength={hud?.strength ?? 1} />
            <MoveCounter used={hud?.moves ?? 0} limit={hud?.limit ?? level.limit} par={level.par} shake={denied} />
          </div>

          <AnimatePresence>
            {(phase === "dead" || phase === "failed") && (
              <motion.div
                key="end-banner"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 12 }}
                className="absolute inset-x-0 bottom-3 flex justify-center px-3"
              >
                <div className="glass flex flex-wrap items-center justify-center gap-3 rounded-2xl px-4 py-3">
                  <span className="font-display text-sm font-bold uppercase tracking-[0.18em] text-hazard">
                    {phase === "dead" ? "Signal lost" : "Out of moves"}
                  </span>
                  <NeonButton variant="primary" onClick={undo} disabled={!hud?.canUndo} icon={<Undo2 size={16} />} className="!h-9 !px-3 !text-xs">
                    Undo
                  </NeonButton>
                  <NeonButton onClick={reset} icon={<RefreshCcw size={16} />} className="!h-9 !px-3 !text-xs">
                    Retry
                  </NeonButton>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showIntro && (
              <motion.button
                key="intro"
                type="button"
                onClick={skipIntro}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0.1 : 0.35 }}
                className="absolute inset-0 flex flex-col items-center justify-center bg-void/80 p-6 text-center backdrop-blur-sm"
                aria-label="Start level"
              >
                <motion.p
                  initial={reduced ? false : { opacity: 0, letterSpacing: "0.6em" }}
                  animate={{ opacity: 1, letterSpacing: "0.3em" }}
                  transition={{ duration: 0.7 }}
                  className="font-display text-xs uppercase text-neon sm:text-sm"
                >
                  Level {String(level.id).padStart(2, "0")}
                </motion.p>
                <h2 className="glow-cyan mt-2 font-display text-3xl font-black uppercase tracking-[0.1em] text-white sm:text-5xl">{level.name}</h2>
                <p className="mt-4 max-w-sm text-balance text-sm text-ink/70 sm:text-base">{level.hint}</p>
                <p className="mt-5 font-mono text-xs text-ink/50">
                  Par {level.par} · Limit {level.limit}
                </p>
              </motion.button>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {showPause && <PauseMenu onResume={resume} onRestart={reset} onLevels={onLevels} onMenu={onMenu} />}
          </AnimatePresence>

          <AnimatePresence>
            {result && (
              <Victory
                key="victory"
                result={result}
                par={level.par}
                level={level}
                hasNext={hasNext}
                onNext={onNext}
                onReplay={reset}
                onLevels={onLevels}
              />
            )}
          </AnimatePresence>
        </div>

        {/* Controls */}
        <div className="flex w-full max-w-xl items-stretch justify-center gap-2 sm:gap-3">
          <NeonButton
            variant="primary"
            onClick={ccw}
            disabled={movesLeft <= 0}
            aria-label="Rotate gravity counter-clockwise"
            icon={<RotateCcw size={22} />}
            className="h-14 flex-1 justify-center sm:h-16"
          >
            <span className="hidden sm:inline">Turn</span>
          </NeonButton>
          <NeonButton size="icon" onClick={undo} disabled={!hud?.canUndo} aria-label="Undo last gravity change" className="!h-14 !w-14 sm:!h-16 sm:!w-16">
            <Undo2 size={20} />
          </NeonButton>
          <NeonButton size="icon" onClick={reset} aria-label="Reset level" className="!h-14 !w-14 sm:!h-16 sm:!w-16">
            <RefreshCcw size={20} />
          </NeonButton>
          <NeonButton
            variant="primary"
            onClick={cw}
            disabled={movesLeft <= 0}
            aria-label="Rotate gravity clockwise"
            icon={<RotateCw size={22} />}
            className="h-14 flex-1 flex-row-reverse justify-center sm:h-16"
          >
            <span className="hidden sm:inline">Turn</span>
          </NeonButton>
        </div>
        <p className="hidden font-mono text-[11px] text-ink/40 sm:block">
          ← / A turn ccw · → / D turn cw · Z undo · R reset · Space pause — or tap the left / right half of the board
        </p>
        <p className="font-mono text-[11px] text-ink/40 sm:hidden">Tap the left / right half of the board to turn</p>
      </div>
    </div>
  );
}

const GravityDial = memo(function GravityDial({ dir, turns, strength }: { dir: number; turns: number; strength: number }) {
  return (
    <div className="glass flex items-center gap-2 rounded-xl px-2.5 py-1.5" aria-live="polite">
      <motion.span
        animate={{ rotate: turns * 90 }}
        transition={{ type: "spring", stiffness: 260, damping: 20 }}
        className="grid h-7 w-7 place-items-center rounded-full border border-neon/50 bg-neon/10 text-neon shadow-[0_0_14px_-2px_rgba(34,228,255,0.7)]"
      >
        <ArrowDown size={16} strokeWidth={2.6} />
      </motion.span>
      <span className="leading-none">
        <span className="block font-display text-[9px] uppercase tracking-[0.22em] text-ink/50">Gravity</span>
        <span className="block font-display text-xs font-bold tracking-[0.14em] text-white">
          {DIR_NAMES[dir]}
          {strength !== 1 && <span className="ml-1.5 font-mono text-[10px] font-normal text-ultra">×{strength}</span>}
        </span>
      </span>
    </div>
  );
});

const MoveCounter = memo(function MoveCounter({ used, limit, par, shake }: { used: number; limit: number; par: number; shake: number }) {
  const left = limit - used;
  return (
    <motion.div
      key={shake}
      initial={shake ? { x: 0 } : false}
      animate={shake ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
      transition={{ duration: 0.35 }}
      className="glass rounded-xl px-2.5 py-1.5 text-right leading-none"
      aria-live="polite"
    >
      <span className="block font-display text-[9px] uppercase tracking-[0.22em] text-ink/50">Moves left</span>
      <span className={`block font-display text-base font-bold tabular-nums ${left <= 1 ? "text-hazard" : "text-white"}`}>
        {left}
        <span className="ml-1 font-mono text-[10px] font-normal text-ink/45">/ {limit}</span>
      </span>
      <span className="mt-1 flex justify-end gap-[3px]" aria-hidden>
        {Array.from({ length: limit }, (_, i) => (
          <span
            key={i}
            className={`h-1.5 w-1.5 rounded-full ${i < used ? "bg-white/15" : i < par ? "bg-neon shadow-[0_0_6px_rgba(34,228,255,0.9)]" : "bg-ultra/80"}`}
          />
        ))}
      </span>
    </motion.div>
  );
});

function PauseMenu({ onResume, onRestart, onLevels, onMenu }: { onResume: () => void; onRestart: () => void; onLevels: () => void; onMenu: () => void }) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-30 flex items-center justify-center bg-void/75 p-4 backdrop-blur-md"
      role="dialog"
      aria-label="Paused"
    >
      <div className="glass flex w-full max-w-xs flex-col gap-3 rounded-3xl p-6">
        <h2 className="glow-cyan text-center font-display text-2xl font-black uppercase tracking-[0.2em]">Paused</h2>
        <NeonButton variant="primary" size="lg" icon={<Play size={18} />} onClick={onResume} className="justify-center" autoFocus>
          Resume
        </NeonButton>
        <NeonButton icon={<RefreshCcw size={16} />} onClick={onRestart} className="justify-center">
          Restart
        </NeonButton>
        <NeonButton icon={<Grid3X3 size={16} />} onClick={onLevels} className="justify-center">
          Levels
        </NeonButton>
        <NeonButton icon={<Home size={16} />} onClick={onMenu} className="justify-center">
          Main menu
        </NeonButton>
      </div>
    </motion.div>
  );
}

function Victory({
  result,
  par,
  level,
  hasNext,
  onNext,
  onReplay,
  onLevels,
}: {
  result: CompleteResult;
  par: number;
  level: LevelDef;
  hasNext: boolean;
  onNext: () => void;
  onReplay: () => void;
  onLevels: () => void;
}) {
  const reduced = useReducedMotion();
  const verdict = result.stars === 3 ? "Perfect" : result.stars === 2 ? "Well played" : "Cleared";
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-void/70 p-4 backdrop-blur-md"
      role="dialog"
      aria-label="Level complete"
    >
      <motion.div
        initial={reduced ? false : { scale: 0.85, y: 24, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 220, damping: 20 }}
        className="glass flex w-full max-w-sm flex-col items-center gap-4 rounded-3xl p-6 text-center"
      >
        <p className="font-display text-[11px] uppercase tracking-[0.35em] text-neon">Level {String(level.id).padStart(2, "0")} complete</p>
        <h2 className="glow-cyan font-display text-3xl font-black uppercase tracking-[0.12em]">{verdict}</h2>
        <div className="flex gap-2" role="img" aria-label={`${result.stars} of 3 stars`}>
          {[1, 2, 3].map((i) => (
            <motion.span
              key={i}
              initial={reduced ? false : { scale: 0, rotate: -90, opacity: 0 }}
              animate={{ scale: 1, rotate: 0, opacity: 1 }}
              transition={{ delay: reduced ? 0 : 0.25 + i * 0.22, type: "spring", stiffness: 300, damping: 14 }}
            >
              <StarBig on={i <= result.stars} />
            </motion.span>
          ))}
        </div>
        <p className="font-mono text-sm text-ink/70">
          {result.moves} {result.moves === 1 ? "turn" : "turns"} · par {par}
        </p>
        {result.stars < 3 && <p className="text-xs text-ink/50">Beat par ({par}) for three stars.</p>}
        <div className="mt-1 flex w-full flex-col gap-2">
          {hasNext ? (
            <NeonButton variant="primary" size="lg" icon={<ArrowRight size={18} />} onClick={onNext} className="flex-row-reverse justify-center" autoFocus>
              Next level
            </NeonButton>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-ultra/40 bg-ultra/10 px-3 py-3 font-display text-xs uppercase tracking-[0.2em] text-ultra">
              <Trophy size={16} /> Campaign complete
            </div>
          )}
          <div className="flex gap-2">
            <NeonButton onClick={onReplay} icon={<RefreshCcw size={15} />} className="flex-1 justify-center !px-3 !text-xs">
              Replay
            </NeonButton>
            <NeonButton onClick={onLevels} icon={<Grid3X3 size={15} />} className="flex-1 justify-center !px-3 !text-xs">
              Levels
            </NeonButton>
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function StarBig({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden className={on ? "drop-shadow-[0_0_10px_rgba(34,228,255,0.95)]" : ""}>
      <path
        d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8L12 2.5z"
        fill={on ? "#22e4ff" : "rgba(255,255,255,0.06)"}
        stroke={on ? "#bff6ff" : "rgba(255,255,255,0.2)"}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
