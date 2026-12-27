import { describe, expect, it } from 'vitest';
import { SEABED_NAMES, TOY_NAMES } from './spriteNames.ts';

const toy = import.meta.glob('../../assets/toy/*.png');
const seabed = import.meta.glob('../../assets/seabed/*.png');
const namesOf = (files: Record<string, unknown>): string[] =>
  Object.keys(files)
    .map((path) => path.replace(/^.*\/|\.png$/g, ''))
    .sort();

describe('絵の名前', () => {
  it('assets/toy の PNG と過不足なく一致する', () => {
    expect([...TOY_NAMES].sort()).toEqual(namesOf(toy));
  });

  it('assets/seabed の PNG と過不足なく一致する', () => {
    expect([...SEABED_NAMES].sort()).toEqual(namesOf(seabed));
  });
});
