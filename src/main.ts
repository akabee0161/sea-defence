import './style.css';
import { getAllyImage } from './core/allyImage.ts';
import { Game, type GamePhase } from './core/Game.ts';
import { firstScreen, nextStageId } from './core/screenFlow.ts';
import { ALLY_HELP, allyKindsIn } from './defs/allyHelp.ts';
import { getStage } from './defs/stageDefs.ts';
import { GRID_OFFSET_Y, TILE_SIZE } from './level/MapGrid.ts';
import { showOverlay } from './ui/overlays.ts';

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
const createGame = (id: number): Game => new Game(gameCanvas, getStage(id));

const first = firstScreen(location.search);
let stageId = first.type === 'stage' ? first.id : 1;
let game = createGame(stageId);
game.start();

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

// ── 上のボタン ───────────────────────────────────────────────────────────────

function openMenu(): void {
  game.setPaused(true);
  showOverlay('menu');
}

/** かぶせた画面を閉じて、遊びに戻る */
function resume(): void {
  showOverlay(null);
  game.setPaused(false);
}

btnStartWave.addEventListener('click', () => game.startNextWave());
onClick('btn-pause', openMenu);

// ── ひとやすみと、確かめ ─────────────────────────────────────────────────────

const confirmText = document.getElementById('confirm-text');
let onConfirm: () => void = () => {};

function confirmThen(text: string, action: () => void): void {
  if (confirmText) confirmText.textContent = text;
  onConfirm = action;
  showOverlay('confirm');
}

function retryStage(): void {
  showOverlay(null);
  game.restart();
}

/** ステージ選択ができるまでは、今のステージの最初に戻る */
const leaveStage = retryStage;

onClick('btn-resume', resume);
onClick('btn-retry', () => confirmThen('はじめから やりなおす？', retryStage));
onClick('btn-quit', () => confirmThen('ステージを やめる？', leaveStage));
onClick('btn-confirm-no', () => showOverlay('menu'));
onClick('btn-confirm-yes', () => onConfirm());

// ── 終わりの画面のボタン ─────────────────────────────────────────────────────

function startStage(id: number): void {
  game.stop();
  stageId = id;
  game = createGame(stageId);
  showOverlay(null);
  game.holdStart();
  game.start();
}

interface ResultButton {
  label: string;
  action: () => void;
}
let resultActions: { main?: ResultButton; sub?: ResultButton } = {};

function setResultButton(
  element: HTMLButtonElement,
  result: ResultButton | undefined,
): void {
  element.hidden = !result;
  element.textContent = result?.label ?? '';
}

function showResult(phase: 'clear' | 'gameOver'): void {
  const retry = { label: 'もういちど', action: retryStage };
  const next = nextStageId(stageId);
  resultActions =
    phase === 'clear'
      ? {
          main:
            next === null
              ? undefined
              : { label: 'つぎへ', action: () => startStage(next) },
          sub: retry,
        }
      : {
          main: retry,
          sub: { label: 'ステージを えらぶ', action: leaveStage },
        };
  setResultButton(btnResultMain, resultActions.main);
  setResultButton(btnResultSub, resultActions.sub);
  showOverlay('result');
}

btnResultMain.addEventListener('click', () => resultActions.main?.action());
btnResultSub.addEventListener('click', () => resultActions.sub?.action());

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
  game.setPaused(true);
  const spots = getStage(stageId).map.placementSpots;
  helpList?.replaceChildren(...allyKindsIn(spots).map(helpItem));
  showOverlay('help');
});
onClick('btn-help-close', resume);

// ── UI sync loop (rAF — keeps button states fresh) ────────────────────────────

/** 終わりの画面を、状態が変わったときに 1 度だけ出すための控え */
let lastPhase: GamePhase | null = null;

function syncUI(): void {
  const { phase } = game;
  if (phase !== lastPhase) {
    lastPhase = phase;
    if (phase === 'clear' || phase === 'gameOver') showResult(phase);
  }

  btnStartWave.classList.toggle('guide', game.guideType === 'start');
  if (game.isWaveClear) {
    btnStartWave.textContent = 'つぎへ';
    btnStartWave.disabled = false;
    btnStartWave.classList.add('next-wave');
  } else {
    btnStartWave.textContent = '▶';
    btnStartWave.disabled = !game.canStartWave;
    btnStartWave.classList.remove('next-wave');
  }

  requestAnimationFrame(syncUI);
}

requestAnimationFrame(syncUI);
