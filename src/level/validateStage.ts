import { GRID, type SpotKind } from '../defs/mapDefs.ts';
import type { StageDef } from '../defs/stageDefs.ts';
import { findPath } from '../utils/Pathfinding.ts';
import { MapGrid } from './MapGrid.ts';

const ON_PATH: ReadonlySet<SpotKind> = new Set([
  'coral',
  'crab',
  'hermit_crab',
]);

const isInGrid = (col: number, row: number): boolean =>
  Number.isInteger(col) &&
  Number.isInteger(row) &&
  col >= 0 &&
  col < GRID.cols &&
  row >= 0 &&
  row < GRID.rows;

/** ステージのデータの問題を一覧で返す。空なら正しい。 */
export function validateStage(stage: StageDef): string[] {
  const { paths, goalCols, goalRow, initialGoalIdx, placementSpots } =
    stage.map;

  const cells: (readonly [number, number])[] = [
    ...paths.flat(),
    ...goalCols.map((col) => [col, goalRow] as const),
    ...placementSpots.map((s) => [s.col, s.row] as const),
  ];
  const outside = cells
    .filter(([col, row]) => !isInGrid(col, row))
    .map(([col, row]) => `(${col},${row}) が画面の外です`);
  if (outside.length > 0) return outside;

  const problems: string[] = [];
  goalCols.forEach((col, i) => {
    if (goalCols.indexOf(col) !== i) {
      problems.push(`卵の場所 ${col} 列が重なっています`);
    } else if (!paths.some((path) => path[path.length - 1]?.[0] === col)) {
      problems.push(`卵の場所 ${col} 列に着く道がありません`);
    }
  });
  if (goalCols[initialGoalIdx] === undefined) {
    problems.push(`最初の卵の場所 ${initialGoalIdx} がありません`);
  }
  paths.forEach((path, i) => {
    const slanted = path.some(
      ([col, row], n) =>
        n > 0 && col !== path[n - 1][0] && row !== path[n - 1][1],
    );
    if (slanted) problems.push(`道 ${i} が斜めになっています`);
    const end = path[path.length - 1];
    if (!end || !goalCols.includes(end[0]) || end[1] !== goalRow) {
      problems.push(`道 ${i} の終わりが卵の場所と合いません`);
    }
  });

  const grid = new MapGrid(stage.map);
  // 卵が無くなった場所のサメは別の場所へ向かうので、どの出口からも全部へ行けること
  paths.forEach(([start], i) => {
    if (!start) return;
    for (const goalCol of goalCols) {
      const route = findPath(
        { col: start[0], row: start[1] },
        { col: goalCol, row: goalRow },
        (col, row) => grid.isPathTile(col, row),
      );
      if (!route) {
        problems.push(`出口 ${i} から卵の場所 ${goalCol} 列へ行けません`);
      }
    }
  });

  const seen = new Set<string>();
  for (const { col, row, kind } of placementSpots) {
    const key = `${col},${row}`;
    if (seen.has(key)) problems.push(`置き場所 (${key}) が重なっています`);
    seen.add(key);
    if (grid.isPathTile(col, row) !== ON_PATH.has(kind)) {
      const where = ON_PATH.has(kind) ? '道の上' : '道の外';
      problems.push(`${kind} (${key}) は${where}に置いてください`);
    }
  }

  for (const step of stage.tutorial) {
    if (!('spot' in step)) continue;
    const { col, row } = step.spot;
    if (!seen.has(`${col},${row}`)) {
      problems.push(`案内の場所 (${col},${row}) に置き場所がありません`);
    }
  }

  if (stage.waves.length === 0) problems.push('ウェーブがありません');
  stage.waves.forEach((wave, i) => {
    for (const { spawnIdx } of wave.spawns) {
      if (!paths[spawnIdx]) {
        problems.push(`ウェーブ ${i + 1} の出口 ${spawnIdx} がありません`);
      }
    }
  });
  return problems;
}
