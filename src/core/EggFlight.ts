/** 守った卵が、上の表示へ飛んでいく動き。 */
const FLIGHT_DURATION = 0.8; // 1 個が着くまでの秒数
const FLIGHT_GAP = 0.1; // 次の卵が出るまでの秒数

interface Point {
  x: number;
  y: number;
}

export class EggFlight {
  private from: readonly Point[] = [];
  private elapsed = 0;

  start(from: readonly Point[]): void {
    this.from = from;
    this.elapsed = 0;
  }

  update(deltaTime: number): void {
    this.elapsed += deltaTime;
  }

  /** まだ着いていない卵。出る前の卵は progress 0 */
  get flying(): readonly { from: Point; progress: number }[] {
    return this.from
      .map((from, i) => ({
        from,
        progress: Math.max(
          0,
          (this.elapsed - i * FLIGHT_GAP) / FLIGHT_DURATION,
        ),
      }))
      .filter((egg) => egg.progress < 1);
  }

  clear(): void {
    this.from = [];
  }
}
