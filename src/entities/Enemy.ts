import type { Renderer } from '../core/Renderer.ts';
import { ENEMY_DEFS, type EnemyKind } from '../defs/enemyDefs.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { GameObject } from './GameObject.ts';

export type { EnemyKind };

export const EATING_INTERVAL = 1.0; // seconds between egg consumption at goal

const HP_BAR_H = 5;
const REACH_THRESHOLD = 4; // px — distance to snap to waypoint
const DYING_DURATION = 0.7; // seconds for death fade animation

export class Enemy extends GameObject {
  readonly kind: EnemyKind;
  readonly radius: number;

  private waypoints: Vector2D[];
  private waypointIndex: number;
  private hp: number;
  private readonly maxHp: number;
  private readonly speed: number;
  private readonly bodyColor: string;
  private readonly finColor: string;
  isAtGoal = false; // true when shark has reached goal, eating eggs
  eatingTimer = 0; // seconds until next egg consumed; managed by Game
  currentGoalIdx: number; // index into MapDef.goalCols; managed by Game
  private facingAngle = 0; // radians; 0 = facing right (+x)
  private speedMultiplier = 1.0; // 1.0 = normal, < 1 = slowed by coral
  private dying = false;
  private dyingTimer = 0;
  private stunTimer = 0;
  /** 話の絵では HP の棒を出さない */
  showHpBar = true;
  private hitShakeTimer = 0;

  constructor(waypoints: Vector2D[], kind: EnemyKind = 'small', goalIdx = 0) {
    super(waypoints[0].x, waypoints[0].y);
    const def = ENEMY_DEFS[kind];
    if (!def)
      throw new Error(`Unknown enemy kind: "${kind}". Add it to ENEMY_DEFS.`);

    this.kind = kind;
    this.waypoints = waypoints;
    this.waypointIndex = 1;
    this.radius = def.radius;
    this.speed = def.speed;
    this.maxHp = def.maxHp;
    this.hp = def.maxHp;

    this.bodyColor = def.bodyColor;
    this.finColor = def.finColor;
    this.currentGoalIdx = goalIdx;
  }

  /** Redirect this enemy to a new path toward a different goal. */
  setNewPath(waypoints: Vector2D[], goalIdx: number): void {
    this.waypoints = waypoints;
    this.waypointIndex = 1;
    this.isAtGoal = false;
    this.eatingTimer = 0;
    this.currentGoalIdx = goalIdx;
  }

  get isDying(): boolean {
    return this.dying;
  }

  update(deltaTime: number): void {
    if (!this.active) return;

    if (this.dying) {
      this.dyingTimer += deltaTime;
      if (this.dyingTimer >= DYING_DURATION) this.destroy();
      return;
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - deltaTime);
    }
    if (this.hitShakeTimer > 0) {
      this.hitShakeTimer = Math.max(0, this.hitShakeTimer - deltaTime);
    }

    if (this.isAtGoal) return;
    if (this.stunTimer > 0) return;
    if (this.waypointIndex >= this.waypoints.length) return;

    const target = this.waypoints[this.waypointIndex];
    const toTarget = target.subtract(this.position);
    const dist = toTarget.magnitude();
    const step = this.speed * this.speedMultiplier * deltaTime;

    if (dist > REACH_THRESHOLD) {
      const dir = toTarget.normalize();
      this.facingAngle = Math.atan2(dir.y, dir.x);
    }

