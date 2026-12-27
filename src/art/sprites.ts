/** ドット絵を読み込んで描く。1 画素は 2×2px で、位置は 2px の格子にそろえる。 */
import type { SeabedName, ToyName } from './spriteNames.ts';

/** ゲームの中での 1 画素の大きさ（px） */
export const PIXEL = 2;

/** 仲間の足元の影 */
export const ALLY_SHADOW = { radius: 18, y: 26 } as const;

const OUTLINE = [0x1b, 0x23, 0x40] as const;
const SILHOUETTE = [0xdf, 0xf3, 0xff] as const;
const SHADOW_COLOR = 'rgba(12, 26, 64, 0.28)';

export interface SpriteOptions {
  /** 左右を反転する */
  flip?: boolean;
  /** 1 画素を何 px で描くか。ゲームの中は 2 */
  zoom?: 2 | 4;
  /** 中を 1 色で塗り、輪郭だけを残す */
  silhouette?: boolean;
}

interface Sprite {
  normal: HTMLCanvasElement;
  flipped: HTMLCanvasElement;
  silhouette: HTMLCanvasElement;
}

const urlsByName = (files: Record<string, string>): [string, string][] =>
  Object.entries(files).map(([path, url]) => [
    path.replace(/^.*\/|\.png$/g, ''),
    url,
  ]);

const TOY_URLS = urlsByName(
  import.meta.glob<string>('../../assets/toy/*.png', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);
const SEABED_URLS = urlsByName(
  import.meta.glob<string>('../../assets/seabed/*.png', {
    eager: true,
    query: '?url',
    import: 'default',
  }),
);

const toys = new Map<string, Sprite>();
const tiles = new Map<string, HTMLImageElement>();

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

function copyOf(
  image: HTMLImageElement,
  paint: (ctx: CanvasRenderingContext2D) => void,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Failed to get 2D canvas context');
  paint(ctx);
  return canvas;
}

function paintSilhouette(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
): void {
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, image.width, image.height);
  const { data } = pixels;
  for (let i = 0; i < data.length; i += 4) {
    const isOutline = OUTLINE.every((value, c) => data[i + c] === value);
    if (data[i + 3] > 0 && !isOutline) data.set(SILHOUETTE, i);
  }
  ctx.putImageData(pixels, 0, 0);
}

function toSprite(image: HTMLImageElement): Sprite {
  return {
    normal: copyOf(image, (ctx) => ctx.drawImage(image, 0, 0)),
    flipped: copyOf(image, (ctx) => {
      ctx.scale(-1, 1);
      ctx.drawImage(image, -image.width, 0);
    }),
    silhouette: copyOf(image, (ctx) => paintSilhouette(ctx, image)),
  };
}

/** 全部の絵を読む。読めない絵があっても失敗にせず、その絵だけ描かない */
export async function loadSprites(): Promise<void> {
  const load = async (
    [name, url]: [string, string],
    keep: (image: HTMLImageElement) => void,
  ): Promise<void> => {
    try {
      keep(await loadImage(url));
    } catch (error) {
      console.warn(`絵を読めませんでした: ${name}`, error);
    }
  };
  await Promise.all([
    ...TOY_URLS.map((entry) =>
      load(entry, (image) => toys.set(entry[0], toSprite(image))),
    ),
    ...SEABED_URLS.map((entry) =>
      load(entry, (image) => tiles.set(entry[0], image)),
    ),
  ]);
}

let warned = false;

/** 描くたびに出さないよう、1 度だけ知らせる */
function warnMissing(name: string): void {
  if (warned) return;
  warned = true;
  console.warn(`読み込んでいない絵は描きません: ${name}`);
}

/** 2px の格子にそろえる */
export const snap = (value: number): number =>
  Math.round(value / PIXEL) * PIXEL;

/** (x, y) が絵の中心 */
export function drawSprite(
  ctx: CanvasRenderingContext2D,
  name: ToyName,
  x: number,
  y: number,
  { flip = false, zoom = PIXEL, silhouette = false }: SpriteOptions = {},
): void {
  const sprite = toys.get(name);
  if (!sprite) {
    warnMissing(name);
    return;
  }
  const image = silhouette
    ? sprite.silhouette
    : flip
      ? sprite.flipped
      : sprite.normal;
  const width = image.width * zoom;
  const height = image.height * zoom;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    image,
    snap(x - width / 2),
    snap(y - height / 2),
    width,
    height,
  );
}

/** 等倍の写し。画面の部品（DOM）に置く。大きさは CSS で決める */
export function spriteCanvas(name: ToyName): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const sprite = toys.get(name);
  if (!sprite) {
    warnMissing(name);
    // 既定の 300×150 のままだと、見えない絵がボタンを覆う
    canvas.width = 0;
    canvas.height = 0;
    return canvas;
  }
  canvas.width = sprite.normal.width;
  canvas.height = sprite.normal.height;
  canvas.getContext('2d')?.drawImage(sprite.normal, 0, 0);
  return canvas;
}

/** (x, y) が絵の左上 */
export function drawTile(
  ctx: CanvasRenderingContext2D,
  name: SeabedName,
  x: number,
  y: number,
): void {
  const image = tiles.get(name);
  if (!image) {
    warnMissing(name);
    return;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    image,
    snap(x),
    snap(y),
    image.width * PIXEL,
    image.height * PIXEL,
  );
}

/** 足元の影。2px の段で描いた平たい円 */
export function drawShadow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
): void {
  const radiusY = Math.max(PIXEL, radiusX * 0.26);
  ctx.fillStyle = SHADOW_COLOR;
  for (let dy = -radiusY; dy < radiusY; dy += PIXEL) {
    const ratio = (dy + PIXEL / 2) / radiusY;
    const half = snap(radiusX * Math.sqrt(Math.max(0, 1 - ratio * ratio)));
    ctx.fillRect(snap(x) - half, snap(y + dy), half * 2, PIXEL);
  }
}
