// Token economy presets and intelligence levels. A preset bundles the three levers a run exposes — reasoning
// effort, an earlier elision threshold, and a shorter tool-result cap — so the user picks one posture instead of
// tuning numbers. Pure data and pure math; the loop and the prompt read them. The definitions live in the store
// (settings owns the level), so the options page may import them without crossing the folder rules.
import type { ReasoningEffort } from '../llm/catalogue';

export type EconomyLevel = 'economy' | 'balanced' | 'quality' | 'maximum';

export interface EconomyPreset {
  id: EconomyLevel;
  /** The reasoning effort new runs use under this preset (models that cannot take it keep theirs). */
  reasoning: ReasoningEffort;
  /** Share of the context window a request may fill before elision/compaction steps run (see elision.ratioFor). */
  ratioBonus: number;
  /** Tool results are cut to this many characters in the request (see compaction.SHORT_RESULT). */
  resultCap: number;
  /** Multiplier on the default turn cap. */
  turnCapFactor: number;
}

export const ECONOMY_PRESETS: Record<EconomyLevel, EconomyPreset> = {
  economy: { id: 'economy', reasoning: 'low', ratioBonus: -0.15, resultCap: 2_000, turnCapFactor: 0.5 },
  balanced: { id: 'balanced', reasoning: 'medium', ratioBonus: 0, resultCap: 2_000, turnCapFactor: 1 },
  quality: { id: 'quality', reasoning: 'high', ratioBonus: 0.05, resultCap: 4_000, turnCapFactor: 1.5 },
  maximum: { id: 'maximum', reasoning: 'high', ratioBonus: 0.1, resultCap: 8_000, turnCapFactor: 2.5 },
};

export const ECONOMY_LEVELS: readonly EconomyLevel[] = ['economy', 'balanced', 'quality', 'maximum'];

/** The intelligence level whose default effort matches a chosen reasoning effort. */
export function levelForReasoning(reasoning: ReasoningEffort): EconomyLevel {
  if (reasoning === 'low' || reasoning === 'none') return 'economy';
  if (reasoning === 'medium') return 'balanced';
  return 'quality';
}

/** The preset for a stored level, defaulting to balanced for anything unknown. */
export function economyPreset(level: string | undefined): EconomyPreset {
  return (level && level in ECONOMY_PRESETS ? ECONOMY_PRESETS[level as EconomyLevel] : ECONOMY_PRESETS.balanced);
}

/** The elision threshold under a preset: the window's ratio shifted by the preset's bonus, clamped to a safe band. */
export function economyThreshold(window: number, baseRatio: number, preset: EconomyPreset): number {
  const ratio = Math.max(0.35, Math.min(0.9, baseRatio + preset.ratioBonus));
  return Math.floor(ratio * window);
}

/** The turn cap under a preset, never below 10. */
export function economyTurnCap(base: number, preset: EconomyPreset): number {
  return Math.max(10, Math.round(base * preset.turnCapFactor));
}

/** Human-readable one-liners for the level picker, keyed to the locale keys in en.json. */
export const ECONOMY_HINT_KEYS: Record<EconomyLevel, string> = {
  economy: 'economy.economyHint',
  balanced: 'economy.balancedHint',
  quality: 'economy.qualityHint',
  maximum: 'economy.maximumHint',
};
