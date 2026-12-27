import { STAGES } from '../defs/stageDefs.ts';

const hasStage = (id: number): boolean => STAGES.some((s) => s.id === id);

/** `?stage=3` のステージ。無い・読めない・存在しないときは 1。 */
export function stageIdFromUrl(search: string): number {
  const id = Number(new URLSearchParams(search).get('stage'));
  return hasStage(id) ? id : 1;
}

/** 次のステージ。最後なら null。 */
export function nextStageId(id: number): number | null {
  return hasStage(id + 1) ? id + 1 : null;
}
