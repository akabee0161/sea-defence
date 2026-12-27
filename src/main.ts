import './style.css';
import { getAllyImage } from './core/allyImage.ts';
import { Game } from './core/Game.ts';
import { firstScreen, nextStageId } from './core/screenFlow.ts';
import { ALLY_HELP, allyKindsIn } from './defs/allyHelp.ts';
import { getStage } from './defs/stageDefs.ts';
import { GRID_OFFSET_Y, TILE_SIZE } from './level/MapGrid.ts';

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
const createGame = (id: number): Game =>
  new Game(gameCanvas, getStage(id), {
    hasNextStage: nextStageId(id) !== null,
  });

const first = firstScreen(location.search);
let stageId = first.type === 'stage' ? first.id : 1;
let game = createGame(stageId);
game.start();

/** クリアして次があるときの、次のステージ */
const clearedNext = (): number | null =>
  game.isGameClear ? nextStageId(stageId) : null;

// ── DOM refs ─────────────────────────────────────────────────────────────────

const btnStartWave = document.getElementById(
  'btn-start-wave',
) as HTMLButtonElement | null;
const btnPause = document.getElementById(
  'btn-pause',
) as HTMLButtonElement | null;
const btnRestart = document.getElementById(
  'btn-restart',
) as HTMLButtonElement | null;

// ── Button wiring ─────────────────────────────────────────────────────────────

btnStartWave?.addEventListener('click', () => {
  const next = clearedNext();
  if (next === null) {
    game.startNextWave();
    return;
  }
  game.stop();
  stageId = next;
  game = createGame(stageId);
  game.holdStart();
  game.start();
});
btnPause?.addEventListener('click', () => {
  game.togglePause();
});
btnRestart?.addEventListener('click', () => {
  game.restart();
});

// ── なかまの せつめい ─────────────────────────────────────────────────────────

const help = document.getElementById('help');
const helpList = document.getElementById('help-list');
const topBar = document.getElementById('top-bar');
/** 開く前から一時停止していたら、閉じても止めたままにする */
let pausedBeforeHelp = false;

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

function setHelpOpen(open: boolean): void {
  if (!help) return;
  help.hidden = !open;
  // 画面の下に隠れたボタンを、キーボードでも押せないようにする
  if (topBar) topBar.inert = open;
}

document.getElementById('btn-help')?.addEventListener('click', () => {
  pausedBeforeHelp = game.isPaused;
  game.setPaused(true);
  const spots = getStage(stageId).map.placementSpots;
  helpList?.replaceChildren(...allyKindsIn(spots).map(helpItem));
  setHelpOpen(true);
});
document.getElementById('btn-help-close')?.addEventListener('click', () => {
  setHelpOpen(false);
  game.setPaused(pausedBeforeHelp);
});

// ── UI sync loop (rAF — keeps button states fresh) ────────────────────────────

function syncUI(): void {
  if (btnStartWave) {
    btnStartWave.classList.toggle('guide', game.guideType === 'start');
    if (game.isWaveClear || clearedNext() !== null) {
      btnStartWave.textContent = 'つぎへ';
      btnStartWave.disabled = false;
      btnStartWave.classList.add('next-wave');
    } else {
      btnStartWave.textContent = '▶';
      btnStartWave.disabled = !game.canStartWave;
      btnStartWave.classList.remove('next-wave');
    }
  }

  if (btnPause) {
    btnPause.textContent = game.isPaused ? '▶' : '⏸';
    btnPause.classList.toggle('active', game.isPaused);
  }

  requestAnimationFrame(syncUI);
}

requestAnimationFrame(syncUI);
