import { Injectable, OnDestroy, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'warning' | 'info';
export interface Toast {
  id: number;
  type: ToastType;
  message: string;
  title?: string;
  leaving?: boolean;
}

@Injectable({ providedIn: 'root' })
export class ToastService implements OnDestroy {
  private readonly items = signal<Toast[]>([]);
  readonly toasts = this.items.asReadonly();
  private sequence = 0;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();

  private readonly exitTimers = new Map<number, ReturnType<typeof setTimeout>>();

  show(type: ToastType, message: string, duration = type === 'error' || type === 'warning' ? 6000 : 4000, title?: string): number {
    const duplicate = this.items().find(item => item.type === type && item.message === message && item.title === title);
    if (duplicate) return duplicate.id;
    // Discard immediately on overflow to keep at most three rendered cards.
    if (this.items().length >= 3) this.remove(this.items()[0].id);
    const id = ++this.sequence;
    this.items.update(items => [...items, { id, type, message, title }]);
    if (duration > 0) {
      this.timers.set(id, setTimeout(() => this.dismiss(id), duration));
    }
    return id;
  }

  success(message: string) { return this.show('success', message); }
  error(message: string) { return this.show('error', message); }
  warning(message: string) { return this.show('warning', message); }
  contenidoNoPermitido(message: string) { return this.show('warning', message, 6000, 'Contenido no permitido'); }
  info(message: string) { return this.show('info', message); }

  dismiss(id: number): void {
    const item = this.items().find(item => item.id === id);
    if (!item || item.leaving) return;
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.items.update(items => items.map(item => item.id === id ? { ...item, leaving: true } : item));
    this.exitTimers.set(id, setTimeout(() => this.remove(id), 180));
  }

  private remove(id: number): void {
    clearTimeout(this.exitTimers.get(id));
    this.exitTimers.delete(id);
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
    this.items.update(items => items.filter(item => item.id !== id));
  }

  clear(): void {
    this.timers.forEach(timer => clearTimeout(timer));
    this.timers.clear();
    this.exitTimers.forEach(timer => clearTimeout(timer));
    this.exitTimers.clear();
    this.items.set([]);
  }

  ngOnDestroy(): void { this.clear(); }
}
