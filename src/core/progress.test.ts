import { describe, expect, it } from 'vitest';
import {
  EMPTY_PROGRESS,
  isUnlocked,
  ProgressStore,
  parseProgress,
} from './progress.ts';

const fakeStorage = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('parseProgress', () => {
  it.each([
    null,
    '',
    '{',
    '3',
    'null',
    '[]',
    '{"cleared":5,"seen":"x"}',
  ])('%s は最初から', (raw) => {
    expect(parseProgress(raw)).toEqual(EMPTY_PROGRESS);
  });
  it('知らない番号・話・重なりを捨て、読める分は残す', () => {
    expect(
      parseProgress(
        '{"cleared":[1,99,"2",1,2.5],"seen":["opening","zzz","toString",null]}',
      ),
    ).toEqual({ cleared: [1], seen: ['opening'] });
  });
});

describe('isUnlocked', () => {
  it('1 はいつも開いていて、クリアすると次が開く', () => {
    const p = { cleared: [1], seen: [] };
    expect([1, 2, 3].map((id) => isUnlocked(p, id))).toEqual([
      true,
      true,
      false,
    ]);
  });
  it('途中を飛ばして 6 をクリアしても、2〜5 は開かない', () => {
    const p = { cleared: [6], seen: [] };
    expect([1, 2, 3, 4, 5, 6].map((id) => isUnlocked(p, id))).toEqual([
      true,
      false,
      false,
      false,
      false,
      true,
    ]);
  });
});

describe('ProgressStore', () => {
  it('書いた記録を、開き直して読める', () => {
    const storage = fakeStorage();
    const store = new ProgressStore(() => storage);
    store.markCleared(1);
    store.markCleared(1);
    store.markSeen('opening');
    expect([...storage.data.keys()]).toEqual(['sea-defence-progress']);
    expect(new ProgressStore(() => storage).current).toEqual({
      cleared: [1],
      seen: ['opening'],
    });
  });
  it('保存できない環境でも、開いている間は覚えている', () => {
    const store = new ProgressStore(() => {
      throw new Error('SecurityError');
    });
    store.markCleared(1);
    expect(store.current.cleared).toEqual([1]);
  });
  it('書き込みだけ失敗しても例外にしない', () => {
    const store = new ProgressStore(() => ({
      getItem: () => null,
      setItem: () => {
        throw new Error('Quota');
      },
    }));
    expect(() => store.markSeen('opening')).not.toThrow();
  });
});
