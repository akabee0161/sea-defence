import { describe, expect, it } from 'vitest';
import { SEABED_NAMES, TOY_NAMES } from './spriteNames.ts';

const namesOf = (paths: string[]): string[] =>
  paths.map((path) => path.replace(/^.*\/|\.\w+$/g, '')).sort();
const filesOf = (files: Record<string, unknown>): string[] =>
  namesOf(Object.keys(files));

// 書き出しの対応表（書き出し元 → 書き出し先）
const tables = import.meta.glob<Record<string, string>>(
  '../../*-sprites.json',
  { eager: true, import: 'default' },
);

describe.each([
  {
    type: 'toy',
    names: TOY_NAMES,
    grids: import.meta.glob('../../pixel-asset-forge/assets/toy/**/*.txt'),
    pngs: import.meta.glob('../../assets/toy/*.png'),
  },
  {
    type: 'seabed',
    names: SEABED_NAMES,
    grids: import.meta.glob('../../pixel-asset-forge/assets/seabed/**/*.txt'),
    pngs: import.meta.glob('../../assets/seabed/*.png'),
  },
])('$type の絵の名前', ({ type, names, grids, pngs }) => {
  const expected = [...names].sort();

  it('PNG と過不足なく一致する', () => {
    expect(filesOf(pngs)).toEqual(expected);
  });

  it('格子（.txt）と過不足なく一致する', () => {
    expect(filesOf(grids)).toEqual(expected);
  });

  it('書き出しの対応表と過不足なく一致する', () => {
    const table = tables[`../../${type}-sprites.json`];
    expect(namesOf(Object.keys(table))).toEqual(expected);
    expect(namesOf(Object.values(table))).toEqual(expected);
  });
});
