import { RecomendacionesComponent } from '../dashboard-cliente/recomendaciones/recomendaciones';
import { IndicadorSeleccion } from '../../directives/indicador-seleccion';
import { mensajeCheckout } from '../dashboard-cliente/recomendaciones/checkout-mensajes';
import { ToastService } from '../../services/toast.service';
import { compararFechaViaje } from '../../services/orden-listados';
import { Tours } from '../../services/tours';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { distinctUntilChanged, finalize, Subscription, timeout } from 'rxjs';
import { ReservaEdicionComponent } from './reserva-edicion';
import { CalificarReserva } from '../resenas/calificar-reserva';
import { ResenasTour } from '../resenas/resenas-tour';
import {
  Component,
  DestroyRef,
  PLATFORM_ID,
  HostListener,
  computed,
  effect,
  untracked,
  inject,
  signal,
  viewChild
} from '@angular/core';

import {
  CurrencyPipe,
  DatePipe,
  isPlatformBrowser
} from '@angular/common';

import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { AuthService } from '../../services/auth.service';

import {
  Reserva,
  ReservasService,
  errorReserva, bloqueadaParaCancelarCliente
} from '../../services/reservas.service';

import { ClienteShell } from '../../layouts/cliente-shell/cliente-shell';

@Component({
  selector: 'app-reservas-lista',
  standalone: true,

  imports: [IndicadorSeleccion, RecomendacionesComponent, CalificarReserva, ResenasTour, ReservaEdicionComponent,
    CurrencyPipe,
    DatePipe,
    RouterLink
  ],

  templateUrl: './reservas-lista.html',
  styleUrls: ['./reservas-lista.css', './reservas-lista.responsive.scss']
})
export class ReservasListaComponent {
  readonly clienteShell = inject(ClienteShell, { optional: true });
  readonly checkoutPendiente = viewChild(RecomendacionesComponent);
  private readonly pagoToasts = inject(ToastService);
  mostrarErrorPago(mensaje: string): void {
    this.pagoToasts.show('warning', mensajeCheckout(mensaje,
      'No pudimos abrir el pago. Comprueba tu conexión e inténtalo nuevamente.'), 7000, 'Completar pago');
  }

  pagoVigente(reserva: Reserva): boolean {
    return reserva.puedePagar === true && reserva.estado === 'PENDIENTE' && !reserva.pagada
      && (!reserva.venceEn || Date.parse(reserva.venceEn) > this.api.ahora());
  }

  tiempoPago(reserva: Reserva): string {
    if (!reserva.venceEn) return '';
    const segundos = Math.max(0, Math.ceil((Date.parse(reserva.venceEn) - this.api.ahora()) / 1000));
    return `${Math.floor(segundos / 60).toString().padStart(2, '0')}:${(segundos % 60).toString().padStart(2, '0')}`;
  }

  completarPago(reserva: Reserva): void {
    if (!this.pagoVigente(reserva) || this.cancelando() || this.editandoReserva() || this.cargandoDetalle()) return;
    this.errorDetalle.set('');
    this.checkoutPendiente()?.abrirPagoPendiente(reserva);
  }

  alActualizarPago(reserva: Reserva): void {
    this.actualizarReservaLocal(reserva);
    if (this.reservaSeleccionada()?.id === reserva.id) {
      ++this.revisionDetalle;
      this.reservaSeleccionada.set(reserva);
      this.ubicarReserva(reserva);
    }
  }

  refrescarPagoCerrado(): void {
    const id = this.reservaSeleccionada()?.id;
    if (id && this.detalleMontado()) this.cargarDetalle(id);
  }

  private readonly api = inject(ReservasService);
  private readonly toursApi = inject(Tours);
  private readonly duraciones = signal<Partial<Record<number, number>>>({});
  readonly itinerarios = computed(() => {
    const duraciones = this.duraciones();
    return new Map<number, { duracion: string; retorno: string; dias: number } | null>(this.reservas().map(reserva => {
      const minutos = reserva.tourId ? duraciones[reserva.tourId] : undefined;
      if (minutos === undefined || !Number.isSafeInteger(minutos) || minutos <= 0)
        return [reserva.id, null] as const;
      const salida = Date.parse(reserva.fecha + 'T' + reserva.horaSalida + '-05:00');
      const retorno = new Date(salida + minutos * 60000);
      if (!Number.isFinite(retorno.getTime())) return [reserva.id, null] as const;
      const horas = Math.floor(minutos / 60);
      const resto = minutos % 60;
      const duracion = [horas ? `${horas} h` : '', resto ? `${resto} min` : ''].filter(Boolean).join(' ');
      const dias = Math.floor((Number(reserva.horaSalida.slice(0, 2)) * 60 + Number(reserva.horaSalida.slice(3, 5)) + minutos) / 1440);
      return [reserva.id, { duracion, retorno: retorno.toISOString(), dias }] as const;
    }));
  });
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private cargaTerminada = false;
  private destinoPendiente: number | null = null;
  private versionDestino = 0;
  private versionPanel = 0;
  private consultaDestino?: Subscription;
  private consultaDetalle?: Subscription;
  readonly calificarDetalle = signal(false);
  private calificarSolicitado = false;
  private sincronizandoDetalle = false;
  private revisionDetalle = 0;
  readonly auth = inject(AuthService);

