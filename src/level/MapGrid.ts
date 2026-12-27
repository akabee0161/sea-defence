import { seabedTiles, type TilePlacement } from '../art/seabedTiles.ts';
import { drawSprite, drawTile } from '../art/sprites.ts';
import type { Renderer } from '../core/Renderer.ts';
import { GRID, type MapDef, type PlacementSpot } from '../defs/mapDefs.ts';
import { Vector2D } from '../utils/Vector2D.ts';
import { pathCells } from './pathCells.ts';

// ── 型・定数の再エクスポート（他ファイルの既存 import を維持するため）──────────
export type { PlacementSpot, SpotKind } from '../defs/mapDefs.ts';

export const TILE_SIZE = GRID.tileSize;
export const GRID_OFFSET_Y = GRID.offsetY;

// ── タイル種別 ────────────────────────────────────────────────────────────────

export enum TileType {
  BUILDABLE = 0,
  PATH = 1,
  OBSTACLE = 2,
}

/** 巣の中の卵の位置（中心から、px）。先頭から数だけ出す */
const EGG_OFFSETS = [
  [0, 10],
  [-12, 2],
  [12, 2],
] as const;

const COLS = GRID.cols;
const ROWS = GRID.rows;

function tileCenter(col: number, row: number): Vector2D {
  return new Vector2D(
    col * TILE_SIZE + TILE_SIZE / 2,
    row * TILE_SIZE + TILE_SIZE / 2 + GRID_OFFSET_Y,
  );
}

export class MapGrid {
  private tiles: TileType[][];

  /** Waypoints for each of the paths (index = pathIdx = goalIdx). */
  readonly paths: readonly Vector2D[][];

  readonly cols = COLS;
  readonly rows = ROWS;

  readonly goalCols: readonly number[];
  readonly goalRow: number;
  readonly initialGoalIdx: number;

  private readonly map: MapDef;
  private readonly seabed: readonly TilePlacement[];

  constructor(map: MapDef) {
    this.map = map;
    this.goalCols = map.goalCols;
    this.goalRow = map.goalRow;
    this.initialGoalIdx = map.initialGoalIdx;
    this.paths = map.paths.map((wp) => wp.map(([c, r]) => tileCenter(c, r)));
    this.tiles = this.buildInitialTiles();
    this.seabed = seabedTiles(map);
  }

  private buildInitialTiles(): TileType[][] {
    return pathCells(this.map).map((row) =>
      row.map((isPath) => (isPath ? TileType.PATH : TileType.BUILDABLE)),
    );
  }

  reset(): void {
    this.tiles = this.buildInitialTiles();
  }

  getTile(col: number, row: number): TileType {
    if (col < 0 || col >= COLS || row < 0 || row >= ROWS)
      return TileType.OBSTACLE;
    return this.tiles[row][col];
  }

  get allSpots(): readonly PlacementSpot[] {
    return this.map.placementSpots;
  }

  getSpot(col: number, row: number): PlacementSpot | undefined {
    return this.map.placementSpots.find((s) => s.col === col && s.row === row);
  }

  /** Spawn cell (col, row) for each path, indexed by spawnIdx (= pathIdx). */
  get spawnCells(): ReadonlyArray<{
    readonly col: number;
    readonly row: number;
  }> {
    return this.map.paths.map((wp) => ({ col: wp[0][0], row: wp[0][1] }));
  }

  /** True when the tile at (col, row) is a PATH tile (blue, walkable by enemies). */
  isPathTile(col: number, row: number): boolean {
    return this.getTile(col, row) === TileType.PATH;
  }

  /** Pixel-centre of the tile at (col, row), including GRID_OFFSET_Y. */
  tileCenter(col: number, row: number): Vector2D {
    return tileCenter(col, row);
  }

  spotCenter(col: number, row: number): Vector2D {
    return tileCenter(col, row);
  }

  pixelToGrid(pos: Vector2D): { col: number; row: number } {
    return {
      col: Math.floor(pos.x / TILE_SIZE),
      row: Math.floor((pos.y - GRID_OFFSET_Y) / TILE_SIZE),
    };
  }

  draw(renderer: Renderer): void {
    for (const { name, col, row } of this.seabed) {
      drawTile(
        renderer.context,
        name,
        col * TILE_SIZE,
        row * TILE_SIZE + GRID_OFFSET_Y,
      );
    }
  }

  drawGoalMarkers(
    renderer: Renderer,
    activeGoalIndices: Set<number>,
    goalEggs: number[],
  ): void {
    const ctx = renderer.context;
    for (const gi of activeGoalIndices) {
      const { x, y } = tileCenter(this.goalCols[gi], this.goalRow);
      drawSprite(ctx, 'nest', x, y);
      // 手前の卵（先頭）を最後に描く
      const eggs = EGG_OFFSETS.slice(0, Math.max(0, goalEggs[gi] ?? 0));
      for (const [dx, dy] of eggs.reverse()) {
        drawSprite(ctx, 'egg', x + dx, y + dy);
      }
    }
  }
}
