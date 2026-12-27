/** ステージ選択の地図。下から上へくねる点線の上に、ステージの丸を並べる。 */
import { isUnlocked, type Progress } from '../core/progress.ts';
import { STAGES } from '../defs/stageDefs.ts';

/** 丸の中心（地図の幅と高さに対する %）。ステージ 1 が下 */
const SPOTS = [
  [30, 90],
  [68, 74],
  [32, 58],
  [68, 42],
  [32, 26],
  [66, 10],
] as const;

const SVG_NS = 'http://www.w3.org/2000/svg';

function dottedPath(): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(SVG_NS, 'polyline');
  line.setAttribute('points', SPOTS.map((spot) => spot.join(',')).join(' '));
  svg.append(line);
  return svg;
}

export function renderSelect(
  progress: Progress,
  onPick: (stageId: number) => void,
): void {
  const next = STAGES.find(
    ({ id }) => isUnlocked(progress, id) && !progress.cleared.includes(id),
  )?.id;

  const buttons = STAGES.map(({ id }, i) => {
    const [x, y] = SPOTS[i];
    const open = isUnlocked(progress, id);
    const cleared = progress.cleared.includes(id);
    const button = document.createElement('button');
    button.style.left = `${x}%`;
    button.style.top = `${y}%`;
    button.disabled = !open;
    button.classList.toggle('cleared', cleared);
    button.classList.toggle('next', id === next);
    button.textContent = open ? `${id}${cleared ? '⭐' : ''}` : '🔒';
    button.setAttribute(
      'aria-label',
      open ? `ステージ ${id}` : `ステージ ${id} まだ あそべない`,
    );
    button.addEventListener('click', () => onPick(id));
    return button;
  });

  document
    .getElementById('select-map')
    ?.replaceChildren(dottedPath(), ...buttons);
}
