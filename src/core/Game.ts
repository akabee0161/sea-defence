import { ENEMY_DEFS } from '../defs/enemyDefs.ts';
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
import { getSilhouette } from './allyImage.ts';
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

const FONT = '"Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif';

// 出口に出す、次に来るサメの枠
const SPAWN_PILL_W = 46;
const SPAWN_PILL_Y = 52;
const SPAWN_PILL_ROW_H = 18;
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
  private readonly hasNextStage: boolean;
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
    {
      hasNextStage = false,
      tutorial = true,
    }: { hasNextStage?: boolean; tutorial?: boolean } = {},
  ) {
    this.stage = stage;
    this.hasNextStage = hasNextStage;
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

  togglePause(): void {
    this.setPaused(!this._isPaused);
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
  get isPaused(): boolean {
    return this._isPaused;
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

    // 8. 死亡アニメーション完了した敵のバーストを生成してから除去
    for (const enemy of this.enemies) {
      if (!enemy.isActive) {
        this.spawnParticles(
          enemy.pos.x,
          enemy.pos.y,
          COLOR_KILL,
          PARTICLES_KILL,
        );
      }
    }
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

    if (this._isPaused && !this.gameOver && !this.waveManager.isGameClear) {
      this.drawPausedOverlay();
    }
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
      this.renderer.drawCircle(center, 5, 'rgba(255, 255, 255, 0.80)');
    }
  }

  private drawSpotSilhouette(spot: PlacementSpot): void {
    const ctx = this.renderer.context;
    const { x, y } = this.mapGrid.spotCenter(spot.col, spot.row);
    const image = getSilhouette(spot.kind);
    ctx.save();
    // かえりかけの卵があるときは、約 2 秒周期で光らせる
    ctx.globalAlpha =
      this.crackedEggs >= 1
        ? 0.6 + 0.15 * Math.sin((Date.now() / 1000) * Math.PI)
        : 0.25;
    ctx.drawImage(image, x - image.width / 2, y - image.height / 2);
    ctx.restore();
  }

  private drawSpotEntity(spot: PlacementSpot): void {
    switch (spot.kind) {
      case 'octopus':
        createTower(TowerKind.Octopus, spot.col, spot.row).draw(this.renderer);
        break;
      case 'crab':
        createTower(TowerKind.Crab, spot.col, spot.row).draw(this.renderer);
        break;
      case 'hermit_crab':
        createTower(TowerKind.HermitCrab, spot.col, spot.row).draw(
          this.renderer,
        );
        break;
      case 'eel':
        createTower(TowerKind.Eel, spot.col, spot.row).draw(this.renderer);
        break;
      case 'coral':
        new CoralWall(spot.col, spot.row).draw(this.renderer);
        break;
    }
  }

  private drawHatchingEggs(): void {
    const ctx = this.renderer.context;
    for (const { spot, progress } of this.hatchery.eggs) {
      const center = this.mapGrid.spotCenter(spot.col, spot.row);

      ctx.save();
      ctx.globalAlpha = 0.25 + progress * 0.3;
      this.drawBirthingEgg(ctx, center.x, center.y, progress);
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.25 + progress * 0.3;
      ctx.translate(0, (1 - progress) * TILE_SIZE * 0.4);
      this.drawSpotEntity(spot);
      ctx.restore();
    }
  }

  private drawBirthingEgg(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    progress: number,
  ): void {
    const eggR = 18;
    const pivotOffset = eggR * 0.65;
    const maxAngle = progress * Math.PI * 0.42;

    ctx.save();

    const glowAlpha = 0.3 + progress * 0.55;
    const glowR = eggR * (0.5 + progress * 0.9);
    const grd = ctx.createRadialGradient(cx, cy, 0, cx, cy, glowR);
    grd.addColorStop(0, `rgba(255, 255, 200, ${glowAlpha.toFixed(2)})`);
    grd.addColorStop(
      0.5,
      `rgba(255, 220, 80,  ${(glowAlpha * 0.5).toFixed(2)})`,
    );
    grd.addColorStop(1, 'rgba(255, 200, 50, 0)');
    ctx.beginPath();
    ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
    ctx.fillStyle = grd;
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.translate(0, pivotOffset);
    ctx.rotate(-maxAngle);
    ctx.translate(0, -pivotOffset);
    ctx.beginPath();
    ctx.arc(0, 0, eggR, Math.PI / 2, (3 * Math.PI) / 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 185, 55, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 110, 10, 0.70)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.translate(0, pivotOffset);
    ctx.rotate(maxAngle);
    ctx.translate(0, -pivotOffset);
    ctx.beginPath();
    ctx.arc(0, 0, eggR, -Math.PI / 2, Math.PI / 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 210, 90, 0.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(200, 110, 10, 0.70)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(eggR * 0.25, -eggR * 0.35, eggR * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.60)';
    ctx.fill();
    ctx.restore();

    ctx.restore();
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

    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(0, 0, r.width, 50);

    this.drawHudCrackedEggIcon(ctx, HUD_EGG_X, HUD_EGG_Y, 9);
    r.drawText(
      `×${this.shownCrackedEggs}`,
      new Vector2D(31, 30),
      '#c8e88a',
      `bold 15px ${FONT}`,
    );

    this.drawMiniShark(ctx, 67, CY, 'small', 6);
    r.drawText(
      `${this.waveManager.currentWave}/${this.waveManager.totalWaves}`,
      new Vector2D(80, 30),
      '#7ec8e3',
      `bold 15px ${FONT}`,
    );

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillStyle = '#f1c40f';
    // 右のボタン（?・⏸・↩・▶ か「つぎへ」）の分を空ける
    ctx.fillText(`とくてん ${this.scoreManager.total}`, r.width - 195, CY);
    ctx.restore();
  }

  /** 前半は普通の卵、後半はかえりかけの卵 */
  private drawEggFlight(): void {
    const ctx = this.renderer.context;
    for (const { from, progress } of this.eggFlight.flying) {
      const eased = progress * progress * (3 - 2 * progress);
      const x = from.x + (HUD_EGG_X - from.x) * eased;
      const y = from.y + (HUD_EGG_Y - from.y) * eased;
      if (progress < 0.5) this.drawHudEggIcon(ctx, x, y, 9);
      else this.drawHudCrackedEggIcon(ctx, x, y, 10);
    }
  }

  private drawMiniShark(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    kind: EnemyKind,
    sizeOverride?: number,
  ): void {
    const def = ENEMY_DEFS[kind];
    const r = sizeOverride ?? def?.radius ?? 6;
    const bodyColor = def?.bodyColor ?? '#5dade2';
    const finColor = def?.finColor ?? '#2471a3';

    ctx.save();
    ctx.translate(x, y);

    ctx.beginPath();
    ctx.moveTo(-r * 0.95, 0);
    ctx.lineTo(-r * 1.6, -r * 0.55);
    ctx.lineTo(-r * 1.3, 0);
    ctx.lineTo(-r * 1.6, r * 0.55);
    ctx.closePath();
    ctx.fillStyle = finColor;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.3, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = bodyColor;
    ctx.fill();
    ctx.strokeStyle = finColor;
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-r * 0.15, -r * 0.71);
    ctx.lineTo(r * 0.35, -r * 0.71);
    ctx.lineTo(r * 0.12, -r * 1.4);
    ctx.closePath();
    ctx.fillStyle = finColor;
    ctx.fill();

    ctx.restore();
  }

  private drawHudCrackedEggIcon(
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

  private drawHudEggIcon(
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

  private drawPausedOverlay(): void {
    const r = this.renderer;
    const cx = r.width / 2;
    const cy = r.height / 2;

    r.context.fillStyle = 'rgba(0,0,0,0.35)';
    r.context.fillRect(0, 0, r.width, r.height);

    r.context.font = `bold 52px ${FONT}`;
    r.context.fillStyle = 'rgba(255,255,255,0.85)';
    r.context.textAlign = 'center';
    r.context.fillText('ひとやすみ', cx, cy + 18);
    r.context.textAlign = 'left';
  }

  private drawWaveClearOverlay(): void {
    const r = this.renderer;
    const ctx = r.context;
    const cx = r.width / 2;
    const cy = r.height / 2;

    ctx.fillStyle = 'rgba(0, 50, 20, 0.84)';
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 52px ${FONT}`;
    ctx.fillStyle = '#2ecc71';
    ctx.textAlign = 'center';
    ctx.fillText('まもりきった！', cx, cy - 78);

    ctx.font = `18px ${FONT}`;
    ctx.fillStyle = '#5dade2';
    ctx.fillText(`${this.waveManager.currentWave} かいめ おわり`, cx, cy - 48);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;

      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText('── とくてん ──', cx, cy - 18);

      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = '#c8e88a';
      ctx.fillText(`まもった たまご +${d.eggScore}`, cx, cy + 6);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 26);

      ctx.font = `13px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText('────────────────────', cx, cy + 62);

      ctx.font = `bold 16px ${FONT}`;
      ctx.fillStyle = '#f1c40f';
      ctx.fillText(`ごうけい +${d.total}`, cx, cy + 82);

      this.drawHudCrackedEggIcon(ctx, cx - 66, cy + 106, 8);
      ctx.font = `15px ${FONT}`;
      ctx.fillStyle = '#c8e88a';
      ctx.fillText(`+${d.crackedEggsEarned} もらったよ！`, cx + 8, cy + 106);
    }

    ctx.font = `12px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillText('「つぎへ」を おしてね', cx, cy + 136);

    ctx.textAlign = 'left';
  }

  private drawGameClear(): void {
    const r = this.renderer;
    const ctx = r.context;
    const cx = r.width / 2;
    const cy = r.height / 2;

    ctx.fillStyle = 'rgba(0, 40, 80, 0.80)';
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 72px ${FONT}`;
    ctx.fillStyle = '#f1c40f';
    ctx.textAlign = 'center';
    ctx.fillText('クリア！', cx, cy - 65);

    ctx.font = `22px ${FONT}`;
    ctx.fillStyle = '#5dade2';
    ctx.fillText('たまごを まもりきったよ！', cx, cy - 20);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText('── とくてん ──', cx, cy + 15);

      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = '#c8e88a';
      ctx.fillText(`まもった たまご +${d.eggScore}`, cx, cy + 40);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 62);

      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText('──────────────────────', cx, cy + 78);
    }

    ctx.font = `bold 20px ${FONT}`;
    ctx.fillStyle = '#f1c40f';
    ctx.fillText(`ぜんぶで ${this.scoreManager.total} てん`, cx, cy + 122);

    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillText(
      this.hasNextStage ? '「つぎへ」で つぎの ステージ' : '↩ で もういちど',
      cx,
      cy + 152,
    );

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
    ctx.fillStyle = 'rgba(10, 20, 50, 0.82)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(231, 76, 60, 0.60)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `bold 11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    enemies.forEach(({ kind, count }, i) => {
      const rowY = SPAWN_PILL_Y + SPAWN_PILL_PAD + (i + 0.5) * SPAWN_PILL_ROW_H;
      this.drawMiniShark(ctx, pillX + 12, rowY, kind, 5);
      ctx.fillStyle = '#eeeeee';
      ctx.fillText(`×${count}`, pillX + 32, rowY);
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
    ctx.beginPath();
    ctx.arc(x, y, 18 + wave * 22, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(255, 224, 102, ${(1 - wave).toFixed(2)})`;
    ctx.lineWidth = 4;
    ctx.stroke();

    // 指先が (0,0)。人さし指と握った手を 1 つの輪郭で描く
    ctx.translate(x, y + 14 + bob);
    ctx.beginPath();
    ctx.roundRect(-6, 0, 12, 30, 6);
    ctx.roundRect(-13, 20, 28, 24, 9);
    ctx.strokeStyle = '#0d2842';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.restore();
  }

  private drawBanner(text: string): void {
    const ctx = this.renderer.context;
    const { width, height } = this.renderer;
    const bannerY = height - 94;
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.60)';
    ctx.fillRect(0, bannerY, width, 44);
    ctx.fillStyle = '#ffbb33';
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
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 185, 55, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.globalAlpha = 0.35;
      this.drawHudEggIcon(ctx, x, y, 9);
      ctx.restore();

      ctx.save();
      ctx.fillStyle = `rgba(255, 220, 100, ${pulse.toFixed(2)})`;
      ctx.font = `bold 10px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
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

    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillRect(0, 0, r.width, r.height);

    ctx.font = `bold 64px ${FONT}`;
    ctx.fillStyle = '#e74c3c';
    ctx.textAlign = 'center';
    ctx.fillText('ざんねん…', cx, cy - 65);

    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillText('たまごが なくなっちゃった', cx, cy - 20);

    if (this.lastWaveScoreDetails !== null) {
      const d = this.lastWaveScoreDetails;
      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillText('── とくてん ──', cx, cy + 15);

      ctx.font = `16px ${FONT}`;
      ctx.fillStyle = '#c8e88a';
      ctx.fillText(`まもった たまご +${d.eggScore}`, cx, cy + 40);
      ctx.fillText(`はやさ +${d.timeBonus}`, cx, cy + 62);

      ctx.font = `14px ${FONT}`;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.fillText('──────────────────────', cx, cy + 78);
    }

    ctx.font = `bold 18px ${FONT}`;
    ctx.fillStyle = '#f1c40f';
    ctx.fillText(`ぜんぶで ${this.scoreManager.total} てん`, cx, cy + 122);

    ctx.font = `14px ${FONT}`;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillText('↩ で もういちど', cx, cy + 152);

    ctx.textAlign = 'left';
  }
}
