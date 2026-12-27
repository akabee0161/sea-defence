/** 話と題の絵を canvas に組み立てる。 */
import { SCENES, type Scene, TITLE_SCENE } from '../art/scenes.ts';
import { cellRandom, SAND } from '../art/seabedTiles.ts';
import { drawSprite } from '../art/sprites.ts';
import type { StoryArt } from '../defs/storyDefs.ts';

const STORY_SIZE = 200;
const TITLE_WIDTH = 400;
const TITLE_HEIGHT = 700;
const LOGO_Y = 130;

function drawScene(
  ctx: CanvasRenderingContext2D,
  { zoom, bands, sand, parts }: Scene,
): void {
  const { width, height } = ctx.canvas;
  let y = 0;
  for (const band of bands) {
    ctx.fillStyle = band.color;
    ctx.fillRect(0, y, width, band.height * zoom);
    // 帯の境目を、1 画素おきの点でなじませる
    for (let x = 0; y > 0 && x < width; x += zoom * 4) {
      ctx.fillRect(x, y - zoom, zoom * 2, zoom);
    }
    y += band.height * zoom;
  }
  if (sand > 0) drawSand(ctx, height - sand * zoom, zoom);
  for (const { sprite, x, y: partY, flip } of parts) {
    drawSprite(ctx, sprite, x * zoom, partY * zoom, { flip, zoom });
  }
}

function drawSand(
  ctx: CanvasRenderingContext2D,
  top: number,
  zoom: number,
): void {
  const { width, height } = ctx.canvas;
  ctx.fillStyle = SAND.edge;
  ctx.fillRect(0, top, width, zoom);
  ctx.fillStyle = SAND.base;
  ctx.fillRect(0, top + zoom, width, height - top - zoom);
  ctx.fillStyle = SAND.shade;
  const cell = zoom * 6;
  for (let row = 0; top + (row + 1) * cell < height; row++) {
    for (let col = 0; col * cell < width; col++) {
      if (cellRandom(col, row, 7) > 0.3) continue;
      const shift = Math.floor(cellRandom(col, row, 8) * 4) * zoom;
      ctx.fillRect(
        col * cell + shift,
        top + zoom * 3 + row * cell,
        zoom * 2,
        zoom,
      );
    }
  }
}

function sceneCanvas(
  scene: Scene,
  width: number,
  height: number,
): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get 2D canvas context');
  drawScene(ctx, scene);
  return ctx;
}

/** 話の 1 枚の絵（200×200） */
export const getStoryImage = (art: StoryArt): HTMLCanvasElement =>
  sceneCanvas(SCENES[art], STORY_SIZE, STORY_SIZE).canvas;

/** 題の画面いっぱいの絵（400×700） */
export function getTitleImage(): HTMLCanvasElement {
  const ctx = sceneCanvas(TITLE_SCENE, TITLE_WIDTH, TITLE_HEIGHT);
  drawSprite(ctx, 'logo', TITLE_WIDTH / 2, LOGO_Y, { zoom: 4 });
  return ctx.canvas;
}
