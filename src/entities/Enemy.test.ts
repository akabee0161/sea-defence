import { describe, expect, it } from 'vitest';
import type { Renderer } from '../core/Renderer.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { Enemy, type EnemyKind } from './Enemy.ts';

const DT = 1 / 60;

const defeatedAt = (x: number, kind: EnemyKind = 'small'): Enemy => {
  const shark = new Enemy([new Vector2D(x, 300), new Vector2D(x, 600)], kind);
  shark.takeDamage(99999);
  return shark;
};

describe('倒したサメ', () => {
  it('近い方の端へ向かって逃げる', () => {
    const left = defeatedAt(100);
    const right = defeatedAt(300);
    left.update(0.35);
    right.update(0.35);
    expect(left.fleeOffset).toBeLessThan(0);
    expect(right.fleeOffset).toBeGreaterThan(0);
  });

  it('逃げている間も、本当の位置は変わらない', () => {
    const shark = defeatedAt(100);
    shark.update(0.35);
    expect(shark.pos).toMatchObject({ x: 100, y: 300 });
  });

  it('0.7 秒で消える', () => {
    const shark = defeatedAt(100);
    shark.update(0.69);
    expect(shark.isActive).toBe(true);
    shark.update(0.02);
    expect(shark.isActive).toBe(false);
  });

  it.each<[EnemyKind, number]>([
    ['small', 30],
    ['medium', 50],
    ['boss', 68],
  ])('消えるまでに画面の外へ出る（%s）', (kind, halfWidth) => {
    const shark = defeatedAt(200, kind);
    let last = 0;
    while (shark.isActive) {
      last = shark.fleeOffset;
      shark.update(DT);
    }
    expect(Math.abs(last)).toBeGreaterThanOrEqual(200 + halfWidth);
  });

  it('倒れていなければずれない', () => {
    const shark = new Enemy([new Vector2D(100, 300), new Vector2D(100, 600)]);
    shark.update(DT);
    expect(shark.fleeOffset).toBe(0);
  });
});

describe('HP の棒', () => {
  /** 描いた棒の、上の辺の y */
  const gaugeY = (kind: EnemyKind, y: number): number => {
    let top = Number.NaN;
    const renderer = {
      context: { fillRect: () => {} },
      drawGauge: (_x: number, gaugeTop: number) => {
        top = gaugeTop;
      },
    } as unknown as Renderer;
    const shark = new Enemy(
      [new Vector2D(100, y), new Vector2D(100, 600)],
      kind,
    );
    shark.update(DT);
    shark.draw(renderer);
    return top;
  };

  it('画面に入ったばかりの大きなサメでも、上の表示に隠れない', () => {
    expect(gaugeY('boss', 75)).toBeGreaterThanOrEqual(54);
  });

  it('下まで来たら、絵の上に出す', () => {
    expect(gaugeY('boss', 400)).toBeLessThan(400 - 62);
  });
});
