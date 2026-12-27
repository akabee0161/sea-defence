import { describe, expect, it } from 'vitest';
import { getStage, type StageDef } from '../defs/stageDefs.ts';
import { createFakeCanvas } from '../test/fakeCanvas.ts';
import { Game } from './Game.ts';

// タコの場所 (2,2) = (125,175)、最初のサメの出口 = (25,75)、2 つ目の卵の場所 = (375,675)
const setup = (stage: StageDef = getStage(6), { tutorial = false } = {}) => {
  const input = createFakeCanvas();
  const game = new Game(input.canvas, stage, { tutorial });
  const run = (sec: number) => {
    for (let i = 0; i < Math.round(sec * 60); i++) game.update(1 / 60);
  };
  /** 置き場所へ近づく（影絵が出る） */
  const approach = (x: number, y: number) => {
    input.tap(x, y);
    run(1);
  };
  return { game, run, approach, ...input };
};
const emptyWave = { timeBonusTargetSec: 1, spawns: [] };

describe('Game の描画', () => {
  it('1 回描くと、save と restore の数がそろう', () => {
    const { game, canvas, approach } = setup();
    approach(75, 75); // 影絵（DOM が要る）が出ない所へ
    const context = canvas.getContext('2d') as CanvasRenderingContext2D;
    let depth = 0;
    context.save = () => void depth++;
    context.restore = () => void depth--;
    game.draw();
    expect(depth).toBe(0);
  });
});

