/** `?` の画面に出す仲間の説明。並びは覚える順。 */
import type { PlacementSpot, SpotKind } from './mapDefs.ts';

export const ALLY_HELP: Record<SpotKind, { name: string; text: string }> = {
  octopus: { name: 'タコ', text: 'とおくから すみを とばすよ' },
  coral: { name: 'サンゴ', text: 'みちを ふさいで サメを とめるよ' },
  crab: { name: 'カニ', text: 'みちを あるいて はさむよ' },
  hermit_crab: {
    name: 'ヤドカリ',
    text: 'ちかくに きた サメを こうげきするよ',
  },
  eel: { name: 'ウツボ', text: 'とおくまで のびて かみつくよ' },
};

/** 置き場所にある仲間の種類。 */
export function allyKindsIn(spots: readonly PlacementSpot[]): SpotKind[] {
  return (Object.keys(ALLY_HELP) as SpotKind[]).filter((kind) =>
    spots.some((spot) => spot.kind === kind),
  );
}
