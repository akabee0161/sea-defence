import { type Facing, facingFrom } from '../art/facing.ts';
import type { ToyName } from '../art/spriteNames.ts';
import {
  ALLY_SHADOW,
  drawShadow,
  drawSprite,
  PIXEL,
  snap,
} from '../art/sprites.ts';
import type { Renderer } from '../core/Renderer.ts';
import { TOWER_DEFS } from '../defs/towerDefs.ts';
import { GRID_OFFSET_Y, type MapGrid, TILE_SIZE } from '../level/MapGrid.ts';
import type { ObjectPool } from '../utils/ObjectPool.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import type { Bullet } from './Bullet.ts';
import type { Enemy } from './Enemy.ts';
import { GameObject } from './GameObject.ts';

export enum TowerKind {
  Octopus = 'octopus',
  Crab = 'crab',
  HermitCrab = 'hermit_crab',
  Eel = 'eel',
}

/** 攻撃している間だけ出す、射程の輪 */
const RANGE_COLOR = 'rgba(27, 35, 64, 0.25)';
/** 撃った・当てた直後の絵を見せる秒数 */
const STRIKE_POSE_TIME = 0.15;

export class Tower extends GameObject {
  readonly range: number;
  readonly fireRate: number;
  readonly cost: number;
  readonly damage: number;
  readonly bulletSpeed: number;

  protected cooldown = 0;
  protected target: Enemy | null = null;
  /** 絵のコマを選ぶ時間（秒）。ひとやすみの間は進まない */
  protected animTime = 0;

  constructor(col: number, row: number, kind: TowerKind) {
    super(
      col * TILE_SIZE + TILE_SIZE / 2,
      row * TILE_SIZE + TILE_SIZE / 2 + GRID_OFFSET_Y,
    );
    const def = TOWER_DEFS[kind];
    if (!def)
      throw new Error(`Unknown tower kind: "${kind}". Add it to TOWER_DEFS.`);
    this.range = def.range;
    this.fireRate = def.fireRate;
    this.cost = def.cost;
    this.damage = def.damage;
    this.bulletSpeed = def.bulletSpeed;
  }

  update(
    deltaTime: number,
    enemies: Enemy[] = [],
    bulletPool: ObjectPool<Bullet> | null = null,
  ): void {
    this.animTime += deltaTime;
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - deltaTime);
    }

    this.target = null;
    let minDist = Infinity;
    for (const enemy of enemies) {
      if (!enemy.isActive || enemy.isDying) continue;
      const dist = this.position.distanceTo(enemy.pos);
      if (dist <= this.range && dist < minDist) {
        minDist = dist;
        this.target = enemy;
      }
    }

    if (this.cooldown <= 0 && this.target !== null && bulletPool !== null) {
      const bullet = bulletPool.acquire();
      bullet.init(this.position, this.target, this.damage, this.bulletSpeed);
      this.cooldown = 1 / this.fireRate;
    }
  }

  draw(_renderer: Renderer): void {
    /* overridden by subclass */
  }

  protected drawBody(renderer: Renderer, sprite: ToyName): void {
    const ctx = renderer.context;
    const { x, y } = this.position;
    drawShadow(ctx, x, y + ALLY_SHADOW.y, ALLY_SHADOW.radius);
    drawSprite(ctx, sprite, x, y);
  }

  protected drawRange(renderer: Renderer): void {
    renderer.drawCircle(this.position, this.range, undefined, RANGE_COLOR, 2);
  }

  /** 2 つの絵を、seconds 秒ごとに入れ替える */
  protected blink(seconds: number): 0 | 1 {
    return Math.floor(this.animTime / seconds) % 2 === 0 ? 0 : 1;
  }

  get canFire(): boolean {
    return this.cooldown <= 0;
  }
  get currentTarget(): Enemy | null {
    return this.target;
  }
}

// ── Octopus Tower ─────────────────────────────────────────────────────────────

interface InkDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
}

