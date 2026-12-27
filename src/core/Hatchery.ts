import type { PlacementSpot } from '../defs/mapDefs.ts';

export const HATCH_DURATION = 1.0; // 置いてから仲間が生まれるまでの秒数

/** 置いてから孵るまでの卵をまとめて持つ。 */
export class Hatchery {
  private hatching: { spot: PlacementSpot; age: number }[] = [];

  add(spot: PlacementSpot): void {
    this.hatching.push({ spot, age: 0 });
  }

  /** 時間を進め、この回で孵った場所を返す。 */
  update(deltaTime: number): PlacementSpot[] {
    for (const egg of this.hatching) egg.age += deltaTime;
    const hatched = this.hatching.filter((e) => e.age >= HATCH_DURATION);
    this.hatching = this.hatching.filter((e) => e.age < HATCH_DURATION);
    return hatched.map((e) => e.spot);
  }

  get eggs(): readonly {
    readonly spot: PlacementSpot;
    readonly progress: number;
  }[] {
    return this.hatching.map(({ spot, age }) => ({
      spot,
      progress: Math.min(age / HATCH_DURATION, 1),
    }));
  }

  clear(): void {
    this.hatching = [];
  }
}
