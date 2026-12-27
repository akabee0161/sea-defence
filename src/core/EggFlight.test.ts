import { describe, expect, it } from 'vitest';
import { EggFlight } from './EggFlight.ts';

describe('EggFlight', () => {
  it('0.1 秒ずつ遅れて出て、0.8 秒で着く', () => {
    const f = new EggFlight();
    f.start([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
    ]);
    f.update(0.4);
    expect(f.flying.map((e) => e.progress)).toEqual([
      expect.closeTo(0.5),
      expect.closeTo(0.375),
    ]);
    f.update(0.45);
    expect(f.flying).toHaveLength(1);
    f.update(0.1);
    expect(f.flying).toHaveLength(0);
  });
});
