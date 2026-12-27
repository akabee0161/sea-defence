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

function drawAlly(renderer: Renderer, kind: SpotKind): void {
  if (kind === 'coral') {
    const coral = new CoralWall(0, 0);
    coral.showHpBar = false;
    coral.draw(renderer);
  } else {
    createTower(TOWER_KINDS[kind], 0, 0).draw(renderer);
  }
}

/** 仲間が中央の 100×100 の canvas に、塗りつぶさない絵を描く */
function renderAlly(kind: SpotKind): HTMLCanvasElement {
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
  return canvas;
}

/** 種類ごとに 1 度だけ作る */
function cachedByKind(
  make: (kind: SpotKind) => HTMLCanvasElement,
): (kind: SpotKind) => HTMLCanvasElement {
  const cache = new Map<SpotKind, HTMLCanvasElement>();
  return (kind) => {
    const image = cache.get(kind) ?? make(kind);
    cache.set(kind, image);
    return image;
  };
}

/** 仲間の絵（100×100）。説明の画面に出す。 */
export const getAllyImage = cachedByKind(renderAlly);

/** 置き場所に出す影絵（100×100）。 */
export const getSilhouette = cachedByKind((kind) => {
  const canvas = renderAlly(kind);
  const ctx = new Renderer(canvas).context;
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = COLOR;
  ctx.fillRect(0, 0, SIZE, SIZE);
  return canvas;
});
