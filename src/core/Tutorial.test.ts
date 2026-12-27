import { describe, expect, it } from 'vitest';
import type { TutorialStep } from '../defs/stageDefs.ts';
import { Tutorial } from './Tutorial.ts';

const spot = { col: 3, row: 6, kind: 'octopus' } as const;
const other = { col: 4, row: 10, kind: 'octopus' } as const;
const at = { col: 3, row: 6 };
const build = { phase: 'build', nearSpot: null, sharkInView: false } as const;
const steps: TutorialStep[] = [
  { type: 'approach', spot: at, text: 'a' },
  { type: 'place', spot: at, text: 'b' },
  { type: 'start', text: 'c' },
  { type: 'dash', text: 'd' },
];
const toDash = () => {
  const t = new Tutorial(steps);
  t.observe(build);
  t.observe({ ...build, nearSpot: spot });
  t.onAction({ type: 'place', spot });
  t.onWaveStart();
  t.observe({ phase: 'wave', nearSpot: spot, sharkInView: true });
  return t;
};

describe('Tutorial', () => {
  it('頼んだ場所だけを受け付け、できたら次へ進む', () => {
    const t = new Tutorial(steps);
    t.observe(build);
    expect(t.current?.text).toBe('a');
    expect(t.blocksStart).toBe(true);
    expect(t.allows({ type: 'move' })).toBe(false);
    expect(t.allows({ type: 'approach', spot: other })).toBe(false);
    expect(t.allows({ type: 'approach', spot })).toBe(true);
    t.observe({ ...build, nearSpot: spot });
    expect(t.current?.text).toBe('b');
    t.onAction({ type: 'place', spot });
    expect(t.current?.text).toBe('c');
    expect(t.blocksStart).toBe(false);
    expect(t.allows({ type: 'move' })).toBe(true);
  });
  it('近づいたと分かる前に置いても、置く手順まで進む', () => {
    const t = new Tutorial(steps);
    t.observe(build);
    t.onAction({ type: 'place', spot });
    expect(t.current?.text).toBe('c');
  });
  it('サメが見えるまでは止めず、見えたら止めて突進を待つ', () => {
    const t = new Tutorial(steps.slice(3));
    t.observe({ phase: 'wave', nearSpot: null, sharkInView: false });
    expect([t.current, t.freezesWorld, t.allows({ type: 'move' })]).toEqual([
      null,
      false,
      true,
    ]);
    t.observe({ phase: 'wave', nearSpot: null, sharkInView: true });
    expect([
      t.current?.text,
      t.freezesWorld,
      t.allows({ type: 'move' }),
    ]).toEqual(['d', true, false]);
    t.onAction({ type: 'dash', enemy: {} });
    expect([t.current, t.freezesWorld]).toEqual([null, false]);
  });
  it('サメが見える前に突進できたら、突進の案内は出さない', () => {
    const t = new Tutorial(steps.slice(3));
    t.observe({ phase: 'wave', nearSpot: null, sharkInView: false });
    t.onAction({ type: 'dash', enemy: {} });
    t.observe({ phase: 'wave', nearSpot: null, sharkInView: true });
    expect([t.current, t.freezesWorld]).toEqual([null, false]);
  });
  it('突進の前にウェーブが終わったら飛ばす', () => {
    const t = new Tutorial([...steps.slice(3), { type: 'start', text: 'e' }]);
    t.observe({ phase: 'wave', nearSpot: null, sharkInView: false });
    t.observe({ phase: 'waveClear', nearSpot: null, sharkInView: false });
    t.observe(build);
    expect(t.current?.text).toBe('e');
  });
  it('途中のやり直しは最初から、終わった後のやり直しでは出さない', () => {
    const t = toDash();
    t.restart();
    t.observe(build);
    expect(t.current?.text).toBe('a');
    const done = toDash();
    done.onAction({ type: 'dash', enemy: {} });
    done.restart();
    done.observe(build);
    expect(done.current).toBeNull();
  });
});