  readonly reservas = signal<Reserva[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');

  readonly filtro = signal<
    '' | 'PENDIENTE' | 'CONFIRMADA' | 'CANCELADA' | 'COMPLETADA'
  >('');

  /*
   * detalleMontado:
   * controla si el offcanvas existe en el DOM.
   *
   * detalleAbierto:
   * controla su estado visual para poder animar
   * tanto entrada como salida.
   */
  readonly detalleMontado = signal(false);
  readonly detalleAbierto = signal(false);

  readonly cargandoDetalle = signal(false);
  readonly cancelando = signal(false);
  readonly editandoReserva = signal(false);

  readonly reservaSeleccionada =
    signal<Reserva | null>(null);

  readonly etapasViaje = [
    { nombre: 'Reservada', icono: 'M5 12l4 4L19 6' },
    { nombre: 'Salida', icono: 'M4 15l8-3 8 3-2 4H6l-2-4ZM12 12V5m0 0h4l-4 3' },
    { nombre: 'Finalizada', icono: 'M5 21V3m0 1h14l-3 4 3 4H5' }
  ] as const;
  readonly seguimientoViaje = computed(() => {
    const reserva = this.reservaSeleccionada();
    const cancelada = reserva?.estado === 'CANCELADA' || reserva?.estadoSalida === 'CANCELADA';
    const alcanzadas = !reserva ? 0 : cancelada ? 1 : reserva.estadoSalida === 'COMPLETADA' ? 3
      : reserva.estadoSalida === 'EN_CURSO' ? 2 : 1;
    return { cancelada, alcanzadas };
  });

  readonly confirmarCancelacion =
    signal(false);

  readonly mensajeDetalle =
    signal('');

  readonly errorDetalle =
    signal('');

  private temporizadorCierre:
    ReturnType<typeof setTimeout> | null = null;

  readonly pestanas = [
    { id: 'proximas', nombre: 'Próximas' }, { id: 'historial', nombre: 'Historial' }
  ] as const;
  readonly pestana = signal<'proximas' | 'historial'>('proximas');

  navegarPestanas(evento: KeyboardEvent, actual: 'proximas' | 'historial'): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(evento.key)) return;
    evento.preventDefault();
    const siguiente = evento.key === 'Home' ? 'proximas' : evento.key === 'End' ? 'historial'
      : actual === 'proximas' ? 'historial' : 'proximas';
    this.cambiarPestana(siguiente);
    const documento = (evento.currentTarget as HTMLElement).ownerDocument;
    documento.getElementById('tab-reservas-' + siguiente)?.focus();
  }

  readonly visibles = computed(() => {
    if (this.auth.usuario()?.rol === 'CLIENTE') {
      return this.reservas().filter(r => {
        const historial = r.estado === 'CANCELADA' || r.estadoSalida === 'COMPLETADA' || r.estadoSalida === 'CANCELADA';
        return this.pestana() === 'historial' ? historial : !historial && (r.estado === 'PENDIENTE' || r.estado === 'CONFIRMADA');
      }).sort((a, b) => compararFechaViaje(a, b, this.pestana() === 'historial'));
    }

    const estado = this.filtro();

    if (!estado) {
      return this.reservas();
    }

    if (estado === 'COMPLETADA') {
      return this.reservas().filter(
        r => r.estado === 'CONFIRMADA' && r.estadoSalida === 'COMPLETADA'
      );
    }

    return this.reservas()
      .filter(
        reserva =>
          reserva.estado === estado
      );
  });

  readonly tamanioPagina = 5;
  private readonly paginaSolicitada = signal(0);
  readonly totalPaginas = computed(() => Math.ceil(this.visibles().length / this.tamanioPagina));
  readonly paginaActual = computed(() => Math.min(this.paginaSolicitada(), Math.max(0, this.totalPaginas() - 1)));
  readonly inicioPagina = computed(() => this.paginaActual() * this.tamanioPagina);
  readonly finPagina = computed(() => Math.min(this.inicioPagina() + this.tamanioPagina, this.visibles().length));
  readonly reservasPagina = computed(() => this.visibles().slice(this.inicioPagina(), this.finPagina()));

  cambiarPestana(pestana: 'proximas' | 'historial'): void {
    this.pestana.set(pestana);
    this.paginaSolicitada.set(0);
  }

  cambiarPagina(pagina: number, evento: Event): void {
    if (this.cargando() || pagina < 0 || pagina >= this.totalPaginas()) return;
    this.paginaSolicitada.set(pagina);
    const documento = (evento.currentTarget as HTMLElement).ownerDocument;
    documento.getElementById('panel-reservas')?.focus({ preventScroll: true });
  }

  constructor() {
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const refresco = setInterval(() => this.sincronizarDetalle(), 15000);
      this.destroyRef.onDestroy(() => clearInterval(refresco));
    }
    this.toursApi.listarActivos().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: tours => this.duraciones.set(Object.fromEntries(tours.map(tour => [tour.id, tour.duracionMinutos]))),
      error: () => { /* Sin duracion verificada, se omite el retorno estimado. */ }
    });
    this.cargar();
    effect(() => {
      if (!this.cancelando() && !this.editandoReserva()) {
        untracked(() => this.abrirDestinoPendiente());
      }
    });
    if (this.auth.usuario()?.rol === 'CLIENTE') {
      this.route.queryParamMap.pipe(
        distinctUntilChanged((a, b) => a.get('reservaId') === b.get('reservaId') && a.get('calificar') === b.get('calificar')),
        takeUntilDestroyed(this.destroyRef)
      ).subscribe(params => {
        const valor = params.get('reservaId');
        ++this.versionDestino;
        this.consultaDestino?.unsubscribe();
        this.consultaDetalle?.unsubscribe();
        ++this.revisionDetalle;
        this.cargandoDetalle.set(false);
        this.calificarDetalle.set(false);
        this.calificarSolicitado = params.get('calificar') === '1';
        this.destinoPendiente = null;
        if (valor === null) {
          this.cerrarDetalle(false);
          return;
        }
        if (!/^[1-9]\d*$/.test(valor) || !Number.isSafeInteger(Number(valor))) {
          this.cerrarDetalle(false);
          this.error.set('La reserva indicada no es válida.');
          return;
        }
        this.destinoPendiente = Number(valor);
        this.abrirDestinoPendiente();
      });
    }
    this.destroyRef.onDestroy(() => {
      this.consultaDestino?.unsubscribe();
      this.consultaDetalle?.unsubscribe();
      if (this.temporizadorCierre) clearTimeout(this.temporizadorCierre);
    });
  }

  private ubicarReserva(reserva: Reserva): void {
    if (this.auth.usuario()?.rol !== 'CLIENTE') return;
    const historial = reserva.estado === 'CANCELADA' || reserva.estadoSalida === 'COMPLETADA'
      || reserva.estadoSalida === 'CANCELADA';
    this.pestana.set(historial ? 'historial' : 'proximas');
    const indice = this.visibles().findIndex(r => r.id === reserva.id);
    this.paginaSolicitada.set(indice < 0 ? 0 : Math.floor(indice / this.tamanioPagina));
  }

  private abrirDestinoPendiente(): void {
    const id = this.destinoPendiente;
    if (!id || !this.cargaTerminada || this.cargando() || this.cancelando() || this.editandoReserva()) return;
    this.destinoPendiente = null;
    this.error.set('');
    const reserva = this.reservas().find(r => r.id === id);
    if (reserva) {
      this.ubicarReserva(reserva);
      this.abrirDetalle(reserva);
      return;
    }
    const version = this.versionDestino;
    this.cerrarDetalle(false);
    this.consultaDestino = this.api.consultar(id).pipe(
      timeout(15000), takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: actual => {
        if (version !== this.versionDestino) return;
        this.reservas.update(lista => [...lista.filter(r => r.id !== id), actual]);
        this.ubicarReserva(actual);
        this.abrirDetalle(actual, false);
        this.calificarDetalle.set(this.calificarSolicitado && actual.puedeCalificar === true);
      },
      error: error => {
        if (version !== this.versionDestino) return;
        this.error.set(errorReserva(error));
      }
    });
  }

  // =========================================================
  // RESERVAS
  // =========================================================

  cargar(): void {
    if (this.cargando()) {
      return;
    }

    this.cargando.set(true);
    this.error.set('');

    this.api
      .listar(this.auth.tieneRol('OPERADOR', 'ADMIN'))
      .pipe(timeout(15000), takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: reservas => {
          this.reservas.set(reservas);
          this.cargando.set(false);
          this.cargaTerminada = true;
          this.abrirDestinoPendiente();
        },

        error: error => {
          this.reservas.set([]);

          this.error.set(
            errorReserva(error)
          );

          this.cargando.set(false);
          this.cargaTerminada = true;
          this.abrirDestinoPendiente();
        }
      });
  }

  cambiarFiltro(
    estado:
      '' |
      'PENDIENTE' |
      'CONFIRMADA' |
      'CANCELADA' |
      'COMPLETADA'
  ): void {
    this.filtro.set(estado);
    this.paginaSolicitada.set(0);
  }

  // =========================================================
  // DETALLE
  // =========================================================

  abrirDetalle(
    reserva: Reserva,
    actualizar = true
  ): void {
    ++this.versionDestino;
    this.consultaDestino?.unsubscribe();
    this.destinoPendiente = null;
    this.consultaDetalle?.unsubscribe();
    this.cargandoDetalle.set(false);
    this.calificarDetalle.set(false);
    ++this.revisionDetalle;
    const versionPanel = ++this.versionPanel;
    if (this.temporizadorCierre) {
      clearTimeout(
        this.temporizadorCierre
      );

      this.temporizadorCierre = null;
    }

    this.reservaSeleccionada.set(
      reserva
    );

    this.confirmarCancelacion.set(
      false
    );

    this.errorDetalle.set('');
    this.mensajeDetalle.set('');

    /*
     * Primero montamos el offcanvas completamente cerrado.
     */
    this.detalleAbierto.set(false);
    this.detalleMontado.set(true);

    /*
     * Esperamos a que Angular lo pinte en el DOM.
     * Después activamos el estado abierto para que
     * CSS pueda interpolar la transición.
     */
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!this.destroyRef.destroyed && this.detalleMontado() && this.reservaSeleccionada()?.id === reserva.id
            && versionPanel === this.versionPanel) this.detalleAbierto.set(true);
      });
    });

    if (actualizar) this.cargarDetalle(reserva.id);
  }

  private sincronizarDetalle(): void {
    const id = this.reservaSeleccionada()?.id;
    if (!id || !this.detalleAbierto() || this.sincronizandoDetalle || this.cargandoDetalle()
        || this.cancelando() || this.editandoReserva() || document.hidden) return;
    const revision = this.revisionDetalle;
    this.sincronizandoDetalle = true;
    this.api.consultar(id).pipe(takeUntilDestroyed(this.destroyRef),
      finalize(() => this.sincronizandoDetalle = false)).subscribe({
      next: r => {
        if (revision !== this.revisionDetalle || this.reservaSeleccionada()?.id !== id || !this.detalleAbierto() || this.cancelando()
            || this.editandoReserva() || this.cargandoDetalle()) return;
        this.reservaSeleccionada.set(r);
        this.actualizarReservaLocal(r);
        if (!this.puedeCancelar(r)) this.confirmarCancelacion.set(false);
      },
      error: () => { /* Un fallo de refresco no sustituye los mensajes de una operación. */ }
    });
  }

  private cargarDetalle(id: number): void {
    this.consultaDetalle?.unsubscribe();
    const revision = ++this.revisionDetalle;
    this.cargandoDetalle.set(true);
    this.consultaDetalle = this.api.consultar(id).pipe(
      timeout(15000), takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        if (revision === this.revisionDetalle) this.cargandoDetalle.set(false);
      })
    ).subscribe({
      next: reserva => {
        if (revision !== this.revisionDetalle) return;
        this.reservaSeleccionada.set(reserva);
        this.actualizarReservaLocal(reserva);
        if (this.route.snapshot.queryParamMap.get('reservaId') === String(id)) {
          this.ubicarReserva(reserva);
          this.calificarDetalle.set(this.calificarSolicitado && reserva.puedeCalificar === true);
        }
      },
      error: error => {
        if (revision !== this.revisionDetalle) return;
        this.errorDetalle.set(errorReserva(error));
        // No ofrecer acciones sobre una reserva que el servidor ya no permite consultar.
        this.error.set(errorReserva(error));
        this.cerrarDetalle(false);
      }
    });
  }

  cerrarDetalle(limpiarParametro = true): void {
    if (this.cancelando() || this.editandoReserva()) {
      return;
    }

    ++this.revisionDetalle;
    ++this.versionPanel;
    if (this.temporizadorCierre) clearTimeout(this.temporizadorCierre);
    this.consultaDetalle?.unsubscribe();
    this.cargandoDetalle.set(false);
    this.calificarDetalle.set(false);
    if (limpiarParametro && this.auth.usuario()?.rol === 'CLIENTE') {
      ++this.versionDestino;
      this.destinoPendiente = null;
      this.consultaDestino?.unsubscribe();
      void this.router.navigate([], {
        relativeTo: this.route, queryParams: { reservaId: null },
        queryParamsHandling: 'merge', preserveFragment: true, replaceUrl: true
      }).catch(() => this.error.set('No se pudo actualizar el enlace de la reserva.'));
    }

    /*
     * Primero iniciamos la animación de salida.
     */
    this.detalleAbierto.set(false);

    this.confirmarCancelacion.set(
      false
    );

    this.errorDetalle.set('');
    this.mensajeDetalle.set('');

    /*
     * El panel sigue montado mientras termina
     * la transición. Después se elimina del DOM.
     */
    this.temporizadorCierre =
      setTimeout(() => {
        this.detalleMontado.set(false);

        this.reservaSeleccionada.set(
          null
        );

        this.temporizadorCierre = null;
      }, 300);
  }

  // =========================================================
  // CANCELACIÓN
  // =========================================================

  solicitarCancelacion(): void {
    const reserva =
      this.reservaSeleccionada();

    if (
      !reserva ||
      !this.puedeCancelar(reserva) || this.editandoReserva()
    ) {
      return;
    }

    this.confirmarCancelacion.set(
      true
    );

    this.errorDetalle.set('');
    this.mensajeDetalle.set('');
  }

  cancelarCancelacion(): void {
    if (this.cancelando()) {
      return;
    }

    this.confirmarCancelacion.set(
      false
    );
  }

  cancelarReserva(): void {
    const reserva =
      this.reservaSeleccionada();

    if (
      !reserva ||
      !this.puedeCancelar(reserva) ||
      this.cancelando() || this.editandoReserva()
    ) {
      return;
    }

    ++this.revisionDetalle;
    this.cancelando.set(true);

    this.errorDetalle.set('');
    this.mensajeDetalle.set('');

    this.api
      .cancelar(reserva.id)
      .subscribe({
        next: actualizada => {
          this.reservaSeleccionada.set(
            actualizada
          );

          this.actualizarReservaLocal(
            actualizada
          );

          this.confirmarCancelacion.set(
            false
          );

          this.cancelando.set(false);

          this.mensajeDetalle.set(
            'Reserva cancelada. Los cupos fueron liberados correctamente.'
          );
        },

        error: error => {
          this.errorDetalle.set(
            errorReserva(error)
          );

          this.cancelando.set(false);
        }
      });
  }

  puedeCancelar(reserva: Reserva): boolean {
    return reserva.puedeCancelar && !bloqueadaParaCancelarCliente(reserva, this.auth.usuario()?.rol, this.api.ahora?.() ?? Date.now());
  }
  alModificarReserva(reserva: Reserva): void {
    ++this.revisionDetalle;
    if (this.reservaSeleccionada()?.id !== reserva.id) return;
    this.reservaSeleccionada.set(reserva);
    this.actualizarReservaLocal(reserva);
    this.confirmarCancelacion.set(false);
  }
  private actualizarReservaLocal(
    reserva: Reserva
  ): void {
    this.reservas.update(
      actuales =>
        actuales.map(
          actual =>
            actual.id === reserva.id
              ? reserva
              : actual
        )
    );
  }

  // =========================================================
  // UTILIDADES VISUALES
  // =========================================================

  etiquetaEstado(
    estado: Reserva['estado'],
    estadoSalida?: Reserva['estadoSalida']
  ): string {
    if (estadoSalida === 'NO_REALIZADA') return estado === 'CANCELADA' ? 'Cancelada · salida no realizada' : 'Salida no realizada';
    if (estado === 'CONFIRMADA' && estadoSalida === 'COMPLETADA') {
      return 'Completada';
    }
    switch (estado) {
      case 'CONFIRMADA':
        return 'Confirmada';

      case 'PENDIENTE':
        return 'Pendiente';

      case 'CANCELADA':
        return 'Cancelada';

      default:
        return estado;
    }
  }

  @HostListener(
    'document:keydown.escape'
  )
  cerrarConEscape(evento?: Event): void {
    if (evento?.defaultPrevented || this.checkoutPendiente()?.modalAbierto()) return;
    if (
      this.confirmarCancelacion()
    ) {
      this.cancelarCancelacion();
      return;
    }

    if (
      this.detalleAbierto()
    ) {
      this.cerrarDetalle();
    }
  }
}
