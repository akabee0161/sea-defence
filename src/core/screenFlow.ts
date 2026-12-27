/** 次にどの画面へ行くか。題 → 話 → ステージ選択 → 話 → ステージ → 話 → 選択。 */
import { STAGES } from '../defs/stageDefs.ts';
import { STORY_AFTER, STORY_BEFORE, type StoryId } from '../defs/storyDefs.ts';
import type { Progress } from './progress.ts';

export type Screen =
  | { type: 'title' }
  | { type: 'select' }
  | { type: 'stage'; id: number }
  | { type: 'story'; id: StoryId; next: Screen };

const hasStage = (id: number): boolean => STAGES.some((s) => s.id === id);

/** 開いたときの画面。`?stage=3` は題と話を飛ばす。 */
export function firstScreen(search: string): Screen {
  const id = Number(new URLSearchParams(search).get('stage'));
  return hasStage(id) ? { type: 'stage', id } : { type: 'title' };
}

/** まだ見ていない話があれば、挟んでから進む */
function withStory(
  id: StoryId | undefined,
  next: Screen,
  progress: Progress,
): Screen {
  return id && !progress.seen.includes(id) ? { type: 'story', id, next } : next;
}

export function afterTitle(progress: Progress): Screen {
  return withStory('opening', { type: 'select' }, progress);
}

export function enterStage(id: number, progress: Progress): Screen {
  return withStory(STORY_BEFORE[id], { type: 'stage', id }, progress);
}

export function afterClear(id: number, progress: Progress): Screen {
  return withStory(STORY_AFTER[id], { type: 'select' }, progress);
}

/** 次のステージ。最後なら null。 */
export function nextStageId(id: number): number | null {
  return hasStage(id + 1) ? id + 1 : null;
}
