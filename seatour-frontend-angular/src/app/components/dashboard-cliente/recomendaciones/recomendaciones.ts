import { TarjetaBancaria } from '../../tarjeta-bancaria/tarjeta-bancaria';
import { PagoYape } from '../../pago-yape/pago-yape';
import { AuthService } from '../../../services/auth.service';
import { PreferenciasService } from '../../../services/preferencias.service';
import { cantidadPasajero, cambiarComposicionPasajeros } from '../../../services/composicion-pasajeros';
import { validarLuhn } from './pago-validadores';
import { ReservaPlanComponent } from './reserva-plan';
import { CacheGaleria } from './cache-galeria';
import { ScrollReveal } from '../../../directives/scroll-reveal';
import { ContenidoCarga } from '../../../directives/contenido-carga';
import { FotoGaleria } from './foto-galeria';
import { ResenasTour } from '../../resenas/resenas-tour';
import { UbicacionTour } from '../../ubicacion-tour/ubicacion-tour';
import { OPCIONES_ZONAS } from '../zonas-maritimas';
import {
  Component,
  computed,
  effect,
  untracked,
  DestroyRef,
  ElementRef,
  HostListener,
  Input,
  PLATFORM_ID,
  inject,
  signal,
  output
} from '@angular/core';

import {
  CurrencyPipe,
  DatePipe,
  isPlatformBrowser
} from '@angular/common';

import {
  IntelligenceService,
  RecomendacionIntelligence,
  PlanDiaRespuesta
} from '../../../services/intelligence.service';

import { RouterLink } from '@angular/router';
import { PronosticoMarino } from '../pronostico-marino/pronostico-marino';
import { MejorOpcionHoyComponent, ReservaMejorOpcion } from '../mejor-opcion-hoy/mejor-opcion-hoy';

import {
  FormControl,
  ReactiveFormsModule,
  Validators
} from '@angular/forms';

import {
  takeUntilDestroyed
} from '@angular/core/rxjs-interop';

import {
  Observable,
  Subscription,
  TimeoutError,
  catchError,
  concatMap,
  dematerialize,
  finalize,
  forkJoin,
  map,
  materialize,
  of,
  switchMap,
  throwError,
  timeout,
  timer
} from 'rxjs';

import {
  Tours
} from '../../../services/tours';

import {
  SalidaProgramada,
  SalidasService
} from '../../../services/salidas.service';

import {
  EmbarcacionPublica,
  EmbarcacionesService
} from '../../../services/embarcaciones.service';

import {
  Reserva,
  Adicional,
  TipoPasajero,
  TarifaPasajero,
  ReservasService,
  errorReserva
} from '../../../services/reservas.service';

import {
  MetodoPago,
  PagoRespuesta,
  PagosService
} from '../../../services/pagos.service';

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ToastService } from '../../../services/toast.service';
import { errorCheckoutHttp, mensajeCheckout } from './checkout-mensajes';


interface TourDestacadoConSalida {
  promedioEstrellas?: number | null;
  cantidadResenas?: number;
  zonaMaritima?: import('../../../services/tours').ZonaMaritimaTour | null;
  id: number;
  nombre: string;
  descripcion: string;
  duracionMinutos: number;
  precioBase: number;
  activo: boolean;
  categoriaId: number;
  imagenUrl: string | null;
  imagenesAdicionales?: string[];

  categoria?: {
    id: number;
    nombre: string;
    descripcion?: string | null;
  } | null;

  proximaSalida: SalidaProgramada | null;
  salidas: SalidaProgramada[];
  errorSalida: boolean;
}


@Component({
  selector: 'app-recomendaciones',
  standalone: true,

  imports: [ContenidoCarga, FotoGaleria, ScrollReveal, PagoYape, TarjetaBancaria, ReservaPlanComponent, ResenasTour, UbicacionTour,
    MejorOpcionHoyComponent,
    RouterLink,
    PronosticoMarino,
    CurrencyPipe,
    DatePipe,
    ReactiveFormsModule
  ],

  templateUrl: './recomendaciones.html',
  styleUrls: ['./recomendaciones.css', './recomendaciones.responsive.scss']
})
export class RecomendacionesComponent {

  @Input() soloDetalle = false;
  @Input() modoConsulta = false;
  @Input() mostrarGaleriaTour = false;
  readonly indiceFotoTour = signal(0);
  readonly errorFotoTour = signal(false);
  readonly galeriaTour = computed(() => {
    const tour = this.tourSeleccionado();
    return [...new Set([tour?.imagenUrl, ...(tour?.imagenesAdicionales ?? [])]
      .filter((url): url is string => !!url))];
  });
  private readonly fotoTourCargada = signal<string | null>(null);
  private readonly cacheFotosTour = new CacheGaleria();
  private cargaFotoTour = 0;
  private sesionFotosTour = 0;
  private readonly httpImagenes = inject(HttpClient);
  readonly fotoDetalleTour = computed(() => this.mostrarGaleriaTour
    ? this.fotoTourCargada() : this.tourSeleccionado()?.imagenUrl);

  seleccionarFotoTour(indice: number): void {
    const url = this.galeriaTour()[indice];
    if (!url) return;
    this.indiceFotoTour.set(indice);
    this.errorFotoTour.set(false);
    const carga = ++this.cargaFotoTour;
    const sesion = this.sesionFotosTour;
    this.cacheFotosTour.cargar(this.toursService.urlImagen(url), this.descargaFotoTour(url)).subscribe({
      next: foto => {
        if (sesion !== this.sesionFotosTour) return;
        if (carga === this.cargaFotoTour) this.fotoTourCargada.set(foto);
        if (indice === 0) {
          this.galeriaTour().slice(1).forEach(adicional => this.cacheFotosTour.precargar(
            this.toursService.urlImagen(adicional), this.descargaFotoTour(adicional)));
        }
      },
      error: () => {
        if (carga === this.cargaFotoTour && !this.fotoTourCargada()) this.errorFotoTour.set(true);
      }
    });
  }

  private descargaFotoTour(url: string): (() => Observable<Blob>) | undefined {
    // Las URL externas anteriores conservan su carga nativa, sin exigir CORS.
    return url.startsWith('/api/tours/imagenes/')
      ? () => this.httpImagenes.get(this.toursService.urlImagen(url), { responseType: 'blob' })
      : undefined;
  }

  private limpiarFotosTour(): void {
    ++this.sesionFotosTour;
    ++this.cargaFotoTour;
    this.cacheFotosTour.limpiar();
    this.fotoTourCargada.set(null);
  }

