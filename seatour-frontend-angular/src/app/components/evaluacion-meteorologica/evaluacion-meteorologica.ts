import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, Input, OnChanges, PLATFORM_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { finalize, Subscription, switchMap, timer } from 'rxjs';
import { SalidasService } from '../../services/salidas.service';
import { OceanService } from '../../services/ocean.service';
import type { DestinatariosMeteorologicos, EvaluacionMeteorologicaRespuesta } from '../../services/evaluacion-meteorologica.models';
import { AuthService } from '../../services/auth.service';
import { NotificacionesService } from '../../services/notificaciones.service';
import { SimulacionMeteorologicaService } from '../../services/simulacion-meteorologica.service';
import { esEvaluacionSimulada } from '../../services/evaluacion-meteorologica.models';

/** Presentación informativa compartida: no emite validaciones ni acciones operativas. */
@Component({
  selector: 'app-evaluacion-meteorologica',
  standalone: true,
  host: { class: 'block min-w-0' },
  templateUrl: './evaluacion-meteorologica.html'
})
export class EvaluacionMeteorologica implements OnChanges {
  @Input() salidaId: number | null = null;
  @Input() tourId: number | null = null;
  @Input() fecha = '';
  @Input() horaSalida = '';
  @Input() automatica = true;
  @Input() compacta = false;

  readonly ocean = inject(OceanService);
  private readonly simulacion = inject(SimulacionMeteorologicaService);
  readonly esSimulada = esEvaluacionSimulada;
  readonly resultado = signal<EvaluacionMeteorologicaRespuesta | null>(null);
  readonly estado = signal<'SIN_CONSULTAR' | 'SIN_DATOS' | 'CARGANDO' | 'ERROR' | 'DISPONIBLE'>('SIN_CONSULTAR');
  readonly error = signal('');
  readonly destinatarios = signal<DestinatariosMeteorologicos | null>(null);
  readonly preparandoAvisos = signal(false);
  readonly emitiendoAvisos = signal(false);
  readonly mensajeAvisos = signal('');
  administradorResponsableId: number | null = null;
  private readonly auth = inject(AuthService);
  readonly modoOperador = computed(() => this.auth.usuario()?.rol === 'OPERADOR');
  private readonly notificaciones = inject(NotificacionesService);
  private consultaDestinatarios?: Subscription;
  private accionAvisos?: Subscription;
  private readonly salidas = inject(SalidasService);
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private consulta?: Subscription;
  private clave = '';
  private activada = false;

  constructor() {
    effect(() => {
      this.simulacion.revision();
      untracked(() => this.ngOnChanges());
    });
    inject(DestroyRef).onDestroy(() => {
      this.consulta?.unsubscribe();
      this.consultaDestinatarios?.unsubscribe();
      this.accionAvisos?.unsubscribe();
    });
  }

  ngOnChanges(): void {
    const clave = `${this.salidaId}:${this.tourId}:${this.fecha}:${this.horaNormalizada()}:${this.automatica}:${this.modoOperador()}:${this.simulacion.revision()}`;
    if (clave === this.clave) return;
    this.clave = clave;
    this.consultaDestinatarios?.unsubscribe();
    this.accionAvisos?.unsubscribe();
    this.destinatarios.set(null);
    this.administradorResponsableId = null;
    this.mensajeAvisos.set('');
    this.cargar();
  }

  private horaNormalizada(hora = this.horaSalida): string {
    return hora.length === 5 ? `${hora}:00` : hora;
  }

  private datosValidos(): boolean {
    if (this.salidaId !== null) return Number.isInteger(this.salidaId) && this.salidaId > 0;
    if (!this.tourId || !Number.isInteger(this.tourId) || this.tourId <= 0
      || !/^\d{4}-\d{2}-\d{2}$/.test(this.fecha)
      || !/^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(this.horaNormalizada())) return false;
    const fecha = new Date(`${this.fecha}T00:00:00Z`);
    return Number.isFinite(fecha.getTime()) && fecha.toISOString().slice(0, 10) === this.fecha;
  }

