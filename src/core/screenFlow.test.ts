import { describe, expect, it } from 'vitest';
import { EMPTY_PROGRESS } from './progress.ts';
import {
  afterClear,
  afterTitle,
  enterStage,
  firstScreen,
  nextStageId,
} from './screenFlow.ts';

const none = EMPTY_PROGRESS;

describe('screenFlow', () => {
  it.each([
    ['', { type: 'title' }],
    ['?stage=3', { type: 'stage', id: 3 }],
    ['?stage=abc', { type: 'title' }],
    ['?stage=99', { type: 'title' }],
    ['?stage=2.5', { type: 'title' }],
    ['?stage=', { type: 'title' }],
  ])('%s で開く画面', (search, screen) => {
    expect(firstScreen(search)).toEqual(screen);
  });
  it('はじまりの話は初回だけ', () => {
    expect(afterTitle(none)).toEqual({
      type: 'story',
      id: 'opening',
      next: { type: 'select' },
    });
    expect(afterTitle({ cleared: [], seen: ['opening'] })).toEqual({
      type: 'select',
    });
  });
  it('前の話を挟んでステージに入る。見た話と、話の無いステージはすぐ入る', () => {
    expect(enterStage(2, none)).toEqual({
      type: 'story',
      id: 'before2',
      next: { type: 'stage', id: 2 },
    });
    expect(enterStage(2, { cleared: [], seen: ['before2'] })).toEqual({
      type: 'stage',
      id: 2,
    });
    expect(enterStage(1, none)).toEqual({ type: 'stage', id: 1 });
  });
  it('クリアの後は、後の話を挟んで選択へ', () => {
    expect(afterClear(6, none)).toEqual({
      type: 'story',
      id: 'ending',
      next: { type: 'select' },
    });
    expect(afterClear(2, none)).toEqual({ type: 'select' });
    expect(afterClear(6, { cleared: [], seen: ['ending'] })).toEqual({
      type: 'select',
    });
  });
  it('次のステージ。最後なら無い', () => {
    expect([nextStageId(1), nextStageId(5), nextStageId(6)]).toEqual([
      2,
      6,
      null,
    ]);
  });
});
