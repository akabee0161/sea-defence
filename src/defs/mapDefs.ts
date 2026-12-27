export type SpotKind = 'octopus' | 'crab' | 'hermit_crab' | 'eel' | 'coral';

export interface PlacementSpot {
  col: number;
  row: number;
  kind: SpotKind;
}

/** どのマップでも同じマスの並び。 */
export const GRID = { cols: 8, rows: 13, tileSize: 50, offsetY: 50 } as const;

export interface MapDef {
  /**
   * 各パスのウェイポイント列（[col, row] 座標）。paths[i] の始点が出口 i。
   * 終端はどれかの卵の場所（goalCols, goalRow）。道と卵の場所は 1 対 1 でなくてよい。
   */
  paths: readonly (readonly (readonly [number, number])[])[];
  goalCols: readonly number[];
  goalRow: number;
  initialGoalIdx: number;
  placementSpots: readonly PlacementSpot[];
}

/**
 * マップ定義。
 * パス・ゴール位置・建設スポットなどをここで一元管理する。
 * 新たなパスやスポットを追加するには、この定義を編集するだけでよい。
 */
export const REEF_MAP: MapDef = {
  // 5本の独立したジグザグ経路（上端 row=0 → 下端 row=12）
  // このマップは paths[i] の終端ゴール列 = goalCols[i]
  paths: [
    [
      [0, 0],
      [0, 4],
      [4, 4],
      [4, 8],
      [0, 8],
      [0, 12],
    ], // Path 0 → goal col 0
    [
      [7, 0],
      [7, 4],
      [3, 4],
      [3, 8],
      [7, 8],
      [7, 12],
    ], // Path 1 → goal col 7
    [
      [1, 0],
      [1, 4],
      [5, 4],
      [5, 8],
      [3, 8],
      [3, 12],
    ], // Path 2 → goal col 3
    [
      [5, 0],
      [5, 3],
      [1, 3],
      [1, 8],
      [5, 8],
      [5, 12],
    ], // Path 3 → goal col 5
    [
      [3, 0],
      [3, 4],
      [6, 4],
      [6, 8],
      [2, 8],
      [2, 12],
    ], // Path 4 → goal col 2
  ],

  goalCols: [0, 7, 3, 5, 2],
  goalRow: 12,
  initialGoalIdx: 0,

  placementSpots: [
    // ── BUILDABLE スポット ─────────────────────────────────────────────────────
    { col: 2, row: 2, kind: 'octopus' },
    { col: 4, row: 2, kind: 'eel' },
    { col: 6, row: 1, kind: 'octopus' },
    { col: 6, row: 3, kind: 'eel' },
    { col: 0, row: 6, kind: 'octopus' },
    { col: 2, row: 6, kind: 'eel' },
    { col: 7, row: 6, kind: 'octopus' },
    { col: 1, row: 10, kind: 'eel' },
    { col: 4, row: 10, kind: 'octopus' },
    { col: 6, row: 10, kind: 'eel' },
    { col: 4, row: 12, kind: 'octopus' },
    { col: 1, row: 11, kind: 'octopus' },
    // ── PATH スポット: Coral ──────────────────────────────────────────────────
    { col: 0, row: 2, kind: 'coral' },
    { col: 7, row: 2, kind: 'coral' },
    { col: 1, row: 5, kind: 'coral' },
    { col: 1, row: 7, kind: 'coral' },
    { col: 0, row: 9, kind: 'coral' },
    { col: 2, row: 11, kind: 'coral' },
    { col: 3, row: 9, kind: 'coral' },
    { col: 5, row: 10, kind: 'coral' },
    { col: 7, row: 8, kind: 'coral' },
    // ── PATH スポット: HermitCrab ─────────────────────────────────────────────
    { col: 1, row: 3, kind: 'hermit_crab' },
    { col: 3, row: 5, kind: 'hermit_crab' },
    { col: 5, row: 7, kind: 'hermit_crab' },
    // ── PATH スポット: Crab ────────────────────────────────────────────────────
    { col: 2, row: 4, kind: 'crab' },
    { col: 5, row: 4, kind: 'crab' },
    { col: 1, row: 8, kind: 'crab' },
    { col: 6, row: 8, kind: 'crab' },
  ],
};

