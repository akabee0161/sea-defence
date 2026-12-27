import { sharkFacing } from '../art/facing.ts';
import { drawShadow, drawSprite, snap } from '../art/sprites.ts';
import type { Renderer } from '../core/Renderer.ts';
import { ENEMY_DEFS, type EnemyKind } from '../defs/enemyDefs.ts';
import { GRID } from '../defs/mapDefs.ts';
import type { Vector2D } from '../utils/Vector2D.ts';
import { GameObject } from './GameObject.ts';

export type { EnemyKind };

export const EATING_INTERVAL = 1.0; // seconds between egg consumption at goal

const REACH_THRESHOLD = 4; // px — distance to snap to waypoint
const DYING_DURATION = 0.7; // 倒してから消えるまでの秒数

/** 逃げるサメが画面の外へ出るまでの秒数。消える前に出きるように、少し早い */
const FLEE_DURATION = 0.6;
/** 消える前に、薄くしていく秒数 */
const FADE_DURATION = 0.25;
const FIELD_WIDTH = GRID.cols * GRID.tileSize;

const SWIM_FRAMES = [0, 1, 2, 1] as const;
const SWIM_FRAME_TIME = 0.12;
const EAT_FRAME_TIME = 0.3;

const HP_BAR_H = 4;
const HP_BAR_GAP = 6; // 絵の上端との間
const HP_BAR_MIN_Y = GRID.offsetY + 4; // これより上は画面の上の表示に隠れる

/** 絵の名前と大きさ（px）。top は中心から絵の上端まで、影は中心から足元まで */
const SHARK_ART = {
  small: {
    id: 's',
    halfWidth: 30,
    top: { u60: 16, f: 16, d60: 26 },
    shadow: { radius: 14, y: 16 },
  },
  medium: {
    id: 'm',
    halfWidth: 50,
    top: { u60: 26, f: 24, d60: 34 },
    shadow: { radius: 24, y: 24 },
  },
  boss: {
    id: 'b',
    halfWidth: 68,
    top: { u60: 42, f: 42, d60: 62 },
    shadow: { radius: 40, y: 38 },
  },
} as const satisfies Record<EnemyKind, unknown>;

export class Enemy extends GameObject {
  readonly kind: EnemyKind;
  readonly radius: number;

  private waypoints: Vector2D[];
  private waypointIndex: number;
  private hp: number;
  private readonly maxHp: number;
  private readonly speed: number;
  isAtGoal = false; // true when shark has reached goal, eating eggs
  eatingTimer = 0; // seconds until next egg consumed; managed by Game
  currentGoalIdx: number; // index into MapDef.goalCols; managed by Game
  private facing: ReturnType<typeof sharkFacing> = { flip: false, tilt: 'f' };
  private animTime = 0;
  private speedMultiplier = 1.0; // 1.0 = normal, < 1 = slowed by coral
  private dying = false;
  private dyingTimer = 0;
  private stunTimer = 0;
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

  /** 逃げるサメの、見た目だけの横のずれ（px）。倒れていなければ 0 */
  get fleeOffset(): number {
    if (!this.dying) return 0;
    const { x } = this.position;
    const { halfWidth } = SHARK_ART[this.kind];
    const progress = (this.dyingTimer / FLEE_DURATION) ** 2;
    return x < FIELD_WIDTH / 2
      ? -(x + halfWidth) * progress
      : (FIELD_WIDTH - x + halfWidth) * progress;
  }

  update(deltaTime: number): void {
    if (!this.active) return;
    this.animTime += deltaTime;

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
      this.facing = sharkFacing(dir.x, dir.y, this.facing);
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
    if (this.dying) {
      this.drawFleeing(renderer.context);
      return;
    }
    const shake =
      this.hitShakeTimer > 0 ? Math.sin(this.hitShakeTimer * 40) * 4 : 0;
    const x = this.position.x + shake;
    const { y } = this.position;
    const { id, shadow } = SHARK_ART[this.kind];
    const ctx = renderer.context;
    drawShadow(ctx, x, y + shadow.y, shadow.radius);
    drawSprite(ctx, `shark_${id}_${this.facing.tilt}_${this.frame}`, x, y, {
      flip: this.facing.flip,
    });
    this.drawHpBar(renderer, x);
  }

  private get frame(): (typeof SWIM_FRAMES)[number] | 'eat' {
    if (this.isAtGoal) {
      return Math.floor(this.animTime / EAT_FRAME_TIME) % 2 === 0 ? 'eat' : 0;
    }
    const step = Math.floor(this.animTime / SWIM_FRAME_TIME);
    return SWIM_FRAMES[step % SWIM_FRAMES.length];
  }

  /** 目を回して、泡を残しながら画面の外へ逃げていく */
  private drawFleeing(ctx: CanvasRenderingContext2D): void {
    const { id, halfWidth } = SHARK_ART[this.kind];
    const { y } = this.position;
    const x = this.position.x + this.fleeOffset;
    const flip = this.position.x < FIELD_WIDTH / 2;
    const behind = flip ? 1 : -1;
    ctx.save();
    ctx.globalAlpha *= Math.min(
      1,
      Math.max(0, DYING_DURATION - this.dyingTimer) / FADE_DURATION,
    );
    for (const [i, rise] of [2, -8, 6].entries()) {
      drawSprite(ctx, 'fx_bubble', x + behind * (halfWidth + i * 16), y + rise);
    }
    drawSprite(ctx, `shark_${id}_flee`, x, y, { flip });
    ctx.restore();
  }

  private drawHpBar(renderer: Renderer, x: number): void {
    const { top } = SHARK_ART[this.kind];
    const width = snap(Math.max(this.radius * 2.6, 28));
    const above =
      this.position.y - top[this.facing.tilt] - HP_BAR_GAP - HP_BAR_H;
    const y = Math.max(HP_BAR_MIN_Y, above);
    renderer.drawGauge(x, y, width, HP_BAR_H, this.hp / this.maxHp);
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