const INK_DROPS = 16;
const INK_COLOR = '#3b1d5c';

export class OctopusTower extends Tower {
  private ink: InkDrop[] = [];
  private shootPose = 0;

  constructor(col: number, row: number) {
    super(col, row, TowerKind.Octopus);
  }

  override update(
    deltaTime: number,
    enemies: Enemy[],
    bulletPool: ObjectPool<Bullet> | null,
  ): void {
    const prevCooldown = this.cooldown;
    super.update(deltaTime, enemies, bulletPool);

    this.shootPose = Math.max(0, this.shootPose - deltaTime);
    if (this.cooldown > prevCooldown) {
      this.shootPose = STRIKE_POSE_TIME;
      const cx = this.position.x;
      const cy = this.position.y;
      for (let i = 0; i < INK_DROPS; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 20 + Math.random() * 35;
        const maxLife = 0.4 + Math.random() * 0.35;
        this.ink.push({
          x: cx + (Math.random() - 0.5) * 8,
          y: cy + (Math.random() - 0.5) * 8,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          life: maxLife,
          maxLife,
        });
      }
    }

    const surviving: InkDrop[] = [];
    for (const p of this.ink) {
      p.x += p.vx * deltaTime;
      p.y += p.vy * deltaTime;
      p.vx *= 0.88;
      p.vy *= 0.88;
      p.life -= deltaTime;
      if (p.life > 0) surviving.push(p);
    }
    this.ink = surviving;
  }

  override draw(renderer: Renderer): void {
    const ctx = renderer.context;
    if (this.currentTarget) this.drawRange(renderer);

    // 墨の煙は体の後ろ
    ctx.save();
    ctx.fillStyle = INK_COLOR;
    for (const p of this.ink) {
      ctx.globalAlpha = p.life / p.maxLife;
      ctx.fillRect(snap(p.x), snap(p.y), PIXEL, PIXEL);
    }
    ctx.restore();

    this.drawBody(
      renderer,
      this.shootPose > 0 ? 'octopus_shoot' : `octopus_${this.blink(0.5)}`,
    );
  }
}

// ── Crab Tower ────────────────────────────────────────────────────────────────

export class CrabTower extends Tower {
  private readonly patrolCols: number[];
  private patrolIndex: number;
  private movingRight = true;
  private attackFlash = 0;

  private static readonly MOVE_SPEED = 60;
  private static readonly FLASH_TIME = 0.12;

  constructor(col: number, row: number, patrolCols: number[]) {
    super(col, row, TowerKind.Crab);
    this.patrolCols = patrolCols.length > 0 ? patrolCols : [col];
    this.patrolIndex = Math.max(0, this.patrolCols.indexOf(col));
  }

  override update(
    deltaTime: number,
    enemies: Enemy[],
    _pool: ObjectPool<Bullet> | null,
  ): void {
    this.animTime += deltaTime;
    if (this.patrolCols.length > 1) {
      const targetX =
        this.patrolCols[this.patrolIndex] * TILE_SIZE + TILE_SIZE / 2;
      const dx = targetX - this.position.x;
      const step = CrabTower.MOVE_SPEED * deltaTime;

      if (Math.abs(dx) <= step) {
        this.position = new Vector2D(targetX, this.position.y);
        if (this.movingRight) {
          if (this.patrolIndex < this.patrolCols.length - 1) {
            this.patrolIndex++;
          } else {
            this.movingRight = false;
            this.patrolIndex = Math.max(0, this.patrolIndex - 1);
          }
        } else {
          if (this.patrolIndex > 0) {
            this.patrolIndex--;
          } else {
            this.movingRight = true;
            this.patrolIndex = Math.min(
              this.patrolCols.length - 1,
              this.patrolIndex + 1,
            );
          }
        }
      } else {
        this.position = new Vector2D(
          this.position.x + (dx > 0 ? step : -step),
          this.position.y,
        );
      }
    }

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - deltaTime);
    }
    if (this.attackFlash > 0) {
      this.attackFlash = Math.max(0, this.attackFlash - deltaTime);
    }

    this.target = null;
    if (this.cooldown <= 0) {
      let nearest: Enemy | null = null;
      let nearestDist = Infinity;
      for (const enemy of enemies) {
        if (!enemy.isActive || enemy.isDying) continue;
        const dist = this.position.distanceTo(enemy.pos);
        if (dist <= this.range && dist < nearestDist) {
          nearestDist = dist;
          nearest = enemy;
        }
      }
      if (nearest !== null) {
        nearest.takeDamage(this.damage);
        nearest.stun(0.2);
        this.cooldown = 1 / this.fireRate;
        this.attackFlash = CrabTower.FLASH_TIME;
        this.target = nearest;
      }
    }
  }

  override draw(renderer: Renderer): void {
    const snapping = this.attackFlash > 0;
    if (snapping) this.drawRange(renderer);
    this.drawBody(renderer, snapping ? 'crab_snap' : `crab_${this.blink(0.2)}`);
  }
}

