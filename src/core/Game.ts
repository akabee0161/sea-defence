import type { ToyName } from '../art/spriteNames.ts';
import { drawSprite } from '../art/sprites.ts';
import type { PlacementSpot } from '../defs/mapDefs.ts';
import type { StageDef, TutorialStep } from '../defs/stageDefs.ts';
import { Bullet } from '../entities/Bullet.ts';
import { CoralWall } from '../entities/CoralWall.ts';
import { EATING_INTERVAL, Enemy, type EnemyKind } from '../entities/Enemy.ts';
import { Particle } from '../entities/Particle.ts';
import { Player } from '../entities/Player.ts';
import { createTower, type Tower, TowerKind } from '../entities/Tower.ts';
import { MapGrid, TILE_SIZE } from '../level/MapGrid.ts';
import { ObjectPool } from '../utils/ObjectPool.ts';
import { findPath } from '../utils/Pathfinding.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { ALLY_SPRITES } from './allyImage.ts';
import { EggFlight } from './EggFlight.ts';
import { Hatchery } from './Hatchery.ts';
import { InputHandler } from './InputHandler.ts';
import { Renderer } from './Renderer.ts';
import { ScoreManager } from './ScoreManager.ts';
import { Tutorial } from './Tutorial.ts';
import { decideTap } from './tapAction.ts';
import { WaveManager } from './WaveManager.ts';

const FIXED_TIMESTEP = 1000 / 60;
const MAX_ACCUMULATED = FIXED_TIMESTEP * 5;

const EGGS_PER_GOAL = 3;

const DAMAGE_FLASH_DURATION = 0.4;
const ATTACK_COOLDOWN = 2.0;
const ATTACK_DAMAGE = 50;
const ATTACK_SPEED = 600;
const ATTACK_HIT_DIST = 8;
const CORAL_BLOCK_RADIUS = 28;
const CORAL_DAMAGE_PER_SECOND = 30;
const NOTICE_DURATION = 1.5;
// 「つぎへ」の二度押しで次のウェーブが始まらないように、▶ を待たせる秒数
const START_DELAY = 0.5;
// サメがここまで下りてきたら「見えた」とみなし、突進の案内を出す
const SHARK_IN_VIEW_Y = 175;
// カジキの開始位置の、画面の下からの距離。下の案内の帯に隠れない高さ
const PLAYER_HOME_FROM_BOTTOM = 130;
// 上の表示の、かえりかけの卵の絵の位置
const HUD_EGG_X = 18;
const HUD_EGG_Y = 25;
const COOLDOWN_FLASH_DURATION = 0.3;
// 影絵を出す（＝置ける）カジキとの距離
const NEAR_SPOT_DIST = 75;
// 置き場所へ近づくとき、影絵に重ならないように手前で止まる距離
const APPROACH_STOP_DIST = 45;
// 影絵をタップしたとみなす、中心からの距離（カニの爪先が隣のマスにはみ出すため）
const SILHOUETTE_TAP_RADIUS = 34;
// カジキを動かせる範囲（画面の端と上の表示に隠れないように）
const PLAYER_MIN_X = 20;
const PLAYER_MAX_X = 380;
const PLAYER_MIN_Y = 70;
const PLAYER_MAX_Y = 680;

const PARTICLES_HIT = 5;
const PARTICLES_KILL = 8;

const COLOR_HIT = '#6c3483';
const COLOR_KILL = '#4a235a';

// 画面の文字と、その地の色
const COLOR_PANEL = '#1b2340';
const COLOR_PANEL_VEIL = 'rgba(27, 35, 64, 0.85)';
const COLOR_PANEL_EDGE = '#2c3866';
const COLOR_TEXT = '#ffffff';
const COLOR_ACCENT = '#ffc94a';

const SHARK_ICONS: Record<EnemyKind, ToyName> = {
  small: 'icon_shark_s',
  medium: 'icon_shark_m',
  boss: 'icon_shark_b',
};
const HATCH_SPRITES = ['hatch_0', 'hatch_1', 'hatch_2'] as const;

const FONT = '"Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';

// 出口に出す、次に来るサメの枠
const SPAWN_PILL_W = 48;
const SPAWN_PILL_Y = 52;
const SPAWN_PILL_ROW_H = 24;
const SPAWN_PILL_PAD = 2;

export type GamePhase =
  | 'build'
  | 'wave'
  | 'waveClear'
  | 'eggPlacing'
  | 'gameOver'
  | 'clear';

export interface GameSnapshot {
  phase: GamePhase;
  crackedEggs: number;
  /** 上の表示に出す数（飛んでいる途中の卵はまだ数えない） */
  shownCrackedEggs: number;
  hatching: number;
  towers: number;
  corals: number;
  dashing: boolean;
  notice: string | null;
  /** 画面に出している案内 */
  guide: string | null;
  /** 影絵を出している置き場所 */
  nearSpot: { col: number; row: number } | null;
  player: { x: number; y: number };
  enemies: { x: number; y: number }[];
}

export class Game {
  private readonly renderer: Renderer;
  private readonly mapGrid: MapGrid;
  private readonly waveManager: WaveManager;
  private readonly scoreManager: ScoreManager;
  private readonly inputHandler: InputHandler;

  private enemies: Enemy[] = [];
  private towers: Tower[] = [];
  private corals: CoralWall[] = [];
  private readonly occupiedSpots = new Set<string>();
  private readonly bulletPool: ObjectPool<Bullet>;
  private readonly particlePool: ObjectPool<Particle>;

