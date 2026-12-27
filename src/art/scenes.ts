/** 話と題の絵の組み立て。位置と大きさは画素の単位で、左上が (0, 0)。 */
import type { StoryArt } from '../defs/storyDefs.ts';
import type { ToyName } from './spriteNames.ts';

/** (x, y) は絵の中心 */
export interface ScenePart {
  sprite: ToyName;
  x: number;
  y: number;
  flip?: boolean;
}

export interface Scene {
  /** 1 画素を何 px で描くか。4 なら大写し */
  zoom: 2 | 4;
  /** 海の色の帯。上から */
  bands: readonly { color: string; height: number }[];
  /** 下の砂の高さ。0 なら無し */
  sand: number;
  /** 奥から手前の順 */
  parts: readonly ScenePart[];
}

const DAY = ['#a5e3dc', '#6fcbc6', '#43b0ae', '#2b9d98', '#1f8a8c'];
const DARK = ['#1f4a68', '#1a3d5a', '#17324d', '#152a43'];
const SUNRISE = ['#ffe3a8', '#ffc58c', '#f2a08d', '#a9a3ae', '#5cb0b0'];

/** 色の数で高さを等分した帯。余りは一番下に足す */
function bands(colors: readonly string[], height: number): Scene['bands'] {
  const each = Math.floor(height / colors.length);
  const rest = height - each * colors.length;
  return colors.map((color, i) => ({
    color,
    height: i === colors.length - 1 ? each + rest : each,
  }));
}

const wide = (
  colors: readonly string[],
  sand: number,
  parts: readonly ScenePart[],
): Scene => ({ zoom: 2, bands: bands(colors, 100), sand, parts });

/** 大写し。50×50 画素 */
const close = (
  colors: readonly string[],
  sand: number,
  parts: readonly ScenePart[],
): Scene => ({ zoom: 4, bands: bands(colors, 50), sand, parts });

const at = (
  sprite: ToyName,
  x: number,
  y: number,
  flip = false,
): ScenePart => ({ sprite, x, y, flip });

const nestWithEggs = (x: number, y: number): ScenePart[] => [
  at('nest', x, y),
  at('egg', x - 6, y + 1),
  at('egg', x + 6, y + 1),
  at('egg', x, y + 5),
];

/** 開いた殻から、仲間が生まれたところ */
const born = (ally: ToyName, y: number): Scene =>
  close(DAY, 16, [at(ally, 25, y), at('hatch_2', 25, 33)]);

export const SCENES: Record<StoryArt, Scene> = {
  eggsAsleep: close(DAY, 18, nestWithEggs(25, 33)),
  sharkHungry: wide(DARK, 24, [
    at('shark_s_d60_1', 26, 24),
    at('shark_s_f_1', 48, 46),
    ...nestWithEggs(78, 80),
  ]),
  heroSets: wide(DAY, 22, [
    ...nestWithEggs(22, 80),
    at('fx_bubble', 24, 50),
    at('fx_bubble', 14, 42),
    at('swordfish_f_1', 60, 42),
  ]),

  eggCracks: close(DAY, 18, [at('nest', 25, 34), at('cracked', 25, 29)]),
  octopusBorn: born('baby_octopus', 28),

  coralBlocks: wide(DAY, 28, [at('coral', 74, 68), at('shark_m_f_1', 34, 68)]),
  coralBorn: born('coral', 24),

  crabTalks: close(DAY, 18, [at('crab_snap', 25, 26)]),
  crabBorn: born('crab_0', 22),

  hermitWaits: wide(DAY, 28, [
    at('hermit_hide', 74, 72),
    at('shark_s_f_1', 26, 60),
  ]),
  hermitBorn: born('hermit', 21),

  eelReaches: wide(DAY, 26, [
    at('shark_s_f_1', 78, 26, true),
    at('eel_0', 26, 72),
  ]),
  eelBorn: born('eel_0', 21),

  bossFlees: wide(DAY, 18, [
    at('fx_bubble', 92, 40),
    at('fx_bubble', 84, 50),
    at('shark_b_flee', 42, 46, true),
  ]),
  sharksReturn: wide(DARK, 0, [
    at('shark_s_f_1', 20, 16),
    at('shark_s_f_1', 74, 18),
    at('shark_b_f_1', 48, 50),
    at('shark_m_f_1', 24, 82),
    at('shark_m_f_1', 72, 84),
  ]),

  everyone: wide(DAY, 60, [
    at('octopus_0', 18, 34),
    at('eel_0', 82, 34),
    at('swordfish_f_1', 48, 52),
    at('coral', 18, 80),
    at('crab_0', 50, 82),
    at('hermit', 82, 80),
  ]),

  eggsHatch: wide(SUNRISE, 34, [
    at('baby_crab', 22, 64),
    at('hatch_1', 22, 70),
    at('baby_coral', 78, 64),
    at('hatch_1', 78, 70),
    at('baby_octopus', 50, 74),
    at('hatch_1', 50, 80),
  ]),
  babiesSwim: wide(DAY, 0, [
    at('fx_bubble', 12, 80),
    at('fx_bubble', 88, 66),
    at('fx_bubble', 40, 38),
    at('baby_octopus', 20, 24),
    at('baby_coral', 56, 20),
    at('baby_crab', 82, 38),
    at('baby_hermit', 32, 60),
    at('baby_eel', 66, 74),
  ]),
  thankYou: wide(SUNRISE, 18, [
    at('baby_octopus', 18, 24),
    at('baby_eel', 50, 14),
    at('baby_crab', 82, 24),
    at('swordfish_f_1', 48, 50),
    at('baby_coral', 24, 80),
    at('baby_hermit', 74, 80),
  ]),
};

/** 題の画面いっぱいの絵。200×350 画素 */
export const TITLE_SCENE: Scene = {
  zoom: 2,
  bands: bands(DAY, 350),
  sand: 78,
  parts: [
    at('shark_s_f_1', 34, 150),
    at('shark_s_f_1', 166, 166, true),
    at('fx_bubble', 40, 214),
    at('fx_bubble', 28, 204),
    at('swordfish_f_1', 100, 212),
    ...nestWithEggs(100, 278),
  ],
};