  cargar(manual = false): void {
    if (this.emitiendoAvisos()) return;
    this.consulta?.unsubscribe();
    this.resultado.set(null);
    this.error.set('');
    if (manual) this.activada = true;
    if (!this.datosValidos()) { this.estado.set('SIN_DATOS'); return; }
    if (!this.navegador || (!this.automatica && !this.activada && !this.modoOperador())) {
      this.estado.set('SIN_CONSULTAR');
      return;
    }
    this.estado.set('CARGANDO');
    const clave = this.clave;
    const { salidaId, tourId, fecha } = this;
    const hora = this.horaNormalizada();
    this.consulta = timer(manual ? 0 : 450).pipe(
      switchMap(() => salidaId !== null ? this.salidas.evaluarMeteorologia(salidaId)
        : this.salidas.previsualizarEvaluacion(tourId!, fecha, hora))
    ).subscribe({
      next: evaluacion => {
        if (clave !== this.clave) return;
        if ((tourId !== null && evaluacion.tourId !== tourId)
          || (fecha && evaluacion.fecha !== fecha)
          || (hora && this.horaNormalizada(evaluacion.horaSalida) !== hora)) {
          this.error.set('El horario de la salida cambió durante la consulta. Vuelve a consultar la evaluación.');
          this.estado.set('ERROR');
          return;
        }
        this.resultado.set(evaluacion);
        this.estado.set('DISPONIBLE');
      },
      error: () => {
        if (clave !== this.clave) return;
        this.error.set('No se pudo consultar la evaluación meteorológica. Puedes continuar y reintentar.');
        this.estado.set('ERROR');
      }
    });
  }

  prepararAvisos(): void {
    if (this.modoOperador() || !this.salidaId || this.preparandoAvisos() || this.emitiendoAvisos()) return;
    this.preparandoAvisos.set(true);
    this.mensajeAvisos.set('');
    const clave = this.clave;
    this.consultaDestinatarios = this.salidas.destinatariosMeteorologicos(this.salidaId).pipe(
      finalize(() => this.preparandoAvisos.set(false))
    ).subscribe({
      next: destinatarios => {
        if (clave !== this.clave) return;
        this.destinatarios.set(destinatarios);
        this.administradorResponsableId = destinatarios.administradores.length === 1 ? destinatarios.administradores[0].id : null;
      },
      error: () => { if (clave === this.clave) this.mensajeAvisos.set('No se pudieron consultar los destinatarios autorizados. Vuelve a intentar.'); }
    });
  }

  seleccionarAdministrador(valor: string): void {
    if (this.modoOperador()) return;
    const id = Number(valor);
    this.administradorResponsableId = this.destinatarios()?.administradores.some(a => a.id === id) ? id : null;
  }

  actualizarConAvisos(): void {
    if (this.modoOperador() || !this.salidaId || !this.administradorResponsableId || this.emitiendoAvisos() || this.estado() === 'CARGANDO') return;
    const clave = this.clave;
    this.consulta?.unsubscribe();
    this.emitiendoAvisos.set(true);
    this.mensajeAvisos.set('');
    this.accionAvisos = this.salidas.actualizarMeteorologiaConAvisos(this.salidaId, this.administradorResponsableId).pipe(
      finalize(() => this.emitiendoAvisos.set(false))
    ).subscribe({
      next: respuesta => {
        if (clave !== this.clave) return;
        const e = respuesta.evaluacion;
        if ((this.tourId !== null && e.tourId !== this.tourId) || (this.fecha && e.fecha !== this.fecha)
          || (this.horaSalida && this.horaNormalizada(e.horaSalida) !== this.horaNormalizada())) {
          this.resultado.set(null);
          this.estado.set('ERROR');
          this.error.set('El horario cambió. Abre de nuevo el detalle para consultar los datos actuales.');
        } else {
          this.resultado.set(e);
          this.estado.set('DISPONIBLE');
          this.error.set('');
        }
        this.mensajeAvisos.set(respuesta.mensaje);
        this.destinatarios.update(d => d ? { ...d, operador: respuesta.destinatarios.find(p => p.rol === 'OPERADOR') ?? null } : d);
        const usuario = this.auth.usuario();
        if (usuario && respuesta.nuevos > 0) this.notificaciones.solicitarRefrescoContador(usuario.id);
      },
      error: () => {
        if (clave === this.clave) this.mensajeAvisos.set('No se pudo confirmar la actualización con avisos. Revisa destinatarios y horario; un reintento no duplica la misma condición.');
      }
    });
  }

