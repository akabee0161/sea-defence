import { describe, expect, it } from 'vitest';
import { type Facing, facingFrom, sharkFacing } from './facing.ts';

const RIGHT: Facing = { flip: false, tilt: 'f' };
const LEFT: Facing = { flip: true, tilt: 'f' };

describe('進む向きから絵を選ぶ', () => {
  it.each<[string, number, number, Facing, Facing]>([
    ['右', 1, 0, LEFT, { flip: false, tilt: 'f' }],
    ['左', -1, 0, RIGHT, { flip: true, tilt: 'f' }],
    ['真下（直前が左向き）', 0, 1, LEFT, { flip: true, tilt: 'd60' }],
    ['真上', 0, -1, RIGHT, { flip: false, tilt: 'u60' }],
    ['右下', 1, 1, RIGHT, { flip: false, tilt: 'd30' }],
    ['左上', -1, -1, RIGHT, { flip: true, tilt: 'u30' }],
    ['止まっている', 0, 0, LEFT, LEFT],
    ['ほぼ真下で、わずかに左', -0.05, 1, RIGHT, { flip: false, tilt: 'd60' }],
  ])('%s', (_label, dx, dy, previous, expected) => {
    expect(facingFrom(dx, dy, previous)).toEqual(expected);
  });

  it('サメは 30 度の絵が無いので 60 度に寄せる', () => {
    expect(sharkFacing(1, 1, RIGHT)).toEqual({ flip: false, tilt: 'd60' });
    expect(sharkFacing(1, -1, RIGHT)).toEqual({ flip: false, tilt: 'u60' });
    expect(sharkFacing(-1, 0.1, RIGHT)).toEqual({ flip: true, tilt: 'f' });
  });

  it('サメは止まっていても 30 度の絵を選ばない', () => {
    expect(sharkFacing(0, 0, { flip: true, tilt: 'd30' })).toEqual({
      flip: true,
      tilt: 'd60',
    });
  });
});
