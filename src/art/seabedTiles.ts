/** マスごとに、海底・道・飾りのどの絵を使うかを決める。 */
import { GRID, type MapDef } from '../defs/mapDefs.ts';
import { pathCells } from '../level/pathCells.ts';
import type { SeabedName } from './spriteNames.ts';

export interface TilePlacement {
  name: SeabedName;
  col: number;
  row: number;
}

/** 砂の色。道の絵（palette の seabed_path_*・seabed_edge）と同じ */
export const SAND = {
  base: '#f3d9a0',
  shade: '#e6c484',
  edge: '#b98a4e',
} as const;

const SIDES = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] } as const;
type Side = keyof typeof SIDES;
const SIDE_NAMES = ['n', 'e', 's', 'w'] as const;
const CORNERS = [
  ['n', 'e'],
  ['s', 'e'],
  ['s', 'w'],
  ['n', 'w'],
] as const;
const DECORATIONS = ['weed_a', 'weed_b', 'stone_a', 'stone_b'] as const;
const DECORATION_RATE = 0.3;

/** マスの番号だけで決まる 0 以上 1 未満の数。salt を変えると別の並びになる */
export function cellRandom(col: number, row: number, salt: number): number {
  let h =
    Math.imul(col + 1, 374761393) ^
    Math.imul(row + 1, 668265263) ^
    Math.imul(salt + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

export function seaTile(col: number, row: number): SeabedName {
  const r = cellRandom(col, row, 0);
  if (r < 0.5) return 'sea_a';
  return r < 0.75 ? 'sea_b' : 'sea_c';
}

/** 道のマスの絵。出口は画面の外（上）へもつながる */
function sandTiles(
  isPath: (col: number, row: number) => boolean,
  isExit: boolean,
  col: number,
  row: number,
): SeabedName[] {
  const joined = (side: Side): boolean => {
    const [dc, dr] = SIDES[side];
    return isPath(col + dc, row + dr) || (side === 'n' && isExit);
  };
  const sides = SIDE_NAMES.filter(joined).join('');
  const corners = CORNERS.filter(([vertical, across]) => {
    const beside = row + SIDES[vertical][1];
    return (
      joined(vertical) &&
      joined(across) &&
      beside >= 0 &&
      !isPath(col + SIDES[across][0], beside)
    );
  }).map(([vertical, across]) => `corner_${vertical}${across}` as const);
  // つながり方の 15 通りは全部描いてある（道のマスが 1 つだけ離れることは無い）
  return [`sand_${sides}` as SeabedName, ...corners];
}

/** 1 ステージ分のタイル。奥から手前の順 */
export function seabedTiles(map: MapDef): TilePlacement[] {
  const path = pathCells(map);
  const isPath = (col: number, row: number) => path[row]?.[col] ?? false;
  const isExit = (col: number, row: number) =>
    row === 0 &&
    map.paths.some(([start]) => start?.[0] === col && start[1] === row);
  const isKeptClear = (col: number, row: number) =>
    (row === map.goalRow && map.goalCols.includes(col)) ||
    map.placementSpots.some(
      (s) => Math.abs(s.col - col) + Math.abs(s.row - row) <= 1,
    );

  const tiles: TilePlacement[] = [];
  for (let row = 0; row < GRID.rows; row++) {
    for (let col = 0; col < GRID.cols; col++) {
      const put = (name: SeabedName) => tiles.push({ name, col, row });
      if (isPath(col, row)) {
        sandTiles(isPath, isExit(col, row), col, row).forEach(put);
        continue;
      }
      put(seaTile(col, row));
      if (isKeptClear(col, row)) continue;
      if (cellRandom(col, row, 1) >= DECORATION_RATE) continue;
      const pick = cellRandom(col, row, 2) * DECORATIONS.length;
      put(DECORATIONS[Math.floor(pick)]);
    }
  }
  return tiles;
}
