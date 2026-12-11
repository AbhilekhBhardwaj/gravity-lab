"use client";

import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ChevronDown, Grid3X3, Play, RotateCcw, RotateCw, Undo2 } from "lucide-react";
import { LEVELS } from "@/lib/game/levels";
import { isUnlocked, resetProgress, useProgress } from "@/lib/storage";
import { NeonButton, Stars } from "./ui";

interface Props {
  onPlay: (index: number) => void;
  onLevels: () => void;
}

export default function MainMenu({ onPlay, onLevels }: Props) {
  const progress = useProgress();
  const reduced = useReducedMotion();
  const [help, setHelp] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const done = LEVELS.filter((l) => (progress.stars[l.id] ?? 0) > 0).length;
  const total = LEVELS.reduce((a, l) => a + (progress.stars[l.id] ?? 0), 0);
  const nextIdx = Math.max(
    0,
    LEVELS.findIndex((l) => isUnlocked(progress, l.id) && !(progress.stars[l.id] > 0)),
  );
  const target = done >= LEVELS.length ? 0 : nextIdx;

  return (
    <div className="mx-auto flex min-h-dvh max-w-3xl flex-col items-center justify-center px-6 py-10 text-center">
      {/* orbiting ball emblem */}
      <div className="relative mb-8 h-28 w-28" aria-hidden>
        <div className="absolute inset-0 rounded-full border border-neon/30 shadow-[0_0_40px_-6px_rgba(34,228,255,0.6)]" />
        <div className="absolute inset-3 rounded-full border border-ultra/40" />
        <motion.div
          className="absolute inset-0"
          animate={reduced ? undefined : { rotate: 360 }}
          transition={{ duration: 7, repeat: Infinity, ease: "linear" }}
        >
          <div className="absolute left-1/2 top-0 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_18px_6px_rgba(34,228,255,0.9)]" />
        </motion.div>
        <div className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-ultra to-electric shadow-[0_0_30px_6px_rgba(166,91,255,0.7)]" />
      </div>

      <motion.h1
        initial={reduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1, duration: 0.5 }}
        className="glow-cyan font-display text-5xl font-black uppercase leading-none tracking-[0.12em] text-white sm:text-7xl"
      >
        Gravity
        <span className="block bg-gradient-to-r from-neon via-electric to-ultra bg-clip-text text-transparent">Lab</span>
      </motion.h1>
      <p className="mt-5 max-w-md text-balance text-base text-ink/70 sm:text-lg">
        You never touch the ball. You turn the world.
      </p>

      <div className="mt-10 flex w-full max-w-xs flex-col gap-3">
        <NeonButton variant="primary" size="lg" icon={<Play size={20} />} onClick={() => onPlay(target)} className="w-full justify-center">
          {done === 0 ? "Play" : "Continue"}
        </NeonButton>
        <NeonButton icon={<Grid3X3 size={18} />} onClick={onLevels} className="w-full justify-center">
          Levels
        </NeonButton>
      </div>

      <div className="mt-8 flex items-center gap-3 text-sm text-ink/60">
        <Stars value={total > 0 ? Math.min(3, Math.ceil(total / (LEVELS.length))) : 0} />
        <span className="font-mono tabular-nums">
          {done}/{LEVELS.length} cleared · {total}/{LEVELS.length * 3} stars
        </span>
      </div>

      <button
        onClick={() => setHelp((h) => !h)}
        aria-expanded={help}
        className="mt-8 inline-flex items-center gap-1.5 font-display text-xs uppercase tracking-[0.2em] text-ink/55 transition-colors hover:text-neon"
      >
        How to play
        <ChevronDown size={14} className={`transition-transform ${help ? "rotate-180" : ""}`} />
      </button>
      {help && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass mt-4 w-full max-w-md rounded-2xl p-5 text-left text-sm leading-relaxed text-ink/80"
        >
          <ul className="space-y-2.5">
            <li className="flex gap-3">
              <RotateCw size={18} className="mt-0.5 shrink-0 text-neon" />
              <span>
                Turn gravity a quarter turn. The ball keeps its momentum and falls toward the new down.
              </span>
            </li>
            <li>Get the ball into the glowing exit portal using as few turns as you can. Par or better earns three stars.</li>
            <li>
              <span className="text-hazard">Red spikes</span> are fatal. <span className="text-ultra">Violet pads</span> force gravity to
              point their way. Portals come in linked pairs. Platforms move on their own.
            </li>
            <li className="flex gap-3">
              <Undo2 size={18} className="mt-0.5 shrink-0 text-neon" />
              <span>Undo takes back a turn (and refunds the move). Reset restarts the level.</span>
            </li>
            <li className="border-t border-white/10 pt-3 font-mono text-xs text-ink/60">
              Keys: <b>← / A</b> turn counter-clockwise · <b>→ / D</b> turn clockwise · <b>Z</b> undo · <b>R</b> reset · <b>Space / Esc</b> pause.
              <br />
              Touch / mouse: tap the left or right half of the board, or use the buttons.
            </li>
          </ul>
        </motion.div>
      )}

      {done > 0 && (
        <div className="mt-8">
          {confirm ? (
            <div className="flex items-center gap-2 text-xs">
              <span className="text-ink/60">Erase all progress?</span>
              <NeonButton
                variant="danger"
                onClick={() => {
                  resetProgress();
                  setConfirm(false);
                }}
                className="!h-9 !px-3 !text-[11px]"
              >
                Erase
              </NeonButton>
              <NeonButton onClick={() => setConfirm(false)} className="!h-9 !px-3 !text-[11px]">
                Keep
              </NeonButton>
            </div>
          ) : (
            <button
              onClick={() => setConfirm(true)}
              className="inline-flex items-center gap-1.5 text-xs text-ink/35 transition-colors hover:text-hazard"
            >
              <RotateCcw size={12} /> Reset progress
            </button>
          )}
        </div>
      )}
    </div>
  );
}