  private readonly player: Player;
  private readonly playerHome: Vector2D;

  private attackTarget: Enemy | null = null;
  private attackCooldown = 0;
  private isPlayerAttacking = false;

  private readonly stage: StageDef;
  private goalEggs: number[] = [];
  private crackedEggs = 0;
  private activeGoalIndices = new Set<number>();

  private get playerHp(): number {
    let total = 0;
    for (const gi of this.activeGoalIndices) total += this.goalEggs[gi];
    return total;
  }

  private eggPlacingPhase = false;
  private waveClearPhase = false;
  private gameOver = false;

  private _isPaused = false;

  private readonly hatchery = new Hatchery();
  private readonly eggFlight = new EggFlight();
  private notice: string | null = null;
  /** タップで選んだ置き場所。そばにいる間は、一番近い場所より優先する */
  private focusSpot: PlacementSpot | null = null;
  private noticeTimer = 0;
  private cooldownFlashTimer = 0;
  private startDelay = 0;
  private readonly tutorial: Tutorial;

  private damageFlashTimer = 0;

  private lastWaveScoreDetails: ReturnType<
    ScoreManager['finalizeWave']
  > | null = null;

  private lastTimestamp = 0;
  private accumulated = 0;
  private rafId = 0;
  private running = false;

  constructor(
    canvas: HTMLCanvasElement,
    stage: StageDef,
    { tutorial = true }: { tutorial?: boolean } = {},
  ) {
    this.stage = stage;
    this.tutorial = new Tutorial(tutorial ? stage.tutorial : []);
    this.renderer = new Renderer(canvas);
    this.mapGrid = new MapGrid(stage.map);
    this.resetEggs();
    this.bulletPool = new ObjectPool<Bullet>(() => new Bullet());
    this.particlePool = new ObjectPool<Particle>(() => new Particle());
    this.scoreManager = new ScoreManager();

    this.waveManager = new WaveManager(
      stage.waves,
      (kind: EnemyKind, spawnIdx: number) => {
        this.spawnEnemy(kind, spawnIdx);
      },
      (waveNumber: number) => {
        this.onWaveClear(waveNumber);
      },
    );

    this.playerHome = new Vector2D(
      canvas.width / 2,
      canvas.height - PLAYER_HOME_FROM_BOTTOM,
    );
    this.player = new Player(this.playerHome.x, this.playerHome.y);

    this.inputHandler = new InputHandler(canvas, this.renderer, {
      acceptsInput: () => this.acceptsInput(),
      onTap: (point) => this.handleTap(point),
      onDrag: (point) => this.handleDrag(point),
    });
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.inputHandler.destroy();
  }

  setPaused(paused: boolean): void {
    this._isPaused = paused;
  }

  /** 画面に出している案内の種類 */
  get guideType(): TutorialStep['type'] | null {
    return this.tutorial.current?.type ?? null;
  }

  restart(): void {
    this.resetEggs();
    this.mapGrid.reset();
    this.eggPlacingPhase = false;
    this.waveClearPhase = false;
    this.gameOver = false;
    this._isPaused = false;
    this.accumulated = 0;
    this.damageFlashTimer = 0;
    this.hatchery.clear();
    this.eggFlight.clear();
    this.focusSpot = null;
    this.notice = null;
    this.noticeTimer = 0;
    this.cooldownFlashTimer = 0;
    this.startDelay = 0;
    this.tutorial.restart();
    this.lastWaveScoreDetails = null;

    this.enemies = [];
    this.towers = [];
    this.corals = [];
    this.occupiedSpots.clear();
    this.bulletPool.releaseAll();
    this.particlePool.releaseAll();
    this.waveManager.reset();
    this.scoreManager.reset();
    this.inputHandler.reset();
    this.player.resetTo(this.playerHome.x, this.playerHome.y);
    this.player.setAttacking(false);
    this.attackTarget = null;
    this.attackCooldown = 0;
    this.isPlayerAttacking = false;
  }

  private resetEggs(): void {
    const { goalCols, initialGoalIdx } = this.mapGrid;
    this.goalEggs = goalCols.map((_, i) =>
      i === initialGoalIdx ? EGGS_PER_GOAL : 0,
    );
    this.crackedEggs = this.stage.initialCrackedEggs;
    this.activeGoalIndices = new Set([initialGoalIdx]);
  }

  startNextWave(): void {
    if (this.waveClearPhase) {
      this.waveClearPhase = false;
      this.eggFlight.clear();
      // 開いていない卵の場所があるときだけ、場所を選ぶ
      this.eggPlacingPhase = this.mapGrid.goalCols.some(
        (_, gi) => !this.activeGoalIndices.has(gi),
      );
      this.holdStart();
      return;
    }

    if (!this.canStartWave) return;
    this.waveManager.startWave();
    this.tutorial.onWaveStart();
  }

  /** ▶ を少しの間押せなくする（「つぎへ」の直後） */
  holdStart(): void {
    this.startDelay = START_DELAY;
  }

  /** ▶ を押せるか */
  get canStartWave(): boolean {
    return (
      this.phase === 'build' &&
      !this._isPaused &&
      this.startDelay <= 0 &&
      !this.tutorial.blocksStart
    );
  }

  get phase(): GamePhase {
    if (this.gameOver) return 'gameOver';
    if (this.waveManager.isGameClear) return 'clear';
    if (this.waveClearPhase) return 'waveClear';
    if (this.eggPlacingPhase) return 'eggPlacing';
    return this.waveManager.isInterWave ? 'build' : 'wave';
  }

