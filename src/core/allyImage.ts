import type { ToyName } from '../art/spriteNames.ts';
import { spriteCanvas } from '../art/sprites.ts';
import type { SpotKind } from '../defs/mapDefs.ts';

/** 仲間の種類ごとの、代表の絵。影絵・生まれる途中・説明の画面で使う */
export const ALLY_SPRITES: Record<SpotKind, ToyName> = {
  octopus: 'octopus_0',
  crab: 'crab_0',
  hermit_crab: 'hermit',
  eel: 'eel_0',
  coral: 'coral',
};

/** 仲間の絵（30×30）。説明の画面に出す */
export const getAllyImage = (kind: SpotKind): HTMLCanvasElement =>
  spriteCanvas(ALLY_SPRITES[kind]);
