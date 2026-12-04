import { CurrencyPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import { ScrollReveal } from '../../directives/scroll-reveal';
import { ContenidoCarga } from '../../directives/contenido-carga';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, forkJoin } from 'rxjs';
import { CategoriasService } from '../../services/categorias.service';
import { Tour, Tours } from '../../services/tours';
import { IntelligenceService, MejorOpcionRespuesta } from '../../services/intelligence.service';
import { PreferenciasService } from '../../services/preferencias.service';
import { PlanDiaMobileComponent } from './plan-dia-mobile';
import { CabeceraClienteMobile } from '../cabecera-cliente/cabecera-cliente';
import { SalidasService } from '../../services/salidas.service';
import { contarSalidasReservables } from '../../components/tours-cliente/disponibilidad-tours';

@Component({
  selector: 'app-dashboard-mobile',
  standalone: true,
  imports: [ContenidoCarga, ScrollReveal, CurrencyPipe, DatePipe, RouterLink, PlanDiaMobileComponent, CabeceraClienteMobile],
  templateUrl: './dashboard-mobile.html',
  styleUrl: './dashboard-mobile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class DashboardMobile implements OnInit {
  // Solo la ruta privada del dashboard habilita datos reales. La preview conserva inert
  // y no instancia los servicios del catálogo, ni siquiera para peticiones públicas.
  readonly esPreview = !inject(ActivatedRoute).snapshot.pathFromRoot.some(
    ruta => ruta.routeConfig?.path === 'dashboard'
  );
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly toursService = this.esPreview ? null : inject(Tours);
  private readonly categoriasService = this.esPreview ? null : inject(CategoriasService);
  private readonly salidasService = this.esPreview ? null : inject(SalidasService);
  private readonly intelligence = this.esPreview ? null : inject(IntelligenceService);
  private readonly preferencias = this.esPreview ? null : inject(PreferenciasService);
  readonly planDiaAbierto = signal(false);
  readonly mejorOpcionAbierta = signal(false);
  readonly mejorOpcion = signal<MejorOpcionRespuesta | null>(null);
  readonly cargandoMejorOpcion = signal(false);
  readonly errorMejorOpcion = signal('');
  readonly imagenMejorOpcionFallida = signal(false);
  private consultaMejorOpcion?: Subscription;

  constructor() {
    if (this.esPreview) return;
    this.preferencias?.actualizadas.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.mejorOpcion.set(null);
      if (this.mejorOpcionAbierta()) this.cargarMejorOpcion();
    });
  }

  alternarMejorOpcion(): void {
    if (this.esPreview || !this.navegador) return;
    this.mejorOpcionAbierta.update(abierta => !abierta);
    if (this.mejorOpcionAbierta()) this.cargarMejorOpcion();
  }

  alternarPlanDia(): void {
    if (this.esPreview || !this.navegador) return;
    this.planDiaAbierto.update(abierto => !abierto);
  }

  cargarMejorOpcion(): void {
    if (this.esPreview || !this.navegador || !this.intelligence || !this.mejorOpcionAbierta()) return;
    this.consultaMejorOpcion?.unsubscribe();
    this.mejorOpcion.set(null);
    this.errorMejorOpcion.set('');
    this.imagenMejorOpcionFallida.set(false);
    this.cargandoMejorOpcion.set(true);

    // Solo se prepara la fecha local de la consulta. La selección y la afinidad
    // se calculan en el mismo servicio existente que utiliza escritorio.
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const parte = (tipo: string) => partes.find(valor => valor.type === tipo)!.value;
    const fecha = `${parte('year')}-${parte('month')}-${parte('day')}`;

    this.consultaMejorOpcion = this.intelligence.mejorOpcion(fecha)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: respuesta => {
          this.mejorOpcion.set(respuesta);
          this.cargandoMejorOpcion.set(false);
        },
        error: () => {
          this.errorMejorOpcion.set('No se pudo cargar tu mejor opción. Inténtalo nuevamente.');
          this.cargandoMejorOpcion.set(false);
        }
      });
  }

  imagenRecomendada(): string | null {
    const imagen = this.mejorOpcion()?.mejorTourSalida?.imagenUrl;
    return imagen && !this.imagenMejorOpcionFallida()
      ? this.toursService?.urlImagen(imagen) ?? null : null;
  }

  readonly tours = signal<Tour[]>([]);
  readonly categorias = signal<Partial<Record<number, string>>>({});
  readonly busqueda = signal('');
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly imagenesFallidas = signal<Set<number>>(new Set());
  readonly salidasPorTour = signal<ReadonlyMap<number, number>>(new Map());
  readonly cargandoDisponibilidad = signal(false);
  readonly errorDisponibilidad = signal('');
  readonly toursFiltrados = computed(() => {
    const consulta = this.normalizarBusqueda(this.busqueda());
    const categorias = this.categorias();
    return this.tours().filter(tour => !consulta ||
      [tour.nombre, tour.descripcion, categorias[tour.categoriaId] ?? '']
        .some(texto => this.normalizarBusqueda(texto).includes(consulta))
    );
  });
  // Seleccion visual breve, sin otra clasificacion de negocio.
  readonly toursDestacados = computed(() => this.toursFiltrados().slice(0, 3));

  ngOnInit(): void {
    this.cargarTours();
    this.cargarDisponibilidad();
  }

  private cargarDisponibilidad(): void {
    if (this.esPreview || !this.navegador || !this.salidasService) return;
    this.cargandoDisponibilidad.set(true);
    this.errorDisponibilidad.set('');
    this.salidasService.listar().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: salidas => {
        this.salidasPorTour.set(contarSalidasReservables(salidas));
        this.cargandoDisponibilidad.set(false);
      },
      error: () => {
        this.errorDisponibilidad.set('No pudimos consultar las salidas');
        this.cargandoDisponibilidad.set(false);
      }
    });
  }

  cargarTours(): void {
    if (this.esPreview || !this.navegador || this.cargando()
        || !this.toursService || !this.categoriasService) return;

    this.cargando.set(true);
    this.error.set('');
    forkJoin({
      tours: this.toursService.listarActivos(),
      categorias: this.categoriasService.listarActivas()
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: datos => {
        this.tours.set(datos.tours.filter(tour => tour.activo));
        this.categorias.set(Object.fromEntries(
          datos.categorias.map(categoria => [categoria.id, categoria.nombre])
        ));
        this.imagenesFallidas.set(new Set());
        this.cargando.set(false);
      },
      error: () => {
        this.tours.set([]);
        this.categorias.set({});
        this.error.set('No pudimos cargar los tours. Inténtalo nuevamente.');
        this.cargando.set(false);
      }
    });
  }

  imagenTour(tour: Tour): string | null {
    return tour.imagenUrl && !this.imagenesFallidas().has(tour.id)
      ? this.toursService?.urlImagen(tour.imagenUrl) ?? null : null;
  }

  imagenFallida(id: number): void {
    this.imagenesFallidas.update(ids => new Set([...ids, id]));
  }

  // Mismo criterio de presentación que el catálogo actual; no consulta disponibilidad.
  private normalizarBusqueda(texto: string): string {
    return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  // Muestras editoriales; no representan ofertas ni disponibilidad real.
  readonly toursDemo = [
    {
      titulo: 'Un encuentro con las tortugas', categoria: 'Vida marina',
      imagen: '/images/tours/tortugas.webp',
      alternativa: 'Fotografía ilustrativa de una tortuga bajo el agua'
    },
    {
      titulo: 'El océano en su máxima expresión', categoria: 'Descubrimiento',
      imagen: '/images/tours/ballena.jpg',
      alternativa: 'Fotografía ilustrativa de una ballena saltando en el mar'
    }
  ] as const;
}