  cobertura() {
    const e = this.resultado();
    if (!e) return 'NO_DISPONIBLE' as const;
    return e.datos.estado === 'DESACTUALIZADO' ? 'DESACTUALIZADO' as const : this.ocean.estado(e.datos);
  }

  insuficiente(): boolean {
    return this.cobertura() !== 'COMPLETO' || this.resultado()?.clasificacion === 'INDETERMINADA';
  }

  indicadorOperador(): 'FAVORABLE' | 'DESFAVORABLE' | 'NO_DISPONIBLE' {
    if (this.estado() !== 'DISPONIBLE' || this.insuficiente()) return 'NO_DISPONIBLE';
    switch (this.resultado()?.clasificacion) {
      case 'ORIENTATIVA_IDEAL':
      case 'ORIENTATIVA_FAVORABLE': return 'FAVORABLE';
      case 'MENOS_FAVORABLE': return 'DESFAVORABLE';
      default: return 'NO_DISPONIBLE';
    }
  }

  etiquetaOperador(): string {
    return { FAVORABLE: 'Condiciones favorables', DESFAVORABLE: 'Condiciones desfavorables',
      NO_DISPONIBLE: 'Pronóstico no disponible' }[this.indicadorOperador()];
  }

  explicacionOperador(): string {
    if (this.indicadorOperador() === 'NO_DISPONIBLE') {
      if (this.estado() === 'ERROR') return 'No se pudo consultar el pronóstico de esta salida.';
      return this.cobertura() === 'DESACTUALIZADO' ? 'La información meteorológica está desactualizada.'
        : 'No hay información completa para valorar todo el recorrido.';
    }
    const etiquetas: Record<string, string> = {
      VIENTO_MAXIMO: 'viento intenso', OLEAJE_MAXIMO: 'oleaje elevado', VISIBILIDAD_MINIMA: 'visibilidad reducida'
    };
    const motivos = this.resultado()?.mediciones.filter(m => m.resultado === 'FUERA_REFERENCIA_FAVORABLE')
      .map(m => etiquetas[m.variable]).filter(Boolean) ?? [];
    return motivos.length ? `Se prevén ${motivos.join(', ')} durante el recorrido.`
      : 'Las condiciones del recorrido están fuera de las referencias favorables.';
  }

  clasificacion(): string {
    const e = this.resultado();
    if (!e || this.insuficiente()) return 'Evaluación indeterminada · información insuficiente';
    return { ORIENTATIVA_IDEAL: 'Condiciones ideales orientativas', ORIENTATIVA_FAVORABLE: 'Condiciones favorables orientativas',
      MENOS_FAVORABLE: 'Condiciones menos favorables', INDETERMINADA: 'Evaluación indeterminada' }[e.clasificacion];
  }

  etiquetaSencilla(): string {
    if (this.insuficiente()) return 'Información insuficiente';
    return this.resultado()?.clasificacion === 'MENOS_FAVORABLE' ? 'Condiciones desfavorables' : 'Condiciones favorables';
  }