  readonly detalleCerrado = output<void>();
  readonly pagoReservaActualizada = output<Reserva>();
  readonly errorRecuperacionPago = output<string>();
  readonly recuperandoPago = signal(false);
  readonly verificandoPago = signal(false);
  readonly pagoIncierto = signal(false);
  private ultimaConsultaVencimiento: number | null = null;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly destroyRef =
    inject(DestroyRef);

  private readonly navegador =
    isPlatformBrowser(
      inject(PLATFORM_ID)
    );

  readonly toursService =
    inject(Tours);

  private readonly salidasService =
    inject(SalidasService);

  private readonly intelligenceService =
    inject(IntelligenceService);

  readonly embarcacionesService =
    inject(EmbarcacionesService);

  private readonly reservasService =
    inject(ReservasService);

  private readonly pagosService =
    inject(PagosService);


  // =========================================================
  // TOURS
  // =========================================================

  readonly toursDestacados =
    signal<TourDestacadoConSalida[]>([]);

  readonly cargandoTours =
    signal(false);

  readonly errorTours =
    signal('');

  readonly imagenesToursFallidas =
    signal<Set<number>>(new Set());

  readonly recomendacionesIntelligence =
    signal<RecomendacionIntelligence[]>([]);

  readonly cargandoIntelligence =
    signal(false);

  readonly errorIntelligence =
    signal('');

    readonly planDia =
  signal<PlanDiaRespuesta | null>(null);

readonly cargandoPlanDia =
  signal(false);

readonly errorPlanDia =
  signal(false);

readonly fechaMinimaPlan = signal(this.hoyPeru());
readonly fechaMaximaPlan = signal(this.sumarDiasPlan(this.fechaMinimaPlan(), 45));
readonly fechaPlanDia = signal(this.fechaMinimaPlan());
private readonly authPlan = inject(AuthService);
private fechaManualPlan: string | null = null;
private versionPlan = 0;
private consultaPlanClave = '';

private hoyPeru(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const parte = (tipo: string) => partes.find(p => p.type === tipo)!.value;
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

private sumarDiasPlan(fecha: string, dias: number): string {
  const dia = new Date(`${fecha}T12:00:00Z`);
  dia.setUTCDate(dia.getUTCDate() + dias);
  return dia.toISOString().slice(0, 10);
}

private actualizarLimitesPlan(): void {
  const hoy = this.hoyPeru();
  this.fechaMinimaPlan.set(hoy);
  this.fechaMaximaPlan.set(this.sumarDiasPlan(hoy, 45));
}

private fechaPlanValida(fecha: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)
      || fecha < this.fechaMinimaPlan() || fecha > this.fechaMaximaPlan()) return false;
  const dia = new Date(`${fecha}T12:00:00Z`);
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === fecha;
}

private claveFechaPlan(): string | null {
  const id = this.authPlan.usuario()?.id;
  return id == null ? null : `seatour:intelligence:plan-dia:fecha-manual:${id}`;
}

private persistirFechaPlan(fecha: string | null): void {
  const clave = this.claveFechaPlan();
  if (!this.navegador || !clave) return;
  try {
    if (fecha === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, fecha);
  } catch { /* La seleccion en memoria sigue funcionando si el almacenamiento no esta disponible. */ }
}

private restaurarFechaPlan(): void {
  this.actualizarLimitesPlan();
  const clave = this.claveFechaPlan();
  let guardada: string | null = null;
  try { if (clave) guardada = localStorage.getItem(clave); } catch { /* Usar fecha automatica. */ }
  this.fechaManualPlan = guardada !== null && this.fechaPlanValida(guardada) ? guardada : null;
  if (guardada !== null && this.fechaManualPlan === null) this.persistirFechaPlan(null);
  this.fechaPlanDia.set(this.fechaManualPlan ?? this.fechaMinimaPlan());
}

@HostListener('window:focus')
@HostListener('document:visibilitychange')
revalidarFechaPlan(): void {
  if (!this.navegador || this.soloDetalle || document.hidden) return;
  if (this.fechaMinimaPlan() !== this.hoyPeru()) {
    this.actualizarLimitesPlan();
    this.cargarPlanDia();
  }
}

readonly zonasPlanDia = OPCIONES_ZONAS;
readonly zonaPlanDia = signal<import('../../../services/tours').ZonaMaritimaTour>('MANCORA');

