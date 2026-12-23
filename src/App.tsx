import { useEffect, useRef } from "react";
// @ts-ignore — module JavaScript ES6 (moteur de jeu Three.js)
import { startGame } from "./game/main.js";

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const stop = startGame(host) as () => void;
    return () => stop();
  }, []);

  return <main ref={hostRef} aria-label="La Guerre des Forts" style={{ position: "fixed", inset: 0 }} />;
}