  resumenSencillo(): string {
    if (this.insuficiente()) {
      return this.cobertura() === 'DESACTUALIZADO'
        ? 'El pronóstico está desactualizado. No permite valorar todo el recorrido.'
        : 'Faltan datos para valorar todo el recorrido.';
    }
    if (this.resultado()?.clasificacion !== 'MENOS_FAVORABLE') return 'Pronóstico completo para el recorrido previsto.';
    const etiquetas: Record<string, string> = {
      VIENTO_MAXIMO: 'Viento fuerte', OLEAJE_MAXIMO: 'Oleaje elevado', VISIBILIDAD_MINIMA: 'Visibilidad reducida'
    };
    const motivos = this.resultado()?.mediciones
      .filter(m => m.resultado === 'FUERA_REFERENCIA_FAVORABLE')
      .map(m => etiquetas[m.variable]).filter(Boolean) ?? [];
    return motivos.length ? motivos.join(' · ')
      : 'Revisa los detalles meteorológicos del recorrido.';
  }

  motivoPrincipal(e: EvaluacionMeteorologicaRespuesta): string {
    if (this.insuficiente()) return 'La cobertura o vigencia no permite concluir condiciones favorables para todo el recorrido.';
    // Resume la comparación devuelta por el backend; no aplica umbrales en Angular.
    const medicion = e.mediciones.find(m => m.resultado === 'FUERA_REFERENCIA_FAVORABLE')
      ?? e.mediciones.find(m => m.resultado === 'DENTRO_REFERENCIA_FAVORABLE') ?? e.mediciones[0];
    return e.motivos.find(m => medicion && m.startsWith(`${medicion.variable}:`)) ?? e.motivos[0] ?? '';
  }

  /** Textos de presentación: se leen los resultados existentes, sin volver a evaluar valores. */
  descripcionMedicion(variable: string): string {
    const medicion = this.resultado()?.mediciones.find(m => m.variable === variable);
    if (medicion?.valor == null || !Number.isFinite(medicion.valor)) return 'Dato no disponible.';
    if (this.insuficiente() || medicion.resultado === 'NO_EVALUABLE') return 'Sin información suficiente para valorar esta condición.';
    if (medicion.resultado === 'FUERA_REFERENCIA_FAVORABLE') {
      return ({ VIENTO_MAXIMO: 'Viento fuerte.', OLEAJE_MAXIMO: 'Oleaje elevado.',
        VISIBILIDAD_MINIMA: 'Visibilidad reducida.' } as Record<string, string>)[variable] ?? 'Requiere atención.';
    }
    return medicion.resultado === 'DENTRO_REFERENCIA_IDEAL' || medicion.resultado === 'DENTRO_REFERENCIA_FAVORABLE'
      ? 'Dentro de la referencia favorable.' : 'Sin valoración disponible.';
  }

  coberturaLegible(): string {
    switch (this.cobertura()) {
      case 'COMPLETO': return 'Información completa para el recorrido previsto.';
      case 'PARCIAL': return 'Faltan datos de parte del recorrido. La evaluación no es concluyente.';
      case 'DESACTUALIZADO': return 'La información está desactualizada. Actualiza la evaluación antes de interpretarla.';
      default: return 'No hay información suficiente para valorar todo el recorrido.';
    }
  }

  valor(valor: number | null, unidad: string): string {
    return valor === null || !Number.isFinite(valor) ? 'No disponible'
      : `${valor.toLocaleString('es-PE', { maximumFractionDigits: 1 })} ${unidad}`;
  }

  presentarMotivo(texto: string): string {
    const etiquetas: Record<string, string> = {
      OLEAJE_MAXIMO: 'Oleaje máximo', VIENTO_MAXIMO: 'Viento máximo', VISIBILIDAD_MINIMA: 'Visibilidad mínima',
      DENTRO_REFERENCIA_IDEAL: 'dentro de la referencia ideal',
      DENTRO_REFERENCIA_FAVORABLE: 'dentro de la referencia favorable',
      FUERA_REFERENCIA_FAVORABLE: 'fuera de la referencia favorable'
    };
    for (const [codigo, etiqueta] of Object.entries(etiquetas)) texto = texto.replaceAll(codigo, etiqueta);
    const actividad = this.resultado()?.actividadMaritima;
    return actividad ? texto.replaceAll(actividad.codigo, actividad.nombre) : texto;
  }
}
