import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, computed, effect, inject, signal, viewChild } from '@angular/core';
import type { OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import type { Params } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { Subscription } from 'rxjs';
import { ExperienciasIncidentesService } from '../../services/experiencias/experiencias-incidentes.service';
import type {
  EstadoIncidente, FiltrosIncidentes, IncidenteResumen, IndicadoresIncidentes, OrigenEventoModeracion, PaginaIncidentes, ResolucionIncidente, TipoContenidoIncidente
} from '../../services/experiencias/experiencias-incidentes.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { estadoDelCaso, visibilidadDelContenido, origenComprensible } from './moderacion-presentacion';

type EstadoFiltro = EstadoIncidente | 'PENDIENTES' | '';

@Component({
  selector: 'app-admin-moderacion',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './admin-moderacion.html',
  styleUrl: './admin-moderacion.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminModeracion implements OnInit {
  readonly estadoDelCaso = estadoDelCaso;
  readonly origenComprensible = origenComprensible;
  readonly visibilidadDelContenido = visibilidadDelContenido;
  private readonly api = inject(ExperienciasIncidentesService);
  private readonly toast = inject(ToastService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private solicitud?: Subscription;
  private consultaIndicadores?: Subscription;
  private paginaSolicitada = 0;
  private filtrosAplicados: FiltrosIncidentes = {};
  private estadoAplicado: EstadoIncidente | null = null;
  private filtrosValidos = true;
  private filtrosInicializados = false;

  readonly estado = signal<EstadoFiltro>('');
  readonly menuAbierto = signal(false);
  readonly estadisticasAbiertas = signal(false);
  private readonly controlVistas = viewChild<ElementRef<HTMLButtonElement>>('controlVistas');
  private readonly menuVistas = viewChild<ElementRef<HTMLElement>>('menuVistas');
  private readonly grupoVistas = viewChild<ElementRef<HTMLElement>>('grupoVistas');
  private readonly dialogoEstadisticas = viewChild<ElementRef<HTMLDialogElement>>('dialogoEstadisticas');
  readonly vistas = [
    { valor: 'PENDIENTES', etiqueta: 'Pendientes' },
    { valor: '', etiqueta: 'Todos' },
    { valor: 'CERRADO', etiqueta: 'Resueltos' }
  ] as const;
  readonly vistaActiva = computed(() => this.parametrosBandeja()['pendientes'] === 'true'
    ? 'PENDIENTES' : this.parametrosBandeja()['estado'] ?? '');
  readonly tipo = signal<TipoContenidoIncidente | ''>('');
  readonly origen = signal<OrigenEventoModeracion | ''>('');
  readonly desdeFecha = signal('');
  readonly hastaFecha = signal('');
  readonly errorFiltros = signal('');
  readonly avanzadosAbiertos = signal(false);
  readonly parametrosBandeja = signal<Params>({});
  readonly hayFiltros = computed(() => Object.keys(this.parametrosBandeja()).some(clave => clave !== 'pagina'));
  readonly filtrosPendientes = computed(() => {
    const aplicados = this.parametrosBandeja();
    return this.estado() !== (aplicados['pendientes'] === 'true' ? 'PENDIENTES' : aplicados['estado'] ?? '') || this.tipo() !== (aplicados['tipo'] ?? '') ||
      this.origen() !== (aplicados['origen'] ?? '') || this.desdeFecha() !== (aplicados['desde'] ?? '') || this.hastaFecha() !== (aplicados['hasta'] ?? '');
  });
  readonly avanzadosAplicados = computed(() => ['origen', 'desde', 'hasta'].filter(clave => !!this.parametrosBandeja()[clave]).length);
  readonly avanzadosPendientes = computed(() => {
    const aplicados = this.parametrosBandeja();
    return this.origen() !== (aplicados['origen'] ?? '') || this.desdeFecha() !== (aplicados['desde'] ?? '') || this.hastaFecha() !== (aplicados['hasta'] ?? '');
  });
  readonly indicadores = signal<IndicadoresIncidentes | null>(null);
  readonly resumenReporte = computed(() => {
    const reporte = this.indicadores()?.reporte;
    if (!reporte) return [];
    const acciones = (origen: string, accion: string) => reporte.acciones
      .filter(fila => fila.origen === origen && fila.accion === accion).reduce((total, fila) => total + fila.total, 0);
    return [
      { titulo: 'Evaluaciones OpenAI', valor: reporte.decisiones.filter(f => f.proveedor === 'OpenAI').reduce((t, f) => t + f.total, 0) },
      { titulo: 'Análisis Groq', valor: reporte.decisiones.filter(f => f.proveedor === 'Groq').reduce((t, f) => t + f.total, 0) },
      { titulo: 'Denuncias registradas en auditoría', valor: acciones('USUARIO', 'DENUNCIA_REGISTRADA') },
      { titulo: 'Bloqueos automáticos ejecutados', valor: acciones('IA', 'OCULTADO') },
      { titulo: 'Ocultaciones manuales (incluye temporales)', valor: acciones('ADMIN', 'OCULTADO') },
      { titulo: 'Restauraciones o liberaciones manuales', valor: acciones('ADMIN', 'RESTAURADO') },
      { titulo: 'Cierres manuales (confirmados y descartados)', valor: acciones('ADMIN', 'CERRADO') }
    ];
  });

  etiquetaReporte(valor: string | null): string {
    if (valor === null) return 'Sin decisión';
    const etiquetas: Record<string, string> = {
      APROBADO: 'Aprobado', REVISION: 'Revisión', BLOQUEADO: 'Infracción señalada',
      PENDIENTE: 'Pendiente', EN_PROCESO: 'En proceso', COMPLETADA: 'Completada', OBSOLETA: 'Obsoleta',
      ADMIN_PRIORITARIO: 'Prioridad del moderador', SUSPENDIDA: 'Suspendida',
      AMENAZA_DIRECTA: 'Amenaza directa', ACOSO_GRAVE: 'Acoso grave', INSULTO_PERSONAL_GRAVE: 'Insulto personal grave',
      CITA_DENUNCIA: 'Cita o denuncia', ACOSO: 'Acoso',
      CRITICA_LEGITIMA: 'Crítica legítima', HUMOR_FIGURADO: 'Humor figurado',
      INTIMIDACION_AMBIGUA: 'Intimidación ambigua', LEGITIMO: 'Legítimo', OTRO: 'Otro',
      harassment: 'Acoso', 'harassment/threatening': 'Acoso con amenaza', hate: 'Odio',
      'hate/threatening': 'Odio con amenaza', illicit: 'Actividad ilícita', 'illicit/violent': 'Actividad ilícita violenta',
      'self-harm': 'Autolesión', 'self-harm/intent': 'Intención de autolesión',
      'self-harm/instructions': 'Instrucciones de autolesión', sexual: 'Contenido sexual',
      'sexual/minors': 'Contenido sexual con menores', violence: 'Violencia', 'violence/graphic': 'Violencia gráfica'
    };
    return etiquetas[valor] ?? valor;
  }

  accionReporte(origen: OrigenEventoModeracion, accion: string): string {
    if (origen === 'IA' && accion === 'OCULTADO') return 'Bloqueo automático ejecutado';
    const etiquetas: Record<string, string> = { OCULTADO: 'Ocultación', RESTAURADO: 'Restauración o liberación preventiva',
      CERRADO: 'Cierre', EN_REVISION: 'Paso a revisión', ABIERTO: 'Apertura', REABIERTO: 'Reapertura', DENUNCIA_REGISTRADA: 'Denuncia registrada', EVIDENCIA_REVELADA: 'Consulta explícita de evidencia original' };
    return etiquetas[accion] ?? accion;
  }
  readonly cargandoIndicadores = signal(false);
  readonly errorIndicadores = signal('');
  readonly tarjetasIndicadores = computed(() => {
    const datos = this.indicadores();
    return [
      { titulo: 'Abiertos', valor: datos?.abiertos, clase: 'text-sky-700' },
      { titulo: 'En revisión', valor: datos?.enRevision, clase: 'text-amber-600' },
      { titulo: 'Cerrados', valor: datos?.cerrados, clase: 'text-slate-700' },
      { titulo: 'Pendientes de atención', valor: datos?.pendientesAtencion, clase: 'text-slate-900' }
    ];
  });
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly resultado = signal<PaginaIncidentes<IncidenteResumen> | null>(null);
  readonly incidentes = computed(() => this.resultado()?.elementos ?? []);
  readonly paginas = computed(() => {
    const datos = this.resultado();
    return datos ? Math.max(1, Math.ceil(datos.total / datos.tamanio)) : 1;
  });
  readonly desde = computed(() => {
    const datos = this.resultado();
    return datos && datos.elementos.length ? datos.pagina * datos.tamanio + 1 : 0;
  });
  readonly hasta = computed(() => {
    const datos = this.resultado();
    return datos && datos.elementos.length ? datos.pagina * datos.tamanio + datos.elementos.length : 0;
  });

  readonly estados: ReadonlyArray<{ valor: EstadoFiltro; etiqueta: string }> = [
    { valor: '', etiqueta: 'Todos los estados' },
    { valor: 'PENDIENTES', etiqueta: 'Pendientes (abiertos y en revisión)' },
    { valor: 'ABIERTO', etiqueta: 'Abiertos' },
    { valor: 'EN_REVISION', etiqueta: 'En revisión' },
    { valor: 'CERRADO', etiqueta: 'Cerrados' }
  ];
  readonly tipos: ReadonlyArray<{ valor: TipoContenidoIncidente; etiqueta: string }> = [
    { valor: 'PUBLICACION', etiqueta: 'Publicaciones' }, { valor: 'COMENTARIO', etiqueta: 'Comentarios' }, { valor: 'RESPUESTA', etiqueta: 'Respuestas' }
  ];
  readonly origenes: ReadonlyArray<{ valor: OrigenEventoModeracion; etiqueta: string }> = [
    { valor: 'USUARIO', etiqueta: 'Denuncia de usuario' }, { valor: 'ADMIN', etiqueta: 'Intervención del moderador' }, { valor: 'SISTEMA', etiqueta: 'Sistema' }, { valor: 'IA', etiqueta: 'Revisión automática' }
  ];
  readonly etiquetasEstado: Record<EstadoIncidente, string> = {
    ABIERTO: 'Abierto', EN_REVISION: 'En revisión', CERRADO: 'Cerrado'
  };
  readonly clasesEstado: Record<EstadoIncidente, string> = {
    ABIERTO: 'bg-sky-50 text-sky-700',
    EN_REVISION: 'bg-amber-50 text-amber-700',
    CERRADO: 'bg-slate-100 text-slate-600'
  };
  readonly etiquetasTipo: Record<TipoContenidoIncidente, string> = {
    PUBLICACION: 'Publicación', COMENTARIO: 'Comentario', RESPUESTA: 'Respuesta'
  };
  readonly etiquetasResolucion: Record<ResolucionIncidente, string> = {
    INFRACCION_CONFIRMADA: 'Infracción confirmada',
    SIN_INFRACCION: 'Sin infracción',
    CONTENIDO_ELIMINADO: 'Contenido eliminado'
  };

  etiquetaEstado(estado: EstadoIncidente): string { return this.etiquetasEstado[estado]; }
  claseEstado(estado: EstadoIncidente): string { return this.clasesEstado[estado]; }
  etiquetaTipo(tipo: TipoContenidoIncidente): string { return this.etiquetasTipo[tipo]; }
  etiquetaResolucion(resolucion: ResolucionIncidente): string { return this.etiquetasResolucion[resolucion]; }

  constructor() {
    effect(() => {
      if (this.menuAbierto()) this.menuVistas()?.nativeElement.querySelector<HTMLButtonElement>('button')?.focus();
    });
    this.destroyRef.onDestroy(() => { this.solicitud?.unsubscribe(); this.consultaIndicadores?.unsubscribe(); });
  }

  ngOnInit(): void {
    this.cargarIndicadores();
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(parametros => {
      const estadoIndividual = parametros.get('estado') ?? '';
      const pendientes = parametros.get('pendientes');
      const estado = pendientes === 'true' ? 'PENDIENTES' : estadoIndividual;
      const tipo = parametros.get('tipo') ?? '';
      const origen = parametros.get('origen') ?? '';
      this.estado.set(this.estados.some(opcion => opcion.valor === estado) ? estado as EstadoFiltro : '');
      this.tipo.set(this.tipos.some(opcion => opcion.valor === tipo) ? tipo as TipoContenidoIncidente : '');
      this.origen.set(this.origenes.some(opcion => opcion.valor === origen) ? origen as OrigenEventoModeracion : '');
      this.desdeFecha.set(parametros.get('desde') ?? '');
      this.hastaFecha.set(parametros.get('hasta') ?? '');
      if (!this.filtrosInicializados && (this.origen() || this.desdeFecha() || this.hastaFecha())) this.avanzadosAbiertos.set(true);
      this.filtrosInicializados = true;
      this.errorFiltros.set('');
      const invalidos = estado !== this.estado() || tipo !== this.tipo() || origen !== this.origen() ||
        (pendientes !== null && pendientes !== 'true' && pendientes !== 'false') ||
        (pendientes === 'true' && !!estadoIndividual) || estadoIndividual === 'PENDIENTES';
      const valorPagina = parametros.get('pagina') ?? '0';
      // JPA expresa el desplazamiento como int, aunque PageRequest admita un índice mayor.
      const paginaValida = /^\d+$/.test(valorPagina) && Number.isSafeInteger(Number(valorPagina)) &&
        Number(valorPagina) <= Math.floor(2147483647 / 20);
      const fechasValidas = this.validarFechas();
      this.filtrosValidos = !invalidos && fechasValidas && paginaValida;
      if (!this.filtrosValidos) {
        this.solicitud?.unsubscribe();
        this.resultado.set(null);
        this.cargando.set(false);
        this.error.set(paginaValida ? 'Los filtros de la dirección no son válidos. Corrígelos y pulsa Aplicar filtros.' :
          'La página de la dirección no es válida. Pulsa Aplicar filtros para volver a la primera página.');
        return;
      }
      const pagina = Number(valorPagina);
      const estadoValidado = this.estado();
      this.estadoAplicado = estadoValidado === 'PENDIENTES' ? null : estadoValidado || null;
      this.filtrosAplicados = { pendientes: this.estado() === 'PENDIENTES', tipo: this.tipo() || null, origen: this.origen() || null, desde: this.desdeFecha() || null, hasta: this.hastaFecha() || null };
      this.parametrosBandeja.set(this.parametros(pagina));
      this.cargar(pagina);
    });
  }

  cambiarEstado(estado: EstadoFiltro): void {
    this.estado.set(estado);
  }

  cerrarVistas(devolverFoco = false): void {
    this.menuAbierto.set(false);
    if (devolverFoco) this.controlVistas()?.nativeElement.focus();
  }

  seleccionarVista(estado: EstadoFiltro): void {
    this.cerrarVistas(true);
    this.estado.set(estado);
    this.aplicarFiltros();
  }

  abrirEstadisticas(): void {
    this.cerrarVistas();
    this.estadisticasAbiertas.set(true);
    this.dialogoEstadisticas()?.nativeElement.showModal();
    this.cargarIndicadores();
  }

  cerrarEstadisticas(): void {
    this.dialogoEstadisticas()?.nativeElement.close();
    this.estadisticasAbiertas.set(false);
    this.controlVistas()?.nativeElement.focus();
  }

  @HostListener('document:pointerdown', ['$event'])
  clicFuera(evento: PointerEvent): void {
    if (this.menuAbierto() && evento.target instanceof Node && !this.grupoVistas()?.nativeElement.contains(evento.target)) this.cerrarVistas();
  }

  @HostListener('document:keydown.escape', ['$event'])
  escapar(evento: Event): void {
    if (this.menuAbierto()) { evento.preventDefault(); this.cerrarVistas(true); }
  }

  tecladoVistas(evento: KeyboardEvent): void {
    const botones = Array.from(this.menuVistas()?.nativeElement.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const indice = botones.indexOf(evento.target as HTMLButtonElement);
    const destino = evento.key === 'Home' ? 0 : evento.key === 'End' ? botones.length - 1 :
      evento.key === 'ArrowDown' ? (indice + 1) % botones.length : evento.key === 'ArrowUp' ? (indice + botones.length - 1) % botones.length : -1;
    if (destino >= 0) { evento.preventDefault(); botones[destino]?.focus(); }
  }

  focoFueraVistas(evento: FocusEvent): void {
    if (!(evento.relatedTarget instanceof Node) || !this.grupoVistas()?.nativeElement.contains(evento.relatedTarget)) this.cerrarVistas();
  }

  alternarAvanzados(evento: Event): void {
    if (evento.target instanceof HTMLDetailsElement) this.avanzadosAbiertos.set(evento.target.open);
  }

  aplicarFiltros(): void {
    if (!this.validarFechas()) return;
    const parametros = this.parametros(0);
    const actuales = this.ruta.snapshot.queryParamMap;
    // Angular compara parámetros sin considerar su orden: comparar URLs serializadas
    // podía intentar una navegación que el router ignoraba y omitir el reintento HTTP.
    const mismaConsulta = actuales.keys.length === Object.keys(parametros).length &&
      Object.entries(parametros).every(([clave, valor]) => actuales.getAll(clave).length === 1 && actuales.get(clave) === String(valor));
    if (mismaConsulta) {
      this.cargar(0);
    } else {
      void this.router.navigate([], { relativeTo: this.ruta, queryParams: parametros });
    }
  }

  limpiarFiltros(): void {
    this.estado.set(''); this.tipo.set(''); this.origen.set(''); this.desdeFecha.set(''); this.hastaFecha.set('');
    this.aplicarFiltros();
  }

  actualizar(): void { this.cargar(this.paginaSolicitada); this.cargarIndicadores(); }

  cargarIndicadores(): void {
    this.consultaIndicadores?.unsubscribe();
    this.indicadores.set(null);
    this.cargandoIndicadores.set(true);
    this.errorIndicadores.set('');
    this.consultaIndicadores = this.api.indicadores().subscribe({
      next: datos => { this.indicadores.set(datos); this.cargandoIndicadores.set(false); },
      error: error => { this.errorIndicadores.set(errorExperiencias(error)); this.cargandoIndicadores.set(false); this.toast.error(this.errorIndicadores()); }
    });
  }

  cambiarPagina(direccion: -1 | 1): void {
    const datos = this.resultado();
    if (!datos || this.cargando() || this.paginas() <= 1 || (direccion === -1 ? datos.pagina === 0 : !datos.haySiguiente || datos.pagina + 1 >= this.paginas())) return;
    this.irPagina(datos.pagina + direccion);
  }

  private irPagina(pagina: number): void {
    void this.router.navigate([], { relativeTo: this.ruta, queryParams: { ...this.parametrosBandeja(), pagina } });
  }

  private parametros(pagina: number): Params {
    return {
      ...(this.estado() === 'PENDIENTES' ? { pendientes: 'true' } : this.estado() ? { estado: this.estado() } : {}), ...(this.tipo() ? { tipo: this.tipo() } : {}),
      ...(this.origen() ? { origen: this.origen() } : {}), ...(this.desdeFecha() ? { desde: this.desdeFecha() } : {}),
      ...(this.hastaFecha() ? { hasta: this.hastaFecha() } : {}), pagina
    };
  }

  private validarFechas(): boolean {
    const valida = (valor: string) => !valor || (/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(valor) &&
      Number.isFinite(Date.parse(valor)) && new Date(valor).toISOString().slice(0, 10) === valor);
    const mensaje = !valida(this.desdeFecha()) || !valida(this.hastaFecha()) ? 'Indica fechas válidas.' :
      this.desdeFecha() && this.hastaFecha() && this.desdeFecha() > this.hastaFecha() ? 'La fecha inicial no puede ser posterior a la final.' : '';
    this.errorFiltros.set(mensaje);
    if (mensaje) this.avanzadosAbiertos.set(true);
    return !mensaje;
  }

  private cargar(pagina = 0): void {
    if (!this.filtrosValidos) return;
    // Cancelar la lectura anterior evita que una respuesta tardía sustituya otro filtro/página.
    this.solicitud?.unsubscribe();
    this.paginaSolicitada = pagina;
    this.cargando.set(true);
    this.error.set('');
    this.resultado.set(null);
    this.solicitud = this.api.listar(this.estadoAplicado, pagina, 20, this.filtrosAplicados).subscribe({
      next: datos => {
        // Un cambio concurrente de estado puede dejar vacía la última página del filtro.
        if (datos.pagina > 0 && datos.elementos.length === 0) {
          this.irPagina(Math.max(0, Math.min(datos.pagina - 1, Math.ceil(datos.total / datos.tamanio) - 1)));
          return;
        }
        this.paginaSolicitada = datos.pagina;
        this.resultado.set(datos);
        this.cargando.set(false);
      },
      error: error => {
        const mensaje = errorExperiencias(error);
        this.error.set(mensaje);
        this.cargando.set(false);
        this.toast.error(mensaje);
      }
    });
  }
}