private consultaPlanDia?: Subscription;


  // =========================================================
  // MODAL
  // =========================================================

  readonly tourSeleccionado =
    signal<TourDestacadoConSalida | null>(
      null
    );

  readonly salidaSeleccionada =
    signal<SalidaProgramada | null>(
      null
    );

  readonly modalAbierto =
    signal(false);

  readonly modoReserva =
    signal(false);


  // =========================================================
  // CHECKOUT
  // =========================================================

  readonly pasoCheckout =
    signal<'RESERVA' | 'PAGO' | 'CONFIRMACION'>(
      'RESERVA'
    );

  readonly reservaPendiente =
    signal<Reserva | null>(
      null
    );

  readonly creandoReserva =
    signal(false);

  readonly procesandoPago =
    signal(false);

  readonly errorCheckout =
    signal('');

  readonly pagoRechazado =
    signal<PagoRespuesta | null>(
      null
    );

  readonly pagoConfirmado =
    signal<PagoRespuesta | null>(
      null
    );

  readonly metodoPago =
    signal<MetodoPago>(
      'TARJETA'
    );


  // =========================================================
  // PASAJEROS
  // =========================================================

  readonly pasajeros =
    new FormControl(
      1,
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.min(1),
          Validators.pattern(/^\d+$/)
        ]
      }
    );

  readonly tarifasPasajeros =
    signal<TarifaPasajero[]>([]);

  readonly cargandoTarifas =
    signal(false);

  readonly errorTarifas =
    signal('');

  readonly adicionalesDisponibles =
    signal<Adicional[]>([]);

  readonly adicionalesSeleccionados =
    signal<number[]>([]);

  readonly cargandoAdicionales =
    signal(false);

  readonly errorAdicionales =
    signal('');

  private consultaAdicionales?: Subscription;


  cargarAdicionales(): void {

    const salida =
      this.salidaSeleccionada();

    if (
      !salida ||
      this.creandoReserva() ||
      this.reservaPendiente()
    ) {
      return;
    }

    this.consultaAdicionales
      ?.unsubscribe();

    this.adicionalesDisponibles
      .set([]);

    this.adicionalesSeleccionados
      .set([]);

    this.errorAdicionales
      .set('');

    this.cargandoAdicionales
      .set(true);

    this.consultaAdicionales =
      this.reservasService
        .adicionalesPorTour(
          salida.tourId
        )
        .pipe(
          takeUntilDestroyed(
            this.destroyRef
          )
        )
        .subscribe({

          next: adicionales => {

            this.adicionalesDisponibles
              .set(adicionales);

            this.cargandoAdicionales
              .set(false);
          },

          error: () => {

            this.errorAdicionales.set(
              'No pudimos cargar los adicionales de este tour.'
            );

            this.cargandoAdicionales
              .set(false);
          }

        });
  }


  seleccionarAdicional(
    id: number
  ): void {

    if (
      this.creandoReserva() ||
      this.reservaPendiente() ||
      this.cargandoAdicionales()
    ) {
      return;
    }

    if (
      !this.adicionalesDisponibles()
        .some(
          adicional =>
            adicional.id === id
        )
    ) {
      return;
    }

    this.adicionalesSeleccionados
      .update(ids =>
        ids.includes(id)
          ? ids.filter(
              item => item !== id
            )
          : [...ids, id]
      );
  }


  subtotalAdicionales(): number {

    const seleccionados =
      this.adicionalesSeleccionados();

    return (
      this.adicionalesDisponibles()
        .filter(
          adicional =>
            seleccionados.includes(
              adicional.id
            )
        )
        .reduce(
          (suma, adicional) =>
            suma +
            Math.round(
              adicional.precio * 100
            ) *
            (
              adicional.tipoCobro ===
              'POR_PERSONA'
                ? this.pasajeros.value
                : 1
            ),
          0
        ) / 100
    );
  }


  readonly cantidades =
    signal({
      ninos: 0,
      adultos: 1,
      adultosMayores: 0
    });


  cantidad(tipo: TipoPasajero): number {
    return cantidadPasajero(this.cantidades(), tipo);
  }

  cambiarCantidad(tipo: TipoPasajero, cambio: number): void {
    if (this.creandoReserva() || this.reservaPendiente()) return;
    const composicion = cambiarComposicionPasajeros(this.cantidades(), tipo, cambio,
      this.pasajeros.value, this.salidaSeleccionada()?.cuposDisponibles ?? 0);
    if (!composicion) return;
    this.cantidades.set(composicion);
    this.pasajeros.setValue(this.pasajeros.value + cambio);
  }


  cargarTarifas(): void {

    if (
      this.cargandoTarifas()
    ) {
      return;
    }

    this.cargandoTarifas
      .set(true);

    this.errorTarifas
      .set('');

    this.reservasService
      .tarifas()
      .pipe(
        takeUntilDestroyed(
          this.destroyRef
        )
      )
      .subscribe({

        next: tarifas => {

          this.tarifasPasajeros
            .set(tarifas);

          this.cargandoTarifas
            .set(false);
        },

        error: () => {

          this.cargandoTarifas
            .set(false);

          this.errorTarifas.set(
            'No pudimos cargar las tarifas de pasajeros. Inténtalo nuevamente.'
          );
        }

      });
  }


  precioPasajero(
    tipo: TipoPasajero
  ): number {

    const tarifa =
      this.tarifasPasajeros()
        .find(
          tarifa =>
            tarifa.tipo === tipo
        );

    if (!tarifa) {
      return 0;
    }

    const centimosBase =
      Math.round(
        (
          this.salidaSeleccionada()
            ?.precioPorPasajero ?? 0
        ) * 100
      );

    return (
      Math.round(
        centimosBase *
        (
          100 -
          tarifa.porcentajeDescuento
        ) / 100
      ) / 100
    );
  }


  puedeContinuarReserva(): boolean {

    return (
      !!this.salidaSeleccionada() &&
      (!!this.reservaPendiente() || this.reservasService.admiteNuevaReserva(this.salidaSeleccionada()!)) &&
      !this.creandoReserva() &&
      !this.cargandoTarifas() &&
      !this.errorTarifas() &&
      this.tarifasPasajeros().length > 0 &&
      !this.cargandoAdicionales() &&
      !this.errorAdicionales() &&
      this.pasajeros.valid
    );
  }


  // =========================================================
  // TARJETA
  // =========================================================

  readonly numeroTarjeta =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          validarLuhn
        ]
      }
    );

  readonly titularTarjeta =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.minLength(3),
          Validators.maxLength(80)
        ]
      }
    );

  readonly mesTarjeta =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.pattern(
            /^(0?[1-9]|1[0-2])$/
          )
        ]
      }
    );

  readonly anioTarjeta =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.pattern(
            /^\d{4}$/
          )
        ]
      }
    );

  readonly cvvTarjeta =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.pattern(
            /^\d{3,4}$/
          )
        ]
      }
    );


  // =========================================================
  // YAPE
  // =========================================================

  readonly celularYape =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.pattern(
            /^9\d{8}$/
          )
        ]
      }
    );

  readonly codigoYape =
    new FormControl(
      '',
      {
        nonNullable: true,

        validators: [
          Validators.required,
          Validators.pattern(
            /^\d{6}$/
          )
        ]
      }
    );


  // =========================================================
  // EMBARCACIÓN
  // =========================================================

  readonly embarcacion =
    signal<EmbarcacionPublica | null>(
      null
    );

  readonly cargandoEmbarcacion =
    signal(false);

  readonly errorEmbarcacion =
    signal('');

  readonly fichaEmbarcacionAbierta =
    signal(false);

  readonly imagenEmbarcacion =
    signal<string | null>(
      null
    );

  readonly imagenEmbarcacionFallida =
    signal(false);

  readonly galeriaEmbarcacion = signal<string[]>([]);
  readonly indiceImagenEmbarcacion = signal(0);
  private consultaEmbarcacion = 0;
  private cargaFotoEmbarcacion = 0;
  private readonly fotosEmbarcacion = new CacheGaleria();
  private readonly liberarFotos = this.destroyRef.onDestroy(() => {
    this.limpiarImagenEmbarcacion();
    this.limpiarFotosTour();
  });
  private focoAnteriorEmbarcacion: HTMLElement | null = null;

  seleccionarImagenEmbarcacion(indice: number): void {
    const url = this.galeriaEmbarcacion()[indice];
    if (!url) return;
    this.indiceImagenEmbarcacion.set(indice);
    this.imagenEmbarcacionFallida.set(false);
    const carga = ++this.cargaFotoEmbarcacion;
    const consulta = this.consultaEmbarcacion;
    this.fotosEmbarcacion.cargar(url, () => this.embarcacionesService.obtenerImagen(url)).subscribe({
      next: local => {
        if (consulta !== this.consultaEmbarcacion || !this.fichaEmbarcacionAbierta()) return;
        if (carga === this.cargaFotoEmbarcacion) this.imagenEmbarcacion.set(local);
        if (indice === 0) {
          this.galeriaEmbarcacion().slice(1).forEach(adicional => this.fotosEmbarcacion.precargar(
            adicional, () => this.embarcacionesService.obtenerImagen(adicional)));
        }
      },
      error: () => {
        if (carga === this.cargaFotoEmbarcacion && this.fichaEmbarcacionAbierta()
            && !this.imagenEmbarcacion()) this.imagenEmbarcacionFallida.set(true);
      }
    });
  }



  // =========================================================
  // INIT
  // =========================================================

  private readonly preferencias = inject(PreferenciasService);
  private consultaIntelligence?: Subscription;

  ngOnInit(): void {

    if (!this.navegador) {
      return;
    }

    if (!this.soloDetalle) {
      this.restaurarFechaPlan();
      this.preferencias.actualizadas.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        this.cargarIntelligence();
        this.cargarPlanDia(true);
      });
      this.cargarIntelligence();
      this.cargarPlanDia();
    }

    if (!this.modoConsulta) this.cargarTarifas();
  }


  // =========================================================
  // TOURS / INTELLIGENCE
  // =========================================================

  cargarIntelligence(): void {

    this.consultaIntelligence?.unsubscribe();

    this.cargandoIntelligence
      .set(true);

    this.cargandoTours
      .set(true);

    this.errorIntelligence
      .set('');

    this.errorTours
      .set('');

    this.consultaIntelligence = this.intelligenceService
      .recomendaciones()
      .pipe(

        switchMap(
          recomendaciones => {

            const top =
              recomendaciones.slice(
                0,
                3
              );

            this.recomendacionesIntelligence
              .set(top);

            if (
              top.length === 0
            ) {
              return of<
                TourDestacadoConSalida[]
              >([]);
            }

            return this.toursService
              .listarActivos()
              .pipe(

                switchMap(
                  tours => {

                    const recomendados =
                      top
                        .map(
                          recomendacion => {

                            const tour =
                              tours.find(
                                item =>
                                  item.id ===
                                  recomendacion.tourId
                              );

                            return (
                              tour ?? null
                            );
                          }
                        )
                        .filter(
                          (
                            tour
                          ): tour is NonNullable<
                            typeof tour
                          > =>
                            tour !== null
                        );

                    if (
                      recomendados.length === 0
                    ) {
                      return of<
                        TourDestacadoConSalida[]
                      >([]);
                    }

                    return forkJoin(

                      recomendados.map(
                        tour =>

                          this.salidasService
                            .listarDisponiblesPorTour(
                              tour.id
                            )
                            .pipe(

                              map(
                                salidas => {

                                  const ordenadas =
                                    [...salidas]
                                      .sort(
                                        (
                                          a,
                                          b
                                        ) =>
                                          `${a.fecha}T${a.horaSalida}`
                                            .localeCompare(
                                              `${b.fecha}T${b.horaSalida}`
                                            )
                                      );

                                  const resultado:
                                    TourDestacadoConSalida =
                                  {
                                    ...tour,

                                    categoria:
                                      null,

                                    salidas:
                                      ordenadas,

                                    proximaSalida:
                                      ordenadas[0]
                                      ?? null,

                                    errorSalida:
                                      false
                                  };

                                  return resultado;
                                }
                              ),

                              catchError(
                                () => {

                                  const resultado:
                                    TourDestacadoConSalida =
                                  {
                                    ...tour,

                                    categoria:
                                      null,

                                    salidas:
                                      [],

                                    proximaSalida:
                                      null,

                                    errorSalida:
                                      true
                                  };

                                  return of(
                                    resultado
                                  );
                                }
                              )

                            )

                      )

                    );
                  }
                )

              );
          }
        ),

        takeUntilDestroyed(
          this.destroyRef
        )

      )
      .subscribe({

        next: tours => {

          this.toursDestacados
            .set(tours);

          this.imagenesToursFallidas
            .set(
              new Set()
            );

          this.cargandoIntelligence
            .set(false);

          this.cargandoTours
            .set(false);
        },

        error: () => {

          this.errorIntelligence
            .set(
              'No pudimos cargar tus recomendaciones.'
            );

          this.cargandoIntelligence
            .set(false);

          this.cargandoTours
            .set(false);
        }

      });
  }

