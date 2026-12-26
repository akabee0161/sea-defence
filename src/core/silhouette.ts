import type { SpotKind } from '../defs/mapDefs.ts';
import { CoralWall } from '../entities/CoralWall.ts';
import { createTower, TowerKind } from '../entities/Tower.ts';
import { Renderer } from './Renderer.ts';

const SIZE = 100;
const CLIP_RADIUS = 40; // 射程の輪を影絵に含めない
const COLOR = '#dff3ff';

const TOWER_KINDS: Record<Exclude<SpotKind, 'coral'>, TowerKind> = {
  octopus: TowerKind.Octopus,
  crab: TowerKind.Crab,
  hermit_crab: TowerKind.HermitCrab,
  eel: TowerKind.Eel,
};

const cache = new Map<SpotKind, HTMLCanvasElement>();

function drawAlly(renderer: Renderer, kind: SpotKind): void {
  if (kind === 'coral') {
    const coral = new CoralWall(0, 0);
    coral.showHpBar = false;
    coral.draw(renderer);
  } else {
    createTower(TOWER_KINDS[kind], 0, 0).draw(renderer);
  }
}

/** 置き場所に出す影絵（100×100、仲間が中央）。種類ごとに 1 度だけ作る。 */
export function getSilhouette(kind: SpotKind): HTMLCanvasElement {
  const cached = cache.get(kind);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new Renderer(canvas);
  const ctx = renderer.context;

  ctx.save();
  ctx.beginPath();
  ctx.arc(SIZE / 2, SIZE / 2, CLIP_RADIUS, 0, Math.PI * 2);
  ctx.clip();
  // マス (0,0) の中心 (25, 75) を canvas の中央へ
  ctx.translate(25, -25);
  drawAlly(renderer, kind);
  ctx.restore();

  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = COLOR;
  ctx.fillRect(0, 0, SIZE, SIZE);

  cache.set(kind, canvas);
  return canvas;
}
