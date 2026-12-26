import { describe, expect, it } from 'vitest';
import { nextStageId, stageIdFromUrl } from './stageFlow.ts';

describe('stageFlow', () => {
  it.each([
    ['', 1],
    ['?stage=3', 3],
    ['?stage=abc', 1],
    ['?stage=99', 1],
    ['?stage=2.5', 1],
  ])('%s → ステージ %i', (search, id) => {
    expect(stageIdFromUrl(search)).toBe(id);
  });
  it('次のステージ。最後なら無い', () => {
    expect([nextStageId(1), nextStageId(5), nextStageId(6)]).toEqual([
      2,
      6,
      null,
    ]);
  });
});