// ── Hermit Crab Tower ─────────────────────────────────────────────────────────

type HermitCrabState = 'hidden' | 'emerging' | 'attacking' | 'retreating';

export class HermitCrabTower extends Tower {
  private hcState: HermitCrabState = 'hidden';
  private stateTimer = 0;
  private attackTimer = 0;
  private snapPose = 0;

  private static readonly EMERGE_TIME = 0.4;
  private static readonly ATTACK_TIME = 0.8;
  private static readonly RETREAT_TIME = 0.6;

  constructor(col: number, row: number) {
    super(col, row, TowerKind.HermitCrab);
  }

  override update(
    deltaTime: number,
    enemies: Enemy[],
    _pool: ObjectPool<Bullet> | null,
  ): void {
    this.snapPose = Math.max(0, this.snapPose - deltaTime);
    switch (this.hcState) {
      case 'hidden': {
        const nearby = this.findNearest(enemies);
        if (nearby !== null) {
          this.hcState = 'emerging';
          this.stateTimer = 0;
        }
        break;
      }
      case 'emerging': {
        this.stateTimer += deltaTime;
        if (this.stateTimer >= HermitCrabTower.EMERGE_TIME) {
          this.hcState = 'attacking';
          this.attackTimer = 0;
          this.cooldown = 0;
        }
        break;
      }
      case 'attacking': {
        this.attackTimer += deltaTime;
        if (this.cooldown > 0) {
          this.cooldown = Math.max(0, this.cooldown - deltaTime);
        }
        const nearest = this.findNearest(enemies);
        this.target = nearest;
        if (nearest !== null && this.cooldown <= 0) {
          nearest.takeDamage(this.damage);
          this.cooldown = 1 / this.fireRate;
          this.snapPose = STRIKE_POSE_TIME;
        }
        if (this.attackTimer >= HermitCrabTower.ATTACK_TIME) {
          this.hcState = 'retreating';
          this.stateTimer = 0;
          this.target = null;
        }
        break;
      }
      case 'retreating': {
        this.stateTimer += deltaTime;
        if (this.stateTimer >= HermitCrabTower.RETREAT_TIME) {
          this.hcState = 'hidden';
          this.stateTimer = 0;
        }
        break;
      }
    }
  }

  private findNearest(enemies: Enemy[]): Enemy | null {
    let nearest: Enemy | null = null;
    let nearestDist = Infinity;
    for (const enemy of enemies) {
      if (!enemy.isActive || enemy.isDying) continue;
      const dist = this.position.distanceTo(enemy.pos);
      if (dist <= this.range && dist < nearestDist) {
        nearestDist = dist;
        nearest = enemy;
      }
    }
    return nearest;
  }

  get emergeProgress(): number {
    switch (this.hcState) {
      case 'hidden':
        return 0;
      case 'emerging':
        return this.stateTimer / HermitCrabTower.EMERGE_TIME;
      case 'attacking':
        return 1;
      case 'retreating':
        return 1 - this.stateTimer / HermitCrabTower.RETREAT_TIME;
      default:
        return 0;
    }
  }

