/** 自動で遊んで、ステージの難しさを守るテスト。 */
import { describe, expect, it } from 'vitest';
import { Game } from '../core/Game.ts';
import { getStage } from '../defs/stageDefs.ts';
import { play } from '../test/autoPlay.ts';
import { createFakeCanvas } from '../test/fakeCanvas.ts';

/** 頼まれたことと ▶・「つぎへ」だけを押す子 */
function playOnlyAsAsked(): string {
  const input = createFakeCanvas();
  const game = new Game(input.canvas, getStage(1));
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec * 60); i++) game.update(1 / 60);
  };
  run(0.1);
  input.tap(175, 375);
  run(1);
  input.tap(175, 375);
  run(0.1);
  game.startNextWave();
  run(3);
  const [shark] = game.snapshot().enemies;
  input.tap(shark.x, shark.y);
  for (let sec = 0; sec < 300; sec++) {
    const { phase } = game.snapshot();
    if (phase === 'clear' || phase === 'gameOver') return phase;
    if (phase === 'waveClear' || phase === 'build') game.startNextWave();
    run(1);
  }
  return 'timeout';
}

describe('ステージの難しさ', () => {
  it.each([
    1, 2, 3, 4, 5,
  ])('ステージ %i は、5 秒に 1 回だけ突進する人でもクリアできる', (id) => {
    expect(play(getStage(id), { dashEvery: 5, maxAllies: 99 })).toBe('clear');
  });
  it('ステージ 1 は、案内の 1 匹を置くだけでもクリアできる', () => {
    expect(play(getStage(1), { dashEvery: 5, maxAllies: 1 })).toBe('clear');
  });
  it.each([2, 3, 4, 5])('ステージ %i は、1 匹だけではクリアできない', (id) => {
    expect(play(getStage(id), { dashEvery: 5, maxAllies: 1 })).toBe('gameOver');
  });
  it('ステージ 1 は、案内で頼まれたことだけをしてもクリアできる', () => {
    expect(playOnlyAsAsked()).toBe('clear');
  });
  it.each([
    1, 2, 3, 5,
  ])('ステージ %i は、15 秒に 1 回だけ突進する人でもクリアできる', (id) => {
    expect(play(getStage(id), { dashEvery: 15, maxAllies: 99 })).toBe('clear');
  });
});
