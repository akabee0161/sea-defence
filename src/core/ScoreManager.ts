export interface WaveScoreDetails {
  /** 守れた卵の数 */
  eggs: number;
  eggScore: number;
  timeBonus: number;
  total: number;
  crackedEggsEarned: number;
}

export class ScoreManager {
  private _total = 0;
  private _lastWaveDetails: WaveScoreDetails | null = null;

  finalizeWave(
    _waveNumber: number,
    currentHp: number,
    secondsSinceAllSpawned: number | null,
  ): WaveScoreDetails {
    const eggScore = currentHp * 50;
    const timeBonus = this.calcTimeBonus(secondsSinceAllSpawned);
    const total = eggScore + timeBonus;
    const crackedEggsEarned = currentHp;

    this._lastWaveDetails = {
      eggs: currentHp,
      eggScore,
      timeBonus,
      total,
      crackedEggsEarned,
    };
    this._total += total;
    return this._lastWaveDetails;
  }

  private calcTimeBonus(elapsedSec: number | null): number {
    if (elapsedSec === null) return 0;
    return Math.max(0, 1000 - Math.floor(elapsedSec / 2) * 50);
  }

  get total(): number {
    return this._total;
  }
  get lastDetails(): WaveScoreDetails | null {
    return this._lastWaveDetails;
  }

  reset(): void {
    this._total = 0;
    this._lastWaveDetails = null;
  }
}
