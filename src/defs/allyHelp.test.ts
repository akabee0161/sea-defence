import { describe, expect, it } from 'vitest';
import { allyKindsIn } from './allyHelp.ts';
import { getStage } from './stageDefs.ts';

describe('allyKindsIn', () => {
  it('そのステージに置き場所がある仲間だけを、決まった順で返す', () => {
    const kinds = (id: number) => allyKindsIn(getStage(id).map.placementSpots);
    expect(kinds(1)).toEqual(['octopus']);
    expect(kinds(2)).toEqual(['octopus', 'coral']);
    expect(kinds(5)).toEqual(['octopus', 'coral', 'hermit_crab', 'eel']);
  });
});
