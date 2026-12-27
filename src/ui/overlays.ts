/** canvas にかぶせる画面を、1 枚だけ出す。 */

export type OverlayId =
  | 'title'
  | 'story'
  | 'select'
  | 'help'
  | 'menu'
  | 'confirm'
  | 'result';

export const OPEN_GUARD_MS = 500;

/** 開いた直後の、前の画面の続きの連打か */
export function isGuarded(openedAt: number, now: number): boolean {
  return now - openedAt < OPEN_GUARD_MS;
}

let current: OverlayId | null = null;
let openedAt = 0;
let listening = false;

function dropEarlyClick(event: Event): void {
  if (current === null || !isGuarded(openedAt, performance.now())) return;
  event.stopPropagation();
  event.preventDefault();
}

/** 1 枚だけ出す。null ならすべて閉じる。出している間は上のボタンを inert にする */
export function showOverlay(id: OverlayId | null): void {
  if (!listening) {
    listening = true;
    document
      .getElementById('game-wrapper')
      ?.addEventListener('click', dropEarlyClick, true);
  }
  current = id;
  openedAt = performance.now();
  for (const overlay of document.querySelectorAll<HTMLElement>('.overlay')) {
    overlay.hidden = overlay.id !== id;
  }
  // 画面の下に隠れたボタンを、キーボードでも押せないようにする
  const topBar = document.getElementById('top-bar');
  if (topBar) topBar.inert = id !== null;
}

export function currentOverlay(): OverlayId | null {
  return current;
}
