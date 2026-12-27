/** 進む向きから、どの絵を使うかを決める。絵は回さず、反転と、傾けて描いた絵で表す。 */

/** u は上、d は下、数字は傾きの度数、f は水平 */
export type Tilt = 'u60' | 'u30' | 'f' | 'd30' | 'd60';

export interface Facing {
  /** true なら左向き */
  flip: boolean;
  tilt: Tilt;
}

/** 横の成分がこの割合以下なら、左右を変えない（真上や真下へ進むときのちらつきよけ） */
const KEEP_SIDE_RATIO = 0.2;
const TAN_15 = Math.tan(Math.PI / 12);

function tiltFrom(dx: number, dy: number): Tilt {
  const across = Math.abs(dx);
  const down = Math.abs(dy);
  if (down <= across * TAN_15) return 'f';
  if (down <= across) return dy < 0 ? 'u30' : 'd30';
  return dy < 0 ? 'u60' : 'd60';
}

export function facingFrom(dx: number, dy: number, previous: Facing): Facing {
  const length = Math.hypot(dx, dy);
  if (length === 0) return previous;
  const keepSide = Math.abs(dx) <= length * KEEP_SIDE_RATIO;
  return { flip: keepSide ? previous.flip : dx < 0, tilt: tiltFrom(dx, dy) };
}

const SHARK_TILT = {
  u60: 'u60',
  u30: 'u60',
  f: 'f',
  d30: 'd60',
  d60: 'd60',
} as const;

/** サメは 30 度の絵が無いので、水平か 60 度に寄せる */
export function sharkFacing(
  dx: number,
  dy: number,
  previous: Facing,
): Facing & { tilt: 'u60' | 'f' | 'd60' } {
  const { flip, tilt } = facingFrom(dx, dy, previous);
  return { flip, tilt: SHARK_TILT[tilt] };
}
