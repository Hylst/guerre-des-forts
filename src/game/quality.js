// ============================================================================
//  Qualite graphique de La Guerre des Forts : Auto, Basse ou Haute.
//  Auto choisit Basse sur un appareil modeste ou en economie de donnees,
//  Haute ailleurs. Chaque preset borne le pixel ratio et les ombres.
// ============================================================================

export const QUALITY_ORDER = ['auto', 'low', 'high'];

const LOW = Object.freeze({ id: 'low', pixelRatioCap: 1, shadows: false });
const HIGH = Object.freeze({ id: 'high', pixelRatioCap: 1.75, shadows: true });

export function resolveQuality(choice, env = {}) {
  const picked = QUALITY_ORDER.includes(choice) ? choice : 'auto';
  if (picked === 'low') return LOW;
  if (picked === 'high') return HIGH;
  const cores = Number(env.hardwareConcurrency) || 4;
  const memory = Number(env.deviceMemory) || 4;
  if (env.saveData || cores <= 2 || memory <= 2) return LOW;
  return HIGH;
}