descansoEntreExperiencias(indice: number): { inicio: string; fin: string } | null {
  const items = this.planDia()?.items;
  const actual = items?.[indice];
  const siguiente = items?.[indice + 1];
  if (!actual || !siguiente) return null;

  // El backend devuelve fechas/horas locales de Lima: comparar sin convertir la zona.
  const fecha = siguiente.horaInicio.slice(0, 10);
  const inicioFranja = `${fecha}T12:30:00`;
  const finFranja = `${fecha}T15:30:00`;
  const finExperiencia = actual.horaFin;
  const inicioSiguiente = siguiente.horaInicio;
  const inicio = finExperiencia > inicioFranja ? finExperiencia : inicioFranja;
  const fin = inicioSiguiente < finFranja ? inicioSiguiente : finFranja;
  return inicio < fin ? { inicio, fin } : null;
}

cambiarFechaPlanDia(fecha: string): void {
  this.actualizarLimitesPlan();
  if (!this.fechaPlanValida(fecha)) return;
  const mismaFecha = fecha === this.fechaPlanDia();
  const mismaSeleccion = fecha === this.fechaManualPlan;
  this.fechaManualPlan = fecha;
  this.persistirFechaPlan(fecha);
  // Elegir manualmente la fecha automatica tambien debe quedar persistido.
  if (mismaFecha && (mismaSeleccion || (!this.cargandoPlanDia() && this.planDia() !== null))) return;
  this.fechaPlanDia.set(fecha);
  this.cargarPlanDia();
}

actualizarFechaPronostico(_fecha: string): void {
  // El plan es la fuente de la fecha. Una emision interna no cambia la seleccion,
  // no se persiste y no duplica consultas; solo revalida si ha cambiado el dia en Peru.
  this.revalidarFechaPlan();
}

cambiarZonaPlanDia(valor: string): void {
  const zona = this.zonasPlanDia.find(zona => zona.valor === valor);
  if (!zona || zona.valor === this.zonaPlanDia()) return;
  this.zonaPlanDia.set(zona.valor);
  this.cargarPlanDia();
}

