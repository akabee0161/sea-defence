import { describe, expect, it } from 'vitest';
import { ScoreManager } from './ScoreManager.ts';

describe('ScoreManager', () => {
  it('終わりの画面に出すために、守れた卵の数を返す', () => {
    expect(new ScoreManager().finalizeWave(1, 3, null)).toMatchObject({
      eggs: 3,
      eggScore: 150,
    });
  });
  it('はやさの点は、全部出てからの秒数で 2 秒ごとに 50 減る', () => {
    expect(new ScoreManager().finalizeWave(1, 3, 3).timeBonus).toBe(950);
    expect(new ScoreManager().finalizeWave(1, 3, null).timeBonus).toBe(0);
  });
});
