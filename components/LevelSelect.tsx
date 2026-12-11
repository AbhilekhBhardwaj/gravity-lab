"use client";

import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, Lock } from "lucide-react";
import { LEVELS } from "@/lib/game/levels";
import { isUnlocked, useProgress } from "@/lib/storage";
import { NeonButton, Stars } from "./ui";

interface Props {
  onBack: () => void;
  onPick: (index: number) => void;
}

export default function LevelSelect({ onBack, onPick }: Props) {
  const progress = useProgress();
  const reduced = useReducedMotion();
  const total = LEVELS.reduce((a, l) => a + (progress.stars[l.id] ?? 0), 0);

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <NeonButton size="icon" onClick={onBack} aria-label="Back to menu">
          <ChevronLeft size={20} />
        </NeonButton>
        <div className="text-right">
          <h2 className="glow-cyan font-display text-2xl font-black uppercase tracking-[0.14em] sm:text-3xl">Levels</h2>
          <p className="font-mono text-xs text-ink/55">
            {total}/{LEVELS.length * 3} stars
          </p>
        </div>
      </header>

      <ul className="mt-8 grid flex-1 content-center gap-3 sm:grid-cols-3 lg:grid-cols-5 [grid-template-columns:repeat(2,minmax(0,1fr))] sm:[grid-template-columns:repeat(3,minmax(0,1fr))] lg:[grid-template-columns:repeat(5,minmax(0,1fr))]">
        {LEVELS.map((l, i) => {
          const unlocked = isUnlocked(progress, l.id);
          const stars = progress.stars[l.id] ?? 0;
          return (
            <motion.li
              key={l.id}
              initial={reduced ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: reduced ? 0 : 0.03 * i, duration: 0.35 }}
            >
              <button
                disabled={!unlocked}
                onClick={() => onPick(i)}
                aria-label={unlocked ? `Level ${l.id}: ${l.name}, ${stars} stars` : `Level ${l.id} locked`}
                className={`glass group relative flex aspect-[4/3] w-full flex-col items-start justify-between overflow-hidden rounded-2xl p-4 text-left transition-all duration-200 ${
                  unlocked
                    ? "hover:-translate-y-0.5 hover:border-neon/60 hover:shadow-[0_0_30px_-6px_rgba(34,228,255,0.6)] active:scale-[0.98]"
                    : "cursor-not-allowed opacity-50"
                }`}
              >
                <span
                  className={`font-display text-4xl font-black tabular-nums ${
                    unlocked ? "text-white group-hover:text-neon" : "text-white/40"
                  }`}
                >
                  {String(l.id).padStart(2, "0")}
                </span>
                <span className="w-full">
                  <span className="block truncate text-sm font-medium text-ink/85">{unlocked ? l.name : "Locked"}</span>
                  <span className="mt-1.5 flex items-center justify-between">
                    {unlocked ? <Stars value={stars} size={15} /> : <Lock size={15} className="text-white/40" />}
                    {progress.moves[l.id] !== undefined && (
                      <span className="font-mono text-[11px] text-ink/45">{progress.moves[l.id]} / par {l.par}</span>
                    )}
                  </span>
                </span>
                {unlocked && stars === 0 && (
                  <span className="absolute right-3 top-3 h-2 w-2 animate-pulse rounded-full bg-neon shadow-[0_0_10px_3px_rgba(34,228,255,0.8)] motion-reduce:animate-none" />
                )}
              </button>
            </motion.li>
          );
        })}
      </ul>
      <p className="mt-6 text-center text-xs text-ink/40">Clear a level to unlock the next. Completed levels can be replayed for more stars.</p>
    </div>
  );
}
