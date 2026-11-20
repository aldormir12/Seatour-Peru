import { compararSalidas } from '../../services/orden-listados';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  Component,
  DestroyRef,
  computed,
  effect,
  untracked,
  inject,
  linkedSignal,
  signal,
  viewChild,
  viewChildren
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { ConsultaSalidaMeteorologica } from '../evaluacion-meteorologica/consulta-salida-meteorologica';
import { CalendarioSalidas } from './calendario-salidas';
import { EvaluacionMeteorologica } from '../evaluacion-meteorologica/evaluacion-meteorologica';
import { AdvertenciaProgramacionMeteorologica, ConfirmacionProgramacionMeteorologica } from '../evaluacion-meteorologica/confirmacion-programacion-meteorologica';
import { forkJoin, of, Subscription, switchMap, timer } from 'rxjs';
import { ModoDemoService } from '../../services/modo-demo.service';
import { SimulacionMeteorologicaService } from '../../services/simulacion-meteorologica.service';
import { esEvaluacionSimulada } from '../../services/evaluacion-meteorologica.models';

import {
  EstadoSalida,
  SalidaProgramada,
  SalidaSolicitud,
  SalidasService,
  EmbarcacionActivaSalida,
  DisponibilidadRecursos,
  OperadorDisponibilidad,
  EmbarcacionDisponibilidad,
  RecursoDisponibilidad
} from '../../services/salidas.service';

import {
  Tour,
  Tours
} from '../../services/tours';

import { ToastService } from '../../services/toast.service';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { AuthService } from '../../services/auth.service';

import {
  UsuariosService
} from '../../services/usuarios.service';

import type {
  UsuarioAdministrable
} from '../../services/usuarios.service';


interface FormularioSalida {
  motivoReprogramacion: string;
  tourId: number | null;
  embarcacionId: number | null;
  operadorId: number | null;
  fecha: string;
  horaSalida: string;
  cuposDisponibles: number | null;
}

interface FilaSalida {
  id: number;
  fecha: string;
  horaSalida: string;
  operadorId: number | null;
  embarcacionId: number | null;
}

interface DisponibilidadFila {
  estado: 'SIN_VERIFICAR' | 'CARGANDO' | 'ERROR' | 'VERIFICADA';
  datos?: DisponibilidadRecursos;
  mensaje?: string;
}

interface IntervaloFila {
  inicio: number;
  finTour: number;
  finEmbarcacion: number;
}

interface ConflictoFila {
  otraFilaId: number;
  recurso: 'OPERADOR' | 'EMBARCACION';
}

@Component({
  selector: 'app-admin-salidas',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CalendarioSalidas,
    EvaluacionMeteorologica,
    RouterLink,
    ConsultaSalidaMeteorologica,
    ConfirmacionProgramacionMeteorologica
  ],
  templateUrl: './admin-salidas.html',
  styleUrl: './admin-salidas.css'
})
export class AdminSalidas {
  private readonly ruta = inject(ActivatedRoute);
  private readonly simulacion = inject(SimulacionMeteorologicaService);
  private readonly parametros = toSignal(this.ruta.queryParamMap, { initialValue: this.ruta.snapshot.queryParamMap });
  private contextoAbierto: string | null = null;
  readonly tourFijo = signal<number | null>(null);
  private readonly evaluacionesFilas = viewChildren<EvaluacionMeteorologica>('meteorologiaFila');
  private readonly confirmacionMeteorologica = viewChild(ConfirmacionProgramacionMeteorologica);
  readonly revisandoMeteorologia = signal(false);
  private revisionMeteorologica = 0;
  filasSalidas: FilaSalida[] = [];
  private siguienteFilaId = 0;
  private readonly destruccion = inject(DestroyRef);
  private readonly consultasDisponibilidad = new Map<number, Subscription>();
  readonly disponibilidadFilas = signal<Record<number, DisponibilidadFila>>({});
  readonly erroresLote = signal<Record<number, string[]>>({});
  readonly conflictosFilas = signal<Record<number, ConflictoFila[]>>({});
  readonly cantidadConflictos = computed(() =>
    Object.values(this.conflictosFilas()).reduce((total, conflictos) => total + conflictos.length, 0) / 2
  );

  erroresDeFila(fila: FilaSalida): string[] {
    return this.erroresLote()[fila.id] ?? [];
  }

  private limpiarErrorFilaLote(id: number): void {
    this.erroresLote.update(errores => {
      const restantes = { ...errores };
      delete restantes[id];
      return restantes;
    });
  }

  conflictosDeFila(fila: FilaSalida): ConflictoFila[] {
    if (this.formularioDemo()) return [];
    return this.conflictosFilas()[fila.id] ?? [];
  }

  describirConflicto(fila: FilaSalida, conflicto: ConflictoFila): string {
    const numero = this.filasSalidas.findIndex(otra => otra.id === conflicto.otraFilaId) + 1;
    if (conflicto.recurso === 'OPERADOR') {
      return `Operador ${this.nombreOperadorDeFila(fila)} ocupado también en la salida ${numero}: los recorridos se solapan.`;
    }
    const nombre = this.embarcacionDeFila(fila)?.nombre ?? `#${fila.embarcacionId}`;
    return `Embarcación ${nombre} ocupada también en la salida ${numero}: se solapan el recorrido o los 60 minutos adicionales de ocupación.`;
  }

