/** 1 つ頼んで、できたら次へ進む案内。描画とは切り離す。 */
import type { PlacementSpot } from '../defs/mapDefs.ts';
import type { TutorialStep } from '../defs/stageDefs.ts';
import type { GamePhase } from './Game.ts';
import type { TapAction } from './tapAction.ts';

interface Cell {
  col: number;
  row: number;
}

interface TutorialView {
  phase: GamePhase;
  nearSpot: PlacementSpot | null;
  sharkInView: boolean;
}

const isSame = (a: Cell, b: Cell): boolean =>
  a.col === b.col && a.row === b.row;

export class Tutorial {
  private index = 0;
  // どのステージも準備から始まる。最初のコマより前のタップにも決まりを効かせる
  private phase: GamePhase = 'build';
  private sharkInView = false;
  private readonly steps: readonly TutorialStep[];

  constructor(steps: readonly TutorialStep[]) {
    this.steps = steps;
  }

  /** 毎フレーム呼ぶ。状態だけで終わる手順を進める */
  observe({ phase, nearSpot, sharkInView }: TutorialView): void {
    this.phase = phase;
    this.sharkInView = sharkInView;
    const step = this.steps[this.index];
    if (step?.type === 'approach') {
      if (nearSpot && isSame(nearSpot, step.spot)) this.index++;
    } else if (step?.type === 'dash' && phase !== 'wave') {
      this.index++;
    }
  }

  /** 今、画面に出す手順。場面が合わないときは null */
  get current(): TutorialStep | null {
    const step = this.steps[this.index];
    if (!step) return null;
    if (step.type === 'dash') {
      return this.phase === 'wave' && this.sharkInView ? step : null;
    }
    return this.phase === 'build' ? step : null;
  }

  allows(action: TapAction<unknown>): boolean {
    const step = this.current;
    if (!step) return true;
    switch (step.type) {
      case 'approach':
      case 'place':
        return (
          (action.type === 'approach' || action.type === 'place') &&
          isSame(action.spot, step.spot)
        );
      case 'start':
        return true;
      case 'dash':
        return action.type === 'dash';
    }
  }

  onAction(action: TapAction<unknown>): void {
    if (action.type === 'place') {
      // 「近づいた」を observe が見る前に置くこともあるので、まとめて進める
      let step = this.steps[this.index];
      while (
        (step?.type === 'approach' || step?.type === 'place') &&
        isSame(step.spot, action.spot)
      ) {
        step = this.steps[++this.index];
      }
    } else if (action.type === 'dash') {
      // 案内が出る前の突進でも済みにする（後から止めると、待ち時間が進まず動けなくなる）
      if (this.steps[this.index]?.type === 'dash') this.index++;
    }
  }

  onWaveStart(): void {
    if (this.steps[this.index]?.type === 'start') this.index++;
  }

  get blocksStart(): boolean {
    const type = this.steps[this.index]?.type;
    return type === 'approach' || type === 'place';
  }

  get freezesWorld(): boolean {
    return this.current?.type === 'dash';
  }

  /** やり直し。最後まで終わっていれば、もう出さない */
  restart(): void {
    if (this.index < this.steps.length) this.index = 0;
    this.phase = 'build';
    this.sharkInView = false;
  }
}
