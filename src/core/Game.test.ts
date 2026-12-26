import { describe, expect, it } from 'vitest';
import { getStage, type StageDef } from '../defs/stageDefs.ts';
import { createFakeCanvas } from '../test/fakeCanvas.ts';
import { Game } from './Game.ts';

// タコの場所 (2,2) = (125,175)、最初のサメの出口 = (25,75)、2 つ目の卵の場所 = (375,675)
const setup = (stage: StageDef = getStage(6)) => {
  const input = createFakeCanvas();
  const game = new Game(input.canvas, stage);
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec * 60); i++) game.update(1 / 60);
  };
  return { game, run, ...input };
};
const emptyWave = { timeBonusTargetSec: 1, spawns: [] };

describe('Game の操作', () => {
  it('離れた場所でもタップで置け、1 秒後に仲間が生まれる', () => {
    const { game, run, tap } = setup();
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 2,
      hatching: 1,
      towers: 0,
    });
    run(1.1);
    expect(game.snapshot()).toMatchObject({ hatching: 0, towers: 1 });
  });
  it('連打しても卵は 1 個だけ減る', () => {
    const { game, tap } = setup();
    tap(125, 175);
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 1 });
  });
  it('卵が無いと知らせ、1.5 秒で消える', () => {
    const { game, run, tap } = setup({
      ...getStage(6),
      initialCrackedEggs: 0,
    });
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      hatching: 0,
      notice: 'たまごが たりないよ',
    });
    run(1.6);
    expect(game.snapshot().notice).toBeNull();
  });
  it('一時停止中のタップは何もしない', () => {
    const { game, tap } = setup();
    game.togglePause();
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 3, hatching: 0 });
  });
  it('ウェーブ終了画面のタップは何もしない', () => {
    const { game, run, tap } = setup({
      ...getStage(6),
      waves: [emptyWave, emptyWave],
    });
    game.startNextWave();
    run(0.1);
    expect(game.snapshot().phase).toBe('waveClear');
    const before = game.snapshot().crackedEggs;
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: before,
      hatching: 0,
    });
  });
  it('ゲームオーバー中のタップは何もしない', () => {
    const { game, run, tap } = setup();
    game.startNextWave();
    run(30);
    expect(game.snapshot().phase).toBe('gameOver');
    tap(125, 175);
    expect(game.snapshot().hatching).toBe(0);
  });
  it('孵る途中でやり直すと、後から仲間が出てこない', () => {
    const { game, run, tap } = setup();
    tap(125, 175);
    game.restart();
    run(2);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 3,
      hatching: 0,
      towers: 0,
    });
    tap(125, 175);
    expect(game.snapshot().hatching).toBe(1);
  });
  it('ウェーブ中は、サメを押せば突進、海を押せば移動', () => {
    const { game, run, tap } = setup();
    game.startNextWave();
    run(1 / 60);
    tap(325, 400);
    expect(game.snapshot().dashing).toBe(false);
    const { x, y } = game.snapshot().enemies[0];
    tap(x, y);
    expect(game.snapshot().dashing).toBe(true);
  });
  it('端や上の表示を押しても、カジキは画面の中にいる', () => {
    const { game, run, press, drag, release } = setup();
    press(0, 0);
    run(2);
    expect(game.snapshot().player.x).toBeGreaterThanOrEqual(20);
    expect(game.snapshot().player.y).toBeGreaterThanOrEqual(70);
    drag(400, 700);
    run(2);
    release();
    expect(game.snapshot().player.x).toBeLessThanOrEqual(380);
    expect(game.snapshot().player.y).toBeLessThanOrEqual(680);
  });
  it('卵の場所がもう無いステージでは、場所選びを飛ばす', () => {
    const s = getStage(6);
    const { game, run } = setup({
      ...s,
      waves: [emptyWave, emptyWave],
      map: {
        ...s.map,
        paths: [s.map.paths[0]],
        goalCols: [0],
        placementSpots: [],
      },
    });
    game.startNextWave();
    run(0.1);
    game.startNextWave();
    expect(game.snapshot().phase).toBe('build');
  });
  it('卵の場所が残っていれば、場所選びになる', () => {
    const { game, run, tap } = setup({
      ...getStage(6),
      waves: [emptyWave, emptyWave],
    });
    game.startNextWave();
    run(0.1);
    game.startNextWave();
    expect(game.snapshot().phase).toBe('eggPlacing');
    tap(375, 675);
    expect(game.snapshot().phase).toBe('build');
  });
});
