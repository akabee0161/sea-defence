/** 話の文と、いつ出すか。文は改行を含めて 2 行・1 行 14 文字まで。 */
import type { SpotKind } from './mapDefs.ts';

export type StoryId =
  | 'opening'
  | 'after1'
  | 'before2'
  | 'before3'
  | 'before4'
  | 'before5'
  | 'after5'
  | 'before6'
  | 'ending';

export type StoryArt =
  | SpotKind
  | 'swordfish'
  | 'shark'
  | 'boss'
  | 'egg'
  | 'crackedEgg';

export interface StoryPage {
  art: StoryArt;
  text: string;
}

export const STORIES: Record<StoryId, readonly StoryPage[]> = {
  opening: [
    { art: 'egg', text: 'しずかな うみに\nたまごが ありました。' },
    {
      art: 'shark',
      text: 'おなかを すかせた サメが\nたまごを ねらっています。',
    },
    {
      art: 'swordfish',
      text: '「ぼくが まもる！」\nカジキは およぎだしました。',
    },
  ],
  after1: [
    { art: 'crackedEgg', text: 'まもった たまごに\nひびが はいったよ！' },
    { art: 'octopus', text: '「もうすぐ うまれるよ。」\nなかまが ふえるね！' },
  ],
  before2: [
    { art: 'coral', text: '「みちを ふさげば\nサメは とまるよ。」' },
    { art: 'coral', text: 'サンゴの なかまが\nうまれます。' },
  ],
  before3: [
    { art: 'crab', text: '「チョキチョキ！\nぼくも たたかう！」' },
    { art: 'crab', text: 'カニの なかまが\nうまれます。' },
  ],
  before4: [
    { art: 'hermit_crab', text: '「ここで\nまちぶせ しよう。」' },
    { art: 'hermit_crab', text: 'ヤドカリの なかまが\nうまれます。' },
  ],
  before5: [
    { art: 'eel', text: '「とおくの サメは\nまかせて。」' },
    { art: 'eel', text: 'ウツボの なかまが\nうまれます。' },
  ],
  after5: [
    { art: 'boss', text: 'おおきな サメは\nにげていきました。' },
    { art: 'shark', text: 'でも、もっと たくさんの\nなかまを つれて くるよ！' },
  ],
  before6: [{ art: 'swordfish', text: '「みんなで さいごまで\nまもろう！」' }],
  ending: [
    {
      art: 'crackedEgg',
      text: 'あさひの なか、たまごが\nいっせいに かえりました。',
    },
    { art: 'octopus', text: 'あかちゃんたちが うみへ\nおよぎだします。' },
    { art: 'swordfish', text: '「ありがとう、カジキ！」' },
  ],
};

/** ステージに入る前の話 */
export const STORY_BEFORE: Partial<Record<number, StoryId>> = {
  2: 'before2',
  3: 'before3',
  4: 'before4',
  5: 'before5',
  6: 'before6',
};

/** クリアした後の話 */
export const STORY_AFTER: Partial<Record<number, StoryId>> = {
  1: 'after1',
  5: 'after5',
  6: 'ending',
};
