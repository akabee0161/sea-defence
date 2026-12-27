import type { ToyName } from '../art/spriteNames.ts';
import { ALLY_SHADOW, drawShadow, drawSprite } from '../art/sprites.ts';
import type { Renderer } from '../core/Renderer.ts';
import { GRID_OFFSET_Y, TILE_SIZE } from '../level/MapGrid.ts';
import { GameObject } from './GameObject.ts';

export const CORAL_COST = 1;
export const CORAL_MAX_HP = 150;

const HP_BAR_W = 30;
const HP_BAR_H = 4;

export class CoralWall extends GameObject {
  readonly tileCol: number;
  readonly tileRow: number;

  private hp: number = CORAL_MAX_HP;
  private readonly maxHp: number = CORAL_MAX_HP;
  private broken = false;

  constructor(col: number, row: number) {
    super(
      col * TILE_SIZE + TILE_SIZE / 2,
      row * TILE_SIZE + TILE_SIZE / 2 + GRID_OFFSET_Y,
    );
    this.tileCol = col;
    this.tileRow = row;
  }

  get isBroken(): boolean {
    return this.broken;
  }

  /** ダメージを与える。破壊が発生した場合 true を返す。 */
  takeDamage(amount: number): boolean {
    if (this.broken) return false;
    this.hp = Math.max(0, this.hp - amount);
    if (this.hp <= 0) {
      this.broken = true;
      return true;
    }
    return false;
  }

  /** Wave クリア後に呼ぶ。HP を全回復して復活させる。 */
  restore(): void {
    this.hp = this.maxHp;
    this.broken = false;
  }

  update(_deltaTime: number): void {
    /* static structure */
  }

  draw(renderer: Renderer): void {
    if (!this.active) return;
    const ctx = renderer.context;
    const { x, y } = this.position;
    drawShadow(ctx, x, y + ALLY_SHADOW.y, ALLY_SHADOW.radius);
    drawSprite(ctx, this.sprite, x, y);
    if (this.broken) return;
    renderer.drawGauge(x, y + 18, HP_BAR_W, HP_BAR_H, this.hp / this.maxHp);
  }

  private get sprite(): ToyName {
    if (this.broken) return 'coral_broken';
    const ratio = this.hp / this.maxHp;
    if (ratio > 0.5) return 'coral';
    return ratio > 0.25 ? 'coral_worn' : 'coral_cracked';
  }
}
