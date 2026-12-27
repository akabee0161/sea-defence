import { describe, expect, it } from 'vitest';
import { Hatchery } from './Hatchery.ts';

const a = { col: 2, row: 2, kind: 'octopus' } as const;
const b = { col: 0, row: 2, kind: 'coral' } as const;

describe('Hatchery', () => {
  it('1 秒で孵り、2 度は孵らない', () => {
    const h = new Hatchery();
    h.add(a);
    expect(h.update(0.5)).toEqual([]);
    expect(h.eggs[0].progress).toBeCloseTo(0.5);
    expect(h.update(0.5)).toEqual([a]);
    expect(h.update(1)).toEqual([]);
  });
  it('別々に置いた卵は別々に孵る', () => {
    const h = new Hatchery();
    h.add(a);
    h.update(0.5);
    h.add(b);
    expect(h.update(0.5)).toEqual([a]);
    expect(h.update(0.5)).toEqual([b]);
  });
  it('clear の後は孵らない', () => {
    const h = new Hatchery();
    h.add(a);
    h.clear();
    expect(h.update(2)).toEqual([]);
  });
});
