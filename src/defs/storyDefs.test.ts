import { describe, expect, it } from 'vitest';
import { STORIES } from './storyDefs.ts';

describe('STORIES', () => {
  it.each(
    Object.entries(STORIES),
  )('%s は 1〜3 枚、ひらがなとカタカナで 2 行・14 文字まで', (_id, pages) => {
    expect(pages.length).toBeGreaterThanOrEqual(1);
    expect(pages.length).toBeLessThanOrEqual(3);
    for (const { text } of pages) {
      expect(text).toMatch(/^[ぁ-んァ-ヶー、。！「」 \n]+$/);
      const lines = text.split('\n');
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(14);
    }
  });
});
