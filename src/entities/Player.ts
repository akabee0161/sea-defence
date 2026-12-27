import { type Facing, facingFrom } from '../art/facing.ts';
import { drawShadow, drawSprite } from '../art/sprites.ts';
import type { Renderer } from '../core/Renderer.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { GameObject } from './GameObject.ts';

const HIT_RADIUS = 34; // px — generous touch target for grabbing
const FOLLOW_LERP = 12; // higher = snappier follow
const ANGLE_LERP = 10; // smoothing for facing-angle changes

const COOLDOWN_GAUGE_R = 12; // px — radius of attack cooldown ring
const COOLDOWN_GAUGE_OY = 50; // px above player center
const COOLDOWN_GAUGE_MIN_Y = 64; // これより上は画面の上の表示に隠れる

const SWIM_FRAMES = [0, 1, 2, 1] as const;
const FACING_RIGHT: Facing = { flip: false, tilt: 'f' };

export class Player extends GameObject {
  private target: Vector2D;
  private facingAngle = 0; // radians
  private facing = FACING_RIGHT;
  private animTime = 0;
  private speedNorm = 0; // 0..1 — 速いほど尾を速く振る
  private _isAttacking = false;
  readonly hitRadius = HIT_RADIUS;

  constructor(x: number, y: number) {
    super(x, y);
    this.target = new Vector2D(x, y);
  }

  setTarget(x: number, y: number): void {
    this.target = new Vector2D(x, y);
  }

  setPosition(x: number, y: number): void {
    this.position = new Vector2D(x, y);
    this.target = new Vector2D(x, y);
  }

  setFacing(angle: number): void {
    this.facingAngle = angle;
    this.facing = facingFrom(Math.cos(angle), Math.sin(angle), this.facing);
  }

  setAttacking(v: boolean): void {
    this._isAttacking = v;
  }

  resetTo(x: number, y: number): void {
    this.position = new Vector2D(x, y);
    this.target = new Vector2D(x, y);
    this.facingAngle = 0;
    this.facing = FACING_RIGHT;
    this.speedNorm = 0;
    this.animTime = 0;
  }

  containsPoint(x: number, y: number): boolean {
    const dx = x - this.position.x;
    const dy = y - this.position.y;
    return dx * dx + dy * dy <= HIT_RADIUS * HIT_RADIUS;
  }

  update(deltaTime: number): void {
    if (this._isAttacking) {
      this.speedNorm = Math.min(1, this.speedNorm + deltaTime * 6);
      this.animTime += deltaTime * (4 + this.speedNorm * 10);
      return;
    }

    const prevX = this.position.x;
    const prevY = this.position.y;

    const t = Math.min(1, FOLLOW_LERP * deltaTime);
    const nx = prevX + (this.target.x - prevX) * t;
    const ny = prevY + (this.target.y - prevY) * t;
    this.position = new Vector2D(nx, ny);

    const dx = nx - prevX;
    const dy = ny - prevY;
    const moveDist = Math.hypot(dx, dy);

    if (moveDist > 0.4) {
      const desired = Math.atan2(dy, dx);
      // Shortest-arc interpolation
      let diff = desired - this.facingAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.setFacing(
        this.facingAngle + diff * Math.min(1, ANGLE_LERP * deltaTime),
      );
    }

    const speed = moveDist / Math.max(deltaTime, 1e-6);
    const speedTarget = Math.min(1, speed / 350);
    this.speedNorm +=
      (speedTarget - this.speedNorm) * Math.min(1, deltaTime * 6);

    this.animTime += deltaTime * (4 + this.speedNorm * 10);
  }

  drawCooldown(renderer: Renderer, progress: number, highlight = false): void {
    const ctx = renderer.context;
    const cx = this.position.x;
    const above = this.position.y - COOLDOWN_GAUGE_OY;
    const cy =
      above < COOLDOWN_GAUGE_MIN_Y
        ? this.position.y + COOLDOWN_GAUGE_OY
        : above;
    const startAngle = -Math.PI / 2;
    // 明るい砂の上でも見えるように、濃い輪を下に敷く
    const strokeRing = (color: string, lineWidth: number): void => {
      ctx.strokeStyle = '#1b2340';
      ctx.lineWidth = lineWidth + 4;
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    };
    ctx.save();
    ctx.lineCap = 'round';
    if (highlight) {
      // 待ち始めでも見えるように、黄色い 1 周の輪を敷く
      ctx.beginPath();
      ctx.arc(cx, cy, COOLDOWN_GAUGE_R, 0, Math.PI * 2);
      strokeRing('#c9a63c', 4);
    }
    ctx.beginPath();
    ctx.arc(
      cx,
      cy,
      COOLDOWN_GAUGE_R,
      startAngle,
      startAngle + Math.PI * 2 * progress,
    );
    if (highlight) {
      ctx.strokeStyle = '#ffe066';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else {
      strokeRing('#ffffff', 4);
    }
    ctx.restore();
  }

  draw(renderer: Renderer): void {
    const ctx = renderer.context;
    const { x, y } = this.position;
    const step = Math.floor(this.animTime / (Math.PI / 2));
    const frame = SWIM_FRAMES[step % SWIM_FRAMES.length];
    drawShadow(ctx, x, y + 28, 26);
    drawSprite(ctx, `swordfish_${this.facing.tilt}_${frame}`, x, y, {
      flip: this.facing.flip,
    });
  }
}
