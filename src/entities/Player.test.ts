import { describe, expect, it } from 'vitest';
import type { Renderer } from '../core/Renderer.ts';
import { Player } from './Player.ts';

/** 待ちの輪として描いた円弧を集める */
const ringArcs = (y: number, progress: number, highlight: boolean) => {
  const arcs: { cy: number; sweep: number }[] = [];
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key];
      if (key === 'arc') {
        return (_x: number, cy: number, _r: number, a: number, b: number) => {
          arcs.push({ cy, sweep: b - a });
        };
      }
      return () => {};
    },
  });
  new Player(200, y).drawCooldown(
    { context } as unknown as Renderer,
    progress,
    highlight,
  );
  return arcs;
};

describe('カジキの待ちの輪', () => {
  it('光らせるときは、待ち始めでも 1 周の輪が見える', () => {
    const sweeps = ringArcs(400, 0, true).map((a) => a.sweep);
    expect(Math.max(...sweeps)).toBeCloseTo(Math.PI * 2);
  });
  it('ふだんは進んだぶんだけを描く', () => {
    expect(ringArcs(400, 0.25, false).map((a) => a.sweep)).toEqual([
      Math.PI / 2,
    ]);
  });
  it('上の表示に隠れる高さでは、カジキの下に出す', () => {
    expect(ringArcs(400, 0.5, false)[0].cy).toBe(350);
    expect(ringArcs(90, 0.5, false)[0].cy).toBe(140);
  });
});
