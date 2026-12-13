import type { Scenario } from './types';

/** Scenario overlays added to the user's base assumptions. Mirrored on the xlsx Inputs sheet. */
export const SCENARIOS: Record<Scenario, { label: string; growth: number; margin: number; exit: number }> = {
  base: { label: 'Base', growth: 0, margin: 0, exit: 0 },
  up: { label: 'Upside', growth: 0.03, margin: 0.005, exit: 0.5 },
  down: { label: 'Downside', growth: -0.05, margin: -0.005, exit: -1.0 },
};
