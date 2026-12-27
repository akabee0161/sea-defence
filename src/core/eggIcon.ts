/** 2 種類の卵の絵。上の表示、飛ぶ卵、話の絵で使う。 */

/** たまご（守るもの） */
export function drawEggIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.save();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 185, 55, 0.92)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.65, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 230, 130, 0.45)';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(200, 110, 10, 0.60)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx - r * 0.3, cy - r * 0.32, r * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.70)';
  ctx.fill();

  ctx.restore();
}

/** かえりかけの たまご */
export function drawCrackedEggIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
): void {
  const pivotOffset = r * 0.65;
  const openAngle = Math.PI * 0.42;

  ctx.save();

  const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, r * 1.1);
  grd.addColorStop(0, 'rgba(255, 255, 200, 0.85)');
  grd.addColorStop(0.5, 'rgba(255, 220, 80,  0.50)');
  grd.addColorStop(1, 'rgba(255, 200, 50,  0)');
  ctx.beginPath();
  ctx.arc(cx, cy, r * 1.1, 0, Math.PI * 2);
  ctx.fillStyle = grd;
  ctx.fill();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.translate(0, pivotOffset);
  ctx.rotate(-openAngle);
  ctx.translate(0, -pivotOffset);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 185, 55, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200, 110, 10, 0.60)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.translate(0, pivotOffset);
  ctx.rotate(openAngle);
  ctx.translate(0, -pivotOffset);
  ctx.beginPath();
  ctx.arc(0, 0, r, -Math.PI / 2, Math.PI / 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255, 210, 90, 0.92)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200, 110, 10, 0.60)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(r * 0.25, -r * 0.35, r * 0.26, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.70)';
  ctx.fill();
  ctx.restore();

  ctx.restore();
}