cargarPlanDia(forzar = false): void {
  this.actualizarLimitesPlan();
  if (this.fechaManualPlan !== null && !this.fechaPlanValida(this.fechaManualPlan)) {
    this.fechaManualPlan = null;
    this.persistirFechaPlan(null);
  }
  const manual = this.fechaManualPlan;
  const fecha = manual ?? this.fechaMinimaPlan();
  const zona = this.zonaPlanDia();
  const clave = `${manual ? 'manual' : 'auto'}:${fecha}:${zona}`;
  if (!forzar && this.cargandoPlanDia() && this.consultaPlanClave === clave) return;
  const version = ++this.versionPlan;
  this.consultaPlanDia?.unsubscribe();
  this.consultaPlanClave = clave;
  this.fechaPlanDia.set(fecha);
  this.planDia.set(null);
  this.cargandoPlanDia.set(true);
  this.errorPlanDia.set(false);

  this.consultaPlanDia = this.intelligenceService.planDia(fecha, zona).pipe(
    switchMap(plan => {
      if (manual !== null || plan.items.length > 0 || version !== this.versionPlan) {
        return of({ plan, fecha });
      }
      const manana = this.sumarDiasPlan(fecha, 1);
      this.fechaPlanDia.set(manana);
      return this.intelligenceService.planDia(manana, zona).pipe(map(siguiente => ({ plan: siguiente, fecha: manana })));
    }),
    takeUntilDestroyed(this.destroyRef)
  ).subscribe({
    next: resultado => {
      if (version !== this.versionPlan) return;
      this.fechaPlanDia.set(resultado.fecha);
      this.planDia.set(resultado.plan);
      this.cargandoPlanDia.set(false);
    },
    error: () => {
      if (version !== this.versionPlan) return;
      this.errorPlanDia.set(true);
      this.cargandoPlanDia.set(false);
    }
  });
}
  // =========================================================
  // DETALLE
  // =========================================================

  tourPorId(
    id: number
  ): TourDestacadoConSalida | null {

    return (
      this.toursDestacados()
        .find(
          tour =>
            tour.id === id
        ) ?? null
    );
  }

fechaHoraRecomendada(tour: TourDestacadoConSalida, salidaId: number | null): string | null {
  const salida = tour.salidas.find(item => item.id === salidaId) ?? tour.proximaSalida;
  return salida ? `${salida.fecha}T${salida.horaSalida}` : null;
}

