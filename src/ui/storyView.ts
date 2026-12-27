/** 話の画面。どこを押しても次の 1 枚へ進み、「とばす」で抜ける。 */
import { getStoryImage } from '../core/storyImage.ts';
import { STORIES, type StoryId, type StoryPage } from '../defs/storyDefs.ts';
import { showOverlay } from './overlays.ts';

interface Telling {
  pages: readonly StoryPage[];
  index: number;
  onEnd: () => void;
}

let telling: Telling | null = null;
let listening = false;

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} not found`);
  return found;
};

function render(page: StoryPage): void {
  element('story-art').replaceChildren(getStoryImage(page.art));
  element('story-text').textContent = page.text;
}

function end(): void {
  const done = telling;
  telling = null;
  done?.onEnd();
}

function advance(): void {
  if (!telling) return;
  telling.index++;
  const page = telling.pages[telling.index];
  if (page) render(page);
  else end();
}

function listen(): void {
  if (listening) return;
  listening = true;
  const section = element('story');
  section.addEventListener('click', advance);
  // click にして流すと、開いた直後の連打よけがキーボードにも効く
  section.addEventListener('keydown', (event) => {
    if (event.target !== section) return;
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) section.click();
  });
  element('btn-skip').addEventListener('click', (event) => {
    event.stopPropagation();
    end();
  });
}

/** 最後まで見ても「とばす」でも、onEnd は 1 度だけ */
export function openStory(id: StoryId, onEnd: () => void): void {
  listen();
  telling = { pages: STORIES[id], index: 0, onEnd };
  render(STORIES[id][0]);
  showOverlay('story');
  element('story').focus();
}
