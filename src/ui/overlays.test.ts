import { describe, expect, it } from 'vitest';
import { dropsClick, isGuarded, OPEN_GUARD_MS } from './overlays.ts';

describe('isGuarded', () => {
  it('開いてから 0.5 秒は、押しても受け付けない', () => {
    expect(OPEN_GUARD_MS).toBe(500);
    expect(isGuarded(1000, 1499)).toBe(true);
    expect(isGuarded(1000, 1500)).toBe(false);
  });
});

describe('dropsClick', () => {
  it('画面を閉じた直後の 0.5 秒は、上のボタンだけ受け付けない', () => {
    expect(dropsClick(null, 1000, 1100, true)).toBe(true);
    expect(dropsClick(null, 1000, 1100, false)).toBe(false);
    expect(dropsClick(null, 1000, 1500, true)).toBe(false);
  });
  it('画面を開いた直後は、どこを押しても受け付けない', () => {
    expect(dropsClick('result', 1000, 1100, false)).toBe(true);
    expect(dropsClick('result', 1000, 1500, false)).toBe(false);
  });
});
