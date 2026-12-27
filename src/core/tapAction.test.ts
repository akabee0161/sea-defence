import { describe, expect, it } from 'vitest';
import {
  decideTap,
  enemyTapRadius,
  type TapContext,
  type TapEnemy,
} from './tapAction.ts';

const spot = { col: 2, row: 2, kind: 'octopus' } as const;
const shark = (x: number, over: Partial<TapEnemy> = {}): TapEnemy => ({
  pos: { x, y: 100 },
  radius: 11,
  isActive: true,
  isDying: false,
  ...over,
});
const ctx = (
  over: Partial<TapContext<TapEnemy>> = {},
): TapContext<TapEnemy> => ({
  enemies: [],
  canDash: true,
  freeSpot: null,
  nearSpot: spot,
  crackedEggs: 1,
  ...over,
});
const p = { x: 100, y: 100 };

describe('decideTap', () => {
  it('当たりは半径 +16、最低 30', () => {
    expect([11, 17, 30].map(enemyTapRadius)).toEqual([30, 33, 46]);
  });
  it('置き場所よりサメを先に選ぶ', () => {
    const e = shark(130);
    expect(decideTap(p, ctx({ enemies: [e], freeSpot: spot }))).toEqual({
      type: 'dash',
      enemy: e,
    });
  });
  it('重なったら近い方', () => {
    const near = shark(105);
    expect(decideTap(p, ctx({ enemies: [shark(120), near] }))).toEqual({
      type: 'dash',
      enemy: near,
    });
  });
  it('当たりの外は選ばない', () => {
    expect(decideTap(p, ctx({ enemies: [shark(131)] }))).toEqual({
      type: 'move',
    });
  });
  it('逃げていくサメは選ばない', () => {
    expect(
      decideTap(
        p,
        ctx({ enemies: [shark(100, { isDying: true })], freeSpot: spot }),
      ),
    ).toEqual({ type: 'place', spot });
  });
  it('待ち時間中にサメを押しても移動しない', () => {
    expect(
      decideTap(p, ctx({ enemies: [shark(100)], canDash: false })),
    ).toEqual({ type: 'dashNotReady' });
  });
  it('卵が無ければ置けない', () => {
    expect(decideTap(p, ctx({ freeSpot: spot, crackedEggs: 0 }))).toEqual({
      type: 'noEggs',
    });
  });
  it('影絵の出ていない置き場所には、置かずに近づく', () => {
    for (const crackedEggs of [0, 1]) {
      expect(
        decideTap(p, ctx({ freeSpot: spot, nearSpot: null, crackedEggs })),
      ).toEqual({ type: 'approach', spot });
    }
  });
  it('何も無ければ移動', () => {
    expect(decideTap(p, ctx())).toEqual({ type: 'move' });
  });
});
