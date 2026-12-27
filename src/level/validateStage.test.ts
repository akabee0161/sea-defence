import { describe, expect, it } from 'vitest';
import type { MapDef } from '../defs/mapDefs.ts';
import { getStage, STAGES, type StageDef } from '../defs/stageDefs.ts';
import { validateStage } from './validateStage.ts';

const base = getStage(6);
const withMap = (map: Partial<MapDef>): StageDef => ({
  ...base,
  map: { ...base.map, ...map },
});

describe('validateStage', () => {
  it.each(
    STAGES.map((s) => [s.id, s] as const),
  )('ステージ %i のデータは正しい', (_id, s) => {
    expect(validateStage(s)).toEqual([]);
  });
  it('道の終わりが卵の場所と違うと知らせる', () => {
    expect(validateStage(withMap({ goalCols: [1, 7, 3, 5, 2] }))).toContain(
      '道 0 の終わりが卵の場所と合いません',
    );
  });
  it('空の道があっても、途中で止まらずに知らせる', () => {
    expect(
      validateStage(withMap({ paths: [[], ...base.map.paths] })),
    ).toContain('道 0 の終わりが卵の場所と合いません');
  });
  it('道の仲間が道の外にあると知らせる', () => {
    expect(
      validateStage(
        withMap({ placementSpots: [{ col: 2, row: 2, kind: 'coral' }] }),
      ),
    ).toContain('coral (2,2) は道の上に置いてください');
  });
  it('岸の仲間が道の上にあると知らせる', () => {
    expect(
      validateStage(
        withMap({ placementSpots: [{ col: 0, row: 2, kind: 'octopus' }] }),
      ),
    ).toContain('octopus (0,2) は道の外に置いてください');
  });
  it('同じ場所が 2 つあると知らせる', () => {
    const s = { col: 2, row: 2, kind: 'octopus' } as const;
    expect(validateStage(withMap({ placementSpots: [s, s] }))).toContain(
      '置き場所 (2,2) が重なっています',
    );
  });
  it('無い出口からサメが出ると知らせる', () => {
    const waves: StageDef['waves'] = [
      { timeBonusTargetSec: 1, spawns: [{ enemyId: 'small', spawnIdx: 9 }] },
    ];
    expect(validateStage({ ...base, waves })).toContain(
      'ウェーブ 1 の出口 9 がありません',
    );
  });
  it('2 本の道が同じ卵の場所に着いてもよい', () => {
    const paths: MapDef['paths'] = [
      [
        [0, 0],
        [0, 12],
      ],
      [
        [7, 0],
        [7, 6],
        [0, 6],
        [0, 12],
      ],
    ];
    expect(
      validateStage(
        withMap({ paths, goalCols: [0], placementSpots: [] }),
      ).filter((p) => !p.startsWith('ウェーブ')),
    ).toEqual([]);
  });
  it('卵の場所に同じ列が 2 つあると知らせる', () => {
    expect(validateStage(withMap({ goalCols: [0, 7, 3, 5, 2, 2] }))).toContain(
      '卵の場所 2 列が重なっています',
    );
  });
  it('どの道も着かない卵の場所を知らせる', () => {
    expect(validateStage(withMap({ goalCols: [0, 7, 3, 5, 2, 6] }))).toContain(
      '卵の場所 6 列に着く道がありません',
    );
  });
  it('ステージは 1〜6 がそろっている', () => {
    expect(STAGES.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6]);
  });
  it('斜めの道を知らせる', () => {
    const paths: MapDef['paths'] = [
      [
        [0, 0],
        [1, 12],
        [0, 12],
      ],
    ];
    expect(
      validateStage(withMap({ paths, goalCols: [0], placementSpots: [] })),
    ).toContain('道 0 が斜めになっています');
  });
  it('格子の外の場所を知らせる', () => {
    expect(
      validateStage(
        withMap({ placementSpots: [{ col: 8, row: 2, kind: 'octopus' }] }),
      ),
    ).toEqual(['(8,2) が画面の外です']);
  });
  it('整数でない座標を知らせる', () => {
    expect(
      validateStage(
        withMap({ placementSpots: [{ col: 2, row: 2.5, kind: 'octopus' }] }),
      ),
    ).toEqual(['(2,2.5) が画面の外です']);
  });
  it('ウェーブが無いと知らせる', () => {
    expect(validateStage({ ...base, waves: [] })).toEqual([
      'ウェーブがありません',
    ]);
  });
  it('サメが行けない卵の場所を知らせる', () => {
    const paths: MapDef['paths'] = [
      [
        [0, 0],
        [0, 12],
      ],
      [
        [7, 0],
        [7, 12],
      ],
    ];
    expect(
      validateStage(withMap({ paths, goalCols: [0, 7], placementSpots: [] })),
    ).toEqual(
      expect.arrayContaining([
        '出口 0 から卵の場所 7 列へ行けません',
        '出口 1 から卵の場所 0 列へ行けません',
      ]),
    );
  });
  it('無い最初の卵の場所を知らせる', () => {
    expect(validateStage(withMap({ initialGoalIdx: 9 }))).toContain(
      '最初の卵の場所 9 がありません',
    );
  });
  it('置き場所の無い所を指す案内を知らせる', () => {
    const tutorial: StageDef['tutorial'] = [
      { type: 'place', spot: { col: 0, row: 0 }, text: 'a' },
    ];
    expect(validateStage({ ...base, tutorial })).toContain(
      '案内の場所 (0,0) に置き場所がありません',
    );
  });
  it('無いステージは分かる言葉で失敗する', () => {
    expect(() => getStage(99)).toThrow('ステージ 99 がありません');
  });
});
