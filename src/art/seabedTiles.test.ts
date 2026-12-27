import { describe, expect, it } from 'vitest';
import { GRID } from '../defs/mapDefs.ts';
import { STAGES } from '../defs/stageDefs.ts';
import { MapGrid } from '../level/MapGrid.ts';
import { seabedTiles, type TilePlacement } from './seabedTiles.ts';

const isBase = (t: TilePlacement) => /^(sea|sand)_/.test(t.name);
const isDecoration = (t: TilePlacement) => /^(weed|stone)_/.test(t.name);
const key = (col: number, row: number) => `${col},${row}`;

describe.each(STAGES)('ステージ $id の海底', ({ map }) => {
  const tiles = seabedTiles(map);
  const grid = new MapGrid(map);

  it('全マスに sea か sand が 1 枚ずつある', () => {
    const cells = tiles.filter(isBase).map((t) => key(t.col, t.row));
    expect(cells).toHaveLength(GRID.cols * GRID.rows);
    expect(new Set(cells).size).toBe(GRID.cols * GRID.rows);
  });

  it('道のマスだけが sand になる', () => {
    for (const t of tiles.filter(isBase)) {
      expect(t.name.startsWith('sand_')).toBe(grid.isPathTile(t.col, t.row));
    }
  });

  it('飾りは、道・置き場所とその隣・卵の場所に無い', () => {
    const decorations = tiles.filter(isDecoration);
    expect(decorations.length).toBeGreaterThan(0);
    for (const { col, row } of decorations) {
      expect(grid.isPathTile(col, row)).toBe(false);
      expect(map.goalCols.includes(col) && row === map.goalRow).toBe(false);
      for (const spot of map.placementSpots) {
        const distance = Math.abs(spot.col - col) + Math.abs(spot.row - row);
        expect(distance).toBeGreaterThan(1);
      }
    }
  });

  it('毎回同じ並びになる', () => {
    expect(seabedTiles(map)).toEqual(tiles);
  });
});

describe('道のつながり', () => {
  const at = (col: number, row: number) =>
    seabedTiles(STAGES[0].map)
      .filter((t) => t.col === col && t.row === row)
      .map((t) => t.name);

  it('出口は画面の上へもつながる', () => {
    expect(at(1, 0)).toEqual(['sand_ns']);
  });

  it('曲がり角は、内側の角を重ねる', () => {
    expect(at(1, 4)).toEqual(['sand_ne', 'corner_ne']);
  });
});