// ── ステージ 1〜5 ──。置き場所はおすすめの順で、先頭が案内で使う場所。

export const STAGE1_MAP: MapDef = {
  paths: [
    [
      [1, 0],
      [1, 4],
      [6, 4],
      [6, 8],
      [2, 8],
      [2, 12],
    ],
  ],
  goalCols: [2],
  goalRow: 12,
  initialGoalIdx: 0,
  placementSpots: [
    { col: 3, row: 6, kind: 'octopus' },
    { col: 4, row: 10, kind: 'octopus' },
    { col: 3, row: 2, kind: 'octopus' },
  ],
};

export const STAGE2_MAP: MapDef = {
  paths: [
    [
      [6, 0],
      [6, 3],
      [1, 3],
      [1, 7],
      [5, 7],
      [5, 12],
    ],
  ],
  goalCols: [5],
  goalRow: 12,
  initialGoalIdx: 0,
  placementSpots: [
    { col: 3, row: 3, kind: 'coral' },
    { col: 3, row: 5, kind: 'octopus' },
    { col: 3, row: 9, kind: 'octopus' },
    { col: 5, row: 9, kind: 'coral' },
    { col: 3, row: 1, kind: 'octopus' },
  ],
};

export const STAGE3_MAP: MapDef = {
  paths: [
    [
      [0, 0],
      [0, 4],
      [3, 4],
      [3, 8],
      [6, 8],
      [6, 12],
    ],
    [
      [7, 0],
      [7, 4],
      [3, 4],
      [3, 8],
      [6, 8],
      [6, 12],
    ],
  ],
  goalCols: [6],
  goalRow: 12,
  initialGoalIdx: 0,
  placementSpots: [
    { col: 5, row: 4, kind: 'crab' },
    { col: 5, row: 6, kind: 'octopus' },
    { col: 3, row: 6, kind: 'coral' },
    { col: 5, row: 8, kind: 'crab' },
    { col: 4, row: 10, kind: 'octopus' },
    { col: 1, row: 6, kind: 'octopus' },
  ],
};

export const STAGE4_MAP: MapDef = {
  paths: [
    [
      [0, 0],
      [0, 3],
      [2, 3],
      [2, 9],
      [0, 9],
      [0, 12],
    ],
    [
      [7, 0],
      [7, 3],
      [5, 3],
      [5, 9],
      [7, 9],
      [7, 12],
    ],
    // 片方の卵が無くなったサメが、もう片方へ行くためのつなぎの道。サメは出てこない
    [
      [2, 6],
      [5, 6],
      [5, 9],
      [7, 9],
      [7, 12],
    ],
  ],
  goalCols: [0, 7],
  goalRow: 12,
  initialGoalIdx: 0,
  placementSpots: [
    { col: 2, row: 8, kind: 'hermit_crab' },
    { col: 3, row: 4, kind: 'octopus' },
    { col: 2, row: 4, kind: 'coral' },
    { col: 5, row: 8, kind: 'hermit_crab' },
    { col: 4, row: 8, kind: 'octopus' },
    { col: 5, row: 4, kind: 'coral' },
    { col: 3, row: 6, kind: 'crab' },
    { col: 1, row: 6, kind: 'octopus' },
  ],
};

export const STAGE5_MAP: MapDef = {
  paths: [
    [
      [1, 0],
      [1, 3],
      [6, 3],
      [6, 7],
      [1, 7],
      [1, 12],
    ],
    [
      [6, 0],
      [6, 3],
      [6, 7],
      [1, 7],
      [1, 12],
    ],
  ],
  goalCols: [1],
  goalRow: 12,
  initialGoalIdx: 0,
  placementSpots: [
    { col: 3, row: 5, kind: 'eel' },
    { col: 4, row: 5, kind: 'octopus' },
    { col: 3, row: 7, kind: 'coral' },
    { col: 6, row: 5, kind: 'hermit_crab' },
    { col: 3, row: 9, kind: 'octopus' },
    { col: 4, row: 9, kind: 'eel' },
    { col: 3, row: 3, kind: 'coral' },
    { col: 3, row: 1, kind: 'eel' },
    { col: 4, row: 1, kind: 'octopus' },
  ],
};
