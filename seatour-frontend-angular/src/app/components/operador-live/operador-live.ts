import { Component, effect, inject, input } from '@angular/core';
import { LiveService } from '../../services/live.service';
import type { SalidaProgramada } from '../../services/salidas.service';
import { LiveChat } from '../live-chat/live-chat';

@Component({
  selector: 'app-operador-live',
  standalone: true,
  imports: [LiveChat],
  providers: [LiveService],
  template: `
    @if (salida().estado === 'EN_CURSO') {
      <section class="live-panel mb-6 border border-slate-200 bg-white p-4" aria-label="SeaTour Live">
        <h2>SeaTour Live</h2>
        <p class="text-slate-500" role="status" aria-live="polite">
          @if (live.audiencia.estado() === 'RECONECTANDO') {
            Audiencia: reconectando…
          } @else if (live.audiencia.estado() === 'CONECTADA') {
            {{ live.audiencia.espectadores() }} {{ live.audiencia.espectadores() === 1 ? 'espectador conectado' : 'espectadores conectados' }}
            · Sala conectada
          } @else {
            Audiencia no disponible · Sin conexión a la sala
          }
        </p>
        <div class="live-contenido">
        <div class="live-video">
        @if (!live.transmitiendo() && !live.conectando()) {
          <button type="button" (click)="iniciar()" [disabled]="bloqueado()"
            class="live-control border px-3 py-2 disabled:opacity-50">Iniciar transmisión</button>
        } @else {
          <p role="status">
            {{ live.conectando() ? 'Conectando cámara y micrófono...' :
               live.reconectando() ? 'Reconectando...' : 'Transmitiendo video y audio' }}
          </p>
          <button type="button" (click)="live.finalizar()" class="live-control border px-3 py-2">
            {{ live.conectando() ? 'Cancelar conexión' : 'Finalizar transmisión' }}
          </button>
        }
        <video [srcObject]="live.preview()" [hidden]="!live.preview()"
          [muted]="true" autoplay playsinline aria-label="Preview local de la cámara"
          class="live-preview mt-3 w-full max-w-sm"></video>
        @if (live.error()) { <p role="alert">{{ live.error() }}</p> }
        </div>
        <app-live-chat [servicio]="live.comentarios" />
        </div>
      </section>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .live-panel { min-width: 0; border-radius: 16px; overflow-wrap: anywhere; container-type: inline-size; }
    .live-contenido { display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
    .live-video { min-width: 0; }
    @container (min-width: 760px) {
      .live-contenido { grid-template-columns: minmax(0, 1fr) minmax(280px, 340px); align-items: start; }
      .live-preview { max-width: 100%; }
    }
    .live-panel h2 { margin-bottom: 12px; font-size: 16px; font-weight: 600; }
    .live-panel p { margin-block: 10px; font-size: 13px; line-height: 1.6; }
    .live-control { min-height: 44px; max-width: 100%; border-radius: 10px; font-size: 14px; line-height: 1.4; cursor: pointer; }
    .live-control:focus-visible { outline: 2px solid #0d9488; outline-offset: 3px; }
    .live-preview { height: auto; aspect-ratio: 16 / 9; max-height: min(360px, 48dvh); object-fit: contain; border-radius: 12px; background: #020617; }
    .live-preview:not([hidden]) { display: block; }
    @media (max-width: 767.98px) {
      .live-control { width: 100%; }
      .live-preview { max-width: 100%; }
    }
  `
})
export class OperadorLive {
  readonly salida = input.required<SalidaProgramada>();
  readonly bloqueado = input(false);
  readonly live = inject(LiveService);

  constructor() {
    let salidaId: number | undefined;
    effect(() => {
      const salida = this.salida();
      if (salida.estado !== 'EN_CURSO' ||
          (salidaId !== undefined && salidaId !== salida.id)) {
        void this.live.finalizar();
      }
      salidaId = salida.id;
    });
  }

  iniciar(): void {
    if (!this.bloqueado() && this.salida().estado === 'EN_CURSO') {
      void this.live.iniciar(this.salida());
    }
  }
}
