/** `Game` のテスト用の canvas。描画は何もせず、指の操作だけを伝える。 */

const WIDTH = 400;
const HEIGHT = 700;

type Listener = (e: {
  pointerId: number;
  isPrimary: boolean;
  clientX: number;
  clientY: number;
}) => void;

export function createFakeCanvas() {
  const listeners = new Map<string, Listener>();
  const context = new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) => {
      if (key in target) return target[key];
      if (typeof key === 'string' && /^create.*Gradient$/.test(key)) {
        return () => ({ addColorStop: () => {} });
      }
      return () => {};
    },
  });
  const canvas = {
    width: WIDTH,
    height: HEIGHT,
    getContext: () => context,
    addEventListener: (type: string, listener: Listener) => {
      listeners.set(type, listener);
    },
    removeEventListener: (type: string) => {
      listeners.delete(type);
    },
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: WIDTH,
      height: HEIGHT,
    }),
  } as unknown as HTMLCanvasElement;

  // pointerId 1 が 1 本目の指
  const last = new Map<number, { x: number; y: number }>();
  const send = (type: string, x: number, y: number, pointerId: number) => {
    last.set(pointerId, { x, y });
    listeners.get(type)?.({
      pointerId,
      isPrimary: pointerId === 1,
      clientX: x,
      clientY: y,
    });
  };
  const press = (x: number, y: number, pointerId = 1) =>
    send('pointerdown', x, y, pointerId);
  const drag = (x: number, y: number, pointerId = 1) =>
    send('pointermove', x, y, pointerId);
  const release = (pointerId = 1) => {
    const at = last.get(pointerId) ?? { x: 0, y: 0 };
    send('pointerup', at.x, at.y, pointerId);
  };
  const tap = (x: number, y: number) => {
    press(x, y);
    release();
  };
  return { canvas, press, drag, release, tap };
}
