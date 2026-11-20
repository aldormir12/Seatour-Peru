import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ConfirmacionModal } from '../confirmacion-modal/confirmacion-modal';
import { ConfirmacionService } from '../../services/confirmacion.service';

export interface AdvertenciaProgramacionMeteorologica {
  filaId: number;
  numero: number;
  fecha: string;
  hora: string;
  factores: string[];
  motivos: string[];
  simulada?: boolean;
}

@Component({
  selector: 'app-confirmacion-programacion-meteorologica',
  standalone: true,
  imports: [FormsModule, ConfirmacionModal],
  // Modal independiente: la confirmación global no puede omitir esta casilla.
  providers: [ConfirmacionService],
  template: `
    <app-confirmacion-modal identificador="advertencias-programacion" [contenidoDesplazable]="true"
      [iconoMeteorologico]="true" [confirmarDeshabilitado]="!aceptada()">
      <div class="meteorologia-confirmacion mt-5 min-w-0 space-y-4">
        <div class="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <p class="min-w-0 text-sm font-semibold leading-5 text-slate-800">{{ tour }}</p>
          @if (hayDatosDemo()) { <p class="text-[10px] text-slate-500">Modo demo · Datos ficticios</p> }
        </div>
        <ul class="meteorologia-salidas min-w-0" aria-label="Salidas con condiciones desfavorables">
          @for (salida of advertencias; track salida.filaId) {
            <li class="min-w-0">
              <div class="mb-2 flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <p class="text-[11px] font-medium text-slate-500">Salida {{ salida.numero }}</p>
              <p class="text-xs font-semibold tabular-nums text-slate-800">
                {{ fechaLegible(salida.fecha) }} · {{ salida.hora }} <span class="text-xs font-normal text-slate-500">(Lima)</span>
              </p>
              </div>
              <div class="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-3">
              <p class="flex items-center gap-2 text-sm font-semibold text-amber-900">
                <span aria-hidden="true" class="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500"></span>
                Condiciones desfavorables
              </p>
              <ul class="meteorologia-factores mt-2" aria-label="Factores afectados">
                @for (factor of factoresVisibles(salida); track factor.codigo) {
                  <li class="flex min-w-0 items-center gap-1.5 text-[11px] font-medium leading-5 text-amber-900">
                    <svg class="h-4 w-4 shrink-0 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path [attr.d]="factor.icono" />
                    </svg>
                    <span class="min-w-0">{{ factor.nombre }}</span>
                  </li>
                }
              </ul>
              </div>
              <details class="mt-1 text-xs text-slate-600">
                <summary class="min-h-11 cursor-pointer content-center py-2 font-medium text-slate-500 hover:text-sky-700 focus-visible:outline-2 focus-visible:outline-sky-600">Ver detalles meteorológicos</summary>
                <ul class="list-disc space-y-2 pl-4 leading-5">
                  @for (motivo of salida.motivos; track $index) { <li>{{ motivo }}</li> }
                </ul>
              </details>
            </li>
          }
        </ul>
        <label class="flex cursor-pointer items-start gap-3 border-t border-slate-200 pt-4 text-xs leading-5 text-slate-700">
          <input type="checkbox" name="aceptacionMeteorologica" [ngModel]="aceptada()"
            (ngModelChange)="aceptada.set($event)" [ngModelOptions]="{standalone: true}"
            class="mt-1 h-4 w-4 shrink-0 accent-amber-600" />
          <span class="min-w-0">He revisado las advertencias meteorológicas y deseo continuar con la programación</span>
        </label>
        <p class="text-[11px] leading-5 text-slate-500">Aviso informativo. No constituye autorización de navegación.</p>
      </div>
    </app-confirmacion-modal>
  `,
  styles: `
    .meteorologia-confirmacion { overflow-wrap: break-word; }
    .meteorologia-salidas > li + li { margin-top: 12px; padding-top: 12px; border-top: 1px solid #e2e8f0; }
    .meteorologia-factores { display: flex; flex-wrap: wrap; gap: 4px 16px; }
  `
})
export class ConfirmacionProgramacionMeteorologica {
  private readonly confirmacion = inject(ConfirmacionService);
  readonly aceptada = signal(false);
  advertencias: AdvertenciaProgramacionMeteorologica[] = [];
  tour = '';

  hayDatosDemo(): boolean { return this.advertencias.some(salida => salida.simulada); }

  private readonly etiquetasFactores: Record<string, { nombre: string; icono: string }> = {
    OLEAJE_MAXIMO: {
      nombre: 'Oleaje elevado',
      icono: 'M3 7c2-2 4 2 6 0s4 2 6 0 4 2 6 0M3 12c2-2 4 2 6 0s4 2 6 0 4 2 6 0M3 17c2-2 4 2 6 0s4 2 6 0 4 2 6 0'
    },
    VIENTO_MAXIMO: {
      nombre: 'Viento fuerte',
      icono: 'M3 8h12a3 3 0 1 0-3-3M3 12h16a2 2 0 1 1-2 2M3 16h6a3 3 0 1 1-3 3'
    },
    VISIBILIDAD_MINIMA: {
      nombre: 'Visibilidad reducida',
      icono: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0'
    }
  };

  factoresVisibles(salida: AdvertenciaProgramacionMeteorologica) {
    // Solo presenta las variables que el backend ya marcó fuera de la referencia favorable.
    // No deduce riesgos a partir de textos ni compara valores con umbrales propios.
    return [...new Set(salida.factores)].flatMap(codigo => {
      const etiqueta = this.etiquetasFactores[codigo];
      return etiqueta ? [{ codigo, ...etiqueta }] : [];
    });
  }

  fechaLegible(fecha: string): string {
    const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : fecha;
  }

  async confirmar(tour: string, advertencias: AdvertenciaProgramacionMeteorologica[]): Promise<boolean> {
    this.aceptada.set(false);
    this.tour = tour;
    this.advertencias = advertencias;
    try {
      const continuar = await this.confirmacion.confirmar({
        titulo: 'Revisa las condiciones de esta salida',
        mensaje: 'Comprueba los factores señalados antes de continuar.',
        variante: 'warning', textoConfirmar: 'Continuar con la programación', textoCancelar: 'Volver al formulario'
      });
      return continuar && this.aceptada();
    } finally {
      // La aceptación sirve una sola vez, incluso si después falla el guardado.
      this.aceptada.set(false);
    }
  }

  invalidar(): void {
    this.aceptada.set(false);
    this.confirmacion.responder(false);
  }
}