describe('Game の操作', () => {
  it('遠い置き場所のタップは、置かずに近づいて影絵を出す', () => {
    const { game, approach } = setup();
    approach(125, 175);
    const { player, ...rest } = game.snapshot();
    expect(rest).toMatchObject({
      crackedEggs: 3,
      hatching: 0,
      nearSpot: { col: 2, row: 2 },
    });
    // 影絵に重ならない所で止まる
    expect(Math.hypot(player.x - 125, player.y - 175)).toBeCloseTo(45, 0);
  });
  it('置き場所が隣り合っていても、タップした方の影絵が出る', () => {
    for (const [col, row] of [
      [1, 10],
      [1, 11],
      [2, 11],
    ]) {
      const { game, approach } = setup();
      approach(col * 50 + 25, row * 50 + 75);
      expect(game.snapshot().nearSpot).toEqual({ col, row });
    }
  });
  it('そばに置き場所が無ければ影絵は出ない', () => {
    const { game, approach } = setup();
    approach(75, 75);
    expect(game.snapshot().nearSpot).toBeNull();
  });
  it('影絵をタップすると置け、1 秒後に仲間が生まれる', () => {
    const { game, run, tap, approach } = setup();
    approach(125, 175);
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 2,
      hatching: 1,
      towers: 0,
    });
    run(1.1);
    expect(game.snapshot()).toMatchObject({ hatching: 0, towers: 1 });
  });
  it('隣のマスにはみ出た影絵をタップしても置ける', () => {
    const { game, tap, approach } = setup();
    approach(125, 275); // カニ (2,4)
    tap(154, 265); // 右の爪先は隣のマス
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 1 });
    approach(125, 275);
    // 置いた場所は、もう置き場所ではない
    expect(game.snapshot().nearSpot).not.toEqual({ col: 2, row: 4 });
  });
  it('隣り合う置き場所の境目を連打しても、隣には置かない', () => {
    const { game, tap, approach } = setup();
    approach(75, 575); // ウツボ (1,10)。すぐ下がタコ (1,11)
    tap(75, 598);
    tap(75, 598);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 1 });
  });
  it('移動の途中でそばの置き場所をタップすると、前の行き先へ流れない', () => {
    const { game, run, tap } = setup();
    tap(200, 620);
    run(2);
    expect(game.snapshot().player.y).toBeCloseTo(620, 3);
    tap(20, 570);
    run(4 / 60);
    const before = game.snapshot().player;
    tap(75, 625);
    run(1);
    expect(game.snapshot().player).toEqual(before);
    expect(game.snapshot().nearSpot).toEqual({ col: 1, row: 11 });
  });
  it('連打しても卵は 1 個だけ減る', () => {
    const { game, tap, approach } = setup();
    approach(125, 175);
    tap(125, 175);
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 1 });
  });
  it('卵が無いと知らせ、1.5 秒で消える', () => {
    const { game, run, tap, approach } = setup({
      ...getStage(6),
      initialCrackedEggs: 0,
    });
    approach(125, 175);
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      hatching: 0,
      notice: 'たまごが たりないよ',
    });
    run(1.6);
    expect(game.snapshot().notice).toBeNull();
  });
  it('一時停止中のタップは何もしない', () => {
    const { game, tap, approach } = setup();
    approach(125, 175);
    game.setPaused(true);
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 3, hatching: 0 });
  });
  it('ウェーブ終了画面のタップは何もしない', () => {
    const { game, run, tap, approach } = setup({
      ...getStage(6),
      waves: [emptyWave, emptyWave],
    });
    approach(125, 175);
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
    const { game, run, tap, approach } = setup();
    approach(125, 175);
    game.startNextWave();
    run(30);
    expect(game.snapshot().phase).toBe('gameOver');
    tap(125, 175);
    expect(game.snapshot().hatching).toBe(0);
  });
  it('孵る途中でやり直すと、後から仲間が出てこない', () => {
    const { game, run, tap, approach } = setup();
    approach(125, 175);
    tap(125, 175);
    game.restart();
    run(2);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 3,
      hatching: 0,
      towers: 0,
    });
    approach(125, 175);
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
  it('2 本目の指で海を押して離しても、1 本目のドラッグは続く', () => {
    const { game, run, press, drag, release } = setup();
    press(100, 400);
    press(300, 400, 2);
    release(2);
    drag(100, 300);
    run(2);
    expect(game.snapshot().player.x).toBeCloseTo(100, 0);
    expect(game.snapshot().player.y).toBeCloseTo(300, 0);
  });
  it('待ち時間中にサメを押しても、突進も移動もしない', () => {
    const { game, run, tap } = setup();
    game.startNextWave();
    run(1 / 60);
    const first = game.snapshot().enemies[0];
    tap(first.x, first.y);
    run(1);
    expect(game.snapshot().dashing).toBe(false);
    const before = game.snapshot().player;
    const { x, y } = game.snapshot().enemies[0];
    tap(x, y);
    run(0.2);
    expect(game.snapshot().dashing).toBe(false);
    expect(game.snapshot().player).toEqual(before);
  });
  it('サンゴとカニも孵る', () => {
    const { game, run, tap, approach } = setup();
    approach(25, 175);
    tap(25, 175);
    approach(125, 275);
    tap(125, 275);
    run(1.1);
    expect(game.snapshot()).toMatchObject({ corals: 1, towers: 1 });
  });
  it('全部のウェーブをクリアした後のタップは何もしない', () => {
    const { game, run, tap, approach } = setup({
      ...getStage(6),
      waves: [emptyWave],
    });
    approach(125, 175);
    game.startNextWave();
    run(0.1);
    expect(game.snapshot().phase).toBe('clear');
    const before = game.snapshot().crackedEggs;
    tap(125, 175);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: before,
      hatching: 0,
    });
  });
  it('孵る途中でウェーブが終わっても、次の場面で孵る', () => {
    const { game, run, tap, approach } = setup({
      ...getStage(6),
      waves: [emptyWave, emptyWave],
    });
    approach(125, 175);
    game.startNextWave();
    tap(125, 175);
    run(0.1);
    game.startNextWave();
    tap(375, 675);
    run(1.1);
    expect(game.snapshot()).toMatchObject({ hatching: 0, towers: 1 });
  });
  it('「つぎへ」を二度押ししても、次のウェーブは始まらない', () => {
    const { game, run } = setup({
      ...getStage(1),
      waves: [emptyWave, emptyWave],
    });
    game.startNextWave();
    run(0.1);
    game.startNextWave();
    game.startNextWave();
    expect(game.snapshot().phase).toBe('build');
    expect(game.canStartWave).toBe(false);
    run(0.6);
    expect(game.canStartWave).toBe(true);
    game.startNextWave();
    expect(game.snapshot().phase).toBe('wave');
  });
  it('次のステージへ進んだ直後は、▶ が少しの間押せない', () => {
    const { game, run } = setup();
    game.holdStart();
    game.startNextWave();
    expect(game.snapshot().phase).toBe('build');
    run(0.6);
    game.startNextWave();
    expect(game.snapshot().phase).toBe('wave');
  });
  it('一時停止中は ▶ を押せない', () => {
    const { game } = setup();
    game.setPaused(true);
    expect(game.canStartWave).toBe(false);
  });
  it('ステージ 1 を案内どおりに進められる', () => {
    const { game, run, tap } = setup(getStage(1), { tutorial: true });
    run(0.1);
    expect(game.snapshot().guide).toBe('しろい まるを タッチ！');
    game.startNextWave();
    tap(225, 575); // 頼んでいない場所
    run(1);
    expect(game.snapshot()).toMatchObject({
      phase: 'build',
      hatching: 0,
      // カジキは、下の案内の帯に隠れない所から始まる
      player: { x: 200, y: 570 },
    });
    tap(175, 375);
    run(1);
    expect(game.snapshot().guide).toBe('かげを タッチ！');
    tap(175, 375);
    run(0.1);
    expect(game.snapshot().guide).toBe('▶を おして はじめよう');
    game.startNextWave();
    run(3);
    expect(game.snapshot().guide).toBe('サメを タッチ！');
    const stopped = game.snapshot().enemies;
    run(5);
    // サメは止まったまま、増えない
    expect(game.snapshot().enemies).toEqual(stopped);
    tap(stopped[0].x, stopped[0].y);
    expect(game.snapshot()).toMatchObject({ guide: null, dashing: true });
    run(1);
    expect(game.snapshot().enemies).not.toEqual(stopped);
  });
  it('サメが止まっている間にやり直すと、案内の最初から始まる', () => {
    const { game, run, tap } = setup(getStage(1), { tutorial: true });
    run(0.1);
    tap(175, 375);
    run(1);
    tap(175, 375);
    run(0.1);
    game.startNextWave();
    run(3);
    game.setPaused(true);
    game.setPaused(false);
    game.restart();
    run(0.1);
    expect(game.snapshot()).toMatchObject({
      phase: 'build',
      guide: 'しろい まるを タッチ！',
      towers: 0,
    });
  });
  it('案内より先に突進しても、サメは止まったままにならない', () => {
    const { game, run, tap } = setup(getStage(1), { tutorial: true });
    run(0.1);
    tap(175, 375);
    run(1);
    tap(175, 375);
    run(0.1);
    game.startNextWave();
    run(1 / 60);
    const [first] = game.snapshot().enemies;
    tap(first.x, first.y);
    run(3);
    expect(game.snapshot().guide).toBeNull();
    const before = game.snapshot().enemies;
    run(0.5);
    expect(game.snapshot().enemies).not.toEqual(before);
  });
  it('今の案内の種類が分かる', () => {
    const { game, run } = setup(getStage(1), { tutorial: true });
    expect(game.guideType).toBe('approach');
    run(0.1);
    expect(game.guideType).toBe('approach');
  });
  it('止める・動かすを指定できる', () => {
    const { game } = setup();
    game.setPaused(true);
    game.setPaused(true);
    expect(game.canStartWave).toBe(false);
    game.setPaused(false);
    expect(game.canStartWave).toBe(true);
  });
  it('案内中は、頼んでいない場所に影絵を出さない', () => {
    const { game, run } = setup(getStage(1), { tutorial: true });
    run(0.1);
    // 開始位置のそばには別のタコの場所 (4,10) がある
    expect(game.snapshot().nearSpot).toBeNull();
  });
  it('卵が着くたびに上の表示の数が増え、途中で「つぎへ」を押しても数は正しい', () => {
    const { game, run } = setup({
      ...getStage(1),
      waves: [emptyWave, emptyWave],
    });
    game.startNextWave();
    run(0.1);
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 5,
      shownCrackedEggs: 2,
    });
    game.advanceEffects(0.85);
    expect(game.snapshot().shownCrackedEggs).toBe(3);
    game.startNextWave();
    expect(game.snapshot()).toMatchObject({
      crackedEggs: 5,
      shownCrackedEggs: 5,
    });
  });
  it('最後のウェーブの後は、ウェーブ終了の画面にならず卵も飛ばない', () => {
    const { game, run } = setup({ ...getStage(1), waves: [emptyWave] });
    game.startNextWave();
    run(0.1);
    expect(game.isWaveClear).toBe(false);
    expect(game.snapshot()).toMatchObject({
      phase: 'clear',
      crackedEggs: 5,
      shownCrackedEggs: 5,
    });
  });
  it('最初のコマより前のタップでも、案内の決まりが効く', () => {
    const { game, run, tap } = setup(getStage(1), { tutorial: true });
    tap(225, 575); // 頼んでいない場所 (4,10)
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 0 });
    game.restart();
    tap(225, 575);
    run(0.1);
    expect(game.snapshot()).toMatchObject({ crackedEggs: 2, hatching: 0 });
  });
});
