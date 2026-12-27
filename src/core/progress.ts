/** クリアしたステージと見た話の記録。読めない・壊れているときは最初から。 */
import { STAGES } from '../defs/stageDefs.ts';
import { STORIES, type StoryId } from '../defs/storyDefs.ts';

const STORAGE_KEY = 'sea-defence-progress';

export interface Progress {
  cleared: readonly number[];
  seen: readonly StoryId[];
}

export const EMPTY_PROGRESS: Progress = { cleared: [], seen: [] };

/** 配列のうち、知っている値だけを重なりなく残す */
function known<T>(list: unknown, values: readonly T[]): T[] {
  if (!Array.isArray(list)) return [];
  return values.filter((v) => list.includes(v));
}

export function parseProgress(raw: string | null): Progress {
  try {
    const data = JSON.parse(raw ?? 'null');
    return {
      cleared: known(
        data?.cleared,
        STAGES.map((s) => s.id),
      ),
      seen: known(data?.seen, Object.keys(STORIES) as StoryId[]),
    };
  } catch {
    return EMPTY_PROGRESS;
  }
}

/** 1 と、クリア済みと、クリア済みの次が遊べる */
export function isUnlocked(progress: Progress, stageId: number): boolean {
  return (
    stageId === 1 ||
    progress.cleared.includes(stageId) ||
    progress.cleared.includes(stageId - 1)
  );
}

type ProgressStorage = Pick<Storage, 'getItem' | 'setItem'>;

export class ProgressStore {
  private progress: Progress = EMPTY_PROGRESS;

  /** `localStorage` は触るだけで例外になることがあるので、関数で受け取る */
  constructor(private readonly getStorage: () => ProgressStorage) {
    try {
      this.progress = parseProgress(getStorage().getItem(STORAGE_KEY));
    } catch {
      // 読めない環境では最初から
    }
  }

  get current(): Progress {
    return this.progress;
  }

  markCleared(stageId: number): void {
    const { cleared, seen } = this.progress;
    if (cleared.includes(stageId)) return;
    this.save({ cleared: [...cleared, stageId], seen });
  }

  markSeen(storyId: StoryId): void {
    const { cleared, seen } = this.progress;
    if (seen.includes(storyId)) return;
    this.save({ cleared, seen: [...seen, storyId] });
  }

  private save(progress: Progress): void {
    this.progress = progress;
    try {
      this.getStorage().setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {
      // 書けない環境では、開いている間だけ覚える
    }
  }
}
