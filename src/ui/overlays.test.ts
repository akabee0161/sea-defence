import { describe, expect, it } from 'vitest';
import { isGuarded, OPEN_GUARD_MS } from './overlays.ts';

describe('isGuarded', () => {
  it('開いてから 0.5 秒は、押しても受け付けない', () => {
    expect(OPEN_GUARD_MS).toBe(500);
    expect(isGuarded(1000, 1499)).toBe(true);
    expect(isGuarded(1000, 1500)).toBe(false);
  });
});
