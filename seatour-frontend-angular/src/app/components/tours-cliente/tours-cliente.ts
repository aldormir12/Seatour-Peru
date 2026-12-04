import { PreferenciasService } from '../../services/preferencias.service';
import { ScrollReveal } from '../../directives/scroll-reveal';
import { ContenidoCarga } from '../../directives/contenido-carga';
import { ActivatedRoute } from '@angular/router';
import { DOCUMENT } from '@angular/common';
import { ToastService } from '../../services/toast.service';
import { ResenasTour } from '../resenas/resenas-tour';
import { UbicacionTour } from '../ubicacion-tour/ubicacion-tour';
import {
  Component,
  DestroyRef,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { forkJoin, Subscription } from 'rxjs';
import { contarSalidasReservables } from './disponibilidad-tours';

import { RecomendacionesComponent } from '../dashboard-cliente/recomendaciones/recomendaciones';
import { Tour, Tours } from '../../services/tours';
import { CategoriaTour, CategoriasService } from '../../services/categorias.service';
import { IntelligenceService, AfinidadIntelligence } from '../../services/intelligence.service';
import {
  SalidaProgramada,
  SalidasService
} from '../../services/salidas.service';

@Component({
  selector: 'app-tours-cliente',
  imports: [ContenidoCarga, ScrollReveal, ResenasTour, UbicacionTour,
    CurrencyPipe,
    RecomendacionesComponent
  ],
  templateUrl: './tours-cliente.html',
  styleUrls: ['./tours-cliente.css', './tours-cliente.disponibilidad.scss', './tours-cliente.responsive.scss']
})
export class ToursCliente {
  private readonly intelligence = inject(IntelligenceService);
  private readonly preferencias = inject(PreferenciasService);
  private consultaAfinidades?: Subscription;
  readonly afinidades = signal<Partial<Record<number, AfinidadIntelligence>>>({});
  readonly errorAfinidades = signal('');
  readonly etiquetasAfinidad: Record<AfinidadIntelligence['nivel'], string> = {
    IDEAL: 'Ideal para ti', ALTA: 'Alta coincidencia', BUENA: 'Buena coincidencia',
    BAJA: 'Baja coincidencia', MUY_BAJA: 'Poca coincidencia'
  };
  readonly servicio = inject(Tours);
  @ViewChild('detalleTour') private detalleTour!: RecomendacionesComponent;
  private readonly categoriasCargadas = signal<CategoriaTour[]>([]);

  private readonly categoriasService = inject(CategoriasService);
  private readonly salidasService = inject(SalidasService);
  private readonly destroyRef = inject(DestroyRef);

  private peticionSalidas?: Subscription;
  private readonly route = inject(ActivatedRoute);
  private readonly document = inject(DOCUMENT);
  private readonly toast = inject(ToastService);
  private tourPendiente: number | null = null;
  private vistaLista = false;

  ngAfterViewInit(): void {
    this.vistaLista = true;
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(params => {
      const valor = params.get('tour') ?? '';
      const id = Number(valor);
      this.tourPendiente = /^[1-9]\d*$/.test(valor) && Number.isSafeInteger(id) ? id : null;
      this.localizarTour();
    });
  }

  private localizarTour(): void {
    if (!this.vistaLista || this.cargando() || this.error() || this.tourPendiente === null) return;
    const id = this.tourPendiente;
    this.tourPendiente = null;
    const tour = this.tours().find(t => t.id === id);
    if (!tour) { this.toast.info('Este tour ya no esta disponible en el catalogo.'); return; }
    this.limpiarFiltros();
    this.abrirTour(tour);
    this.document.defaultView?.requestAnimationFrame(() => {
      if (this.destroyRef.destroyed) return;
      this.document.getElementById(`tour-${id}`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
  }

  readonly tours = signal<Tour[]>([]);
  readonly categorias = signal<Partial<Record<number, string>>>({});
  readonly categoriasDisponibles = computed(() =>
    Object.entries(this.categorias()).map(([id, nombre]) => ({
      id: Number(id),
      nombre
    }))
  );
  readonly categoriaSeleccionada = signal<number | null>(null);
  readonly busqueda = signal('');
  readonly filtrosMovilesAbiertos = signal(false);
  readonly fechaFiltro = signal('');
  readonly horarioFiltro = signal('');
  readonly disponibilidad = signal<SalidaProgramada[]>([]);
  readonly salidasPorTour = computed(() => contarSalidasReservables(this.disponibilidad()));
  readonly consultandoDisponibilidad = signal(false);
  readonly errorDisponibilidad = signal('');
  private consultaDisponibilidad?: Subscription;
  readonly fechasDisponibles = computed(() => [...new Set(this.disponibilidad().map(s => s.fecha))].sort());
  readonly hayFiltros = computed(() => !!this.fechaFiltro() || !!this.horarioFiltro() || this.categoriaSeleccionada() !== null);
  readonly cargandoResultados = computed(() => this.cargando() ||
    (!!(this.fechaFiltro() || this.horarioFiltro()) && this.consultandoDisponibilidad()));
  readonly errorResultados = computed(() => this.error() ||
    ((this.fechaFiltro() || this.horarioFiltro()) ? this.errorDisponibilidad() : ''));
  readonly toursFiltrados = computed(() => {
    const consulta = this.normalizarBusqueda(this.busqueda());
    const categoriaId = this.categoriaSeleccionada();

    const categorias = this.categorias();
    const fecha = this.fechaFiltro();
    const horario = this.horarioFiltro();
    const disponibles = new Set(this.disponibilidad().filter(s =>
      (!fecha || s.fecha === fecha) && this.coincideHorario(s.horaSalida, horario)
    ).map(s => s.tourId));
    return this.tours().filter(tour =>
      (categoriaId === null || tour.categoriaId === categoriaId) &&
      (!(fecha || horario) || (!this.consultandoDisponibilidad() && !this.errorDisponibilidad() && disponibles.has(tour.id))) &&
      (!consulta || [tour.nombre, tour.descripcion, categorias[tour.categoriaId] ?? '']
        .some(texto => this.normalizarBusqueda(texto).includes(consulta)))
    );
  });
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly imagenesFallidas = signal<Set<number>>(new Set());

  readonly tourSeleccionado = signal<Tour | null>(null);

  readonly salidas = signal<SalidaProgramada[]>([]);
  readonly cargandoSalidas = signal(false);
  readonly errorSalidas = signal('');

  constructor() {
    this.preferencias.actualizadas.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.cargarAfinidades());
    this.cargar();
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
  }

  cerrarFiltrosMoviles(evento: Event, boton: HTMLButtonElement): void {
    // En escritorio los controles permanecen visibles y Escape no altera el foco.
    if (!this.filtrosMovilesAbiertos() || !boton.getClientRects().length) return;
    this.filtrosMovilesAbiertos.set(false);
    evento.stopPropagation();
    boton.focus();
  }

  seleccionarCategoria(id: number | null): void {
    this.categoriaSeleccionada.set(id);
  }

  limpiarFiltros(): void {
    this.fechaFiltro.set('');
    this.horarioFiltro.set('');
    this.categoriaSeleccionada.set(null);
    this.busqueda.set('');
  }

  buscarExperiencias(): void {
    this.cargarDisponibilidad();
  }

  etiquetaFecha(fecha: string): string {
    const [anio, mes, dia] = fecha.split('-');
    return `${dia}/${mes}/${anio}`;
  }

  private coincideHorario(hora: string, horario: string): boolean {
    if (!horario) return true;
    const horas = Number(hora.slice(0, 2));
    if (!Number.isFinite(horas)) return false;
    return horario === 'manana' ? horas < 12 : horas >= 12;
  }

  private cargarDisponibilidad(): void {
    this.consultaDisponibilidad?.unsubscribe();
    this.consultandoDisponibilidad.set(true);
    this.errorDisponibilidad.set('');
    this.consultaDisponibilidad = this.salidasService.listar().pipe(
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: salidas => {
        this.disponibilidad.set(salidas.filter(s => s.reservable && s.estado === 'PROGRAMADA' && s.cuposDisponibles > 0));
        this.consultandoDisponibilidad.set(false);
      },
      error: () => {
        this.disponibilidad.set([]);
        this.errorDisponibilidad.set('No pudimos consultar la disponibilidad. Vuelve a buscar para reintentar.');
        this.consultandoDisponibilidad.set(false);
      }
    });
  }

  private normalizarBusqueda(texto: string): string {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  private cargarAfinidades(): void {
    this.consultaAfinidades?.unsubscribe();
    this.errorAfinidades.set('');
    this.afinidades.set({});
    this.consultaAfinidades = this.intelligence.afinidades().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: datos => this.afinidades.set(Object.fromEntries(datos.map(item => [item.tourId, item]))),
      error: () => this.errorAfinidades.set('No se pudieron cargar las coincidencias personalizadas.')
    });
  }

  cargar(): void {
    if (this.cargando()) return;

    this.cargando.set(true);
    this.error.set('');
    this.cargarAfinidades();

    forkJoin({
      tours: this.servicio.listarActivos(),
      categorias: this.categoriasService.listarActivas()
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: datos => {
          this.tours.set(
            datos.tours.filter(tour => tour.activo)
          );

          this.categoriasCargadas.set(datos.categorias);
          this.categorias.set(
            Object.fromEntries(
              datos.categorias.map(categoria => [
                categoria.id,
                categoria.nombre
              ])
            )
          );

          this.imagenesFallidas.set(new Set());
          this.cargarDisponibilidad();
          this.cargando.set(false);
          this.localizarTour();
        },

        error: () => {
          this.error.set(
            'No pudimos cargar los tours. Inténtalo nuevamente.'
          );

          this.cargando.set(false);
        }
      });
  }

  abrirTour(tour: Tour): void {
    this.peticionSalidas?.unsubscribe();
    this.cargandoSalidas.set(false);
    this.tourSeleccionado.set(tour);
    this.detalleTour.abrirDetalle({
      ...tour,
      categoria: this.categoriasCargadas().find(c => c.id === tour.categoriaId) ?? null,
      salidas: [],
      proximaSalida: null,
      errorSalida: false
    });
    this.cargarSalidas(tour.id);
  }

  cargarSalidas(tourId?: number): void {
    const id = tourId ?? this.tourSeleccionado()?.id;

    if (!id || this.cargandoSalidas()) return;

    this.peticionSalidas?.unsubscribe();

    this.cargandoSalidas.set(true);
    this.errorSalidas.set('');

    this.peticionSalidas = this.salidasService
      .listarDisponiblesPorTour(id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: salidas => {
          this.salidas.set(
            [...salidas].sort((a, b) =>
              `${a.fecha}T${a.horaSalida}`.localeCompare(
                `${b.fecha}T${b.horaSalida}`
              )
            )
          );

          this.detalleTour.tourSeleccionado.update(actual =>
            actual?.id === id ? {
              ...actual, salidas: this.salidas(), proximaSalida: this.salidas()[0] ?? null
            } : actual
          );
          this.cargandoSalidas.set(false);
        },

        error: () => {
          this.errorSalidas.set(
            'No pudimos consultar las salidas disponibles.'
          );
          this.detalleTour.tourSeleccionado.update(actual =>
            actual?.id === id ? { ...actual, errorSalida: true } : actual
          );

          this.cargandoSalidas.set(false);
        }
      });
  }

  imagenFallida(id: number): void {
    this.imagenesFallidas.update(
      ids => new Set([...ids, id])
    );
  }

}
