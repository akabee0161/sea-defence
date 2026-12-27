/** 話の文と、いつ出すか。文は改行を含めて 2 行・1 行 14 文字まで。 */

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

/** 話の 1 枚ごとの絵。組み立ては art/scenes.ts */
export type StoryArt =
  | 'eggsAsleep'
  | 'sharkHungry'
  | 'heroSets'
  | 'eggCracks'
  | 'octopusBorn'
  | 'coralBlocks'
  | 'coralBorn'
  | 'crabTalks'
  | 'crabBorn'
  | 'hermitWaits'
  | 'hermitBorn'
  | 'eelReaches'
  | 'eelBorn'
  | 'bossFlees'
  | 'sharksReturn'
  | 'everyone'
  | 'eggsHatch'
  | 'babiesSwim'
  | 'thankYou';

export interface StoryPage {
  art: StoryArt;
  text: string;
}

export const STORIES: Record<StoryId, readonly StoryPage[]> = {
  opening: [
    { art: 'eggsAsleep', text: 'しずかな うみに\nたまごが ありました。' },
    {
      art: 'sharkHungry',
      text: 'おなかを すかせた サメが\nたまごを ねらっています。',
    },
    {
      art: 'heroSets',
      text: '「ぼくが まもる！」\nカジキは およぎだしました。',
    },
  ],
  after1: [
    { art: 'eggCracks', text: 'まもった たまごに\nひびが はいったよ！' },
    {
      art: 'octopusBorn',
      text: '「もうすぐ うまれるよ。」\nなかまが ふえるね！',
    },
  ],
  before2: [
    { art: 'coralBlocks', text: '「みちを ふさげば\nサメは とまるよ。」' },
    { art: 'coralBorn', text: 'サンゴの なかまが\nうまれます。' },
  ],
  before3: [
    { art: 'crabTalks', text: '「チョキチョキ！\nぼくも たたかう！」' },
    { art: 'crabBorn', text: 'カニの なかまが\nうまれます。' },
  ],
  before4: [
    { art: 'hermitWaits', text: '「ここで\nまちぶせ しよう。」' },
    { art: 'hermitBorn', text: 'ヤドカリの なかまが\nうまれます。' },
  ],
  before5: [
    { art: 'eelReaches', text: '「とおくの サメは\nまかせて。」' },
    { art: 'eelBorn', text: 'ウツボの なかまが\nうまれます。' },
  ],
  after5: [
    { art: 'bossFlees', text: 'おおきな サメは\nにげていきました。' },
    {
      art: 'sharksReturn',
      text: 'でも、もっと たくさんの\nなかまを つれて くるよ！',
    },
  ],
  before6: [{ art: 'everyone', text: '「みんなで さいごまで\nまもろう！」' }],
  ending: [
    {
      art: 'eggsHatch',
      text: 'あさひの なか、たまごが\nいっせいに かえりました。',
    },
    { art: 'babiesSwim', text: 'あかちゃんたちが うみへ\nおよぎだします。' },
    { art: 'thankYou', text: '「ありがとう、カジキ！」' },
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