    if (dist <= Math.max(step, REACH_THRESHOLD)) {
      this.position = target.clone();
      this.waypointIndex++;
      if (this.waypointIndex >= this.waypoints.length) {
        this.isAtGoal = true;
        this.eatingTimer = EATING_INTERVAL;
      }
    } else {
      this.position = this.position.add(toTarget.normalize().scale(step));
    }
  }

  draw(renderer: Renderer): void {
    if (!this.active) return;
    const shakeOffsetX =
      this.hitShakeTimer > 0 ? Math.sin(this.hitShakeTimer * 40) * 4 : 0;
    if (this.dying) {
      const ctx = renderer.context;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - this.dyingTimer / DYING_DURATION);
      ctx.translate(shakeOffsetX, 0);
      this.drawShark(renderer, true);
      ctx.restore();
      return;
    }
    if (shakeOffsetX !== 0) {
      const ctx = renderer.context;
      ctx.save();
      ctx.translate(shakeOffsetX, 0);
      this.drawShark(renderer, false);
      this.drawHpBar(renderer);
      ctx.restore();
    } else {
      this.drawShark(renderer, false);
      this.drawHpBar(renderer);
    }
  }

  private drawShark(renderer: Renderer, showDeadEyes: boolean): void {
    const ctx = renderer.context;
    const { x, y } = this.position;
    const r = this.radius;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(this.facingAngle);

    // Tail fin — drawn first so the body overlaps the joint cleanly
    ctx.beginPath();
    ctx.moveTo(-r * 0.95, 0);
    ctx.lineTo(-r * 1.6, -r * 0.55);
    ctx.lineTo(-r * 1.3, 0);
    ctx.lineTo(-r * 1.6, r * 0.55);
    ctx.closePath();
    ctx.fillStyle = this.finColor;
    ctx.fill();

    // Body (ellipse — wider than tall, front = right)
    const sharkGrad = ctx.createLinearGradient(0, -r * 0.72, 0, r * 0.72);
    sharkGrad.addColorStop(0, this.bodyColor);
    sharkGrad.addColorStop(1, this.finColor);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.3, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = sharkGrad;
    ctx.fill();
    ctx.strokeStyle = this.finColor;
    ctx.lineWidth = r > 20 ? 3 : 2;
    ctx.stroke();

    // ── Open mouth ────────────────────────────────────────────────────────────
    const jawDrop = this.isAtGoal
      ? r * (0.1 + 0.14 * Math.abs(Math.sin(Date.now() / 280)))
      : r * 0.32;
    const jawBack = this.isAtGoal ? jawDrop * 0.8 : r * 0.26;

    ctx.beginPath();
    ctx.moveTo(r * 0.82, -r * 0.05);
    ctx.lineTo(r * 1.28, -r * 0.08);
    ctx.lineTo(r * 1.2, jawDrop);
    ctx.lineTo(r * 0.82, jawBack);
    ctx.closePath();
    ctx.fillStyle = '#1a1a1a';
    ctx.fill();

    // ── Teeth ─────────────────────────────────────────────────────────────────
    const tw = Math.max(r * 0.075, 1.2);
    const th = Math.max(r * 0.14, 2.0);

    ctx.fillStyle = '#f2f2f2';

    for (const tx of [r * 0.93, r * 1.09]) {
      ctx.beginPath();
      ctx.moveTo(tx - tw, -r * 0.05);
      ctx.lineTo(tx, th - r * 0.05);
      ctx.lineTo(tx + tw, -r * 0.05);
      ctx.closePath();
      ctx.fill();
    }

    ctx.beginPath();
    ctx.moveTo(r * 1.02, jawBack);
    ctx.lineTo(r * 1.1, jawBack - th);
    ctx.lineTo(r * 1.18, jawBack);
    ctx.closePath();
    ctx.fill();

    // ── Dorsal fin ────────────────────────────────────────────────────────────
    ctx.beginPath();
    ctx.moveTo(-r * 0.15, -r * 0.71);
    ctx.lineTo(r * 0.35, -r * 0.71);
    ctx.lineTo(r * 0.12, -r * 1.4);
    ctx.closePath();
    ctx.fillStyle = this.finColor;
    ctx.fill();

    // ── Eye ───────────────────────────────────────────────────────────────────
    const ex = r * 0.48;
    const ey = -r * 0.24;
    const er = Math.max(r * 0.22, 3.5);

    if (showDeadEyes) {
      const xs = er * 0.9;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(r * 0.14, 2);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - xs, ey - xs);
      ctx.lineTo(ex + xs, ey + xs);
      ctx.moveTo(ex + xs, ey - xs);
      ctx.lineTo(ex - xs, ey + xs);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(ex, ey, er, 0, Math.PI * 2);
      ctx.clip();
      ctx.beginPath();
      ctx.arc(ex + er * 0.1, ey - er * 0.55, er * 1.05, 0, Math.PI * 2);
      ctx.fillStyle = '#111111';
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(ex - er * 1.0, ey - er * 1.35);
      ctx.lineTo(ex + er * 0.9, ey - er * 0.7);
      ctx.strokeStyle = this.finColor;
      ctx.lineWidth = Math.max(r * 0.15, 2);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawHpBar(renderer: Renderer): void {
    if (!this.showHpBar) return;
    const barW = Math.max(this.radius * 2.6, 28);
    const barX = this.position.x - barW / 2;
    const barY = this.position.y - this.radius * 1.65 - 6;
    const barPos = new Vector2D(barX, barY);

    renderer.drawRect(barPos, barW, HP_BAR_H, '#333');
    const ratio = this.hp / this.maxHp;
    const barColor =
      ratio > 0.5 ? '#2ecc71' : ratio > 0.25 ? '#f39c12' : '#e74c3c';
    renderer.drawRect(barPos, barW * ratio, HP_BAR_H, barColor);
  }

  stun(duration: number): void {
    if (this.dying) return;
    this.stunTimer = Math.max(this.stunTimer, duration);
    this.hitShakeTimer = Math.max(this.hitShakeTimer, 0.3);
  }

  setSpeedMultiplier(m: number): void {
    this.speedMultiplier = m;
  }

  takeDamage(amount: number): void {
    if (this.dying) return;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) this.dying = true;
  }

  get currentHp(): number {
    return this.hp;
  }
}