  /** 今の状態の写し（テスト用） */
  snapshot(): GameSnapshot {
    const near = this.findNearSpot();
    const point = ({ x, y }: Vector2D) => ({ x, y });
    return {
      phase: this.phase,
      crackedEggs: this.crackedEggs,
      shownCrackedEggs: this.shownCrackedEggs,
      hatching: this.hatchery.eggs.length,
      towers: this.towers.length,
      corals: this.corals.length,
      dashing: this.isPlayerAttacking,
      notice: this.notice,
      guide: this.tutorial.current?.text ?? null,
      nearSpot: near && { col: near.col, row: near.row },
      player: point(this.player.pos),
      enemies: this.enemies.map((e) => point(e.pos)),
    };
  }

  private get shownCrackedEggs(): number {
    return this.crackedEggs - this.eggFlight.flying.length;
  }

  /** 止まっている画面でも進む動き。一時停止中は呼ばない */
  advanceEffects(deltaTime: number): void {
    this.eggFlight.update(deltaTime);
  }

  get currentWave(): number {
    return this.waveManager.currentWave;
  }
  get totalWaves(): number {
    return this.waveManager.totalWaves;
  }
  get isInterWave(): boolean {
    return this.waveManager.isInterWave;
  }
  get isGameClear(): boolean {
    return this.waveManager.isGameClear;
  }
  get isEggPlacing(): boolean {
    return this.eggPlacingPhase;
  }
  get isWaveClear(): boolean {
    return this.waveClearPhase;
  }

  // ── Main loop ───────────────────────────────────────────────────────────────

  private loop = (timestamp: number): void => {
    if (!this.running) return;

    const elapsed = Math.min(timestamp - this.lastTimestamp, MAX_ACCUMULATED);
    this.lastTimestamp = timestamp;

    if (
      !this.gameOver &&
      !this._isPaused &&
      !this.waveManager.isGameClear &&
      !this.waveClearPhase
    ) {
      this.accumulated += elapsed;
      while (this.accumulated >= FIXED_TIMESTEP) {
        this.update(FIXED_TIMESTEP / 1000);
        this.accumulated -= FIXED_TIMESTEP;
      }
    }

    if (!this._isPaused) this.advanceEffects(elapsed / 1000);

    this.draw();
    this.rafId = requestAnimationFrame(this.loop);
  };

  // ── Update ─────────────────────────────────────────────────────────────────

