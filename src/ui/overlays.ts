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

/** 捨てる click か。閉じた直後は、下から出てくる上のボタンだけ捨てる */
export function dropsClick(
  open: OverlayId | null,
  changedAt: number,
  now: number,
  onTopBar: boolean,
): boolean {
  return (open !== null || onTopBar) && isGuarded(changedAt, now);
}

function dropEarlyClick(event: Event): void {
  const onTopBar = !!(event.target as Element).closest('#top-bar');
  if (!dropsClick(current, openedAt, performance.now(), onTopBar)) return;
  event.stopPropagation();
  event.preventDefault();
}

/** Enter の押しっぱなしで、切り替わった先のボタンまで押さない */
function dropRepeatedEnter(event: KeyboardEvent): void {
  if (event.repeat && event.key === 'Enter') event.preventDefault();
}

/** 開いたとき、キーボードで最初に選ばれている物 */
function firstFocus(overlay: HTMLElement): HTMLElement | null {
  if (overlay.tabIndex >= 0) return overlay; // 話は、画面全体が「次へ」
  return (
    overlay.querySelector<HTMLElement>('button.next') ??
    overlay.querySelector<HTMLElement>('button.primary') ??
    overlay.querySelector<HTMLElement>('button:enabled')
  );
}

/** 1 枚だけ出す。null ならすべて閉じる。出している間は上のボタンを inert にする */
export function showOverlay(id: OverlayId | null): void {
  const isFirst = !listening;
  if (isFirst) {
    listening = true;
    const wrapper = document.getElementById('game-wrapper');
    wrapper?.addEventListener('click', dropEarlyClick, true);
    wrapper?.addEventListener('keydown', dropRepeatedEnter, true);
  }
  const opener = current === 'help' ? 'btn-help' : 'btn-pause';
  current = id;
  openedAt = performance.now();
  for (const overlay of document.querySelectorAll<HTMLElement>('.overlay')) {
    overlay.hidden = overlay.id !== id;
  }
  // 画面の下に隠れたボタンを、キーボードでも押せないようにする
  const topBar = document.getElementById('top-bar');
  if (topBar) topBar.inert = id !== null;

  // 開いて最初の画面で選ぶと、指で遊ぶ人にも選択中の枠が見えてしまう
  if (isFirst) return;
  const overlay = id && document.getElementById(id);
  const target = overlay
    ? firstFocus(overlay)
    : document.getElementById(opener);
  // 低い画面で、下のボタンまで勝手に送られて先頭が隠れないようにする
  target?.focus({ preventScroll: true });
}
