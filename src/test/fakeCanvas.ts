/** `Game` のテスト用の canvas。描画は何もせず、指の操作だけを伝える。 */

const WIDTH = 400;
const HEIGHT = 700;

type Listener = (e: {
  pointerId: number;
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

  const send = (type: string, x: number, y: number) => {
    listeners.get(type)?.({ pointerId: 1, clientX: x, clientY: y });
  };
  let last = { x: 0, y: 0 };
  const press = (x: number, y: number) => {
    last = { x, y };
    send('pointerdown', x, y);
  };
  const drag = (x: number, y: number) => {
    last = { x, y };
    send('pointermove', x, y);
  };
  const release = () => send('pointerup', last.x, last.y);
  const tap = (x: number, y: number) => {
    press(x, y);
    release();
  };
  return { canvas, press, drag, release, tap };
}