ringOffset(score: number): number {
  const porcentaje = Math.max(0, Math.min(100, score));
  const radio = 18;
  const circunferencia = 2 * Math.PI * radio;
  return circunferencia * (1 - porcentaje / 100);
}
  abrirDetalle(
    tour: TourDestacadoConSalida
  ): void {
    this.limpiarFotosTour();
    this.indiceFotoTour.set(0);
    this.errorFotoTour.set(false);
    this.tourSeleccionado.set(
      tour
    );
    if (this.mostrarGaleriaTour) this.seleccionarFotoTour(0);

    this.salidaSeleccionada.set(
      null
    );

    this.modalAbierto.set(
      true
    );

    this.modoReserva.set(
      false
    );

    this.reiniciarCheckout();

    this.cerrarFichaEmbarcacion();
  }

  abrirPagoPendiente(reserva: Reserva): void {
    if (this.recuperandoPago() || this.procesandoPago()) return;
    this.recuperandoPago.set(true);
    this.reservasService.consultar(reserva.id).pipe(
      switchMap(actual => {
        this.pagoReservaActualizada.emit(actual);
        if (actual.puedePagar !== true) return throwError(() => new Error(actual.vencida
          ? 'La reserva venci\u00f3. Sus cupos fueron liberados.' : 'Esta reserva ya no admite pagos.'));
        return forkJoin({ salida: this.salidasService.obtenerPorId(actual.salidaId), tours: this.toursService.listarActivos() })
          .pipe(map(datos => ({ ...datos, reserva: actual })));
      }), timeout(15000), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.recuperandoPago.set(false))
    ).subscribe({
      next: ({ salida, tours, reserva: actual }) => {
        const tour = tours.find(t => t.id === actual.tourId);
        if (!tour) { this.errorRecuperacionPago.emit('El tour de esta reserva no est\u00e1 disponible.'); return; }
        this.reiniciarCheckout();
        this.tourSeleccionado.set({ ...tour, proximaSalida: salida, salidas: [salida], errorSalida: false });
        this.salidaSeleccionada.set(salida);
        this.cantidades.set({ ninos: actual.ninos ?? 0, adultos: actual.adultos ?? 0, adultosMayores: actual.adultosMayores ?? 0 });
        this.pasajeros.setValue(actual.pasajeros);
        this.reservaPendiente.set(actual);
        this.pasoCheckout.set('PAGO');
        this.modoReserva.set(true);
        this.modalAbierto.set(true);
      },
      error: error => this.errorRecuperacionPago.emit(error instanceof HttpErrorResponse ? errorReserva(error) : error.message)
    });
  }

  tiempoRestantePago(): string {
    const vence = this.reservaPendiente()?.venceEn;
    if (!vence) return '';
    const segundos = Math.max(0, Math.ceil((Date.parse(vence) - this.reservasService.ahora()) / 1000));
    return `${Math.floor(segundos / 60).toString().padStart(2, '0')}:${(segundos % 60).toString().padStart(2, '0')}`;
  }

  reservaPagoVencida(): boolean {
    const r = this.reservaPendiente();
    return !!r?.vencida || !!(r?.estado === 'PENDIENTE' && r.venceEn && Date.parse(r.venceEn) <= this.reservasService.ahora());
  }

  private readonly vigilarPagoPendiente = effect(() => {
    const reserva = this.reservaPendiente();
    const ahora = this.reservasService.ahora();
    if (this.modalAbierto() && reserva?.estado === 'PENDIENTE' && reserva.venceEn
        && Date.parse(reserva.venceEn) <= ahora && !this.procesandoPago() && !this.verificandoPago()
        && this.ultimaConsultaVencimiento !== reserva.id) {
      untracked(() => { this.ultimaConsultaVencimiento = reserva.id; this.consultarEstadoPago(); });
    }
  });

  private readonly checkoutToasts = inject(ToastService);
  private ultimoAvisoCheckout = '';
  private readonly avisosCheckout = effect(() => {
    const abierta = this.modalAbierto();
    const reserva = this.reservaPendiente();
    const vencida = this.reservaPagoVencida();
    const rechazo = this.pagoRechazado();
    const error = this.errorCheckout();
    const mensaje = !abierta || this.procesandoPago() ? '' : vencida
      ? 'La reserva venció. El plazo para completar el pago terminó y sus cupos fueron liberados.'
      : reserva?.estado === 'CANCELADA' ? 'Esta reserva fue cancelada y no admite pagos.'
      : error || this.errorTarifas() || this.errorAdicionales() || (!this.rechazoYapePresentado() ? rechazo?.mensaje || (reserva?.ultimoPagoEstado === 'RECHAZADO'
        ? 'El último pago fue rechazado. Corrige los datos o cambia el método e inténtalo nuevamente.' : '') : '');
    const clave = mensaje ? `${reserva?.id ?? ''}:${!error && (rechazo || reserva?.ultimoPagoEstado === 'RECHAZADO') && !vencida
      ? 'rechazado' : mensaje}` : '';
    if (clave === this.ultimoAvisoCheckout) return;
    this.ultimoAvisoCheckout = clave;
    if (mensaje) untracked(() => this.checkoutToasts.show(
      error === 'La reserva sigue pendiente. Puedes completar su pago.' ? 'info' : 'warning',
      mensajeCheckout(mensaje, 'No pudimos completar la operación. Inténtalo nuevamente.'), 7000,
      vencida ? 'Reserva vencida' : rechazo || reserva?.ultimoPagoEstado === 'RECHAZADO' ? 'Pago rechazado' : 'Tu reserva'
    ));
  });

  consultarEstadoPago(): void {
    const reserva = this.reservaPendiente();
    if (!reserva || this.verificandoPago() || this.procesandoPago()) return;
    this.verificandoPago.set(true);
    this.reservasService.consultar(reserva.id).pipe(
      timeout(15000), takeUntilDestroyed(this.destroyRef),
      finalize(() => this.verificandoPago.set(false))
    ).subscribe({
      next: actual => {
        if (this.reservaPendiente()?.id !== actual.id) return;
        this.reservaPendiente.set(actual);
        this.pagoReservaActualizada.emit(actual);
        this.pagoIncierto.set(false);
        if (actual.estado === 'CONFIRMADA') {
          this.errorCheckout.set(''); this.pagoRechazado.set(null); this.pasoCheckout.set('CONFIRMACION');
        } else if (actual.vencida || actual.estado === 'CANCELADA') {
          this.errorCheckout.set(actual.vencida ? 'La reserva venci\u00f3 y sus cupos fueron liberados.' : 'La reserva fue cancelada y no admite pagos.');
        } else if (actual.puedePagar !== true) {
          this.errorCheckout.set('Esta reserva ya no admite pagos. Actualiza su detalle.');
        } else {
          this.errorCheckout.set(actual.ultimoPagoEstado === 'RECHAZADO'
            ? 'Puedes corregir los datos o cambiar el m\u00e9todo y volver a pagar esta misma reserva.'
            : 'La reserva sigue pendiente. Puedes completar su pago.');
        }
      },
      error: () => {
        this.pagoIncierto.set(true);
        this.errorCheckout.set('No pudimos comprobar el estado. Consulta nuevamente antes de reintentar el pago.');
      }
    });
  }

  reservarMejorOpcion({ tour, salida }: ReservaMejorOpcion): void {
    if (this.procesandoPago() || this.creandoReserva()) return;
    // Reutilizar el checkout individual con la salida exacta recién consultada.
    this.abrirDetalle({ ...tour, proximaSalida: salida, salidas: [salida], errorSalida: false });
    this.seleccionarSalida(salida);
  }


  cerrarDetalle(): void {

    if (this.procesandoPago()) {
      return;
    }

    this.limpiarFotosTour();

    this.modalAbierto.set(
      false
    );

    this.modoReserva.set(
      false
    );

    this.salidaSeleccionada.set(
      null
    );

    this.cerrarFichaEmbarcacion();

    this.reiniciarFormularioPago();
    this.detalleCerrado.emit();
  }


  seleccionarSalida(
    salida: SalidaProgramada
  ): void {

    if (this.modoConsulta) return;

    if (
      !this.reservasService.admiteNuevaReserva(salida) ||
      salida.cuposDisponibles <= 0
    ) {
      return;
    }

    this.salidaSeleccionada.set(
      salida
    );

    this.pasajeros.setValue(
      1
    );

    this.pasajeros.setValidators([
      Validators.required,
      Validators.min(1),

      Validators.max(
        salida.cuposDisponibles
      ),

      Validators.pattern(
        /^\d+$/
      )
    ]);

    this.pasajeros
      .updateValueAndValidity();

    this.reiniciarCheckout();

    this.cargarAdicionales();

    this.modoReserva.set(
      true
    );
  }


  volverDetalle(): void {

    /*
     * Una reserva PENDIENTE ya retiene cupos.
     * No permitimos cambiar de salida después
     * de crearla desde este flujo.
     */

    if (
      this.reservaPendiente()
    ) {
      return;
    }

    this.modoReserva.set(
      false
    );

    this.cerrarFichaEmbarcacion();
  }


  // =========================================================
  // RESERVA
  // =========================================================

  continuarReserva(): void {

    if (
      !this.puedeContinuarReserva()
    ) {
      return;
    }

    const salida =
      this.salidaSeleccionada();

    if (
      !salida ||
      this.pasajeros.invalid ||
      this.creandoReserva()
    ) {
      return;
    }

    if (
      this.reservaPendiente()
    ) {

      this.pasoCheckout.set(
        'PAGO'
      );

      return;
    }

    this.creandoReserva.set(
      true
    );

    this.errorCheckout.set(
      ''
    );

    this.reservasService
      .crear(
        salida.id,
        this.cantidades(),
        this.total(),
        this.adicionalesSeleccionados()
      )
      .pipe(
        takeUntilDestroyed(
          this.destroyRef
        )
      )
      .subscribe({

        next: reserva => {

          this.reservaPendiente.set(
            reserva
          );

          this.creandoReserva.set(
            false
          );

          this.pasoCheckout.set(
            'PAGO'
          );
        },

        error: (
          error: HttpErrorResponse
        ) => {

          this.errorCheckout.set(
            errorCheckoutHttp(error, 'No se pudo crear la reserva. Actualiza la disponibilidad e inténtalo nuevamente.')
          );

          this.creandoReserva.set(
            false
          );
        }

      });
  }


  // =========================================================
  // PAGO
  // =========================================================

  seleccionarMetodo(
    metodo: MetodoPago
  ): void {

    this.metodoPago.set(
      metodo
    );

    this.errorCheckout.set(
      ''
    );

    this.pagoRechazado.set(
      null
    );
  }


  tarjetaExpirada(): boolean {

    const mes =
      Number(
        this.mesTarjeta.value
      );

    const anio =
      Number(
        this.anioTarjeta.value
      );

    if (
      !mes ||
      !anio
    ) {
      return false;
    }

    const ahora =
      new Date();

    const anioActual =
      ahora.getFullYear();

    const mesActual =
      ahora.getMonth() + 1;

    return (
      anio < anioActual ||
      (
        anio === anioActual &&
        mes < mesActual
      )
    );
  }


  pagoTarjetaValido(): boolean {

    return (
      this.numeroTarjeta.valid &&
      this.titularTarjeta.valid &&
      this.mesTarjeta.valid &&
      this.anioTarjeta.valid &&
      this.cvvTarjeta.valid &&
      !this.tarjetaExpirada()
    );
  }


  pagoYapeValido(): boolean {

    return (
      this.celularYape.valid &&
      this.codigoYape.valid
    );
  }


  puedePagar(): boolean {

    if (
      !this.reservaPendiente() ||
      this.reservaPendiente()!.estado !== 'PENDIENTE' || this.reservaPendiente()!.pagada ||
      this.reservaPendiente()!.puedePagar === false || this.reservaPagoVencida() ||
      this.pagoIncierto() || this.verificandoPago() || this.procesandoPago() || this.yapeRechazoVisible()
    ) {
      return false;
    }

    return this.metodoPago()
      === 'TARJETA'
        ? this.pagoTarjetaValido()
        : this.pagoYapeValido();
  }


  pagar(): void {

    if (this.procesandoPago() || this.yapeRechazoVisible()) {
      return;
    }

    const reserva =
      this.reservaPendiente();

    if (
      !reserva ||
      !this.puedePagar()
    ) {

      this.marcarPagoTocado();

      return;
    }

    this.procesandoPago.set(
      true
    );

    this.yapeRechazoVisible.set(false);
    this.rechazoYapePresentado.set(false);
    const inicioPago = Date.now();

    this.errorCheckout.set(
      ''
    );

    this.pagoRechazado.set(
      null
    );

    const peticion =
      this.metodoPago()
        === 'TARJETA'

        ? this.pagosService
            .pagarConTarjeta(
              reserva.id,
              {
                numero:
                  this.numeroTarjeta.value
                    .replace(
                      /\s/g,
                      ''
                    ),

                mes:
                  Number(
                    this.mesTarjeta.value
                  ),

                anio:
                  Number(
                    this.anioTarjeta.value
                  ),

                cvv:
                  this.cvvTarjeta.value,

                titular:
                  this.titularTarjeta.value
                    .trim()
              }
            )

        : this.pagosService
            .pagarConYape(
              reserva.id,
              {
                celular:
                  this.celularYape.value,

                codigoAprobacion:
                  this.codigoYape.value
              }
            );

    peticion
      .pipe(
        timeout(30000),
        materialize(),
        // Mantener el orden respuesta -> finalización durante la espera mínima.
        concatMap(notificacion => timer(Math.max(0, 3000 - (Date.now() - inicioPago)))
          .pipe(map(() => notificacion))),
        dematerialize(),
        takeUntilDestroyed(
          this.destroyRef
        ),
        finalize(() => this.procesandoPago.set(false))
      )
      .subscribe({

        next: resultado => {

          this.procesandoPago.set(
            false
          );

          if (
            resultado.estadoPago
              === 'APROBADO'
          ) {

            this.pagoConfirmado.set(
              resultado
            );

            this.pagoRechazado.set(
              null
            );

            this.pasoCheckout.set(
              'CONFIRMACION'
            );
            this.consultarEstadoPago();

            return;
          }

          this.pagoRechazado.set(
            resultado
          );
          if (resultado.estadoPago === 'RECHAZADO' && this.metodoPago() === 'YAPE') {
            this.rechazoYapePresentado.set(true);
            this.yapeRechazoVisible.set(true);
          }
          const actual = this.reservaPendiente();
          if (actual) {
            const rechazada: Reserva = { ...actual, ultimoPagoEstado: 'RECHAZADO' };
            this.reservaPendiente.set(rechazada); this.pagoReservaActualizada.emit(rechazada);
          }
        },

        error: (
          error: HttpErrorResponse | TimeoutError
        ) => {
          const respuestaIncierta = error instanceof TimeoutError
            || error.status === 0 || error.status === 408 || error.status >= 500;

          this.procesandoPago.set(
            false
          );

          this.errorCheckout.set(
            respuestaIncierta
              ? 'No pudimos confirmar la respuesta del pago. Revisa tus reservas antes de intentarlo nuevamente.'
              : (error instanceof HttpErrorResponse && errorCheckoutHttp(error, 'No se pudo procesar el pago. Revisa los datos e inténtalo nuevamente.'))
              || 'No se pudo procesar el pago. Inténtalo nuevamente.'
          );
          this.pagoIncierto.set(respuestaIncierta);
          if (respuestaIncierta || (error instanceof HttpErrorResponse && error.status === 409)) this.consultarEstadoPago();
        }

      });
  }


  private marcarPagoTocado(): void {

    if (
      this.metodoPago()
        === 'TARJETA'
    ) {

      this.numeroTarjeta
        .markAsTouched();

      this.titularTarjeta
        .markAsTouched();

      this.mesTarjeta
        .markAsTouched();

      this.anioTarjeta
        .markAsTouched();

      this.cvvTarjeta
        .markAsTouched();

      return;
    }

    this.celularYape
      .markAsTouched();

    this.codigoYape
      .markAsTouched();
  }


  // =========================================================
  // PASAJEROS
  // =========================================================

  total(): number {

    return (
      Math.round(
        this.subtotalPasajeros()
        * 100
      )
      +
      Math.round(
        this.subtotalAdicionales()
        * 100
      )
    ) / 100;
  }


  subtotalPasajeros(): number {

    return (
      this.tarifasPasajeros()
        .reduce(
          (
            total,
            tarifa
          ) =>
            total +
            Math.round(
              this.precioPasajero(
                tarifa.tipo
              ) * 100
            ) *
            this.cantidad(
              tarifa.tipo
            ),
          0
        ) / 100
    );
  }


  // =========================================================
  // EMBARCACIÓN
  // =========================================================

  abrirEmbarcacion(
    salida: SalidaProgramada,
    event?: Event
  ): void {

    event?.stopPropagation();
    const consulta = ++this.consultaEmbarcacion;
    this.focoAnteriorEmbarcacion = (event?.currentTarget as HTMLElement | null) ?? null;
    this.galeriaEmbarcacion.set([]);
    this.indiceImagenEmbarcacion.set(0);
    this.limpiarImagenEmbarcacion();

    this.embarcacion.set(
      null
    );

    this.errorEmbarcacion.set(
      ''
    );

    this.imagenEmbarcacionFallida.set(
      false
    );

    this.cargandoEmbarcacion.set(
      true
    );

    this.fichaEmbarcacionAbierta.set(
      true
    );

    this.embarcacionesService
      .obtenerPublicaPorId(
        salida.embarcacionId
      )
      .pipe(
        takeUntilDestroyed(
          this.destroyRef
        )
      )
      .subscribe({

        next: embarcacion => {
          if (consulta !== this.consultaEmbarcacion || !this.fichaEmbarcacionAbierta()) return;

          this.embarcacion.set(
            embarcacion
          );

          this.cargandoEmbarcacion.set(
            false
          );

          this.galeriaEmbarcacion.set([...new Set([
            embarcacion.imagenUrl, ...(embarcacion.imagenesAdicionales ?? [])
          ].filter((url): url is string => !!url))]);
          this.seleccionarImagenEmbarcacion(0);
        },

        error: () => {
          if (consulta !== this.consultaEmbarcacion || !this.fichaEmbarcacionAbierta()) return;

          this.errorEmbarcacion.set(
            'No pudimos cargar la información de esta embarcación.'
          );

          this.cargandoEmbarcacion.set(
            false
          );
        }

      });
  }


  cerrarFichaEmbarcacion(): void {
    ++this.consultaEmbarcacion;
    this.galeriaEmbarcacion.set([]);
    this.indiceImagenEmbarcacion.set(0);
    this.focoAnteriorEmbarcacion?.focus();
    this.focoAnteriorEmbarcacion = null;

    this.fichaEmbarcacionAbierta.set(
      false
    );

    this.embarcacion.set(
      null
    );

    this.errorEmbarcacion.set(
      ''
    );

    this.cargandoEmbarcacion.set(
      false
    );

    this.imagenEmbarcacionFallida.set(
      false
    );

    this.limpiarImagenEmbarcacion();
  }


  private limpiarImagenEmbarcacion(): void {
    ++this.cargaFotoEmbarcacion;
    this.fotosEmbarcacion.limpiar();
    this.imagenEmbarcacion.set(null);
  }


  // =========================================================
  // RESET
  // =========================================================

  readonly yapeConfirmacionVista = signal(false);
  readonly yapeRechazoVisible = signal(false);
  private readonly rechazoYapePresentado = signal(false);

  enTransicionYape(): boolean {
    return this.metodoPago() === 'YAPE' && this.pasoCheckout() === 'CONFIRMACION'
      && (this.pagoConfirmado()?.estadoPago === 'APROBADO' || this.reservaPendiente()?.pagada === true)
      && !this.yapeConfirmacionVista();
  }

  private reiniciarCheckout(): void {
    this.yapeConfirmacionVista.set(false);
    this.yapeRechazoVisible.set(false);
    this.rechazoYapePresentado.set(false);
    this.pagoIncierto.set(false);
    this.ultimaConsultaVencimiento = null;

    this.consultaAdicionales
      ?.unsubscribe();

    this.adicionalesDisponibles
      .set([]);

    this.adicionalesSeleccionados
      .set([]);

    this.cargandoAdicionales
      .set(false);

    this.errorAdicionales
      .set('');

    this.cantidades.set({
      ninos: 0,
      adultos: 1,
      adultosMayores: 0
    });

    this.pasajeros.setValue(
      1
    );

    this.pasoCheckout.set(
      'RESERVA'
    );

    this.reservaPendiente.set(
      null
    );

    this.creandoReserva.set(
      false
    );

    this.procesandoPago.set(
      false
    );

    this.errorCheckout.set(
      ''
    );

    this.pagoRechazado.set(
      null
    );

    this.pagoConfirmado.set(
      null
    );

    this.metodoPago.set(
      'TARJETA'
    );

    this.reiniciarFormularioPago();
  }


  private reiniciarFormularioPago(): void {

    this.numeroTarjeta.reset(
      ''
    );

    this.titularTarjeta.reset(
      ''
    );

    this.mesTarjeta.reset(
      ''
    );

    this.anioTarjeta.reset(
      ''
    );

    this.cvvTarjeta.reset(
      ''
    );

    this.celularYape.reset(
      ''
    );

    this.codigoYape.reset(
      ''
    );
  }


  marcarImagenTourFallida(
    id: number
  ): void {

    this.imagenesToursFallidas
      .update(
        ids =>
          new Set([
            ...ids,
            id
          ])
      );
  }


  @HostListener('document:keydown', ['$event'])
  mantenerFocoConsulta(evento: KeyboardEvent): void {
    if (evento.key !== 'Tab') return;
    if (!this.fichaEmbarcacionAbierta() && (!this.modoConsulta || !this.modalAbierto())) return;
    const dialogo = this.host.nativeElement.querySelector<HTMLElement>(
      this.fichaEmbarcacionAbierta() ? '[data-ficha-embarcacion]' : '[data-consulta-tour]');
    if (!dialogo) return;
    const elementos = Array.from(dialogo.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]'))
      .filter(elemento => elemento.getClientRects().length > 0);
    const primero = elementos[0];
    const ultimo = elementos[elementos.length - 1];
    if (!primero) { evento.preventDefault(); return; }
    const actual = dialogo.ownerDocument.activeElement;
    if (evento.shiftKey && (actual === primero || actual === dialogo || !dialogo.contains(actual))) {
      evento.preventDefault(); ultimo.focus();
    } else if (!evento.shiftKey && (actual === ultimo || !dialogo.contains(actual))) {
      evento.preventDefault(); primero.focus();
    }
  }

  @HostListener(
    'document:keydown.escape', ['$event']
  )
  cerrarConEscape(evento?: Event): void {

    if (
      this.fichaEmbarcacionAbierta()
    ) {

      this.cerrarFichaEmbarcacion();

      return;
    }

    if (
      this.modalAbierto()
    ) {

      if (this.modoConsulta || this.modoReserva()) evento?.preventDefault();
      this.cerrarDetalle();
    }
  }

}
