// Point d'entrée du jeu : monte le moteur dans un élément hôte.
import './game.css';
import { GameEngine } from './GameEngine.js';

export function startGame(host) {
  host.classList.add('st-host');
  const engine = new GameEngine(host);
  if (typeof window !== 'undefined') window.__guerre = engine;
  return () => {
    engine.dispose();
    host.classList.remove('st-host');
    if (typeof window !== 'undefined' && window.__guerre === engine) delete window.__guerre;
  };
}
