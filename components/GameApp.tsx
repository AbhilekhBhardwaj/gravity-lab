"use client";

import { useCallback, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { LEVELS } from "@/lib/game/levels";
import { Backdrop } from "./ui";
import MainMenu from "./MainMenu";
import LevelSelect from "./LevelSelect";
import GameScreen from "./GameScreen";

type Screen = { name: "menu" } | { name: "levels" } | { name: "play"; index: number };

export default function GameApp() {
  const [screen, setScreen] = useState<Screen>({ name: "menu" });
  const reduced = useReducedMotion();

  const toMenu = useCallback(() => setScreen({ name: "menu" }), []);
  const toLevels = useCallback(() => setScreen({ name: "levels" }), []);
  const play = useCallback((index: number) => setScreen({ name: "play", index }), []);

  const key = screen.name === "play" ? `play-${screen.index}` : screen.name;

  return (
    <div className="relative min-h-dvh overflow-hidden">
      <Backdrop />
      <AnimatePresence mode="wait">
        <motion.main
          key={key}
          className="relative min-h-dvh"
          initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, filter: "blur(8px)" }}
          animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1, filter: "blur(0px)" }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 1.03, filter: "blur(8px)" }}
          transition={{ duration: reduced ? 0.12 : 0.32, ease: "easeOut" }}
        >
          {screen.name === "menu" && <MainMenu onPlay={play} onLevels={toLevels} />}
          {screen.name === "levels" && <LevelSelect onBack={toMenu} onPick={play} />}
          {screen.name === "play" && (
            <GameScreen
              level={LEVELS[screen.index]}
              hasNext={screen.index < LEVELS.length - 1}
              onNext={() => play(screen.index + 1)}
              onLevels={toLevels}
              onMenu={toMenu}
            />
          )}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}