  get currentHcState(): HermitCrabState {
    return this.hcState;
  }

  override draw(renderer: Renderer): void {
    if (this.emergeProgress > 0) this.drawRange(renderer);
    this.drawBody(renderer, this.sprite);
  }

  private get sprite(): ToyName {
    const progress = this.emergeProgress;
    if (progress <= 0) return 'hermit_hide';
    if (progress < 1) return 'hermit_half';
    return this.snapPose > 0 ? 'hermit_snap' : 'hermit';
  }
}

// ── Eel Tower ─────────────────────────────────────────────────────────────────

type EelState =
  | 'idle'
  | 'anticipating'
  | 'stretching'
  | 'biting'
  | 'retracting';

/** 伸びた首を、丸い絵を並べて描くときの間隔（px） */
const NECK_STEP = 6;
/** 首の根元。岩の穴の高さ（中心から、px） */
const NECK_BASE_Y = 6;
/** 頭の後ろの、首とつながる所（頭の中心から、px） */
const NECK_JOINT = 14;

export class EelTower extends Tower {
  private eelState: EelState = 'idle';
  private stretchProgress = 0;
  private biteTimer = 0;
  private anticipateTimer = 0;
  private stretchTarget: Enemy | null = null;
  private stretchDir: Vector2D = Vector2D.zero();
  private stretchMaxDist = 0;
  private facing: Facing = { flip: false, tilt: 'f' };

  private static readonly ANTICIPATE_TIME = 0.22;
  private static readonly STRIKE_TIME = 0.09;
  private static readonly BITE_TIME = 0.18;
  private static readonly RETRACT_TIME = 0.72;

  constructor(col: number, row: number) {
    super(col, row, TowerKind.Eel);
  }

