import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, viewChild } from '@angular/core';
import { ToastService, ToastType } from '../../services/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './toast-container.css',
  template: `
    <div #stack popover="manual" class="toast-stack" aria-label="Notificaciones">
      @for (toast of service.toasts(); track toast.id) {
        <div class="toast" [class.toast-leaving]="toast.leaving"
             [attr.role]="toast.type === 'error' ? 'alert' : 'status'" aria-atomic="true">
          <span [class]="'toast-icon toast-icon-' + toast.type" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              @switch (toast.type) {
                @case ('success') {
                  <circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" />
                }
                @case ('error') {
                  <circle cx="12" cy="12" r="10" /><path d="m15 9-6 6m0-6 6 6" />
                }
                @case ('warning') {
                  <path d="m21.73 18-8-14a2 2 0 0 0-3.46 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" />
                  <path d="M12 9v4m0 4h.01" />
                }
                @case ('info') {
                  <circle cx="12" cy="12" r="10" /><path d="M12 16v-4m0-4h.01" />
                }
              }
            </svg>
          </span>
          <div class="toast-content">
            <p class="toast-title">{{ toast.title || labels[toast.type] }}</p>
            <p class="toast-description">{{ toast.message }}</p>
          </div>
          <button type="button" class="toast-close" (click)="service.dismiss(toast.id)"
                  aria-label="Cerrar notificación">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m18 6-12 12M6 6l12 12" />
            </svg>
          </button>
        </div>
      }
    </div>
  `
})
export class ToastContainer implements OnDestroy {
  readonly service = inject(ToastService);
  private readonly stack = viewChild<ElementRef<HTMLElement>>('stack');
  private ultimoToast = 0;
  private readonly mostrarSobreDialogos = effect(() => {
    const elemento = this.stack()?.nativeElement;
    const toasts = this.service.toasts();
    if (!elemento || typeof elemento.showPopover !== 'function') return;
    if (!toasts.length) { elemento.hidePopover(); this.ultimoToast = 0; return; }
    const ultimo = toasts[toasts.length - 1].id;
    if (ultimo === this.ultimoToast) return;
    this.ultimoToast = ultimo;
    // La capa superior permite ver y cerrar los avisos incluso sobre showModal().
    elemento.hidePopover();
    elemento.showPopover();
  });
  readonly labels: Record<ToastType, string> = {
    success: 'Éxito', error: 'Error', warning: 'Aviso', info: 'Información'
  };
  ngOnDestroy(): void { this.service.clear(); }
}
