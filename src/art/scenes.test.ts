import { describe, expect, it } from 'vitest';
import { STORIES } from '../defs/storyDefs.ts';
import { SCENES, type Scene, TITLE_SCENE } from './scenes.ts';

const arts = Object.values(STORIES).flatMap((pages) => pages.map((p) => p.art));

const checkLayout = (scene: Scene, width: number, height: number) => {
  const total = scene.bands.reduce((sum, band) => sum + band.height, 0);
  expect(total).toBe(height);
  expect(scene.sand).toBeLessThanOrEqual(height);
  for (const { x, y } of scene.parts) {
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(width);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(height);
  }
};

describe('話の絵', () => {
  it('話の全部の絵に場面がある', () => {
    expect(Object.keys(SCENES).sort()).toEqual([...arts].sort());
  });

  it('同じ場面を 2 枚に使わない', () => {
    expect(new Set(arts).size).toBe(arts.length);
    const scenes = Object.values(SCENES).map((scene) => JSON.stringify(scene));
    expect(new Set(scenes).size).toBe(scenes.length);
  });

  it.each(
    Object.entries(SCENES),
  )('%s: 帯が絵の高さちょうどで、物の中心が絵の中にある', (_name, scene) => {
    const size = 200 / scene.zoom;
    checkLayout(scene, size, size);
  });

  it('題の絵も、帯が高さちょうどで、物の中心が絵の中にある', () => {
    expect(TITLE_SCENE.zoom).toBe(2);
    checkLayout(TITLE_SCENE, 200, 350);
  });
});