  override update(
    deltaTime: number,
    enemies: Enemy[],
    _pool: ObjectPool<Bullet> | null,
  ): void {
    this.animTime += deltaTime;
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - deltaTime);
    }

    switch (this.eelState) {
      case 'idle': {
        if (this.cooldown <= 0) {
          const nearest = this.findNearest(enemies);
          if (nearest !== null) {
            this.stretchTarget = nearest;
            const toEnemy = nearest.pos.subtract(this.position);
            this.stretchMaxDist = Math.min(toEnemy.magnitude(), this.range);
            this.stretchDir = toEnemy.normalize();
            this.stretchProgress = 0;
            this.anticipateTimer = 0;
            this.eelState = 'anticipating';
          }
        }
        break;
      }
      case 'anticipating': {
        this.anticipateTimer += deltaTime;
        if (this.stretchTarget?.isActive) {
          const toEnemy = this.stretchTarget.pos.subtract(this.position);
          this.stretchMaxDist = Math.min(toEnemy.magnitude(), this.range);
          this.stretchDir = toEnemy.normalize();
        }
        this.facing = facingFrom(
          this.stretchDir.x,
          this.stretchDir.y,
          this.facing,
        );
        if (this.anticipateTimer >= EelTower.ANTICIPATE_TIME) {
          this.stretchProgress = 0;
          this.eelState = 'stretching';
        }
        break;
      }
      case 'stretching': {
        this.stretchProgress = Math.min(
          1,
          this.stretchProgress + deltaTime / EelTower.STRIKE_TIME,
        );
        if (this.stretchProgress >= 1) {
          this.eelState = 'biting';
          this.biteTimer = 0;
          if (this.stretchTarget?.isActive) {
            this.stretchTarget.takeDamage(this.damage);
          }
        }
        break;
      }
      case 'biting': {
        this.biteTimer += deltaTime;
        if (this.biteTimer >= EelTower.BITE_TIME) {
          this.eelState = 'retracting';
        }
        break;
      }
      case 'retracting': {
        this.stretchProgress = Math.max(
          0,
          this.stretchProgress - deltaTime / EelTower.RETRACT_TIME,
        );
        if (this.stretchProgress <= 0) {
          this.eelState = 'idle';
          this.cooldown = 1 / this.fireRate;
          this.stretchTarget = null;
        }
        break;
      }
    }
  }

  private findNearest(enemies: Enemy[]): Enemy | null {
    let nearest: Enemy | null = null;
    let nearestDist = Infinity;
    for (const enemy of enemies) {
      if (!enemy.isActive || enemy.isDying) continue;
      const dist = this.position.distanceTo(enemy.pos);
      if (dist <= this.range && dist < nearestDist) {
        nearestDist = dist;
        nearest = enemy;
      }
    }
    return nearest;
  }

  get headPos(): Vector2D {
    return this.position.add(
      this.stretchDir.scale(this.stretchProgress * this.stretchMaxDist),
    );
  }

  get currentEelState(): EelState {
    return this.eelState;
  }

  override draw(renderer: Renderer): void {
    if (this.eelState === 'idle') {
      this.drawBody(renderer, `eel_${this.blink(0.5)}`);
      return;
    }
    this.drawRange(renderer);
    this.drawBody(renderer, 'eel_rock');
    this.drawStretched(renderer.context);
  }

  /** 岩から頭まで、丸い絵を並べて曲がった首を描く */
  private drawStretched(ctx: CanvasRenderingContext2D): void {
    // 身構えている間は、噛む向きへ少しだけ乗り出す
    const reach =
      this.eelState === 'anticipating'
        ? (this.anticipateTimer / EelTower.ANTICIPATE_TIME) * 0.14
        : this.stretchProgress;
    const base = this.position.add(new Vector2D(0, NECK_BASE_Y));
    const head = this.position.add(
      this.stretchDir.scale(reach * this.stretchMaxDist),
    );
    const side = new Vector2D(-this.stretchDir.y, this.stretchDir.x);
    const bend = base
      .add(head)
      .scale(0.5)
      .add(side.scale(12 * reach));
    const steps = Math.max(1, Math.ceil(base.distanceTo(head) / NECK_STEP));
    const neck = Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps;
      return base
        .scale((1 - t) ** 2)
        .add(bend.scale(2 * t * (1 - t)))
        .add(head.scale(t ** 2));
    });
    for (const { x, y } of neck) drawSprite(ctx, 'fx_eel_edge', x, y);
    for (const { x, y } of neck) drawSprite(ctx, 'fx_eel_body', x, y);

    const { flip, tilt } = this.facing;
    const pose = this.eelState === 'biting' ? 'bite' : 'head';
    drawSprite(ctx, `eel_${pose}_${tilt}`, head.x, head.y, { flip });
    // 頭の後ろの輪郭を消して、首とつなげる
    const joint = head.subtract(this.stretchDir.scale(NECK_JOINT));
    drawSprite(ctx, 'fx_eel_body', joint.x, joint.y);
  }
}

// ── Factory ───────────────────────────────────────────────────────────────────

export function createTower(
  kind: TowerKind,
  col: number,
  row: number,
  mapGrid?: MapGrid,
): Tower {
  switch (kind) {
    case TowerKind.Octopus:
      return new OctopusTower(col, row);

    case TowerKind.Crab: {
      const patrolCols: number[] = [];
      if (mapGrid) {
        let left = col;
        let right = col;
        while (left > 0 && mapGrid.isPathTile(left - 1, row)) left--;
        while (right < mapGrid.cols - 1 && mapGrid.isPathTile(right + 1, row))
          right++;
        for (let c = left; c <= right; c++) {
          if (mapGrid.isPathTile(c, row)) patrolCols.push(c);
        }
      }
      if (patrolCols.length === 0) patrolCols.push(col);
      return new CrabTower(col, row, patrolCols);
    }

    case TowerKind.HermitCrab:
      return new HermitCrabTower(col, row);

    case TowerKind.Eel:
      return new EelTower(col, row);
  }
}
