import { Component, inject, signal } from '@angular/core';
import { SimulacionMeteorologicaService } from '../../services/simulacion-meteorologica.service';
import { ConfirmacionModal } from '../confirmacion-modal/confirmacion-modal';
import { ConfirmacionService } from '../../services/confirmacion.service';

@Component({
  selector: 'app-simulacion-meteorologica', standalone: true,
  imports: [ConfirmacionModal], providers: [ConfirmacionService],
  template: `
    <app-confirmacion-modal identificador="activar-simulacion-meteorologica" [contenidoDesplazable]="true">
      <dl class="mt-4 space-y-2 text-sm text-slate-600">
        <div class="flex flex-wrap justify-between gap-2"><dt>Duración</dt><dd class="font-semibold text-slate-800">7 días</dd></div>
        <div class="flex flex-wrap justify-between gap-2"><dt>Alcance</dt><dd class="font-semibold text-slate-800">Solo salidas de demostración</dd></div>
        <div class="flex flex-wrap justify-between gap-2"><dt>Notificaciones</dt><dd class="font-semibold text-slate-800">Automáticas para ADMIN</dd></div>
      </dl>
    </app-confirmacion-modal>
    @if (simulacion.disponible()) {
      <section class="simulacion-panel" aria-label="Simulación meteorológica del modo demo">
        <h3 class="simulacion-titulo">Simulación meteorológica</h3>
        <div class="simulacion-control">
          <p class="simulacion-descripcion">Clima ficticio · 7 días</p>
            <button type="button" role="switch" (click)="alternar()" [attr.aria-checked]="simulacion.activa()"
              [attr.aria-expanded]="simulacion.activa()" [attr.aria-busy]="simulacion.ocupada()"
              aria-label="Simulación meteorológica" [disabled]="simulacion.ocupada() || confirmando()"
              class="simulacion-interruptor">
              <span class="simulacion-pista" aria-hidden="true"><span class="simulacion-pulgar"></span></span>
            </button>
        </div>
        @if (simulacion.activa()) {
          <div class="simulacion-detalle">
            <span class="simulacion-etiqueta">SIMULACIÓN ACTIVA</span>
            <p class="simulacion-periodo" aria-label="Periodo de siete días en Lima">
              <span>{{ fecha(simulacion.estado()?.fechaInicio) }}</span><span aria-hidden="true">–</span><span>{{ fecha(simulacion.estado()?.fechaFin) }}</span>
            </p>
            <p class="simulacion-cantidad"><strong>{{ simulacion.estado()?.salidasComprendidas ?? 0 }}</strong> salidas demo afectadas</p>
          </div>
        }
        @if (simulacion.mensaje().startsWith('No se pudo')) { <p role="alert" class="simulacion-error">{{ simulacion.mensaje() }}</p> }
      </section>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .simulacion-panel { margin-top: 12px; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 12px; background: #f8fafc; color: #334155; box-shadow: 0 1px 2px rgb(15 23 42 / .04); }
    .simulacion-titulo { margin: 0; font-size: 12px; line-height: 18px; font-weight: 650; word-break: normal; overflow-wrap: normal; hyphens: none; text-wrap: balance; }
    .simulacion-control { display: grid; grid-template-columns: minmax(0, 1fr) 44px; align-items: center; gap: 4px; }
    .simulacion-descripcion { margin: 0; font-size: 11px; line-height: 16px; color: #64748b; }
    .simulacion-interruptor { display: inline-flex; align-items: center; justify-content: flex-end; width: 44px; height: 44px; padding: 0; border: 0; border-radius: 6px; background: transparent; cursor: pointer; }
    .simulacion-pista { display: flex; align-items: center; width: 34px; height: 20px; padding: 2px; border-radius: 999px; background: #cbd5e1; transition: background-color .18s ease; }
    .simulacion-pulgar { width: 16px; height: 16px; border-radius: 50%; background: white; box-shadow: 0 1px 2px rgb(15 23 42 / .15); transition: transform .18s ease; }
    .simulacion-interruptor[aria-checked='true'] .simulacion-pista { background: #0284c7; }
    .simulacion-interruptor[aria-checked='true'] .simulacion-pulgar { transform: translateX(14px); }
    .simulacion-interruptor:focus-visible { outline: 2px solid #0284c7; outline-offset: 2px; }
    .simulacion-interruptor:disabled { opacity: .5; cursor: wait; }
    .simulacion-detalle { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid #e2e8f0; animation: desplegar .18s ease-out; }
    .simulacion-etiqueta { justify-self: start; font-size: 9px; line-height: 16px; font-weight: 700; letter-spacing: .03em; color: #92400e; }
    .simulacion-periodo { display: flex; flex-wrap: wrap; gap: 2px 4px; margin: 0; font-size: 10px; line-height: 16px; font-variant-numeric: tabular-nums; }
    .simulacion-periodo span { white-space: nowrap; }
    .simulacion-cantidad { margin: 0; font-size: 11px; line-height: 16px; color: #64748b; }
    .simulacion-cantidad strong { color: #334155; font-weight: 650; }
    .simulacion-error { margin: 6px 0 0; font-size: 11px; line-height: 16px; color: #92400e; overflow-wrap: break-word; }
    @keyframes desplegar { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }
    @media (prefers-reduced-motion: reduce) { .simulacion-detalle { animation: none; } .simulacion-pista, .simulacion-pulgar { transition: none; } }
  `
})
export class SimulacionMeteorologica {
  readonly simulacion = inject(SimulacionMeteorologicaService);
  readonly confirmando = signal(false);
  private readonly confirmacion = inject(ConfirmacionService);

  async alternar(): Promise<void> {
    if (this.simulacion.ocupada() || this.confirmando()) return;
    if (this.simulacion.activa()) { this.simulacion.cambiar(false); return; }
    this.confirmando.set(true);
    try {
      const aceptado = await this.confirmacion.confirmar({
        titulo: '¿Simular condiciones adversas?',
        mensaje: 'Se aplicará un escenario meteorológico ficticio a las salidas demo programadas durante los próximos siete días y se generarán avisos internos para el administrador',
        variante: 'warning', textoCancelar: 'Cancelar', textoConfirmar: 'Activar simulación'
      });
      if (aceptado) this.simulacion.cambiar(true);
    } finally { this.confirmando.set(false); }
  }

  fecha(valor: string | null | undefined): string {
    if (!valor) return '—';
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : valor;
  }
}
