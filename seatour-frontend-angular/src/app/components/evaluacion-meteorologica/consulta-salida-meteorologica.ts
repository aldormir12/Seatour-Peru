import { isPlatformBrowser } from '@angular/common';
import { Component, ElementRef, PLATFORM_ID, effect, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { distinctUntilChanged, map } from 'rxjs';
import { SalidaProgramada, SalidasService } from '../../services/salidas.service';
import { EvaluacionMeteorologica } from './evaluacion-meteorologica';
import { SimulacionMeteorologicaService } from '../../services/simulacion-meteorologica.service';

/** Detalle administrativo de lectura, independiente de los formularios y acciones de programación. */
@Component({
  selector: 'app-consulta-salida-meteorologica', standalone: true, imports: [EvaluacionMeteorologica],
  template: `
    <dialog #dialogo (cancel)="$event.preventDefault(); cerrar()"
      aria-label="Detalle meteorológico de la salida" class="m-auto max-h-[90dvh] w-[min(640px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border-0 bg-white p-5 text-slate-700 shadow-xl backdrop:bg-slate-950/50">
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-bold">Detalle de salida · evaluación meteorológica</h2>
        <button type="button" (click)="cerrar()" class="min-h-11 px-3" aria-label="Cerrar detalle">×</button>
      </div>
      @if (cargando()) { <p role="status" class="py-4">Cargando salida…</p> }
      @if (error()) { <p role="status" class="py-4 text-amber-800">{{ error() }}</p> }
      @if (salida(); as s) {
        <h3 class="mt-3 font-semibold">{{ s.tourNombre }} · #{{ s.id }}</h3>
        <p class="mt-1 text-sm">{{ s.fecha }} · {{ s.horaSalida }} (Lima) · {{ estado(s.estado) }}</p>
        <p class="mt-1 text-sm">Operador: {{ s.operadorNombre || 'Sin asignar' }} {{ s.operadorApellido || '' }} · {{ s.embarcacionNombre }}</p>
        <app-evaluacion-meteorologica [salidaId]="s.id" [tourId]="s.tourId" [fecha]="s.fecha" [horaSalida]="s.horaSalida" [automatica]="simulacion.activa() && s.esDemo" />
      }
    </dialog>`
})
export class ConsultaSalidaMeteorologica {
  readonly simulacion = inject(SimulacionMeteorologicaService);
  readonly salida = signal<SalidaProgramada | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly api = inject(SalidasService);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly id = toSignal(this.route.queryParamMap.pipe(map(p => p.get('salidaMeteorologica')), distinctUntilChanged()), { initialValue: null });

  constructor() {
    effect(onCleanup => {
      const id = this.id();
      this.salida.set(null);
      this.error.set('');
      this.cargando.set(false);
      if (!this.navegador || id === null) return;
      if (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id))) {
        this.error.set('El identificador de salida no es válido.');
        return;
      }
      this.cargando.set(true);
      const consulta = this.api.obtenerPorId(Number(id)).subscribe({
        next: salida => { this.salida.set(salida); this.cargando.set(false); },
        error: () => { this.error.set('La salida no está disponible.'); this.cargando.set(false); }
      });
      onCleanup(() => consulta.unsubscribe());
    });
    effect(() => {
      const id = this.id();
      const dialogo = this.dialogo()?.nativeElement;
      if (!this.navegador || !dialogo) return;
      if (id !== null && !dialogo.open) dialogo.showModal();
      else if (id === null && dialogo.open) dialogo.close();
    });
  }

  cerrar(): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { salidaMeteorologica: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  estado(valor: string): string {
    return ({ PROGRAMADA: 'Programada', EN_CURSO: 'En curso', COMPLETADA: 'Completada',
      CANCELADA: 'Cancelada', NO_REALIZADA: 'No realizada' } as Record<string, string>)[valor] ?? valor;
  }
}
