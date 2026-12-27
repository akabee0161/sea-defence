/** 話に出す大きな絵（200×200、透明の地）。今ある絵を大きくした仮の物。 */
import type { StoryArt } from '../defs/storyDefs.ts';
import { Enemy, type EnemyKind } from '../entities/Enemy.ts';
import { Player } from '../entities/Player.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { getAllyImage } from './allyImage.ts';
import { drawCrackedEggIcon, drawEggIcon } from './eggIcon.ts';
import { Renderer } from './Renderer.ts';

const SIZE = 200;
const EGG_R = 60;
/** 体の横幅が、絵の 8 割になる大きさ */
const BODY_W = SIZE * 0.8;

/** 体の左右の端（中心から）に合わせて、拡大して中央に描く */
function drawCentered(
  renderer: Renderer,
  left: number,
  right: number,
  draw: () => void,
): void {
  const ctx = renderer.context;
  const scale = BODY_W / (right - left);
  ctx.save();
  ctx.translate(SIZE / 2, SIZE / 2);
  ctx.scale(scale, scale);
  ctx.translate(-(left + right) / 2, 0);
  draw();
  ctx.restore();
}

function drawShark(renderer: Renderer, kind: EnemyKind): void {
  const shark = new Enemy([new Vector2D(0, 0)], kind);
  shark.showHpBar = false;
  drawCentered(renderer, -1.6 * shark.radius, 1.3 * shark.radius, () =>
    shark.draw(renderer),
  );
}

export function getStoryImage(art: StoryArt): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const renderer = new Renderer(canvas);
  const ctx = renderer.context;

  switch (art) {
    case 'swordfish':
      // 尾の先が -39、くちばしの先が 43
      drawCentered(renderer, -39, 43, () => new Player(0, 0).draw(renderer));
      break;
    case 'shark':
      drawShark(renderer, 'small');
      break;
    case 'boss':
      drawShark(renderer, 'boss');
      break;
    case 'egg':
      drawEggIcon(ctx, SIZE / 2, SIZE / 2, EGG_R);
      break;
    case 'crackedEgg':
      drawCrackedEggIcon(ctx, SIZE / 2, SIZE / 2, EGG_R);
      break;
    default:
      // カニのはさみが切れないように、中央の 80×80 を使う
      ctx.drawImage(getAllyImage(art), 10, 10, 80, 80, 0, 0, SIZE, SIZE);
  }
  return canvas;
}
