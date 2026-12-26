import { Vector2D } from '../utils/Vector2D.ts';
import type { Renderer } from './Renderer.ts';

export interface InputCallbacks {
  acceptsInput(): boolean;
  /** 押したとき。true を返すと、指を離すまでドラッグでカジキが付いてくる */
  onTap(point: Vector2D): boolean;
  onDrag(point: Vector2D): void;
}

export class InputHandler {
  private dragPointerId: number | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: Renderer;
  private readonly cb: InputCallbacks;

  constructor(
    canvas: HTMLCanvasElement,
    renderer: Renderer,
    callbacks: InputCallbacks,
  ) {
    this.canvas = canvas;
    this.renderer = renderer;
    this.cb = callbacks;

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
    canvas.addEventListener('pointerleave', this.onUp);
  }

  reset(): void {
    if (this.dragPointerId !== null) this.release(this.dragPointerId);
    this.dragPointerId = null;
  }

  destroy(): void {
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerup', this.onUp);
    this.canvas.removeEventListener('pointercancel', this.onUp);
    this.canvas.removeEventListener('pointerleave', this.onUp);
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private release(pointerId: number): void {
    try {
      this.canvas.releasePointerCapture?.(pointerId);
    } catch {
      /* already released */
    }
  }

  private pointerToCanvas(e: PointerEvent): Vector2D {
    const rect = this.canvas.getBoundingClientRect();
    const scaleX = this.renderer.width / (rect.width || 1);
    const scaleY = this.renderer.height / (rect.height || 1);
    return new Vector2D(
      (e.clientX - rect.left) * scaleX,
      (e.clientY - rect.top) * scaleY,
    );
  }

  // ── Event handlers ─────────────────────────────────────────────────────────

  private onDown = (e: PointerEvent): void => {
    if (!this.cb.acceptsInput()) return;
    if (!this.cb.onTap(this.pointerToCanvas(e))) return;
    // ドラッグ中の 2 本目の指には、ドラッグを渡さない（1 本目の指なら置き換える）
    if (this.dragPointerId !== null && !e.isPrimary) return;
    this.dragPointerId = e.pointerId;
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  private onMove = (e: PointerEvent): void => {
    if (this.dragPointerId !== e.pointerId) return;
    if (!this.cb.acceptsInput()) return;
    this.cb.onDrag(this.pointerToCanvas(e));
  };

  private onUp = (e: PointerEvent): void => {
    // 別の指を離しても、ドラッグは続ける
    if (this.dragPointerId !== e.pointerId) return;
    this.release(e.pointerId);
    this.dragPointerId = null;
  };
}
