import type { Level } from "sweethome3dts/SweetHome3D";

export interface LevelOption {
  index: number;
  name: string;
}

/** Mirrors HomePane's own level list wiring: no switcher for a single-level plan. */
export function isLevelSwitcherVisible(levels: readonly Level[]): boolean {
  return levels.length > 1;
}

export function buildLevelOptions(levels: readonly Level[]): LevelOption[] {
  return levels.map((level, index) => ({ index, name: level.getName() }));
}

/** Reference equality: Home always hands back the same Level instances it was constructed with. */
export function findSelectedLevelIndex(levels: readonly Level[], selectedLevel: Level): number {
  return levels.indexOf(selectedLevel);
}
