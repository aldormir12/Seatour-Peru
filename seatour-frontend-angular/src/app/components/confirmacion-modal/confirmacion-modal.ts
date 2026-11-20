import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, effect, inject, input, viewChild } from '@angular/core';
import { NgClass } from '@angular/common';
import { NavigationStart, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ConfirmacionService } from '../../services/confirmacion.service';

@Component({
  selector: 'app-confirmacion-modal',
  standalone: true,
  imports: [NgClass],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialogo [attr.aria-labelledby]="identificador() + '-titulo'" [attr.aria-describedby]="identificador() + '-mensaje'"
            [class.confirmacion-formulario]="contenidoDesplazable()"
            [class.confirmacion-meteorologica]="iconoMeteorologico()"
            class="confirmacion-dialogo fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/50 backdrop:backdrop-blur-sm"
            (cancel)="$event.preventDefault(); servicio.responder(false)">
      @if (servicio.solicitud(); as opciones) {
        <div class="confirmacion-panel">
        <div class="confirmacion-cuerpo p-6">
          <div class="confirmacion-cabecera">
          <div class="mb-4 flex h-11 w-11 items-center justify-center rounded-full text-xl font-bold"
               [ngClass]="opciones.variante === 'warning' ? 'bg-amber-100 text-amber-700' : 'bg-red-100 text-red-700'"
               aria-hidden="true">
            @if (iconoMeteorologico()) {
              <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M6 15a4 4 0 1 1 0-8 6 6 0 0 1 11-1 4.5 4.5 0 0 1 1 9M4 18h12M6 21h8M18 18h2" /></svg>
            } @else { ! }
          </div>
          <h2 [id]="identificador() + '-titulo'" class="text-lg font-bold">{{ opciones.titulo }}</h2>
          <p [id]="identificador() + '-mensaje'" class="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">{{ opciones.mensaje }}</p>
          </div>
          <ng-content />
        </div>
        <div class="confirmacion-acciones flex flex-wrap justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button type="button" autofocus (click)="servicio.responder(false)"
                  class="rounded-lg px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2">
            {{ opciones.textoCancelar || 'Cancelar' }}
          </button>
          <button type="button" (click)="servicio.responder(true)" [disabled]="confirmarDeshabilitado()"
                  class="rounded-lg px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
                  [ngClass]="opciones.variante === 'warning' ? 'bg-amber-600 hover:bg-amber-700' : 'bg-red-600 hover:bg-red-700'">
            {{ opciones.textoConfirmar || 'Confirmar' }}
          </button>
        </div>
        </div>
      }
    </dialog>
  `,
  styles: `
    .confirmacion-formulario { max-height: calc(100dvh - 32px); overflow: hidden; }
    .confirmacion-formulario .confirmacion-panel { display: flex; flex-direction: column; max-height: calc(100dvh - 32px); min-width: 0; }
    .confirmacion-formulario .confirmacion-cuerpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
    .confirmacion-formulario .confirmacion-acciones { flex-shrink: 0; }
    .confirmacion-formulario button { min-height: 44px; }
    .confirmacion-meteorologica { max-width: 36rem; }
    .confirmacion-meteorologica .confirmacion-cabecera { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 4px 12px; align-items: start; }
    .confirmacion-meteorologica .confirmacion-cabecera > div { width: 32px; height: 32px; margin: 0; border-radius: 10px; background: #fffbeb; color: #92400e; }
    .confirmacion-meteorologica h2 { font-size: 20px; line-height: 28px; font-weight: 650; overflow-wrap: break-word; }
    .confirmacion-meteorologica .confirmacion-cabecera > p { grid-column: 2; margin-top: 0; font-size: 12px; line-height: 20px; }
    .confirmacion-meteorologica .confirmacion-cuerpo { overflow-wrap: break-word; }
    .confirmacion-meteorologica .confirmacion-acciones { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; padding: 16px 24px; background: #f8fafc; border-color: #e2e8f0; }
    .confirmacion-meteorologica .confirmacion-acciones button { width: 100%; min-width: 0; padding: 10px 12px; font-size: 12px; line-height: 18px; border: 1px solid transparent; border-radius: 10px; }
    .confirmacion-meteorologica .confirmacion-acciones button:first-child { border-color: #cbd5e1; background: white; }
    @media (max-width: 479.98px) {
      .confirmacion-meteorologica .confirmacion-cuerpo { padding: 20px; }
      .confirmacion-meteorologica h2 { font-size: 18px; line-height: 25px; }
      .confirmacion-meteorologica .confirmacion-acciones { grid-template-columns: minmax(0, 1fr); padding: 12px 20px; gap: 8px; }
    }
    :host-context(app-operator-layout) .confirmacion-dialogo { max-height: calc(100dvh - 32px); overflow: hidden; }
    :host-context(app-operator-layout) .confirmacion-panel { display: flex; flex-direction: column; max-height: calc(100dvh - 32px); min-width: 0; }
    :host-context(app-operator-layout) .confirmacion-cuerpo { min-height: 0; overflow-y: auto; overscroll-behavior: contain; overflow-wrap: anywhere; }
    :host-context(app-operator-layout) .confirmacion-acciones { flex-shrink: 0; }
    :host-context(app-operator-layout) .confirmacion-acciones button { min-height: 44px; max-width: 100%; overflow-wrap: anywhere; }
    @media (max-width: 767.98px) {
      :host-context(app-operator-layout) .confirmacion-cuerpo { padding: 20px; }
      :host-context(app-operator-layout) .confirmacion-acciones { flex-direction: column; align-items: stretch; padding: 12px 20px; gap: 8px; }
      :host-context(app-operator-layout) .confirmacion-acciones button { width: 100%; }
    }
  `
})
export class ConfirmacionModal implements OnDestroy {
  readonly identificador = input('confirmacion');
  readonly confirmarDeshabilitado = input(false);
  readonly contenidoDesplazable = input(false);
  readonly iconoMeteorologico = input(false);
  readonly servicio = inject(ConfirmacionService);
  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  constructor() {
    effect(() => {
      const dialogo = this.dialogo()?.nativeElement;
      if (!dialogo) return;
      if (this.servicio.solicitud() && !dialogo.open) dialogo.showModal();
      else if (!this.servicio.solicitud() && dialogo.open) dialogo.close();
    });
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(evento => {
      if (evento instanceof NavigationStart) this.servicio.responder(false);
    });
  }

  ngOnDestroy(): void { this.servicio.responder(false); }
}