  update(deltaTime: number): void {
    this.tutorial.observe({
      phase: this.phase,
      nearSpot: this.findNearSpot(),
      sharkInView: this.enemies.some(
        (e) => e.isActive && !e.isDying && e.pos.y >= SHARK_IN_VIEW_Y,
      ),
    });

    // 0. 孵った卵から仲間を出す
    for (const spot of this.hatchery.update(deltaTime)) this.spawnAlly(spot);
    this.updateTimers(deltaTime);

    // 突進の案内の間は、サメも仲間も止めて、頼んだ操作を待つ
    if (this.tutorial.freezesWorld) {
      this.player.update(deltaTime);
      return;
    }

    // 1. ウェーブマネージャ更新（スポーン発生）
    this.waveManager.update(deltaTime, this.enemies.length);

    // 2. 珊瑚ダメージ適用（接触中の敵の数だけ毎秒削れる）
    for (const coral of this.corals) {
      if (coral.isBroken) continue;
      let justBroke = false;
      for (const enemy of this.enemies) {
        if (!enemy.isActive || enemy.isDying) continue;
        if (enemy.pos.distanceTo(coral.pos) < CORAL_BLOCK_RADIUS) {
          if (coral.takeDamage(CORAL_DAMAGE_PER_SECOND * deltaTime)) {
            justBroke = true;
          }
        }
      }
      if (justBroke) {
        this.spawnParticles(
          coral.pos.x,
          coral.pos.y,
          '#c0392b',
          PARTICLES_KILL,
        );
      }
    }

    // 2b. 珊瑚ブロック適用 + 敵移動
    for (const enemy of this.enemies) {
      if (!enemy.isDying) {
        const blocked = this.corals.some(
          (c) =>
            !c.isBroken && enemy.pos.distanceTo(c.pos) < CORAL_BLOCK_RADIUS,
        );
        enemy.setSpeedMultiplier(blocked ? 0 : 1.0);
      }
      enemy.update(deltaTime);
    }

    // 3. タワー更新（ターゲット選択・発射）
    for (const tower of this.towers) {
      tower.update(deltaTime, this.enemies, this.bulletPool);
    }

    // 4. 弾丸移動
    for (const bullet of this.bulletPool.all) {
      if (bullet.isActive) bullet.update(deltaTime);
    }

    // 5. 弾丸↔敵 衝突判定
    for (const bullet of this.bulletPool.all) {
      if (!bullet.isActive) continue;
      for (const enemy of this.enemies) {
        if (!enemy.isActive || enemy.isDying) continue;
        if (bullet.pos.distanceTo(enemy.pos) <= bullet.radius + enemy.radius) {
          enemy.takeDamage(bullet.damage);
          this.spawnParticles(
            enemy.pos.x,
            enemy.pos.y,
            COLOR_HIT,
            PARTICLES_HIT,
          );
          if (enemy.isDying) {
            this.spawnParticles(
              enemy.pos.x,
              enemy.pos.y,
              COLOR_KILL,
              PARTICLES_KILL,
            );
          }
          this.bulletPool.release(bullet);
          break;
        }
      }
    }

    // 6. パーティクル更新
    for (const particle of this.particlePool.all) {
      if (particle.isActive) particle.update(deltaTime);
    }

    // 7. ゴールで卵を食べる
    let hpLost = 0;
    const toRedirect = new Set<Enemy>();

    for (const enemy of this.enemies) {
      if (!enemy.isActive || enemy.isDying) continue;

      if (enemy.isAtGoal) {
        const gi = enemy.currentGoalIdx;
        if (gi < 0 || this.goalEggs[gi] <= 0) {
          toRedirect.add(enemy);
          continue;
        }
        enemy.eatingTimer -= deltaTime;
        if (enemy.eatingTimer <= 0) {
          this.goalEggs[gi]--;
          hpLost++;
          enemy.eatingTimer += EATING_INTERVAL;
          if (this.goalEggs[gi] === 0) {
            toRedirect.add(enemy);
          }
        }
      } else {
        const gi = enemy.currentGoalIdx;
        if (gi >= 0 && this.goalEggs[gi] <= 0) {
          toRedirect.add(enemy);
        }
      }
    }

    for (const enemy of toRedirect) {
      this.redirectEnemyToNextGoal(enemy);
    }

    if (hpLost > 0) {
      this.damageFlashTimer = DAMAGE_FLASH_DURATION;
    }

    if (this.damageFlashTimer > 0) {
      this.damageFlashTimer = Math.max(0, this.damageFlashTimer - deltaTime);
    }

    if (this.playerHp <= 0) {
      this.gameOver = true;
    }

    // 8. 逃げ終わった敵を除去（粒は倒したときに出してある）
    this.enemies = this.enemies.filter((e) => e.isActive);

    // 9. プレイヤー更新・ダッシュアタック
    this.player.update(deltaTime);
    if (this.isPlayerAttacking) {
      if (!this.attackTarget?.isActive || this.attackTarget.isDying) {
        this.endAttack();
      } else {
        const toTarget = this.attackTarget.pos.subtract(this.player.pos);
        const dist = toTarget.magnitude();
        const hitDist = this.attackTarget.radius + ATTACK_HIT_DIST;
        if (dist <= hitDist) {
          this.attackTarget.takeDamage(ATTACK_DAMAGE);
          this.spawnParticles(
            this.attackTarget.pos.x,
            this.attackTarget.pos.y,
            COLOR_HIT,
            PARTICLES_HIT,
          );
          if (this.attackTarget.isDying) {
            this.spawnParticles(
              this.attackTarget.pos.x,
              this.attackTarget.pos.y,
              COLOR_KILL,
              PARTICLES_KILL,
            );
          }
          this.endAttack();
        } else {
          const dir = toTarget.normalize();
          const step = Math.min(ATTACK_SPEED * deltaTime, dist);
          const newPos = this.player.pos.add(dir.scale(step));
          this.player.setPosition(newPos.x, newPos.y);
          this.player.setFacing(Math.atan2(dir.y, dir.x));
        }
      }
    }
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - deltaTime);
    }
  }

  // ── Spawn / wave helpers ───────────────────────────────────────────────────

  private spawnEnemy(kind: EnemyKind, spawnIdx: number): void {
    const spawnCell = this.mapGrid.spawnCells[spawnIdx];
    if (!spawnCell) {
      console.warn(`Unknown spawnIdx ${spawnIdx}`);
      return;
    }

    let bestWaypoints: Vector2D[] | null = null;
    let bestGoalIdx = -1;
    let bestLen = Infinity;

    for (const gi of this.activeGoalIndices) {
      if (this.goalEggs[gi] <= 0) continue;
      const goalCell = {
        col: this.mapGrid.goalCols[gi],
        row: this.mapGrid.goalRow,
      };
      const cells = findPath(spawnCell, goalCell, (c, r) =>
        this.mapGrid.isPathTile(c, r),
      );
      if (cells && cells.length < bestLen) {
        bestLen = cells.length;
        bestWaypoints = cells.map((cell) =>
          this.mapGrid.tileCenter(cell.col, cell.row),
        );
        bestGoalIdx = gi;
      }
    }

    if (!bestWaypoints) {
      for (const gi of this.activeGoalIndices) {
        const goalCell = {
          col: this.mapGrid.goalCols[gi],
          row: this.mapGrid.goalRow,
        };
        const cells = findPath(spawnCell, goalCell, (c, r) =>
          this.mapGrid.isPathTile(c, r),
        );
        if (cells && cells.length < bestLen) {
          bestLen = cells.length;
          bestWaypoints = cells.map((cell) =>
            this.mapGrid.tileCenter(cell.col, cell.row),
          );
          bestGoalIdx = gi;
        }
      }
    }

    if (!bestWaypoints) {
      console.warn(`No path from spawnIdx ${spawnIdx} to any active goal`);
      return;
    }
    this.enemies.push(new Enemy(bestWaypoints, kind, bestGoalIdx));
  }

  private onWaveClear(waveNumber: number): void {
    const details = this.scoreManager.finalizeWave(
      waveNumber,
      this.playerHp,
      this.waveManager.secondsSinceAllSpawned,
    );
    this.lastWaveScoreDetails = details;
    this.notice = null;

    this.crackedEggs += details.crackedEggsEarned;
    // このコールバックの時点では、最後のウェーブでも isGameClear はまだ false
    const hasNextWave = waveNumber < this.waveManager.totalWaves;
    if (hasNextWave) this.launchSavedEggs();
    for (const gi of this.activeGoalIndices) {
      this.goalEggs[gi] = EGGS_PER_GOAL;
    }

    // 破壊された珊瑚を全て復活させる
    for (const coral of this.corals) {
      coral.restore();
    }

    if (hasNextWave) this.waveClearPhase = true;
  }

  /** 残っている卵を、その卵の場所から上の表示へ飛ばす */
  private launchSavedEggs(): void {
    this.eggFlight.start(
      [...this.activeGoalIndices].flatMap((gi) => {
        const center = this.mapGrid.spotCenter(
          this.mapGrid.goalCols[gi],
          this.mapGrid.goalRow,
        );
        return Array.from({ length: this.goalEggs[gi] }, () => center);
      }),
    );
  }

  private handleEggPlaced(col: number, row: number): void {
    const goalCols = this.mapGrid.goalCols;
    for (let gi = 0; gi < goalCols.length; gi++) {
      if (this.activeGoalIndices.has(gi)) continue;
      if (row === this.mapGrid.goalRow && col === goalCols[gi]) {
        this.activeGoalIndices.add(gi);
        this.goalEggs[gi] = EGGS_PER_GOAL;
        this.eggPlacingPhase = false;
        break;
      }
    }
  }

  // ── Helpers ────────────────────────────────────────────────────────────────

  private spawnParticles(
    x: number,
    y: number,
    color: string,
    count: number,
  ): void {
    for (let i = 0; i < count; i++) {
      this.particlePool.acquire().init(x, y, color);
    }
  }

  private redirectEnemyToNextGoal(enemy: Enemy): void {
    const startCell = this.mapGrid.pixelToGrid(enemy.pos);
    let bestWaypoints: Vector2D[] | null = null;
    let bestGoalIdx = -1;
    let bestLen = Infinity;

    for (const gi of this.activeGoalIndices) {
      if (gi === enemy.currentGoalIdx) continue;
      if (this.goalEggs[gi] <= 0) continue;
      const goalCell = {
        col: this.mapGrid.goalCols[gi],
        row: this.mapGrid.goalRow,
      };
      const cells = findPath(startCell, goalCell, (c, r) =>
        this.mapGrid.isPathTile(c, r),
      );
      if (cells && cells.length < bestLen) {
        bestLen = cells.length;
        bestWaypoints = cells.map((cell) =>
          this.mapGrid.tileCenter(cell.col, cell.row),
        );
        bestGoalIdx = gi;
      }
    }

    if (bestWaypoints && bestGoalIdx >= 0) {
      enemy.setNewPath(bestWaypoints, bestGoalIdx);
    }
  }

  // ── Input ──────────────────────────────────────────────────────────────────

  private acceptsInput(): boolean {
    if (this._isPaused) return false;
    const { phase } = this;
    return phase === 'build' || phase === 'wave' || phase === 'eggPlacing';
  }

  /** @returns ドラッグでカジキを付いてこさせるなら true */
  private handleTap(point: Vector2D): boolean {
    const { col, row } = this.mapGrid.pixelToGrid(point);
    if (this.eggPlacingPhase) {
      this.handleEggPlaced(col, row);
      return false;
    }

    const nearSpot = this.findNearSpot();
    const action = decideTap(point, {
      enemies: this.enemies,
      canDash: !this.isPlayerAttacking && this.attackCooldown <= 0,
      freeSpot: this.findTappedSpot(point, nearSpot),
      nearSpot,
      crackedEggs: this.crackedEggs,
    });
    if (!this.tutorial.allows(action)) return false;
    this.tutorial.onAction(action);

    switch (action.type) {
      case 'dash':
        this.startAttack(action.enemy);
        return false;
      case 'dashNotReady':
        this.cooldownFlashTimer = COOLDOWN_FLASH_DURATION;
        return false;
      case 'place':
        this.crackedEggs -= 1;
        this.occupiedSpots.add(`${action.spot.col},${action.spot.row}`);
        this.hatchery.add(action.spot);
        return false;
      case 'approach':
        if (!this.isPlayerAttacking) this.approachSpot(action.spot);
        return false;
      case 'noEggs':
        this.notice = 'たまごが たりないよ';
        this.noticeTimer = NOTICE_DURATION;
        return false;
      case 'move':
        if (this.isPlayerAttacking) return false;
        this.focusSpot = null;
        this.movePlayer(point);
        return true;
    }
  }

  private handleDrag(point: Vector2D): void {
    if (this.eggPlacingPhase || this.isPlayerAttacking) return;
    if (!this.tutorial.allows({ type: 'move' })) return;
    this.focusSpot = null;
    this.movePlayer(point);
  }

  /** タップした空いている置き場所。マスを先に見て、無ければ影絵のはみ出しを見る */
  private findTappedSpot(
    point: Vector2D,
    nearSpot: PlacementSpot | null,
  ): PlacementSpot | null {
    const { col, row } = this.mapGrid.pixelToGrid(point);
    const spot = this.mapGrid.getSpot(col, row);
    // 置いたばかりのマスの連打で、隣の影絵に置かない
    if (spot) return this.occupiedSpots.has(`${col},${row}`) ? null : spot;
    if (!nearSpot) return null;
    const center = this.mapGrid.spotCenter(nearSpot.col, nearSpot.row);
    return point.distanceTo(center) <= SILHOUETTE_TAP_RADIUS ? nearSpot : null;
  }

  /** カジキのそばの、空いている置き場所。影絵を出し、タップで置けるのはここだけ */
  private findNearSpot(): PlacementSpot | null {
    let nearest: PlacementSpot | null = null;
    let nearestDist = NEAR_SPOT_DIST;
    const step = this.tutorial.current;
    // 案内中は、頼んでいる場所だけに影絵を出す
    const asked = step && 'spot' in step ? step.spot : null;
    for (const spot of this.mapGrid.allSpots) {
      if (asked && (spot.col !== asked.col || spot.row !== asked.row)) continue;
      if (this.occupiedSpots.has(`${spot.col},${spot.row}`)) continue;
      const center = this.mapGrid.spotCenter(spot.col, spot.row);
      const dist = this.player.pos.distanceTo(center);
      if (dist >= NEAR_SPOT_DIST) continue;
      if (spot === this.focusSpot) return spot;
      if (dist < nearestDist) {
        nearest = spot;
        nearestDist = dist;
      }
    }
    return nearest;
  }

  private approachSpot(spot: PlacementSpot): void {
    this.focusSpot = spot;
    const center = this.mapGrid.spotCenter(spot.col, spot.row);
    const away = this.player.pos.subtract(center);
    if (away.magnitude() <= APPROACH_STOP_DIST) {
      // もう十分近い。前の行き先へ流れないように、その場で止まる
      this.player.setTarget(this.player.pos.x, this.player.pos.y);
      return;
    }
    this.movePlayer(center.add(away.normalize().scale(APPROACH_STOP_DIST)));
  }

  private movePlayer({ x, y }: Vector2D): void {
    this.player.setTarget(
      Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, x)),
      Math.max(PLAYER_MIN_Y, Math.min(PLAYER_MAX_Y, y)),
    );
  }

  private updateTimers(deltaTime: number): void {
    if (this.noticeTimer > 0) {
      this.noticeTimer -= deltaTime;
      if (this.noticeTimer <= 0) this.notice = null;
    }
    this.cooldownFlashTimer = Math.max(0, this.cooldownFlashTimer - deltaTime);
    this.startDelay = Math.max(0, this.startDelay - deltaTime);
  }

  private startAttack(target: Enemy): void {
    this.attackTarget = target;
    this.isPlayerAttacking = true;
    this.player.setAttacking(true);
  }

  private endAttack(): void {
    this.isPlayerAttacking = false;
    this.player.setAttacking(false);
    this.attackCooldown = ATTACK_COOLDOWN;
    this.attackTarget = null;
  }

  private spawnAlly(spot: PlacementSpot): void {
    switch (spot.kind) {
      case 'octopus':
        this.towers.push(createTower(TowerKind.Octopus, spot.col, spot.row));
        break;
      case 'crab':
        this.towers.push(
          createTower(TowerKind.Crab, spot.col, spot.row, this.mapGrid),
        );
        break;
      case 'hermit_crab':
        this.towers.push(createTower(TowerKind.HermitCrab, spot.col, spot.row));
        break;
      case 'eel':
        this.towers.push(createTower(TowerKind.Eel, spot.col, spot.row));
        break;
      case 'coral':
        this.corals.push(new CoralWall(spot.col, spot.row));
        break;
    }
  }

  // ── Draw ────────────────────────────────────────────────────────────────────

  draw(): void {
    this.renderer.clear();
    this.mapGrid.draw(this.renderer);
    this.mapGrid.drawGoalMarkers(
      this.renderer,
      this.activeGoalIndices,
      this.goalEggs,
    );
    const nearSpot = this.eggPlacingPhase ? null : this.findNearSpot();
    this.drawSpots(nearSpot);

    for (const coral of this.corals) coral.draw(this.renderer);
    for (const tower of this.towers) tower.draw(this.renderer);
    for (const enemy of this.enemies) enemy.draw(this.renderer);
    for (const bullet of this.bulletPool.all) bullet.draw(this.renderer);
    for (const particle of this.particlePool.all) particle.draw(this.renderer);

    this.player.draw(this.renderer);
    if (this.attackCooldown > 0 || this.cooldownFlashTimer > 0) {
      this.player.drawCooldown(
        this.renderer,
        this.isPlayerAttacking ? 0 : 1 - this.attackCooldown / ATTACK_COOLDOWN,
        this.cooldownFlashTimer > 0,
      );
    }

    if (this.eggPlacingPhase) this.drawEggPlacingOverlay();
    this.drawSpawnPreview();
    if (nearSpot) this.drawSpotSilhouette(nearSpot);
    this.drawHatchingEggs();
    this.drawMessage();

    if (this.damageFlashTimer > 0) this.drawDamageFlash();

    this.drawHUD();
    this.drawEggFlight();

    if (
      this.waveClearPhase &&
      this.eggFlight.flying.length === 0 &&
      !this.gameOver &&
      !this.waveManager.isGameClear
    ) {
      this.drawWaveClearOverlay();
    }
    if (this.gameOver) {
      this.drawGameOver();
    } else if (this.waveManager.isGameClear) {
      this.drawGameClear();
    }
  }

  // ── Draw helpers ──────────────────────────────────────────────────────────

  private drawSpots(nearSpot: PlacementSpot | null): void {
    for (const spot of this.mapGrid.allSpots) {
      if (spot === nearSpot) continue;
      if (this.occupiedSpots.has(`${spot.col},${spot.row}`)) continue;
      const center = this.mapGrid.spotCenter(spot.col, spot.row);
      drawSprite(this.renderer.context, 'spot', center.x, center.y);
    }
  }

  private drawSpotSilhouette(spot: PlacementSpot): void {
    const ctx = this.renderer.context;
    const { x, y } = this.mapGrid.spotCenter(spot.col, spot.row);
    ctx.save();
    // かえりかけの卵があるときは、約 2 秒周期で光らせる
    ctx.globalAlpha =
      this.crackedEggs >= 1
        ? 0.8 + 0.15 * Math.sin((Date.now() / 1000) * Math.PI)
        : 0.45;
    drawSprite(ctx, ALLY_SPRITES[spot.kind], x, y, { silhouette: true });
    ctx.restore();
  }

  private drawHatchingEggs(): void {
    const ctx = this.renderer.context;
    for (const { spot, progress } of this.hatchery.eggs) {
      const { x, y } = this.mapGrid.spotCenter(spot.col, spot.row);
      ctx.save();
      ctx.globalAlpha = 0.4 + progress * 0.6;
      const sink = (1 - progress) * TILE_SIZE * 0.4;
      drawSprite(ctx, ALLY_SPRITES[spot.kind], x, y + sink);
      ctx.restore();
      const stage = Math.floor(progress * HATCH_SPRITES.length);
      const shell = HATCH_SPRITES[Math.min(stage, HATCH_SPRITES.length - 1)];
      drawSprite(ctx, shell, x, y);
    }
  }

  private drawDamageFlash(): void {
    const alpha = (this.damageFlashTimer / DAMAGE_FLASH_DURATION) * 0.4;
    const ctx = this.renderer.context;
    ctx.fillStyle = `rgba(231, 76, 60, ${alpha.toFixed(3)})`;
    ctx.fillRect(0, 0, this.renderer.width, this.renderer.height);
  }

  // ── HUD ────────────────────────────────────────────────────────────────────

  private drawHUD(): void {
    const r = this.renderer;
    const ctx = r.context;
    const CY = 25;

    ctx.fillStyle = COLOR_PANEL;
    ctx.fillRect(0, 0, r.width, 50);
    ctx.fillStyle = COLOR_PANEL_EDGE;
    ctx.fillRect(0, 48, r.width, 2);

    drawSprite(ctx, 'cracked', HUD_EGG_X, HUD_EGG_Y);
    r.drawText(
      `×${this.shownCrackedEggs}`,
      new Vector2D(34, 30),
      COLOR_TEXT,
      `bold 15px ${FONT}`,
    );

    drawSprite(ctx, 'icon_shark_s', 78, CY);
    r.drawText(
      `${this.waveManager.currentWave}/${this.waveManager.totalWaves}`,
      new Vector2D(94, 30),
      COLOR_TEXT,
      `bold 15px ${FONT}`,
    );

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    // 右のボタンの幅が変わっても重ならないように、左から書く
    ctx.fillText(`${this.scoreManager.total}てん`, 126, CY);
    ctx.restore();
  }

  /** 前半は普通の卵、後半はかえりかけの卵 */
  private drawEggFlight(): void {
    const ctx = this.renderer.context;
    for (const { from, progress } of this.eggFlight.flying) {
      const eased = progress * progress * (3 - 2 * progress);
      const x = from.x + (HUD_EGG_X - from.x) * eased;
      const y = from.y + (HUD_EGG_Y - from.y) * eased;
      drawSprite(ctx, progress < 0.5 ? 'egg' : 'cracked', x, y);
    }
  }

  private drawWaveClearOverlay(): void {
    const r = this.renderer;
    const ctx = r.context;
    const cx = r.width / 2;
    const cy = r.height / 2;

    ctx.fillStyle = COLOR_PANEL_VEIL;
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 52px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    ctx.textAlign = 'center';
    ctx.fillText('まもりきった！', cx, cy - 78);

    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = COLOR_TEXT;
    ctx.fillText(`${this.waveManager.currentWave} かいめ おわり`, cx, cy - 48);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;

      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('── とくてん ──', cx, cy - 18);

      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(`まもった たまご ${d.eggs}こ +${d.eggScore}`, cx, cy + 6);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 26);

      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('────────────────────', cx, cy + 62);

      ctx.font = `bold 16px ${FONT}`;
      ctx.fillStyle = COLOR_ACCENT;
      ctx.fillText(`ごうけい +${d.total}`, cx, cy + 82);

      drawSprite(ctx, 'cracked', cx - 72, cy + 100);
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(`+${d.crackedEggsEarned} もらったよ！`, cx + 8, cy + 106);
    }

    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = COLOR_TEXT;
    ctx.fillText('「つぎへ」を おしてね', cx, cy + 136);

    ctx.textAlign = 'left';
  }

  private drawGameClear(): void {
    const r = this.renderer;
    const ctx = r.context;
    const cx = r.width / 2;
    const cy = r.height / 2;

    ctx.fillStyle = COLOR_PANEL_VEIL;
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 72px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    ctx.textAlign = 'center';
    ctx.fillText('クリア！', cx, cy - 65);

    ctx.font = `22px ${FONT}`;
    ctx.fillStyle = COLOR_TEXT;
    ctx.fillText('たまごを まもりきったよ！', cx, cy - 20);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('── とくてん ──', cx, cy + 15);

      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(`まもった たまご ${d.eggs}こ +${d.eggScore}`, cx, cy + 40);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 62);

      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('──────────────────────', cx, cy + 78);
    }

    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    ctx.fillText(`ぜんぶで ${this.scoreManager.total} てん`, cx, cy + 122);

    ctx.textAlign = 'left';
  }

  private drawSpawnPreview(): void {
    if (!this.waveManager.isInterWave) return;
    if (
      this.eggPlacingPhase ||
      this.waveClearPhase ||
      this.gameOver ||
      this.waveManager.isGameClear
    )
      return;
    for (let i = 0; i < this.mapGrid.spawnCells.length; i++) {
      this.drawSpawnPill(i);
    }
  }

  private drawSpawnPill(spawnIdx: number): void {
    const cell = this.mapGrid.spawnCells[spawnIdx];
    const enemies = this.waveManager.nextWaveEnemiesBySpawn(spawnIdx);
    if (enemies.length === 0) return;

    const ctx = this.renderer.context;
    const { x } = this.mapGrid.tileCenter(cell.col, cell.row);
    const pillX = x - SPAWN_PILL_W / 2;
    const pillH = enemies.length * SPAWN_PILL_ROW_H + SPAWN_PILL_PAD * 2;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(pillX, SPAWN_PILL_Y, SPAWN_PILL_W, pillH, 8);
    ctx.fillStyle = COLOR_PANEL_VEIL;
    ctx.fill();
    ctx.strokeStyle = COLOR_ACCENT;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    enemies.forEach(({ kind, count }, i) => {
      const rowY = SPAWN_PILL_Y + SPAWN_PILL_PAD + (i + 0.5) * SPAWN_PILL_ROW_H;
      drawSprite(ctx, SHARK_ICONS[kind], pillX + 16, rowY);
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(`×${count}`, pillX + 38, rowY);
    });
    ctx.restore();
  }

  /** 案内と知らせ。重なったら知らせを出す */
  private drawMessage(): void {
    if (this.gameOver) return;
    const step = this.tutorial.current;
    if (step) this.drawPointer(step);
    const text = this.notice ?? step?.text;
    if (text) this.drawBanner(text);
  }

  /** 案内で触ってほしい所。▶ はボタンの側を光らせる */
  private drawPointer(step: TutorialStep): void {
    if (step.type === 'approach' || step.type === 'place') {
      this.drawFingerAt(this.mapGrid.spotCenter(step.spot.col, step.spot.row));
    } else if (step.type === 'dash') {
      let lowest: Enemy | null = null;
      for (const enemy of this.enemies) {
        if (!enemy.isActive || enemy.isDying) continue;
        if (!lowest || enemy.pos.y > lowest.pos.y) lowest = enemy;
      }
      if (lowest) this.drawFingerAt(lowest.pos);
    }
  }

  /** 広がる黄色い輪と、下から指す白い指 */
  private drawFingerAt({ x, y }: Vector2D): void {
    const ctx = this.renderer.context;
    const time = Date.now() / 1000;
    const wave = time % 1; // 約 1 秒周期
    const bob = Math.sin(time * Math.PI * 2) * 4;

    ctx.save();
    ctx.globalAlpha = 1 - wave;
    this.drawRing(x, y, 18 + wave * 22, '#ffe066', 4);
    ctx.restore();
    drawSprite(ctx, 'finger', x, y + 14 + bob);
  }

  /** 明るい砂の上でも見えるように、濃い縁を付けた輪 */
  private drawRing(
    x: number,
    y: number,
    radius: number,
    color: string,
    width: number,
  ): void {
    const ctx = this.renderer.context;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = COLOR_PANEL;
    ctx.lineWidth = width + 4;
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  private drawBanner(text: string): void {
    const ctx = this.renderer.context;
    const { width, height } = this.renderer;
    const bannerY = height - 94;
    ctx.save();
    ctx.fillStyle = COLOR_PANEL_VEIL;
    ctx.fillRect(0, bannerY, width, 44);
    ctx.fillStyle = COLOR_ACCENT;
    ctx.font = `bold 18px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, width / 2, bannerY + 22);
    ctx.restore();
  }

  private drawEggPlacingOverlay(): void {
    const ctx = this.renderer.context;
    const pulse = 0.55 + 0.45 * Math.sin(Date.now() / 280);
    const goalCols = this.mapGrid.goalCols;

    for (let gi = 0; gi < goalCols.length; gi++) {
      if (this.activeGoalIndices.has(gi)) continue;
      const { x, y } = this.mapGrid.spotCenter(
        goalCols[gi],
        this.mapGrid.goalRow,
      );

      ctx.save();
      ctx.globalAlpha = 0.35;
      drawSprite(ctx, 'nest', x, y);
      drawSprite(ctx, 'egg', x, y);
      ctx.globalAlpha = pulse;
      this.drawRing(x, y, 26, COLOR_ACCENT, 3);
      ctx.restore();

      ctx.save();
      ctx.font = `bold 12px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = COLOR_PANEL;
      ctx.strokeText('ここ', x, y);
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('ここ', x, y);
      ctx.restore();
    }

    this.drawBanner('つぎの たまごは どこに おく？');
  }

  private drawGameOver(): void {
    const r = this.renderer;
    const ctx = r.context;
    const cx = r.width / 2;
    const cy = r.height / 2;

    ctx.fillStyle = COLOR_PANEL_VEIL;
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 64px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    ctx.textAlign = 'center';
    ctx.fillText('ざんねん…', cx, cy - 65);

    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = COLOR_TEXT;
    ctx.fillText('たまごが なくなっちゃった', cx, cy - 20);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('── とくてん ──', cx, cy + 15);

      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText(`まもった たまご ${d.eggs}こ +${d.eggScore}`, cx, cy + 40);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 62);

      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = COLOR_TEXT;
      ctx.fillText('──────────────────────', cx, cy + 78);
    }

    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = COLOR_ACCENT;
    ctx.fillText(`ぜんぶで ${this.scoreManager.total} てん`, cx, cy + 122);

    ctx.textAlign = 'left';
  }
}
