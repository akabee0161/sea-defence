import './style.css';
import { loadSprites } from './art/sprites.ts';
import { getAllyImage } from './core/allyImage.ts';
import { Game, type GamePhase } from './core/Game.ts';
import { ProgressStore } from './core/progress.ts';
import {
  afterClear,
  afterTitle,
  enterStage,
  firstScreen,
  type Screen,
} from './core/screenFlow.ts';
import { getStoryImage } from './core/storyImage.ts';
import { ALLY_HELP, allyKindsIn } from './defs/allyHelp.ts';
import { getStage } from './defs/stageDefs.ts';
import { GRID_OFFSET_Y, TILE_SIZE } from './level/MapGrid.ts';
import { showOverlay } from './ui/overlays.ts';
import { renderSelect } from './ui/selectView.ts';
import { openStory } from './ui/storyView.ts';

const COLS = 8;
const ROWS = 13;
const CANVAS_W = COLS * TILE_SIZE; // 400
const CANVAS_H = ROWS * TILE_SIZE + GRID_OFFSET_Y; // 700

const canvas = document.getElementById(
  'game-canvas',
) as HTMLCanvasElement | null;
if (!canvas) throw new Error('Canvas element #game-canvas not found');

canvas.width = CANVAS_W;
canvas.height = CANVAS_H;

const gameCanvas = canvas;

const progress = new ProgressStore(() => window.localStorage);

/** 遊んでいるステージ。題・話・選択の間は null */
let game: Game | null = null;
let stageId = 1;
/** 終わりの画面を、状態が変わったときに 1 度だけ出すための控え */
let lastPhase: GamePhase | null = null;

// ── DOM refs ─────────────────────────────────────────────────────────────────

const button = (id: string): HTMLButtonElement => {
  const element = document.getElementById(id);
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`Button #${id} not found`);
  }
  return element;
};
const onClick = (id: string, listener: () => void): void => {
  button(id).addEventListener('click', listener);
};

const btnStartWave = button('btn-start-wave');
const btnResultMain = button('btn-result-main');
const btnResultSub = button('btn-result-sub');

// ── 画面の移動（すべてここを通す） ───────────────────────────────────────────

function stopGame(): void {
  game?.stop();
  game = null;
}

function startStage(id: number): void {
  stopGame();
  stageId = id;
  lastPhase = null;
  // クリア済みのステージでは案内を出さない
  const tutorial = !progress.current.cleared.includes(id);
  game = new Game(gameCanvas, getStage(id), { tutorial });
  showOverlay(null);
  game.holdStart();
  game.start();
}

function go(screen: Screen): void {
  switch (screen.type) {
    case 'stage':
      startStage(screen.id);
      break;
    case 'story':
      stopGame();
      openStory(screen.id, () => {
        progress.markSeen(screen.id);
        go(screen.next);
      });
      break;
    case 'select':
      stopGame();
      renderSelect(progress.current, (id) =>
        go(enterStage(id, progress.current)),
      );
      showOverlay('select');
      break;
    case 'title':
      stopGame();
      showOverlay('title');
      break;
  }
}

/** 未クリアは restart（終えた案内は繰り返さない）。クリア済みは案内なしで作り直す */
function retryStage(): void {
  if (!game || progress.current.cleared.includes(stageId)) {
    startStage(stageId);
    return;
  }
  game.restart();
  lastPhase = null;
  showOverlay(null);
  game.holdStart();
}

const leaveStage = (): void => go({ type: 'select' });

document.getElementById('title-art')?.append(getStoryImage('swordfish'));
onClick('btn-start', () => go(afterTitle(progress.current)));

// ── 上のボタン ───────────────────────────────────────────────────────────────

function openMenu(): void {
  game?.setPaused(true);
  showOverlay('menu');
}

/** かぶせた画面を閉じて、遊びに戻る */
function resume(): void {
  showOverlay(null);
  game?.setPaused(false);
}

btnStartWave.addEventListener('click', () => game?.startNextWave());
onClick('btn-pause', openMenu);

