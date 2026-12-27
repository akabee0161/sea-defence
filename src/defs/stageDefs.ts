import { type MapDef, REEF_MAP } from './mapDefs.ts';
import { REEF_WAVES, type WaveDef } from './waveDefs.ts';

export interface StageDef {
  id: number;
  map: MapDef;
  waves: readonly WaveDef[];
  initialCrackedEggs: number;
}

export const STAGES: readonly StageDef[] = [
  { id: 6, map: REEF_MAP, waves: REEF_WAVES, initialCrackedEggs: 3 },
];

export function getStage(id: number): StageDef {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`ステージ ${id} がありません`);
  return stage;
}
