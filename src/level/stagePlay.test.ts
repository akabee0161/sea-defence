/** 自動で遊んで、ステージの難しさを守るテスト。 */
import { describe, expect, it } from 'vitest';
import { Game } from '../core/Game.ts';
import { getStage, type StageDef } from '../defs/stageDefs.ts';
import { createFakeCanvas } from '../test/fakeCanvas.ts';

const WAVE_LIMIT_SEC = 240;

interface Style {
  /** 何秒ごとに突進するか */
  dashEvery: number;
  maxAllies: number;
}

const center = (col: number, row: number) =>
  [col * 50 + 25, row * 50 + 75] as const;

function play(
  stage: StageDef,
  { dashEvery, maxAllies }: Style,
): 'clear' | 'gameOver' {
  const input = createFakeCanvas();
  const game = new Game(input.canvas, stage, { tutorial: false });
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec * 60); i++) game.update(1 / 60);
  };
  const { placementSpots, goalCols, goalRow, initialGoalIdx } = stage.map;
  const opened = new Set([goalCols[initialGoalIdx]]);
  let placed = 0;

  for (;;) {
    const { phase } = game.snapshot();
    if (phase === 'clear' || phase === 'gameOver') return phase;
    if (phase === 'waveClear') {
      game.startNextWave();
    } else if (phase === 'eggPlacing') {
      const col = goalCols.find((c) => !opened.has(c));
      if (col === undefined) throw new Error('選べる卵の場所がありません');
      opened.add(col);
      input.tap(...center(col, goalRow));
    } else if (phase === 'build') {
      while (
        placed < Math.min(maxAllies, placementSpots.length) &&
        game.snapshot().crackedEggs > 0
      ) {
        const { col, row } = placementSpots[placed++];
        input.tap(...center(col, row));
        run(1);
        input.tap(...center(col, row));
        run(1.2);
      }
      run(0.6);
      game.startNextWave();
      playWave();
    }
  }

  function playWave(): void {
    let wait = 1;
    for (let frame = 0; game.snapshot().phase === 'wave'; frame++) {
      if (frame > WAVE_LIMIT_SEC * 60)
        throw new Error('ウェーブが終わりません');
      run(1 / 60);
      wait -= 1 / 60;
      if (wait > 0 || game.snapshot().phase !== 'wave') continue;
      const [target] = game.snapshot().enemies.sort((a, b) => b.y - a.y);
      if (!target) continue;
      input.tap(target.x, target.y);
      // 待ち時間中で突進できなかったら、次のコマでもう一度押す
      if (game.snapshot().dashing) wait = dashEvery;
    }
  }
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
});
