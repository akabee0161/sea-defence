import { describe, expect, it } from 'vitest';
import { WaveManager } from './WaveManager.ts';

describe('WaveManager', () => {
  it('全部出てからの時間は、進めた分だけ数える（止めている間は増えない）', () => {
    const manager = new WaveManager(
      [
        {
          timeBonusTargetSec: 1,
          spawns: [{ enemyId: 'small', spawnIdx: 0 }],
        },
      ],
      () => {},
    );
    expect(manager.secondsSinceAllSpawned).toBeNull();
    manager.startWave();
    manager.update(0, 0); // 1 匹目が出る
    manager.update(1, 1); // 全部出たと分かる
    manager.update(3, 1);
    expect(manager.secondsSinceAllSpawned).toBe(3);
  });
});
