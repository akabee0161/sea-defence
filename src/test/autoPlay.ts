/** 自動で遊ぶ。難しさのテストで使う。 */
import { Game } from '../core/Game.ts';
import type { StageDef } from '../defs/stageDefs.ts';
import { createFakeCanvas } from './fakeCanvas.ts';

const WAVE_LIMIT_SEC = 240;

export interface Style {
  /** 何秒ごとに突進するか */
  dashEvery: number;
  maxAllies: number;
}

const center = (col: number, row: number) =>
  [col * 50 + 25, row * 50 + 75] as const;

export function play(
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