  private intervaloDeFila(fila: FilaSalida): IntervaloFila | null {
    const duracion = this.tourSeleccionado()?.duracionMinutos;
    if (!duracion || !Number.isSafeInteger(duracion) || duracion <= 0
      || !/^\d{4}-\d{2}-\d{2}$/.test(fila.fecha)
      || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(fila.horaSalida)) return null;
    const fecha = new Date(`${fila.fecha}T00:00:00Z`);
    if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== fila.fecha) return null;
    // Mismo horario de Perú que las validaciones individuales; independiente del navegador.
    const inicio = Date.parse(`${fila.fecha}T${fila.horaSalida}-05:00`);
    const finTour = inicio + duracion * 60_000;
    const finEmbarcacion = finTour + 60 * 60_000;
    return [inicio, finTour, finEmbarcacion].every(Number.isSafeInteger)
      ? { inicio, finTour, finEmbarcacion } : null;
  }

  private recalcularConflictosFilas(): void {
    if (this.programacionMultiple) this.errorFormulario.set('');
    const conflictos: Record<number, ConflictoFila[]> = {};
    const filas = this.programacionMultiple && !this.formularioDemo()
      ? this.filasSalidas.map(fila => ({ fila, intervalo: this.intervaloDeFila(fila) })) : [];
    // Registrar cada pareja una vez y señalarla en ambas filas.
    // Se permite comenzar exactamente cuando termina la ocupación anterior: [inicio, fin).
    for (let i = 0; i < filas.length; i++) {
      const { fila: a, intervalo: ia } = filas[i];
      if (!ia) continue;
      for (let j = i + 1; j < filas.length; j++) {
        const { fila: b, intervalo: ib } = filas[j];
        if (!ib) continue;
        const registrar = (recurso: ConflictoFila['recurso']) => {
          (conflictos[a.id] ??= []).push({ otraFilaId: b.id, recurso });
          (conflictos[b.id] ??= []).push({ otraFilaId: a.id, recurso });
        };
        if (a.operadorId && a.operadorId === b.operadorId
          && ia.inicio < ib.finTour && ib.inicio < ia.finTour) registrar('OPERADOR');
        if (a.embarcacionId && a.embarcacionId === b.embarcacionId
          && ia.inicio < ib.finEmbarcacion && ib.inicio < ia.finEmbarcacion) registrar('EMBARCACION');
      }
    }
    this.conflictosFilas.set(conflictos);
  }

  problemasRecursosFila(fila: FilaSalida): string[] {
    if (this.formularioDemo()) {
      const problemas: string[] = [];
      if (fila.operadorId && !this.operadoresDeFila(fila).some(o => o.id === fila.operadorId && o.activo)) {
        problemas.push('Selecciona un operador existente y activo.');
      }
      if (fila.embarcacionId) {
        const barco = this.embarcacionDeFila(fila);
        if (!barco?.activo || !barco.capacidad || barco.capacidad < 1 || barco.capacidad > 100) {
          problemas.push('Selecciona una embarcación activa con capacidad válida.');
        }
      }
      return problemas;
    }
    if (this.disponibilidadDeFila(fila).estado !== 'VERIFICADA') return [];
    const problemas: string[] = [];
    if (fila.operadorId) {
      const operador = this.operadoresDeFila(fila).find(o => o.id === fila.operadorId);
      if (!operador?.disponible) problemas.push(`Operador ${this.nombreOperadorDeFila(fila)}: ${operador?.motivo ?? 'ya no está disponible'}.`);
    }
    if (fila.embarcacionId) {
      const barco = this.embarcacionDeFila(fila);
      if (!barco?.disponible) problemas.push(`Embarcación ${barco?.nombre ?? '#' + fila.embarcacionId}: ${barco?.motivo ?? 'ya no está disponible'}.`);
    }
    return problemas;
  }

  get impedimentosProgramacionMultiple(): string[] {
    if (!this.programacionMultiple) return [];
    const motivos: string[] = [];
    if (this.filasSalidas.length > 100) motivos.push('Puedes programar hasta 100 salidas por solicitud.');
    const duracion = this.tourSeleccionado()?.duracionMinutos;
    if (!duracion || !Number.isSafeInteger(duracion) || duracion <= 0) {
      motivos.push('Selecciona un tour con duración válida.');
    } else {
      const sinHorario = this.filasSalidas.filter(fila => !this.intervaloDeFila(fila)).length;
      if (sinHorario) motivos.push(`${sinHorario} salidas tienen fecha u hora inválidas o incompletas.`);
    }
    if (!this.formularioDemo() && this.cantidadConflictos()) motivos.push(`${this.cantidadConflictos()} conflictos de recursos entre filas pendientes.`);
    const sinRecursos = this.filasSalidas.filter(fila => !fila.operadorId || !fila.embarcacionId).length;
    if (sinRecursos) motivos.push(`${sinRecursos} salidas tienen recursos por seleccionar.`);
    if (this.formularioDemo()) {
      this.filasSalidas.forEach((fila, indice) => this.problemasRecursosFila(fila)
        .forEach(problema => motivos.push(`Salida ${indice + 1}: ${problema}`)));
      return motivos;
    }
    const estados = this.filasSalidas.map(fila => this.disponibilidadDeFila(fila).estado);
    const pendientes = estados.filter(estado => estado === 'SIN_VERIFICAR' || estado === 'CARGANDO').length;
    const fallidas = estados.filter(estado => estado === 'ERROR').length;
    if (pendientes) motivos.push(`${pendientes} consultas de disponibilidad pendientes o sin verificar.`);
    if (fallidas) motivos.push(`${fallidas} consultas de disponibilidad fallidas. Reintenta las consultas.`);
    const noDisponibles = this.filasSalidas.filter(fila => this.problemasRecursosFila(fila).length > 0).length;
    if (noDisponibles) motivos.push(`${noDisponibles} salidas tienen recursos seleccionados no disponibles en la agenda guardada.`);
    return motivos;
  }

  disponibilidadDeFila(fila: FilaSalida): DisponibilidadFila {
    return this.disponibilidadFilas()[fila.id] ?? { estado: 'SIN_VERIFICAR' };
  }

  cambiarTour(tourId: number | null): void {
    if (this.tourFijo() !== null && tourId !== this.tourFijo()) return;
    if (this.guardando()) return;
    this.invalidarConfirmacionMeteorologica();
    this.erroresLote.set({});
    this.formulario.tourId = tourId;
    this.errorFormulario.set('');
    this.recalcularConflictosFilas();
    if (!this.modoEdicion()) this.filasSalidas.forEach(fila => this.consultarDisponibilidadFila(fila));
  }

  cambiarHorarioFila(fila: FilaSalida, campo: 'fecha' | 'horaSalida', valor: string): void {
    if (this.guardando()) return;
    this.invalidarConfirmacionMeteorologica();
    this.limpiarErrorFilaLote(fila.id);
    fila[campo] = valor;
    this.errorFormulario.set('');
    this.sincronizarIndividual();
    this.recalcularConflictosFilas();
    this.consultarDisponibilidadFila(fila);
  }

  private sincronizarIndividual(): void {
    if (this.modoEdicion() || this.filasSalidas.length !== 1) return;
    const { fecha, horaSalida, operadorId, embarcacionId } = this.filasSalidas[0];
    Object.assign(this.formulario, { fecha, horaSalida, operadorId, embarcacionId });
    this.actualizarCuposPorEmbarcacion();
  }

  consultarDisponibilidadFila(fila: FilaSalida): void {
    if (this.guardando()) return;
    this.consultasDisponibilidad.get(fila.id)?.unsubscribe();
    this.consultasDisponibilidad.delete(fila.id);
    // La creación demo usa el catálogo activo; no necesita comprobar la agenda real.
    if (this.formularioDemo()) {
      this.disponibilidadFilas.update(estados => {
        const restantes = { ...estados };
        delete restantes[fila.id];
        return restantes;
      });
      return;
    }
    const { tourId } = this.formulario;
    const { fecha, horaSalida } = fila;
    const datosAnteriores = this.disponibilidadDeFila(fila).datos;
    if (this.modoEdicion() || !tourId || !fecha || !horaSalida) {
      this.disponibilidadFilas.update(estados => ({ ...estados, [fila.id]: { estado: 'SIN_VERIFICAR', datos: datosAnteriores } }));
      return;
    }
    // Invalidar de inmediato y cancelar la consulta anterior impide mostrar respuestas atrasadas.
    this.disponibilidadFilas.update(estados => ({ ...estados, [fila.id]: { estado: 'CARGANDO', datos: datosAnteriores } }));
    const vigente = () => this.modalAbierto() && !this.modoEdicion() && !this.formularioDemo()
      && this.filasSalidas.includes(fila) && this.formulario.tourId === tourId
      && fila.fecha === fecha && fila.horaSalida === horaSalida;
    const consulta = timer(300).pipe(
      switchMap(() => this.salidasService.consultarDisponibilidad(tourId, fecha, horaSalida))
    ).subscribe({
      next: datos => {
        if (!vigente()) return;
        this.errorFormulario.set('');
        // Informar de recursos ocupados sin retirar las selecciones del usuario.
        this.disponibilidadFilas.update(estados => ({ ...estados, [fila.id]: {
          estado: 'VERIFICADA', datos
        } }));
      },
      error: error => {
        if (!vigente()) return;
        this.errorFormulario.set('');
        this.disponibilidadFilas.update(estados => ({ ...estados, [fila.id]: {
          estado: 'ERROR', datos: datosAnteriores,
          mensaje: this.obtenerMensajeError(error, 'No se pudo consultar la disponibilidad. Reintenta.')
        } }));
      }
    });
    this.consultasDisponibilidad.set(fila.id, consulta);
  }

  operadoresDeFila(fila: FilaSalida): OperadorDisponibilidad[] {
    return (!this.formularioDemo() ? this.disponibilidadDeFila(fila).datos?.operadores : undefined) ?? this.operadores().map(o => ({
      id: o.id, nombre: o.nombre, apellido: o.apellido, activo: o.activo, disponible: false, ocupado: false, motivo: null
    }));
  }

  embarcacionesDeFila(fila: FilaSalida): EmbarcacionDisponibilidad[] {
    return (!this.formularioDemo() ? this.disponibilidadDeFila(fila).datos?.embarcaciones : undefined) ?? this.embarcaciones().map(e => ({
      id: e.id, nombre: e.nombre, capacidad: e.capacidad, activo: e.activo, disponible: false, ocupado: false, motivo: null
    }));
  }

  estadoRecurso(fila: FilaSalida, recurso: RecursoDisponibilidad): string {
    if (!recurso.activo) return 'Inactivo';
    if (this.formularioDemo()) return 'Activo';
    if (this.disponibilidadDeFila(fila).estado !== 'VERIFICADA') return 'Activo · Sin verificar';
    return recurso.disponible ? 'Disponible' : recurso.ocupado ? 'Ocupado' : 'No operativo';
  }

  cantidadDisponibles(recursos: RecursoDisponibilidad[]): number {
    return recursos.filter(recurso => recurso.disponible).length;
  }

  recursoSeleccionable(fila: FilaSalida, recurso: RecursoDisponibilidad): boolean {
    return this.formularioDemo() ? recurso.activo
      : this.disponibilidadDeFila(fila).estado === 'VERIFICADA' && recurso.disponible;
  }

  seleccionAusenteDeFila(fila: FilaSalida, campo: 'operadorId' | 'embarcacionId'): boolean {
    const recursos = campo === 'operadorId' ? this.operadoresDeFila(fila) : this.embarcacionesDeFila(fila);
    return fila[campo] !== null && !recursos.some(recurso => recurso.id === fila[campo]);
  }

  seleccionarRecursoFila(fila: FilaSalida, campo: 'operadorId' | 'embarcacionId', id: number | null): void {
    if (this.guardando()) return;
    const recursos = campo === 'operadorId' ? this.operadoresDeFila(fila) : this.embarcacionesDeFila(fila);
    if (id === null || recursos.some(r => r.id === id && this.recursoSeleccionable(fila, r))) {
      fila[campo] = id;
      this.errorFormulario.set('');
      this.sincronizarIndividual();
      this.limpiarErrorFilaLote(fila.id);
      this.recalcularConflictosFilas();
    }
  }

  resumenDisponibilidad(fila: FilaSalida): string {
    if (!this.formulario.tourId) return this.formularioDemo() ? 'Elige un tour' : 'Elige un tour para consultar recursos';
    if (this.erroresDeFila(fila).length) return 'Último intento: error en esta fila';
    if (this.formularioDemo()) {
      if (this.problemasRecursosFila(fila).length) return 'Revisa los recursos seleccionados';
      return this.filaCompleta(fila) && this.intervaloDeFila(fila)
        ? 'Lista para programar' : 'Completa los datos de la salida';
    }
    switch (this.disponibilidadDeFila(fila).estado) {
      case 'CARGANDO': return 'Consultando disponibilidad…';
      case 'ERROR': return 'Error al consultar · Sin verificar';
      case 'VERIFICADA':
        if (this.problemasRecursosFila(fila).length) return 'Selección no disponible en agenda guardada';
        if (this.conflictosDeFila(fila).length) return 'Conflicto entre filas pendientes';
        return this.filaCompleta(fila)
          ? 'Lista para programar' : 'Elige operador y embarcación';
      default: return 'Completa fecha y hora para consultar recursos';
    }
  }

  private limpiarDisponibilidad(): void {
    this.invalidarConfirmacionMeteorologica();
    this.consultasDisponibilidad.forEach(consulta => consulta.unsubscribe());
    this.consultasDisponibilidad.clear();
    this.disponibilidadFilas.set({});
    this.conflictosFilas.set({});
    this.erroresLote.set({});
  }

  get programacionMultiple(): boolean {
    return !this.modoEdicion() && this.filasSalidas.length > 1;
  }

  agregarFila(): void {
    if (this.modoEdicion() || this.guardando()) return;
    if (this.filasSalidas.length >= 100) {
      this.toast.warning('Puedes programar hasta 100 salidas por solicitud.');
      return;
    }
    this.invalidarConfirmacionMeteorologica();
    if (!this.filasSalidas.length) {
      const { fecha, horaSalida, operadorId, embarcacionId } = this.formulario;
      this.filasSalidas = [{ id: ++this.siguienteFilaId, fecha, horaSalida, operadorId, embarcacionId }];
    }
    this.filasSalidas = [...this.filasSalidas, {
      id: ++this.siguienteFilaId, fecha: '', horaSalida: '', operadorId: null, embarcacionId: null
    }];
    this.recalcularConflictosFilas();
    this.filasSalidas.filter(fila => !this.disponibilidadFilas()[fila.id])
      .forEach(fila => this.consultarDisponibilidadFila(fila));
    this.errorFormulario.set('');
  }

  eliminarFila(id: number): void {
    if (this.modoEdicion() || this.guardando() || this.filasSalidas.length <= 1) return;
    this.invalidarConfirmacionMeteorologica();
    this.limpiarErrorFilaLote(id);
    this.consultasDisponibilidad.get(id)?.unsubscribe();
    this.consultasDisponibilidad.delete(id);
    this.disponibilidadFilas.update(estados => {
      const restantes = { ...estados };
      delete restantes[id];
      return restantes;
    });
    this.filasSalidas = this.filasSalidas.filter(fila => fila.id !== id);
    this.sincronizarIndividual();
    this.recalcularConflictosFilas();
    this.errorFormulario.set('');
  }

  embarcacionDeFila(fila: FilaSalida): EmbarcacionDisponibilidad | null {
    return this.embarcacionesDeFila(fila).find(e => e.id === fila.embarcacionId) ?? null;
  }

  nombreOperadorDeFila(fila: FilaSalida): string {
    const operador = this.operadoresDeFila(fila).find(o => o.id === fila.operadorId);
    return operador ? `${operador.nombre} ${operador.apellido}` : fila.operadorId ? `#${fila.operadorId}` : 'Sin operador';
  }

  filaCompleta(fila: FilaSalida): boolean {
    return !!(fila.fecha && fila.horaSalida && fila.operadorId && fila.embarcacionId);
  }

  get filasCompletas(): number {
    return this.filasSalidas.filter(fila => this.filaCompleta(fila)).length;
  }

  filaLista(fila: FilaSalida): boolean {
    return this.filaCompleta(fila) && !!this.intervaloDeFila(fila)
      && (this.formularioDemo() || this.disponibilidadDeFila(fila).estado === 'VERIFICADA')
      && (this.formularioDemo() || !this.conflictosDeFila(fila).length) && !this.problemasRecursosFila(fila).length
      && !this.erroresDeFila(fila).length;
  }

  get filasListas(): number {
    return this.filasSalidas.filter(fila => this.filaLista(fila)).length;
  }

  get consultasRecursosPendientes(): boolean {
    return !this.formularioDemo() && this.filasSalidas.some(fila => this.disponibilidadDeFila(fila).estado !== 'VERIFICADA');
  }

  readonly demo = inject(ModoDemoService);
  readonly salidasNormales = computed(() => this.salidas().filter(s => !s.esDemo));
  readonly formularioDemo = computed(() => this.demo.activo() && !this.modoEdicion());

  constructor() {
    this.destruccion.onDestroy(() => this.limpiarDisponibilidad());
    effect(() => {
      this.simulacion.revision();
      untracked(() => this.invalidarConfirmacionMeteorologica());
    });
    effect(() => {
      const contexto = this.parametros().get('tourId');
      const tour = this.tours().find(t => t.id === Number(contexto));
      untracked(() => {
        if (!contexto) this.contextoAbierto = null;
        if (tour && contexto !== this.contextoAbierto) {
          this.contextoAbierto = contexto;
          this.abrirCrear(tour.id);
        }
      });
    });
    effect(() => {
      const activo = this.demo.activo();
      untracked(() => {
        if (!activo) {
          this.salidas.update(lista => lista.filter(s => !s.esDemo));
          if (this.vista() === 'DEMO') this.cambiarVista('ACTIVAS');
        }
        this.cerrarModal();
        this.cargarDatos();
      });
    });
  }


  readonly salidaCancelacion = signal<SalidaProgramada | null>(null);
  readonly cancelando = signal(false);
  readonly errorCancelacion = signal('');
  motivoCancelacion = '';

  readonly motivosCancelacion = [
    { valor: 'CONDICIONES_MARITIMAS', nombre: 'Condiciones marítimas' },
    { valor: 'AUTORIDAD_MARITIMA', nombre: 'Autoridad marítima' },
    { valor: 'FALLA_TECNICA', nombre: 'Falla técnica' },
    { valor: 'SEGURIDAD_OPERATIVA', nombre: 'Seguridad operativa' },
    { valor: 'FUERZA_MAYOR', nombre: 'Fuerza mayor' }
  ];


  motivoCancelacionValido(): boolean {
    return this.motivosCancelacion.some(
      item => item.valor === this.motivoCancelacion
    );
  }


  cerrarCancelacion(): void {
    if (!this.cancelando()) {
      this.salidaCancelacion.set(null);
    }
  }


  confirmarCancelacion(): void {
    const salida = this.salidaCancelacion();

    if (!salida || this.cancelando()) {
      return;
    }

    if (!this.motivoCancelacionValido()) {
      this.errorCancelacion.set(
        'Selecciona un motivo de cancelación válido.'
      );
      return;
    }

    this.cancelando.set(true);
    this.errorCancelacion.set('');

    this.salidasService
      .cambiarEstado(
        salida.id,
        'CANCELADA',
        this.motivoCancelacion
      )
      .subscribe({
        next: actualizada => {
          this.salidas.update(lista =>
            lista.map(item =>
              item.id === actualizada.id
                ? actualizada
                : item
            )
          );

          this.cancelando.set(false);
          this.cerrarCancelacion();

          this.toast.success(
            'Salida cancelada correctamente.'
          );
        },

        error: error => {
          this.cancelando.set(false);

          this.errorCancelacion.set(
            this.obtenerMensajeError(
              error,
              'No se pudo cancelar la salida.'
            )
          );
        }
      });
  }


  readonly salidaCambioEmbarcacion =
    signal<SalidaProgramada | null>(null);

  nuevaEmbarcacionId: number | null = null;
  motivoCambioEmbarcacion = '';
  readonly errorCambioEmbarcacion = signal('');

  readonly motivosCambioEmbarcacion = [
    { valor: 'FALLA_TECNICA', nombre: 'Falla técnica' },
    { valor: 'SEGURIDAD_OPERATIVA', nombre: 'Seguridad operativa' }
  ];


  abrirCambioEmbarcacion(
    salida: SalidaProgramada
  ): void {

    if (!this.puedeEditar(salida)) {
      return;
    }

    this.salidaCambioEmbarcacion.set(salida);
    this.nuevaEmbarcacionId = null;
    this.motivoCambioEmbarcacion = '';
    this.errorCambioEmbarcacion.set('');
  }


  cerrarCambioEmbarcacion(): void {
    if (!this.guardando()) {
      this.salidaCambioEmbarcacion.set(null);
    }
  }


  cuposCambioEmbarcacion():
    number | null {

    const embarcacion =
      this.embarcaciones().find(
        item =>
          item.id === this.nuevaEmbarcacionId
      );

    return embarcacion
      ? embarcacion.capacidad -
          (
            this.salidaCambioEmbarcacion()
              ?.pasajerosReservados ?? 0
          )
      : null;
  }


  guardarCambioEmbarcacion(): void {
    const salida =
      this.salidaCambioEmbarcacion();

    if (!salida || this.guardando()) {
      return;
    }

    this.errorCambioEmbarcacion.set('');

    if (
      !this.nuevaEmbarcacionId ||
      this.nuevaEmbarcacionId ===
        salida.embarcacionId
    ) {
      this.errorCambioEmbarcacion.set(
        'Selecciona una embarcación diferente.'
      );
      return;
    }

    if (
      !this.motivosCambioEmbarcacion.some(
        item =>
          item.valor ===
          this.motivoCambioEmbarcacion
      )
    ) {
      this.errorCambioEmbarcacion.set(
        'Selecciona el motivo del cambio.'
      );
      return;
    }

    const cupos =
      this.cuposCambioEmbarcacion();

    if (
      cupos === null ||
      cupos < 0
    ) {
      this.errorCambioEmbarcacion.set(
        'La embarcación no tiene capacidad para los pasajeros reservados.'
      );
      return;
    }

    this.guardando.set(true);

    this.salidasService
      .cambiarEmbarcacion(
        salida.id,
        this.nuevaEmbarcacionId,
        this.motivoCambioEmbarcacion
      )
      .subscribe({
        next: actualizada => {
          this.salidas.update(lista =>
            lista.map(item =>
              item.id === actualizada.id
                ? actualizada
                : item
            )
          );

          this.guardando.set(false);
          this.cerrarCambioEmbarcacion();

          this.toast.success(
            'Embarcación cambiada. Las reservas se mantienen.'
          );
        },

        error: error => {
          this.guardando.set(false);

          this.errorCambioEmbarcacion.set(
            this.obtenerMensajeError(
              error,
              'No se pudo cambiar la embarcación.'
            )
          );
        }
      });
  }


  readonly motivosReprogramacion = [
    { valor: 'CONDICIONES_MARITIMAS', nombre: 'Condiciones marítimas' },
    { valor: 'AUTORIDAD_MARITIMA', nombre: 'Autoridad marítima' },
    { valor: 'FALLA_TECNICA', nombre: 'Falla técnica' },
    { valor: 'SEGURIDAD_OPERATIVA', nombre: 'Seguridad operativa' },
    { valor: 'FUERZA_MAYOR', nombre: 'Fuerza mayor' }
  ];


  private readonly salidasService =
    inject(SalidasService);

  private readonly toursService =
    inject(Tours);

  private readonly usuariosService =
    inject(UsuariosService);

  private readonly toast =
    inject(ToastService);

  private readonly confirmacion =
    inject(ConfirmacionService);

  private readonly auth =
    inject(AuthService);


  readonly salidas =
    signal<SalidaProgramada[]>([]);

  readonly tours =
    signal<Tour[]>([]);

  readonly embarcaciones =
    signal<EmbarcacionActivaSalida[]>([]);

  readonly operadores =
    signal<UsuarioAdministrable[]>([]);


  readonly cargando =
    signal(false);

  readonly guardando =
    signal(false);


  readonly modalAbierto =
    signal(false);

  readonly modoEdicion =
    signal(false);


  readonly salidaSeleccionada =
    signal<SalidaProgramada | null>(null);


  readonly errorFormulario =
    signal('');


  readonly busqueda =
    signal('');

  readonly vista =
    signal<'CALENDARIO' | 'ACTIVAS' | 'HISTORIAL' | 'DEMO'>(
      'CALENDARIO'
    );

  readonly pestanas = [
    { id: 'CALENDARIO', titulo: 'Calendario' },
    { id: 'ACTIVAS', titulo: 'Activas' },
    { id: 'HISTORIAL', titulo: 'Historial' }
  ] as const;
  readonly pestanaActiva = computed(() => this.vista() === 'DEMO' ? 'ACTIVAS' : this.vista());

  cambiarVista(
    vista: 'CALENDARIO' | 'ACTIVAS' | 'HISTORIAL' | 'DEMO'
  ): void {

    if (this.vista() === vista) {
      return;
    }

    // Selección local: conserva filtros y reutiliza los datos ya cargados.
    this.vista.set(vista);
  }

  navegarPestanas(evento: KeyboardEvent): void {
    const actual = this.pestanas.findIndex(pestana => pestana.id === this.pestanaActiva());
    const indice = evento.key === 'Home' ? 0 : evento.key === 'End' ? this.pestanas.length - 1
      : evento.key === 'ArrowRight' ? (actual + 1) % this.pestanas.length
      : evento.key === 'ArrowLeft' ? (actual + this.pestanas.length - 1) % this.pestanas.length : -1;
    if (indice < 0) return;
    evento.preventDefault();
    const pestana = this.pestanas[indice];
    this.cambiarVista(pestana.id);
    (evento.currentTarget as HTMLElement).ownerDocument.getElementById('salidas-tab-' + pestana.id)?.focus();
  }

  readonly filtroFecha = signal(this.fechaMinima);

  get fechaManana(): string {
    const fecha = new Date(`${this.fechaMinima}T00:00:00Z`);
    fecha.setUTCDate(fecha.getUTCDate() + 1);
    return fecha.toISOString().slice(0, 10);
  }

  seleccionarFecha(atajo: 'HOY' | 'MANANA' | 'TODAS'): void {
    this.filtroFecha.set(atajo === 'HOY' ? this.fechaMinima : atajo === 'MANANA' ? this.fechaManana : '');
  }


  readonly filtroEstado =
    signal<'TODOS' | EstadoSalida>(
      'TODOS'
    );


  readonly filtroTour =
    signal<number | null>(null);


  readonly filtroEmbarcacion =
    signal<number | null>(null);

  // Calendario admite todos los estados; Historial conserva su propio selector.
  readonly filtroEstadoCalendario = signal<'TODOS' | EstadoSalida>('TODOS');
  readonly estadosCalendario: EstadoSalida[] = [
    'PROGRAMADA', 'EN_CURSO', 'COMPLETADA', 'CANCELADA', 'NO_REALIZADA'
  ];
  readonly hayFiltrosCalendario = computed(() => !!(
    this.normalizar(this.busqueda()) || this.filtroTour() || this.filtroEmbarcacion()
    || this.filtroEstadoCalendario() !== 'TODOS'
  ));
  readonly salidasCalendario = computed(() => {
    const texto = this.normalizar(this.busqueda());
    const tour = this.filtroTour();
    const embarcacion = this.filtroEmbarcacion();
    const estado = this.filtroEstadoCalendario();
    return this.salidasNormales().filter(salida =>
      (!texto || this.normalizar(salida.tourNombre).includes(texto)
        || this.normalizar(salida.embarcacionNombre).includes(texto))
      && (!tour || salida.tourId === tour)
      && (!embarcacion || salida.embarcacionId === embarcacion)
      && (estado === 'TODOS' || salida.estado === estado)
    );
  });
  // También permitir seleccionar tours/embarcaciones históricos presentes en las salidas.
  readonly toursCalendario = computed(() => Array.from(new Map([
    ...this.tours().map(t => [t.id, { id: t.id, nombre: t.nombre }] as const),
    ...this.salidasNormales().map(s => [s.tourId, { id: s.tourId, nombre: s.tourNombre }] as const)
  ]).values()));
  readonly embarcacionesCalendario = computed(() => Array.from(new Map([
    ...this.embarcaciones().map(e => [e.id, { id: e.id, nombre: e.nombre }] as const),
    ...this.salidasNormales().map(s => [s.embarcacionId, { id: s.embarcacionId, nombre: s.embarcacionNombre }] as const)
  ]).values()));


  formulario: FormularioSalida =
    this.formularioVacio();


  readonly total = computed(
    () => this.salidasNormales().length
  );


  readonly programadas = computed(
    () =>
      this.salidasNormales().filter(
        salida =>
          salida.estado ===
          'PROGRAMADA'
      ).length
  );


  readonly enCurso = computed(
    () =>
      this.salidasNormales().filter(
        salida =>
          salida.estado ===
          'EN_CURSO'
      ).length
  );


  readonly completadas = computed(
    () =>
      this.salidasNormales().filter(
        salida =>
          salida.estado ===
          'COMPLETADA'
      ).length
  );


  readonly canceladas = computed(
    () =>
      this.salidasNormales().filter(
        salida =>
          salida.estado ===
          'CANCELADA'
      ).length
  );


  embarcacionSeleccionada():
    EmbarcacionActivaSalida | null {

    const id =
      this.formulario.embarcacionId;

    if (!id) {
      return null;
    }

    return (
      this.embarcaciones().find(
        embarcacion =>
          embarcacion.id === id
      ) ?? null
    );
  }


  tourSeleccionado(): Tour | null {
    // tourId se actualiza con ngModel, no es una señal: consultar el valor actual.
    return this.tours().find(tour => tour.id === this.formulario.tourId) ?? null;
  }


  readonly salidasFiltradas =
    computed(() => {

      const vista =
        this.vista();

      if (vista === 'CALENDARIO') return [];

      const texto =
        this.normalizar(
          this.busqueda()
        );

      const estado =
        this.filtroEstado();

      const tourId =
        this.filtroTour();

      const embarcacionId =
        this.filtroEmbarcacion();

      const fecha = this.filtroFecha();


      return this.salidas()
        .filter(salida => vista === 'DEMO' ? this.demo.activo() && salida.esDemo : !salida.esDemo)
        .filter(salida => {

          const coincideVista =
            vista === 'DEMO' ? true : vista === 'ACTIVAS'
              ? (
                  salida.estado ===
                    'PROGRAMADA' ||
                  salida.estado ===
                    'EN_CURSO'
                )
              : (
                  salida.estado ===
                    'COMPLETADA' ||
                  salida.estado ===
                    'CANCELADA' || salida.estado === 'NO_REALIZADA'
                );


          const coincideTexto =
            !texto ||
            this.normalizar(
              salida.tourNombre
            ).includes(texto) ||
            this.normalizar(
              salida.embarcacionNombre
            ).includes(texto) ||
            (vista === 'HISTORIAL' && this.normalizar(
              `${salida.operadorNombre ?? ''} ${salida.operadorApellido ?? ''}`
            ).includes(texto));


          const coincideEstado =
            // Demo no tiene selector de estado; no heredar el filtro del Historial.
            vista === 'ACTIVAS' || vista === 'DEMO' || estado === 'TODOS' ||
            salida.estado === estado;

          const coincideFecha = vista !== 'ACTIVAS' || !fecha || salida.fecha === fecha;


          const coincideTour =
            !tourId ||
            salida.tourId === tourId;


          const coincideEmbarcacion =
            !embarcacionId ||
            salida.embarcacionId ===
              embarcacionId;


          return (
            coincideVista &&
            coincideTexto &&
            coincideEstado &&
            coincideTour &&
            coincideFecha &&
            coincideEmbarcacion
          );
        })
        .sort(compararSalidas);
    });




  readonly registrosPorPagina = 10;
  private readonly paginaSolicitada = linkedSignal({
    source: () => ({
      vista: this.vista(),
      busqueda: this.busqueda(),
      tour: this.filtroTour(),
      embarcacion: this.filtroEmbarcacion(),
      estado: this.vista() === 'HISTORIAL' ? this.filtroEstado() : 'TODOS',
      fecha: this.vista() === 'ACTIVAS' ? this.filtroFecha() : ''
    }),
    computation: () => 1
  });
  readonly paginasSalidas = computed(() => Math.max(1,
    Math.ceil(this.salidasFiltradas().length / this.registrosPorPagina)));
  // Ajustar también al reducirse la lista tras una operación en la última página.
  readonly paginaSalidas = computed(() => Math.min(this.paginaSolicitada(), this.paginasSalidas()));
  readonly desdeSalida = computed(() => this.salidasFiltradas().length
    ? (this.paginaSalidas() - 1) * this.registrosPorPagina + 1 : 0);
  readonly hastaSalida = computed(() => Math.min(
    this.paginaSalidas() * this.registrosPorPagina, this.salidasFiltradas().length));
  readonly salidasPaginadas = computed(() => this.salidasFiltradas().slice(
    (this.paginaSalidas() - 1) * this.registrosPorPagina,
    this.paginaSalidas() * this.registrosPorPagina));

  cambiarPaginaSalidas(pagina: number): void {
    this.paginaSolicitada.set(Math.max(1, Math.min(pagina, this.paginasSalidas())));
  }

  capacidadSalida(salida: SalidaProgramada): number {
    return this.embarcaciones().find(e => e.id === salida.embarcacionId)?.capacidad
      ?? salida.cuposDisponibles + salida.pasajerosReservados;
  }

  async ejecutarAccionSalida(
    salida: SalidaProgramada,
    accion: 'EDITAR' | 'EMBARCACION' | 'CANCELAR' | 'ELIMINAR' | 'INICIAR' | 'COMPLETAR',
    antesDeAccion?: () => Promise<boolean>
  ): Promise<void> {
    // Secuenciar únicamente la presentación: las operaciones conservan sus validaciones.
    if (antesDeAccion && !(await antesDeAccion())) return;
    switch (accion) {
      case 'EDITAR': this.abrirEditar(salida); break;
      case 'EMBARCACION': this.abrirCambioEmbarcacion(salida); break;
      case 'CANCELAR': void this.cancelar(salida); break;
      case 'ELIMINAR': void this.eliminar(salida); break;
      case 'INICIAR': void this.iniciar(salida); break;
      case 'COMPLETAR': void this.completar(salida); break;
    }
  }

  private cargaActual = 0;

  cargarDatos(): void {
    const carga = ++this.cargaActual;
    this.cargando.set(true);

    const demoAlCargar = this.demo.activo();
    forkJoin({
      demo: demoAlCargar ? this.salidasService.listarDemo() : of([] as SalidaProgramada[]),
      salidas:
        this.salidasService.listar(),

      tours:
        this.toursService
          .listarActivos(),

      embarcaciones:
        this.salidasService
          .listarEmbarcacionesActivas(),

      operadores:
        this.usuariosService.listar()
    }).subscribe({
      next: resultado => {
        if (carga !== this.cargaActual) return;

        this.salidas.set(
          [...resultado.salidas, ...(this.demo.activo() && demoAlCargar ? resultado.demo : [])]
        );

        this.tours.set(
          resultado.tours
        );

        this.embarcaciones.set(
          resultado.embarcaciones
        );

        this.operadores.set(
          resultado.operadores.filter(
            usuario =>
              usuario.rol ===
                'OPERADOR' &&
              usuario.activo
          )
        );

        if (this.modalAbierto() && !this.modoEdicion() && !this.guardando()) {
          this.recalcularConflictosFilas();
          this.filasSalidas.forEach(fila => this.consultarDisponibilidadFila(fila));
        }

        this.cargando.set(false);
      },

      error: error => {
        if (carga !== this.cargaActual) return;

        this.cargando.set(false);

        this.toast.error(
          this.obtenerMensajeError(
            error,
            'No se pudieron cargar las salidas.'
          )
        );
      }
    });
  }


  abrirCrear(tourId: number | null = null): void {
    this.limpiarDisponibilidad();
    this.filasSalidas = [];
    this.modoEdicion.set(false);

    this.salidaSeleccionada.set(
      null
    );

    this.formulario =
      this.formularioVacio();
    this.tourFijo.set(tourId);
    this.formulario.tourId = tourId;
    this.filasSalidas = [{ id: ++this.siguienteFilaId, fecha: '', horaSalida: '', operadorId: null, embarcacionId: null }];

    this.errorFormulario.set('');

    this.modalAbierto.set(true);
  }


  abrirEditar(
    salida: SalidaProgramada
  ): void {
    this.limpiarDisponibilidad();
    this.filasSalidas = [];
    this.tourFijo.set(null);

    if (
      salida.pasajerosReservados > 0 &&
      salida.cambioOperativoConsumido
    ) {

      this.toast.warning(
        'La salida ya consumió su único cambio operativo.'
      );

      return;
    }


    if (
      salida.estado !==
      'PROGRAMADA'
    ) {

      this.toast.warning(
        'Solo las salidas programadas pueden editarse.'
      );

      return;
    }


    this.modoEdicion.set(true);

    this.salidaSeleccionada.set(
      salida
    );


    this.formulario = {
      motivoReprogramacion: '',

      tourId:
        salida.tourId,

      embarcacionId:
        salida.embarcacionId,

      operadorId:
        salida.operadorId ?? null,

      fecha:
        salida.fecha,

      horaSalida:
        this.normalizarHora(
          salida.horaSalida
        ),

      cuposDisponibles:
        salida.cuposDisponibles
    };


    this.errorFormulario.set('');

    this.modalAbierto.set(true);
  }


  cerrarModal(): void {
    if (this.guardando()) {
      return;
    }

    this.modalAbierto.set(false);
    this.limpiarDisponibilidad();

    this.errorFormulario.set('');
  }


  guardar(): void {
    if (this.guardando() || this.revisandoMeteorologia()) return;
    this.sincronizarIndividual();
    if (this.programacionMultiple) {
      this.guardarMultiple();
      return;
    }
    void this.guardarIndividual();
  }

  private async guardarIndividual(): Promise<void> {
    if (!this.modoEdicion() && !this.validarDisponibilidadIndividual()) return;
    const error = this.validarFormulario();
    if (error) { this.errorFormulario.set(error); return; }
    // La edición y reprogramación conservan su flujo actual.
    const advertencias = this.modoEdicion() ? [] : this.advertenciasMeteorologicas();
    if (advertencias.length) {
      const dialogo = this.confirmacionMeteorologica();
      if (!dialogo) return;
      const firma = this.firmaRevisionMeteorologica();
      this.revisandoMeteorologia.set(true);
      try {
        const aceptado = await dialogo.confirmar(this.tourSeleccionado()?.nombre ?? 'Tour seleccionado', advertencias);
        if (!aceptado || this.destruccion.destroyed || !this.modalAbierto() || this.programacionMultiple) return;
        if (firma !== this.firmaRevisionMeteorologica()) {
          this.errorFormulario.set('Los datos o el pronóstico cambiaron. Revisa la salida y vuelve a programarla.');
          return;
        }
        this.enviarIndividual();
      } finally { this.revisandoMeteorologia.set(false); }
      return;
    }
    this.enviarIndividual();
  }

  private enviarIndividual(): void {
    if (this.guardando()) return;
    if (!this.modoEdicion() && !this.validarDisponibilidadIndividual()) return;
    this.errorFormulario.set('');

    const error =
      this.validarFormulario();

    if (error) {
      this.errorFormulario.set(
        error
      );

      return;
    }


    const datos:
      SalidaSolicitud = {
      esDemo: this.formularioDemo(),

      motivoReprogramacion:
        this.salidaSeleccionada()
          ?.tieneReservas
          ? this.formulario
              .motivoReprogramacion
          : undefined,

      fecha:
        this.formulario.fecha,

      horaSalida:
        this.formulario.horaSalida,

      tourId:
        Number(
          this.formulario.tourId
        ),

      embarcacionId:
        Number(
          this.modoEdicion()
            ? this
                .salidaSeleccionada()
                ?.embarcacionId
            : this.formulario
                .embarcacionId
        ),

      operadorId:
        Number(
          this.formulario
            .operadorId
        )
    };


    this.guardando.set(true);

    const seleccionada =
      this.salidaSeleccionada();


    if (
      this.modoEdicion() &&
      seleccionada
    ) {

      this.salidasService
        .actualizar(
          seleccionada.id,
          datos
        )
        .subscribe({
          next: actualizada => {

            this.salidas.update(
              lista =>
                lista.map(
                  item =>
                    item.id ===
                    actualizada.id
                      ? actualizada
                      : item
                )
            );

            this.guardando.set(
              false
            );

            this.cerrarModal();

            this.toast.success(
              'Salida actualizada correctamente.'
            );
          },

          error:
            errorActualizacion => {

              this.guardando.set(
                false
              );

              this.errorFormulario.set(
                this.obtenerMensajeError(
                  errorActualizacion,
                  'No se pudo actualizar la salida.'
                )
              );
            }
        });

      return;
    }


    this.salidasService
      .crear(datos)
      .subscribe({
        next: creada => {

          this.salidas.update(
            lista => [
              ...lista,
              creada
            ]
          );

          this.guardando.set(
            false
          );

          this.cerrarModal();
          this.cargarDatos();
          if (creada.esDemo && this.demo.activo()) this.cambiarVista('DEMO');

          this.toast.success(
            'Salida programada correctamente.'
          );
        },

        error: errorCreacion => {

          this.guardando.set(
            false
          );

          this.errorFormulario.set(
            this.obtenerMensajeError(
              errorCreacion,
              'No se pudo crear la salida.'
            )
          );
        }
      });
  }

  private invalidarConfirmacionMeteorologica(): void {
    this.revisionMeteorologica++;
    this.confirmacionMeteorologica()?.invalidar();
  }

  private evaluacionDeFila(fila: FilaSalida, indice: number): EvaluacionMeteorologica | null {
    const componente = this.evaluacionesFilas()[indice];
    const e = componente?.resultado();
    const hora = (valor: string) => valor.length === 5 ? `${valor}:00` : valor;
    // Nunca utilizar resultados anteriores al cambio de tour/horario ni de otra fila.
    return componente?.estado() === 'DISPONIBLE' && e && e.tourId === this.formulario.tourId
      && e.fecha === fila.fecha && hora(e.horaSalida) === hora(fila.horaSalida)
      && e.duracionMinutos === this.tourSeleccionado()?.duracionMinutos ? componente : null;
  }

  private advertenciasMeteorologicas(): AdvertenciaProgramacionMeteorologica[] {
    return this.filasSalidas.flatMap((fila, indice) => {
      const componente = this.evaluacionDeFila(fila, indice);
      const e = componente?.resultado();
      // Reutiliza clasificación y cobertura existentes; no introduce umbrales en Angular.
      if (!componente || !e || e.clasificacion !== 'MENOS_FAVORABLE'
        || e.datos.estado !== 'COMPLETO' || componente.insuficiente()) return [];
      const variables = e.mediciones.filter(m => m.resultado === 'FUERA_REFERENCIA_FAVORABLE').map(m => m.variable);
      const relevantes = e.motivos.filter(motivo => variables.some(variable => motivo.startsWith(`${variable}:`)));
      return [{
        filaId: fila.id, numero: indice + 1, fecha: fila.fecha, hora: fila.horaSalida.slice(0, 5),
        simulada: esEvaluacionSimulada(e),
        factores: variables,
        motivos: (relevantes.length ? relevantes : e.motivos).map(motivo => componente.presentarMotivo(motivo))
      }];
    });
  }

  private validarDisponibilidadIndividual(): boolean {
    const fila = this.filasSalidas[0];
    if (fila && (this.formularioDemo() || this.disponibilidadDeFila(fila).estado === 'VERIFICADA')
      && !this.problemasRecursosFila(fila).length) return true;
    this.errorFormulario.set('Consulta la disponibilidad del horario y revisa los recursos seleccionados.');
    return false;
  }

  private firmaRevisionMeteorologica(): string {
    return JSON.stringify({
      revision: this.revisionMeteorologica, tour: this.tourSeleccionado(), filas: this.filasSalidas,
      individual: this.programacionMultiple ? null : this.formulario, edicion: this.modoEdicion(),
      demo: this.formularioDemo(),
      evaluaciones: this.filasSalidas.map((fila, indice) => {
        const componente = this.evaluacionDeFila(fila, indice);
        return componente ? { resultado: componente.resultado(), cobertura: componente.cobertura() } : null;
      })
    });
  }

  private validarProgramacionMultiple(): boolean {
    this.recalcularConflictosFilas();
    const impedimentos = this.impedimentosProgramacionMultiple;
    if (impedimentos.length) {
      this.errorFormulario.set(`No se puede guardar el lote. ${impedimentos.join(' ')}`);
      return false;
    }
    return !!this.formulario.tourId;
  }

  private async guardarMultiple(): Promise<void> {
    if (this.guardando() || this.revisandoMeteorologia() || !this.validarProgramacionMultiple()) return;
    const advertencias = this.advertenciasMeteorologicas();
    if (advertencias.length) {
      const dialogo = this.confirmacionMeteorologica();
      if (!dialogo) return;
      const firma = this.firmaRevisionMeteorologica();
      this.revisandoMeteorologia.set(true);
      try {
        const aceptado = await dialogo.confirmar(this.tourSeleccionado()?.nombre ?? 'Tour seleccionado', advertencias);
        if (!aceptado || this.destruccion.destroyed || !this.modalAbierto() || !this.programacionMultiple) return;
        // Incluye la vigencia al momento de enviar. Una evaluación actualizada o vencida
        // obliga a revisar nuevamente, sin aprovechar una aceptación de condiciones anteriores.
        if (firma !== this.firmaRevisionMeteorologica()) {
          this.errorFormulario.set('La programación o la evaluación meteorológica cambió durante la revisión. Revisa los datos y vuelve a programar las salidas.');
          return;
        }
        this.enviarMultiple();
      } finally {
        this.revisandoMeteorologia.set(false);
      }
      return;
    }
    this.enviarMultiple();
  }

  private enviarMultiple(): void {
    // La aceptación meteorológica nunca sustituye las validaciones de recursos y fechas.
    if (this.guardando() || !this.validarProgramacionMultiple()) return;
    const tourId = this.formulario.tourId;
    if (!tourId) return;
    // Capturar las posiciones enviadas: el servidor numera filas desde 1; la UI conserva IDs estables.
    const idsEnviados = this.filasSalidas.map(fila => fila.id);
    const datos = {
      tourId, esDemo: this.formularioDemo(),
      salidas: this.filasSalidas.map(fila => ({
        fecha: fila.fecha, horaSalida: fila.horaSalida,
        operadorId: Number(fila.operadorId), embarcacionId: Number(fila.embarcacionId)
      }))
    };
    this.erroresLote.set({});
    this.errorFormulario.set('');
    this.guardando.set(true);
    this.salidasService.crearLote(datos).subscribe({
      next: resultado => {
        this.guardando.set(false);
        this.cerrarModal();
        // La lista y el calendario dependen de la misma señal de salidas actualizada por esta carga.
        this.cargarDatos();
        if (resultado.esDemo && this.demo.activo()) this.cambiarVista('DEMO');
        this.toast.success(`${resultado.ids.length} salidas programadas correctamente.`);
      },
      error: (error: HttpErrorResponse) => {
        this.guardando.set(false);
        const porFila: Record<number, string[]> = {};
        const globales: string[] = [];
        const errores: unknown = error.error?.errores;
        if (Array.isArray(errores)) {
          for (const detalle of errores) {
            if (!detalle || typeof detalle.motivo !== 'string') continue;
            if (Number.isInteger(detalle.fila) && detalle.fila > 0 && detalle.fila <= idsEnviados.length) {
              (porFila[idsEnviados[detalle.fila - 1]] ??= []).push(detalle.motivo);
            } else {
              globales.push(detalle.motivo);
            }
          }
        }
        this.erroresLote.set(porFila);
        const mensaje = error.status === 0
          ? 'No se pudo confirmar el resultado. Revisa el listado antes de reintentar para evitar duplicados.'
          : this.obtenerMensajeError(error, 'No se pudo guardar el lote. Revisa los datos e inténtalo nuevamente.');
        this.errorFormulario.set([mensaje, ...globales].join(' '));
      }
    });
  }


  async iniciar(
    salida: SalidaProgramada
  ): Promise<void> {

    if (
      salida.estado !==
      'PROGRAMADA'
    ) {
      return;
    }

    const aceptado =
      await this.confirmacion
        .confirmar({
          titulo:
            'Iniciar salida',

          mensaje:
            `¿Deseas marcar la salida de "${salida.tourNombre}" como en curso?`,

          variante:
            'warning',

          textoConfirmar:
            'Iniciar'
        });

    if (!aceptado) {
      return;
    }

    this.cambiarEstado(
      salida,
      'EN_CURSO',
      'Salida iniciada correctamente.'
    );
  }


  async completar(
    salida: SalidaProgramada
  ): Promise<void> {

    if (
      salida.estado !==
      'EN_CURSO'
    ) {
      return;
    }

    const aceptado =
      await this.confirmacion
        .confirmar({
          titulo:
            'Completar salida',

          mensaje:
            `¿Confirmas que la salida de "${salida.tourNombre}" ha finalizado?`,

          variante:
            'warning',

          textoConfirmar:
            'Completar'
        });

    if (!aceptado) {
      return;
    }

    this.cambiarEstado(
      salida,
      'COMPLETADA',
      'Salida completada correctamente.'
    );
  }


  async cancelar(
    salida: SalidaProgramada
  ): Promise<void> {

    if (
      salida.estado !==
      'PROGRAMADA'
    ) {
      return;
    }

    if (
      salida.pasajerosReservados > 0
    ) {
      this.motivoCancelacion = '';

      this.errorCancelacion.set(
        ''
      );

      this.salidaCancelacion.set(
        salida
      );

      return;
    }

    const aceptado =
      await this.confirmacion
        .confirmar({
          titulo:
            'Cancelar salida',

          mensaje:
            `¿Deseas cancelar la salida de "${salida.tourNombre}"? ` +
            'Las reservas activas asociadas también serán canceladas.',

          variante:
            'danger',

          textoConfirmar:
            'Cancelar salida'
        });

    if (!aceptado) {
      return;
    }

    this.cambiarEstado(
      salida,
      'CANCELADA',
      'Salida cancelada correctamente.'
    );
  }


  async eliminar(
    salida: SalidaProgramada
  ): Promise<void> {

    const aceptado =
      await this.confirmacion
        .confirmar({
          titulo:
            'Eliminar salida',

          mensaje:
            `¿Deseas eliminar definitivamente la salida de ` +
            `"${salida.tourNombre}" del ${this.formatearFecha(salida.fecha)}?`,

          variante:
            'danger',

          textoConfirmar:
            'Eliminar'
        });

    if (!aceptado) {
      return;
    }

    this.salidasService
      .eliminar(
        salida.id
      )
      .subscribe({
        next: () => {

          this.salidas.update(
            lista =>
              lista.filter(
                item =>
                  item.id !==
                  salida.id
              )
          );

          this.toast.success(
            'Salida eliminada correctamente.'
          );
        },

        error: error => {

          this.toast.error(
            this.obtenerMensajeError(
              error,
              'No se pudo eliminar la salida.'
            )
          );
        }
      });
  }


  puedeEditar(
    salida: SalidaProgramada
  ): boolean {

    return (
      salida.estado ===
        'PROGRAMADA' &&
      !(
        salida.pasajerosReservados >
          0 &&
        salida
          .cambioOperativoConsumido
      )
    );
  }


  puedeIniciar(
    salida: SalidaProgramada
  ): boolean {

    return (
      salida.estado ===
      'PROGRAMADA'
    );
  }


  puedeCancelar(
    salida: SalidaProgramada
  ): boolean {

    return (
      salida.estado ===
      'PROGRAMADA'
    );
  }


  puedeCompletar(
    salida: SalidaProgramada
  ): boolean {

    return (
      this.auth.tieneRol(
        'OPERADOR'
      ) &&
      salida.estado ===
        'EN_CURSO'
    );
  }


  etiquetaEstado(
    estado: EstadoSalida
  ): string {

    switch (estado) {
      case 'PROGRAMADA':
        return 'Programada';

      case 'EN_CURSO':
        return 'En curso';

      case 'COMPLETADA':
        return 'Completada';

      case 'NO_REALIZADA':
        return 'No realizada';

      case 'CANCELADA':
        return 'Cancelada';
    }
  }


  formatearFecha(
    fecha: string
  ): string {

    if (!fecha) {
      return '';
    }

    const [
      anio,
      mes,
      dia
    ] =
      fecha.split('-');

    return `${dia}/${mes}/${anio}`;
  }


  formatearHora(
    hora: string
  ): string {

    if (!hora) {
      return '';
    }

    return hora.substring(
      0,
      5
    );
  }


  cambiarBusqueda(
    valor: string
  ): void {

    this.busqueda.set(
      valor
    );
  }


  cambiarFiltroEstado(
    valor:
      | 'TODOS'
      | EstadoSalida
  ): void {

    this.filtroEstado.set(
      valor
    );
  }


  cambiarFiltroTour(
    valor: string
  ): void {

    this.filtroTour.set(
      valor
        ? Number(valor)
        : null
    );
  }


  cambiarFiltroEmbarcacion(
    valor: string
  ): void {

    this.filtroEmbarcacion.set(
      valor
        ? Number(valor)
        : null
    );
  }


  actualizarCuposPorEmbarcacion():
    void {

    const embarcacion =
      this.embarcacionSeleccionada();

    if (!this.modoEdicion()) {

      this.formulario
        .cuposDisponibles =
          embarcacion
            ?.capacidad ??
          null;

      return;
    }

    const seleccionada =
      this.salidaSeleccionada();

    this.formulario
      .cuposDisponibles =
        !embarcacion
          ? null
          : embarcacion.id ===
              seleccionada
                ?.embarcacionId
            ? seleccionada
                .cuposDisponibles
            : embarcacion.capacidad -
                (
                  seleccionada
                    ?.pasajerosReservados ??
                  0
                );
  }


  private cambiarEstado(
    salida: SalidaProgramada,
    estado: EstadoSalida,
    mensajeExito: string
  ): void {

    this.salidasService
      .cambiarEstado(
        salida.id,
        estado
      )
      .subscribe({
        next: actualizada => {

          this.salidas.update(
            lista =>
              lista.map(
                item =>
                  item.id ===
                  actualizada.id
                    ? actualizada
                    : item
              )
          );

          this.toast.success(
            mensajeExito
          );
        },

        error: error => {

          this.toast.error(
            this.obtenerMensajeError(
              error,
              'No se pudo cambiar el estado de la salida.'
            )
          );
        }
      });
  }


  get fechaMinima(): string {

    const partes =
      new Intl.DateTimeFormat(
        'en-US',
        {
          timeZone:
            'America/Lima',

          year:
            'numeric',

          month:
            '2-digit',

          day:
            '2-digit'
        }
      )
        .formatToParts(
          new Date()
        );

    const valor =
      (tipo: string) =>
        partes.find(
          parte =>
            parte.type ===
            tipo
        )!.value;

    return (
      `${valor('year')}-` +
      `${valor('month')}-` +
      `${valor('day')}`
    );
  }


  get fechaMaxima(): string {

    const fecha =
      new Date(
        `${this.fechaMinima}T00:00:00Z`
      );

    fecha.setUTCDate(
      fecha.getUTCDate() +
        45
    );

    return fecha
      .toISOString()
      .slice(
        0,
        10
      );
  }


  private validarFormulario():
    string | null {

    if (
      !this.formulario.tourId
    ) {
      return 'Selecciona un tour.';
    }


    if (
      !this.formulario
        .embarcacionId
    ) {
      return 'Selecciona una embarcación.';
    }


    if (
      !this.formulario.operadorId
    ) {
      return 'Selecciona un operador responsable.';
    }


    if (
      !this.formulario.fecha
    ) {
      return 'Selecciona la fecha de la salida.';
    }


    if (!this.formularioDemo() && (
      this.formulario.fecha < this.fechaMinima ||
      this.formulario.fecha > this.fechaMaxima
    )) {
      return (
        `La fecha debe estar entre ` +
        `${this.fechaMinima} y ` +
        `${this.fechaMaxima} ` +
        `(America/Lima).`
      );
    }


    if (
      !this.formulario
        .horaSalida
    ) {
      return 'Selecciona la hora de salida.';
    }


    const hora =
      this.formulario
        .horaSalida.length === 5
        ? `${this.formulario.horaSalida}:00`
        : this.formulario
            .horaSalida;


    if (!this.formularioDemo() && (
      hora < '06:00:00' || hora > '19:00:00'
    )) {
      return (
        'La hora de inicio debe estar entre ' +
        '06:00 y 19:00 (America/Lima).'
      );
    }


    if (!this.modoEdicion() && !this.formularioDemo() &&
        Date.parse(this.formulario.fecha + 'T' + hora + '-05:00') < Date.now() + 24 * 60 * 60 * 1000) {
      return 'Las salidas normales deben crearse con al menos 24 horas de anticipación (hora de Perú).';
    }

    const seleccionada =
      this.salidaSeleccionada();


    if (
      this.modoEdicion() &&
      seleccionada?.tieneReservas
    ) {
      const cambiaOperador =
        this.formulario.operadorId !== (seleccionada.operadorId ?? null);
      const soloCambiaOperador = cambiaOperador &&
        this.formulario.embarcacionId === seleccionada.embarcacionId &&
        Date.parse(`${this.formulario.fecha}T${hora}-05:00`) ===
          Date.parse(`${seleccionada.fecha}T${seleccionada.horaSalida}-05:00`);

      if (
        !soloCambiaOperador && !this.motivosReprogramacion
          .some(
            motivo =>
              motivo.valor ===
              this.formulario
                .motivoReprogramacion
          )
      ) {

        return (
          'Selecciona el motivo ' +
          'de la reprogramación.'
        );
      }


      const nueva =
        Date.parse(
          `${this.formulario.fecha}T${hora}-05:00`
        );

      const anterior =
        Date.parse(
          `${seleccionada.fecha}T${seleccionada.horaSalida}-05:00`
        );

      const original =
        Date.parse(
          `${seleccionada.fechaOriginal ?? seleccionada.fecha}` +
          `T${seleccionada.horaOriginal ?? seleccionada.horaSalida}-05:00`
        );


      const cambiaEmbarcacion =
        this.formulario
          .embarcacionId !==
        seleccionada.embarcacionId;


      if (
        nueva < anterior ||
        (
          nueva === anterior &&
          !cambiaEmbarcacion &&
          !cambiaOperador
        )
      ) {

        return (
          'Con reservas, la salida solo puede moverse hacia adelante; ' +
          'puedes cambiar únicamente la embarcación o el operador conservando el horario.'
        );
      }


      if (
        nueva !== anterior &&
        nueva >
          original +
            72 *
              60 *
              60 *
              1000
      ) {

        return (
          'La reprogramación no puede superar ' +
          '72 horas desde el horario original ' +
          '(America/Lima).'
        );
      }
    }


    const cupos =
      Number(
        this.formulario
          .cuposDisponibles
      );


    if (
      !Number.isInteger(
        cupos
      )
    ) {

      return (
        'Los cupos deben ser un número entero.'
      );
    }


    if (
      cupos < 0
    ) {

      return (
        'La nueva embarcación no tiene capacidad ' +
        'para los pasajeros ya reservados.'
      );
    }


    const embarcacion =
      this.embarcacionSeleccionada();


    if (
      embarcacion &&
      cupos >
        embarcacion.capacidad
    ) {

      return (
        `La embarcación admite como máximo ` +
        `${embarcacion.capacidad} pasajeros.`
      );
    }


    return null;
  }


  private formularioVacio():
    FormularioSalida {

    return {
      motivoReprogramacion: '',
      tourId: null,
      embarcacionId: null,
      operadorId: null,
      fecha: '',
      horaSalida: '',
      cuposDisponibles: null
    };
  }


  private normalizar(
    valor:
      | string
      | null
      | undefined
  ): string {

    return (
      valor ?? ''
    )
      .trim()
      .toLocaleLowerCase(
        'es'
      );
  }


  private normalizarHora(
    hora: string
  ): string {

    return hora
      ? hora.substring(
          0,
          5
        )
      : '';
  }


  private obtenerMensajeError(
    error: any,
    respaldo: string
  ): string {

    const respuesta =
      error?.error;


    if (
      typeof respuesta ===
        'string' &&
      respuesta.trim()
    ) {

      return respuesta;
    }


    if (
      respuesta?.mensaje
    ) {
      return respuesta.mensaje;
    }


    if (
      respuesta?.detail
    ) {
      return respuesta.detail;
    }


    if (
      respuesta?.message
    ) {
      return respuesta.message;
    }


    if (
      respuesta?.error
    ) {
      return respuesta.error;
    }


    return respaldo;
  }
}
