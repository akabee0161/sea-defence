import { GRID, type MapDef } from '../defs/mapDefs.ts';

/** どのマスが道か（`[row][col]`）。折れ線の間を縦横に埋める */
export function pathCells(map: MapDef): boolean[][] {
  const cells = Array.from({ length: GRID.rows }, () =>
    new Array<boolean>(GRID.cols).fill(false),
  );
  for (const waypoints of map.paths) {
    for (let i = 0; i < waypoints.length - 1; i++) {
      const [c0, r0] = waypoints[i];
      const [c1, r1] = waypoints[i + 1];
      for (let r = Math.min(r0, r1); r <= Math.max(r0, r1); r++) {
        for (let c = Math.min(c0, c1); c <= Math.max(c0, c1); c++) {
          cells[r][c] = true;
        }
      }
    }
  }
  return cells;
}
