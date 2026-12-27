/** ステージ選択の地図。下から上へくねる砂の道の上に、ステージの丸を並べる。 */
import { cellRandom, SAND, seaTile } from '../art/seabedTiles.ts';
import type { ToyName } from '../art/spriteNames.ts';
import { drawTile, PIXEL, spriteCanvas } from '../art/sprites.ts';
import { isUnlocked, type Progress } from '../core/progress.ts';
import { GRID } from '../defs/mapDefs.ts';
import { STAGES } from '../defs/stageDefs.ts';

/** 丸の中心（地図の幅と高さに対する %）と、そばに置く目印。ステージ 1 が下 */
const SPOTS: readonly { x: number; y: number; landmark: ToyName }[] = [
  { x: 30, y: 90, landmark: 'octopus_0' },
  { x: 68, y: 74, landmark: 'coral' },
  { x: 32, y: 58, landmark: 'crab_0' },
  { x: 68, y: 42, landmark: 'hermit' },
  { x: 32, y: 26, landmark: 'eel_0' },
  { x: 66, y: 10, landmark: 'icon_shark_b' },
];

const PATH_HALF_WIDTH = 18;
const PATH_EDGE = 2;
const SPECKLE_RATE = 0.04;

interface Point {
  x: number;
  y: number;
}

/** 点 p から、a と b を結ぶ線分までの距離 */
function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const along = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
  const t = Math.max(0, Math.min(1, along));
  return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
}

function drawPath(
  ctx: CanvasRenderingContext2D,
  stops: readonly Point[],
): void {
  const { width, height } = ctx.canvas;
  for (let y = 0; y < height; y += PIXEL) {
    for (let x = 0; x < width; x += PIXEL) {
      const p = { x: x + PIXEL / 2, y: y + PIXEL / 2 };
      let distance = Infinity;
      for (let i = 1; i < stops.length; i++) {
        distance = Math.min(
          distance,
          distanceToSegment(p, stops[i - 1], stops[i]),
        );
      }
      if (distance > PATH_HALF_WIDTH) continue;
      const isEdge = distance > PATH_HALF_WIDTH - PATH_EDGE;
      const isShade = cellRandom(x, y, 9) < SPECKLE_RATE;
      ctx.fillStyle = isEdge ? SAND.edge : isShade ? SAND.shade : SAND.base;
      ctx.fillRect(x, y, PIXEL, PIXEL);
    }
  }
}

/** 画面いっぱいの海底と、丸の中心を結ぶ道。画面の大きさが変わるたびに描き直す */
function drawBackground(section: HTMLElement, map: HTMLElement): void {
  const canvas = section.querySelector<HTMLCanvasElement>('#select-sea');
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  // 前の大きさが残っていると、縮んだ画面の高さを測れない
  canvas.style.height = '0';
  const width = section.clientWidth;
  const height = section.scrollHeight;
  canvas.width = width;
  canvas.height = height;
  canvas.style.height = `${height}px`;
  for (let row = 0; row * GRID.tileSize < height; row++) {
    for (let col = 0; col * GRID.tileSize < width; col++) {
      const x = col * GRID.tileSize;
      drawTile(ctx, seaTile(col, row), x, row * GRID.tileSize);
    }
  }
  drawPath(
    ctx,
    SPOTS.map(({ x, y }) => ({
      x: map.offsetLeft + (map.clientWidth * x) / 100,
      y: map.offsetTop + (map.clientHeight * y) / 100,
    })),
  );
}

let observing = false;

/** 画面が出たときと、大きさが変わったときに背景を描く */
function keepBackground(map: HTMLElement): void {
  const section = map.closest<HTMLElement>('.overlay');
  if (observing || !section) return;
  observing = true;
  new ResizeObserver(() => {
    if (map.clientWidth > 0) drawBackground(section, map);
  }).observe(map);
}

/** 2 倍で見せる絵 */
function icon(name: ToyName, className: string): HTMLCanvasElement {
  const canvas = spriteCanvas(name);
  canvas.className = className;
  canvas.style.width = `${canvas.width * PIXEL}px`;
  canvas.setAttribute('aria-hidden', 'true');
  return canvas;
}

export function renderSelect(
  progress: Progress,
  onPick: (stageId: number) => void,
): void {
  const map = document.getElementById('select-map');
  if (!map) return;
  const next = STAGES.find(
    ({ id }) => isUnlocked(progress, id) && !progress.cleared.includes(id),
  )?.id;

  const items = STAGES.flatMap(({ id }, i) => {
    const { x, y, landmark } = SPOTS[i];
    const open = isUnlocked(progress, id);
    const cleared = progress.cleared.includes(id);
    const button = document.createElement('button');
    button.style.left = `${x}%`;
    button.style.top = `${y}%`;
    button.disabled = !open;
    button.classList.toggle('cleared', cleared);
    button.classList.toggle('next', id === next);
    button.append(open ? `${id}` : icon('lock', 'lock'));
    if (cleared) button.append(icon('star', 'star'));
    button.setAttribute(
      'aria-label',
      open ? `ステージ ${id}` : `ステージ ${id} まだ あそべない`,
    );
    button.addEventListener('click', () => onPick(id));

    // 道の外側（丸が左なら左）に置く
    const mark = icon(landmark, 'landmark');
    mark.style.left = `calc(${x}% ${x < 50 ? '-' : '+'} 68px)`;
    mark.style.top = `${y}%`;
    return [mark, button];
  });

  map.replaceChildren(...items);
  keepBackground(map);
}
