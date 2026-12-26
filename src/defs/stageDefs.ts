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

/** 案内の 1 手順。text は画面に出す 1 行 */
export type TutorialStep =
  | {
      type: 'approach' | 'place';
      spot: { col: number; row: number };
      text: string;
    }
  | { type: 'start' | 'dash'; text: string };

export interface StageDef {
  id: number;
  map: MapDef;
  waves: readonly WaveDef[];
  initialCrackedEggs: number;
  tutorial: readonly TutorialStep[];
}

/** 新しい仲間を 1 匹置いてもらう 2 手順 */
const placeAlly = (col: number, row: number, text: string): TutorialStep[] => [
  {
    type: 'approach',
    spot: { col, row },
    text: 'しろい まるを タッチ！',
  },
  { type: 'place', spot: { col, row }, text },
];

export const STAGES: readonly StageDef[] = [
  {
    id: 1,
    map: STAGE1_MAP,
    waves: STAGE1_WAVES,
    initialCrackedEggs: 2,
    tutorial: [
      ...placeAlly(3, 6, 'かげを タッチ！'),
      { type: 'start', text: '▶を おして はじめよう' },
      { type: 'dash', text: 'サメを タッチ！' },
    ],
  },
  {
    id: 2,
    map: STAGE2_MAP,
    waves: STAGE2_WAVES,
    initialCrackedEggs: 2,
    tutorial: placeAlly(3, 3, 'サンゴで みちを ふさごう'),
  },
  {
    id: 3,
    map: STAGE3_MAP,
    waves: STAGE3_WAVES,
    initialCrackedEggs: 3,
    tutorial: placeAlly(5, 4, 'カニは みちを あるいて たたかうよ'),
  },
  {
    id: 4,
    map: STAGE4_MAP,
    waves: STAGE4_WAVES,
    initialCrackedEggs: 3,
    tutorial: placeAlly(2, 8, 'ヤドカリは みちで まちぶせ するよ'),
  },
  {
    id: 5,
    map: STAGE5_MAP,
    waves: STAGE5_WAVES,
    initialCrackedEggs: 4,
    tutorial: [
      ...placeAlly(3, 5, 'ウツボは とおくまで かみつくよ'),
      { type: 'start', text: '▶を おして はじめよう' },
      { type: 'start', text: 'おおきな サメが くるよ！' },
    ],
  },
  {
    id: 6,
    map: REEF_MAP,
    waves: REEF_WAVES,
    initialCrackedEggs: 3,
    tutorial: [],
  },
];

export function getStage(id: number): StageDef {
  const stage = STAGES.find((s) => s.id === id);
  if (!stage) throw new Error(`ステージ ${id} がありません`);
  return stage;
}