// ── ひとやすみと、確かめ ─────────────────────────────────────────────────────

const confirmText = document.getElementById('confirm-text');
let onConfirm: () => void = () => {};

function confirmThen(text: string, action: () => void): void {
  if (confirmText) confirmText.textContent = text;
  onConfirm = action;
  showOverlay('confirm');
}

onClick('btn-resume', resume);
onClick('btn-retry', () => confirmThen('はじめから やりなおす？', retryStage));
onClick('btn-quit', () => confirmThen('ステージを やめる？', leaveStage));
onClick('btn-confirm-no', () => showOverlay('menu'));
onClick('btn-confirm-yes', () => onConfirm());

// ── 終わりの画面のボタン ─────────────────────────────────────────────────────

interface ResultButton {
  label: string;
  action: () => void;
}
let resultActions: { main: ResultButton; sub: ResultButton } | null = null;

function showResult(phase: 'clear' | 'gameOver'): void {
  const retry = { label: 'もういちど', action: retryStage };
  resultActions =
    phase === 'clear'
      ? {
          main: {
            label: 'つぎへ',
            action: () => go(afterClear(stageId, progress.current)),
          },
          sub: retry,
        }
      : {
          main: retry,
          sub: { label: 'ステージを えらぶ', action: leaveStage },
        };
  btnResultMain.textContent = resultActions.main.label;
  btnResultSub.textContent = resultActions.sub.label;
  showOverlay('result');
}

btnResultMain.addEventListener('click', () => resultActions?.main.action());
btnResultSub.addEventListener('click', () => resultActions?.sub.action());

// ── なかまの せつめい ─────────────────────────────────────────────────────────

const helpList = document.getElementById('help-list');

function helpItem(kind: ReturnType<typeof allyKindsIn>[number]): HTMLLIElement {
  const image = document.createElement('canvas');
  image.width = 100;
  image.height = 100;
  // 小さい画面でも仲間が見えるように、まわりの余白を落として大きく描く
  image
    .getContext('2d')
    ?.drawImage(getAllyImage(kind), 20, 20, 60, 60, 0, 0, 100, 100);
  const name = document.createElement('strong');
  name.textContent = ALLY_HELP[kind].name;
  const text = document.createElement('span');
  text.textContent = ALLY_HELP[kind].text;
  const body = document.createElement('div');
  body.append(name, text);
  const item = document.createElement('li');
  item.append(image, body);
  return item;
}

onClick('btn-help', () => {
  game?.setPaused(true);
  const spots = getStage(stageId).map.placementSpots;
  helpList?.replaceChildren(...allyKindsIn(spots).map(helpItem));
  showOverlay('help');
});
onClick('btn-help-close', resume);

// ── UI sync loop (rAF — keeps button states fresh) ────────────────────────────

function syncButtons(current: Game): void {
  const { phase } = current;
  if (phase !== lastPhase) {
    lastPhase = phase;
    // 「つぎへ」を待たずに記録する（ここで閉じても次が開いている）
    if (phase === 'clear') progress.markCleared(stageId);
    if (phase === 'clear' || phase === 'gameOver') showResult(phase);
  }

  btnStartWave.classList.toggle('guide', current.guideType === 'start');
  if (current.isWaveClear) {
    btnStartWave.textContent = 'つぎへ';
    btnStartWave.disabled = false;
    btnStartWave.classList.add('next-wave');
  } else {
    btnStartWave.textContent = '▶';
    btnStartWave.disabled = !current.canStartWave;
    btnStartWave.classList.remove('next-wave');
  }
}

function syncUI(): void {
  if (game) syncButtons(game);
  requestAnimationFrame(syncUI);
}

/** 絵を待つ上限。過ぎたら、読めた絵だけで始める */
const SPRITE_WAIT_MS = 5000;

const waited = new Promise<void>((resolve) =>
  setTimeout(resolve, SPRITE_WAIT_MS),
);
Promise.race([loadSprites(), waited]).then(() => {
  go(firstScreen(location.search));
  requestAnimationFrame(syncUI);
});
