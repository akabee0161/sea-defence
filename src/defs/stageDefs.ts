import {
  type MapDef,
  REEF_MAP,
  STAGE1_MAP,
  STAGE2_MAP,
  STAGE3_MAP,
  STAGE4_MAP,
  STAGE5_MAP,
} from './mapDefs.ts';
import {
  REEF_WAVES,
  STAGE1_WAVES,
  STAGE2_WAVES,
  STAGE3_WAVES,
  STAGE4_WAVES,
  STAGE5_WAVES,
  type WaveDef,
} from './waveDefs.ts';

export interface StageDef {
  id: number;
  map: MapDef;
  waves: readonly WaveDef[];
  initialCrackedEggs: number;
}

export const STAGES: readonly StageDef[] = [
  { id: 1, map: STAGE1_MAP, waves: STAGE1_WAVES, initialCrackedEggs: 2 },
  { id: 2, map: STAGE2_MAP, waves: STAGE2_WAVES, initialCrackedEggs: 2 },
  { id: 3, map: STAGE3_MAP, waves: STAGE3_WAVES, initialCrackedEggs: 3 },
  { id: 4, map: STAGE4_MAP, waves: STAGE4_WAVES, initialCrackedEggs: 3 },
  { id: 5, map: STAGE5_MAP, waves: STAGE5_WAVES, initialCrackedEggs: 4 },
  { id: 6, map: REEF_MAP, waves: REEF_WAVES, initialCrackedEggs: 3 },
];

export function getStage(id: number): StageDef {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`ステージ ${id} がありません`);
  return stage;
}
