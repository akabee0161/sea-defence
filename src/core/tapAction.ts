import type { PlacementSpot } from '../defs/mapDefs.ts';

const TAP_MARGIN = 16; // px — サメの当たりを絵より広げる幅
const MIN_TAP_RADIUS = 30; // px

export interface TapEnemy {
  readonly pos: { readonly x: number; readonly y: number };
  readonly radius: number;
  readonly isActive: boolean;
  readonly isDying: boolean;
}

export interface TapContext<E extends TapEnemy> {
  enemies: readonly E[];
  /** 突進中でも待ち時間中でもない */
  canDash: boolean;
  /** タップしたマスの、空いている置き場所 */
  freeSpot: PlacementSpot | null;
  /** 影絵を出している、カジキのそばの置き場所 */
  nearSpot: PlacementSpot | null;
  crackedEggs: number;
}

export type TapAction<E> =
  | { type: 'dash'; enemy: E }
  | { type: 'dashNotReady' }
  | { type: 'place'; spot: PlacementSpot }
  | { type: 'approach'; spot: PlacementSpot }
  | { type: 'noEggs' }
  | { type: 'move' };

export function enemyTapRadius(radius: number): number {
  return Math.max(MIN_TAP_RADIUS, radius + TAP_MARGIN);
}

/** タップを何の操作とみなすか。サメ → 空いている置き場所 → 移動の順。 */
export function decideTap<E extends TapEnemy>(
  point: { x: number; y: number },
  ctx: TapContext<E>,
): TapAction<E> {
  let nearest: E | null = null;
  let nearestDist = Infinity;
  for (const enemy of ctx.enemies) {
    if (!enemy.isActive || enemy.isDying) continue;
    const dist = Math.hypot(enemy.pos.x - point.x, enemy.pos.y - point.y);
    if (dist <= enemyTapRadius(enemy.radius) && dist < nearestDist) {
      nearest = enemy;
      nearestDist = dist;
    }
  }
  if (nearest) {
    return ctx.canDash
      ? { type: 'dash', enemy: nearest }
      : { type: 'dashNotReady' };
  }
  if (ctx.freeSpot) {
    // 何が置けるか見えていない場所には、置かずに近づく
    if (ctx.freeSpot !== ctx.nearSpot) {
      return { type: 'approach', spot: ctx.freeSpot };
    }
    return ctx.crackedEggs >= 1
      ? { type: 'place', spot: ctx.freeSpot }
      : { type: 'noEggs' };
  }
  return { type: 'move' };
}
