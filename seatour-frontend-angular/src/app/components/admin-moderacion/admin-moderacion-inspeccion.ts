import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import type { Subscription } from 'rxjs';
import { ExperienciasIncidentesService } from '../../services/experiencias/experiencias-incidentes.service';
import type { CategoriaIaDetalle, DecisionEvaluacionIa, EstadoEvaluacionIa, EvaluacionIaDetalle, PaginaIncidentes } from '../../services/experiencias/experiencias-incidentes.models';
import type { ContextualDetalle, EvaluacionCoordinadaDetalle, LecturaCoordinada } from '../../services/experiencias/experiencias-incidentes.models';
import type { FotografiaExperiencia, EstadoPublicacionIA } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';
import { ConfirmacionService } from '../../services/confirmacion.service';

interface FotoInspeccion extends FotografiaExperiencia {
  urlLocal: string | null;
  cargando: boolean;
  error: string;
}

@Component({
  selector: 'app-admin-moderacion-inspeccion',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './admin-moderacion-inspeccion.html',
  styleUrl: './admin-moderacion-inspeccion.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminModeracionInspeccion {
  readonly incidenteId = input.required<number>();
  readonly publicacionId = input.required<number>();
  readonly versionIncidente = input.required<number>();
  readonly versionContenido = input.required<number>();
  readonly seccion = input<'fotos' | 'ia'>('fotos');
  readonly activa = input(false);
  private readonly api = inject(ExperienciasIncidentesService);
  private readonly toast = inject(ToastService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly visor = viewChild<ElementRef<HTMLDialogElement>>('visor');
  private disparadorVisor: HTMLElement | null = null;
  private contextoFotos = 0;
  private listadoFotos = 0;
  private objetivoFotos = '';
  private consultaIa?: Subscription;
  private consultaFotos?: Subscription;
  private readonly descargas = new Map<number, Subscription>();
  private paginaSolicitada = 0;
  private objetivo: number | null = null;
  private clave = '';
  private contextoIa = 0;
  private destruido = false;
  private readonly cacheIa = new Map<number, PaginaIncidentes<EvaluacionCoordinadaDetalle>>();
  readonly situacionIa = signal<LecturaCoordinada | null>(null);
  readonly resumenContextuales = signal<ContextualDetalle[]>([]);
  private readonly coordinadas = signal<PaginaIncidentes<EvaluacionCoordinadaDetalle> | null>(null);
  readonly resumenIa = signal<EvaluacionIaDetalle | null>(null);
  readonly evaluaciones = signal<PaginaIncidentes<EvaluacionIaDetalle> | null>(null);
  readonly cargandoIa = signal(false);
  readonly errorIa = signal('');
  readonly fotos = signal<FotoInspeccion[]>([]);
  readonly cargandoFotos = signal(false);
  readonly errorFotos = signal('');
  readonly fotoSeleccionadaId = signal<number | null>(null);
  readonly originalUrl = signal<string | null>(null);
  readonly revelando = signal(false);
  private revelacion?: Subscription;
  readonly indiceFoto = computed(() => this.fotos().findIndex(foto => foto.id === this.fotoSeleccionadaId()));
  readonly fotoActual = computed(() => this.fotos().find(foto => foto.id === this.fotoSeleccionadaId()) ?? null);

  constructor() {
    effect(() => {
      const id = this.incidenteId();
      const clave = `${id}:${this.publicacionId()}:${this.versionIncidente()}:${this.versionContenido()}`;
      const seccion = this.seccion();
      const activa = this.activa();
      untracked(() => {
        if (clave !== this.clave) {
          this.contextoIa++;
          this.consultaIa?.unsubscribe();
          this.cacheIa.clear(); this.evaluaciones.set(null); this.resumenIa.set(null);
          this.coordinadas.set(null); this.situacionIa.set(null); this.resumenContextuales.set([]);
          this.errorIa.set(''); this.cargandoIa.set(false);
          if (this.objetivo !== id) this.paginaSolicitada = 0;
          this.objetivo = id;
          this.clave = clave;
          if (seccion === 'fotos') this.cargarFotos();
        }
        if (seccion === 'ia' && activa && !this.evaluaciones() && !this.cargandoIa() && !this.errorIa()) this.cargarEvaluaciones();
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.contextoIa++;
      this.consultaIa?.unsubscribe();
      this.consultaFotos?.unsubscribe();
      this.limpiarFotos();
    });
  }

  cargarEvaluaciones(pagina = this.paginaSolicitada, actualizar = false): void {
    if (this.cargandoIa() && this.paginaSolicitada === pagina) return;
    this.consultaIa?.unsubscribe();
    ++this.contextoIa;
    if (actualizar) {
      this.cacheIa.clear(); this.resumenIa.set(null); this.resumenContextuales.set([]); this.situacionIa.set(null);
    }
    this.paginaSolicitada = pagina;
    const cache = this.cacheIa.get(pagina);
    if (cache && !actualizar) { this.aplicarPagina(cache); this.errorIa.set(''); this.cargandoIa.set(false); return; }
    this.evaluaciones.set(null);
    this.coordinadas.set(null);
    this.cargandoIa.set(true);
    this.errorIa.set('');
    const contexto = this.contextoIa;
    this.consultaIa = this.api.evaluacionesCoordinadas(this.incidenteId(), pagina).subscribe({
      next: lectura => {
        if (this.destruido || contexto !== this.contextoIa) return;
        const datos = lectura.evaluaciones;
        this.situacionIa.set(lectura);
        this.cargandoIa.set(false);
        if (datos.pagina > 0 && datos.elementos.length === 0) {
          this.cargarEvaluaciones(Math.max(0, Math.min(datos.pagina - 1, Math.ceil(datos.total / datos.tamanio) - 1)));
          return;
        }
        this.cacheIa.set(datos.pagina, datos);
        this.aplicarPagina(datos);
      },
      error: error => { if (this.destruido || contexto !== this.contextoIa) return; this.errorIa.set(errorExperiencias(error)); this.cargandoIa.set(false); this.toast.error(this.errorIa()); }
    });
  }

  private aplicarPagina(datos: PaginaIncidentes<EvaluacionCoordinadaDetalle>): void {
    this.coordinadas.set(datos);
    this.evaluaciones.set({ ...datos, elementos: datos.elementos.map(e => e.inicial) });
    this.paginaSolicitada = datos.pagina;
    if (datos.pagina === 0) {
      this.resumenIa.set(datos.elementos[0]?.inicial ?? null);
      this.resumenContextuales.set(datos.elementos[0]?.contextuales ?? []);
    }
  }
  contextuales(id: number): ContextualDetalle[] {
    return this.coordinadas()?.elementos.find(e => e.inicial.id === id)?.contextuales ?? [];
  }
  evaluacionesConsultadas(): EvaluacionCoordinadaDetalle[] {
    // Acumular solo páginas ya consultadas; no solicita ni reevalúa contenido.
    const actual = this.coordinadas();
    const registros = new Map<number, EvaluacionCoordinadaDetalle>();
    for (const pagina of this.cacheIa.values()) for (const registro of pagina.elementos) registros.set(registro.inicial.id, registro);
    for (const registro of actual?.elementos ?? []) registros.set(registro.inicial.id, registro);
    return [...registros.values()];
  }
  hallazgoOpenai(e: EvaluacionIaDetalle): string {
    const categorias = this.categoriasMarcadas(e).map(c => this.categoria(c.categoria)).join(', ');
    if (e.decision === null) return e.ultimoError ? 'OpenAI no pudo completar el análisis.' : 'OpenAI aún no tiene una conclusión registrada.';
    if (categorias) return `OpenAI señaló: ${categorias}. Decisión registrada: ${this.decision(e.decision).toLowerCase()}.`;
    return `OpenAI: ${this.decision(e.decision)}. No hay categorías señaladas en el registro.`;
  }
  hallazgoGroq(c: ContextualDetalle): string {
    if (c.decisionContextual === null) return c.estado === 'SUSPENDIDA' ? 'Groq no pudo completar el análisis de contexto.' : 'Groq no tiene una conclusión registrada.';
    const categoria = c.categoria ? this.categoria(c.categoria).toLowerCase() : 'una infracción sin categoría registrada';
    if (c.decisionContextual === 'BLOQUEADO') return c.bloqueoAutomaticoAplicado
      ? `Groq confirmó ${categoria}; su corroboración sustentó el bloqueo automático.`
      : `Groq señaló ${categoria} y recomendó bloquear el contenido.`;
    if (c.decisionContextual === 'APROBADO') return `Groq no señaló una infracción${c.categoria ? ': ' + this.categoria(c.categoria).toLowerCase() : ''}.`;
    return `Groq recomendó revisar el contenido${c.categoria ? ': ' + this.categoria(c.categoria).toLowerCase() : ''}.`;
  }
  bloqueoConjuntoRegistrado(id: number): boolean {
    return this.contextuales(id).some(c => c.bloqueoAutomaticoAplicado === true);
  }
  publicacionPreventiva(estado: EstadoPublicacionIA): string {
    return { PUBLICADO: 'Control preventivo liberado', PENDIENTE_OPENAI: 'Retenido · analizando con OpenAI',
      PENDIENTE_GROQ: 'Retenido · comprobación contextual adicional', REVISION_ADMIN: 'Retenido · pendiente de revisión ADMIN' }[estado];
  }
  resolucionAdministrativa(resolucion: string | null): string {
    const etiquetas: Record<string, string> = { INFRACCION_CONFIRMADA: 'Infracción confirmada',
      SIN_INFRACCION: 'Sin infracción', CONTENIDO_ELIMINADO: 'Contenido eliminado' };
    return resolucion === null ? 'Sin resolución registrada' : etiquetas[resolucion] ?? resolucion;
  }
  estadoContextual(c: ContextualDetalle): string {
    if (c.pendientePorCuota) return 'Pendiente por cuota';
    return { PENDIENTE: 'Análisis pendiente', EN_PROCESO: 'Analizando', COMPLETADA: 'Análisis completado',
      OBSOLETA: 'Resultado obsoleto', ADMIN_PRIORITARIO: 'Intervención ADMIN prioritaria', SUSPENDIDA: 'Análisis suspendido' }[c.estado];
  }
  motivoContextual(motivo: string | null): string {
    const etiquetas: Record<string, string> = {
      SIN_RESULTADO_CONTEXTUAL: 'Aún no hay resultado contextual.',
      FALLOS_AGOTADOS: 'Fallos agotados; requiere atención.',
      DECISION_CONTEXTUAL_V2: 'Decisión contextual registrada por SeaTour.',
      BLOQUEO_CONJUNTO_AMENAZA_APLICADO: 'Amenaza directa corroborada por OpenAI y Groq; ocultación automática ejecutada y revisión ADMIN posterior disponible.',
      BLOQUEO_CONJUNTO_TURISMO_APLICADO: 'Infracción personal grave corroborada por OpenAI y Groq; ocultación automática ejecutada y revisión ADMIN posterior disponible.',
      CONSERVADA_DECISION_INICIAL: 'Se conserva la decisión inicial; no implica respuesta de Groq.',
      RETRY_AFTER_REQUIERE_REVISION: 'La espera indicada por el proveedor requiere revisión.',
      RESOLUCION_ADMIN_VIGENTE: 'La resolución ADMIN tiene prioridad.',
      CONTENIDO_O_EVALUACION_CAMBIO: 'El contenido o la evaluación cambiaron.',
      CONFIGURACION_CONTEXTUAL_CAMBIO: 'La configuración contextual cambió.'
    };
    return motivo === null ? 'Sin motivo registrado.' : etiquetas[motivo] ?? 'Motivo no clasificado.';
  }
  errorContextual(codigo: string): string {
    const etiquetas: Record<string, string> = {
      CUOTA_LOCAL: 'Límite local alcanzado; procesamiento aplazado.', LIMITE_PROVEEDOR: 'Límite del proveedor; procesamiento aplazado.',
      DESACTIVADO: 'Proveedor contextual deshabilitado.', SIN_CREDENCIAL: 'Credencial contextual no configurada.',
      AUTENTICACION_O_PERMISO: 'El proveedor rechazó la autenticación o el acceso.',
      RED_O_TIMEOUT: 'Fallo de red o tiempo de espera.', HTTP_PROVEEDOR: 'Error HTTP del proveedor.',
      RESPUESTA_INVALIDA: 'El proveedor no devolvió una respuesta válida.', CONFIGURACION_INVALIDA: 'Configuración no válida.',
      ENTRADA_INVALIDA: 'Entrada no válida.', PRESUPUESTO_INSUFICIENTE: 'Presupuesto de procesamiento insuficiente.'
    };
    return etiquetas[codigo] ?? 'Error contextual no clasificado; no implica aprobación.';
  }

  paginar(direccion: -1 | 1): void {
    const datos = this.evaluaciones();
    if (!datos || this.cargandoIa() || this.paginas(datos) <= 1 || (direccion === -1 ? datos.pagina === 0 : !datos.haySiguiente || datos.pagina + 1 >= this.paginas(datos))) return;
    this.cargarEvaluaciones(datos.pagina + direccion);
  }
  paginas(datos: PaginaIncidentes<EvaluacionIaDetalle>): number { return Math.max(1, Math.ceil(datos.total / datos.tamanio)); }
  categoriasOrdenadas(evaluacion: EvaluacionIaDetalle): CategoriaIaDetalle[] {
    return [...evaluacion.categorias].sort((a, b) => Number(b.marcada) - Number(a.marcada) || b.puntuacion - a.puntuacion);
  }
  cantidadMarcadas(evaluacion: EvaluacionIaDetalle): number {
    return evaluacion.categorias.filter(categoria => categoria.marcada).length;
  }
  categoriasMarcadas(evaluacion: EvaluacionIaDetalle): CategoriaIaDetalle[] {
    return this.categoriasOrdenadas(evaluacion).filter(c => c.marcada);
  }
  categoria(nombre: string): string {
    const traducciones: Record<string, string> = {
      'harassment': 'Acoso', 'harassment/threatening': 'Acoso con amenazas',
      'hate': 'Odio', 'hate/threatening': 'Odio con amenazas',
      'illicit': 'Actividad ilícita', 'illicit/violent': 'Actividad ilícita violenta',
      'self-harm': 'Autolesión', 'self-harm/intent': 'Intención de autolesión',
      'self-harm/instructions': 'Instrucciones de autolesión',
      'sexual': 'Contenido sexual', 'sexual/minors': 'Contenido sexual relacionado con menores',
      'violence': 'Violencia', 'violence/graphic': 'Violencia gráfica',
      AMENAZA_DIRECTA: 'Amenaza directa', ACOSO_GRAVE: 'Acoso grave', INSULTO_PERSONAL_GRAVE: 'Insulto personal grave',
      CITA_DENUNCIA: 'Cita o denuncia', ACOSO: 'Acoso',
      CRITICA_LEGITIMA: 'Crítica legítima', HUMOR_FIGURADO: 'Humor o lenguaje figurado',
      INTIMIDACION_AMBIGUA: 'Intimidación ambigua', LEGITIMO: 'Contenido legítimo', OTRO: 'Otra categoría'
    };
    return traducciones[nombre] ?? nombre;
  }
  resultadoInicial(e: EvaluacionIaDetalle): string {
    if (e.estado === 'OBSOLETA') return 'Análisis obsoleto';
    if (e.estado !== 'COMPLETADA') {
      if (e.ultimoError) return e.reintentosAgotados ? 'Error · intentos agotados' : 'Análisis pendiente · error registrado';
      return e.estado === 'EN_PROCESO' ? 'Analizando' : 'Análisis pendiente';
    }
    return this.decision(e.decision);
  }
  resumenComprensible(e: EvaluacionIaDetalle): string {
    if (!e.coincideVersionActual || e.estado === 'OBSOLETA') return 'Este análisis corresponde a un contenido anterior; no describe el contenido actual.';
    if (e.estado !== 'COMPLETADA') {
      if (e.ultimoError) return 'El análisis no pudo completarse. No hay una nueva conclusión automática.';
      return e.estado === 'EN_PROCESO' ? 'El contenido se está analizando.' : 'El análisis está pendiente.';
    }
    if (e.decision === 'BLOQUEADO') return 'El análisis señaló una posible infracción.';
    if (e.decision === 'REVISION') return 'El análisis recomienda una revisión humana.';
    if (e.decision === 'APROBADO') return 'Este análisis no señaló una infracción.';
    return 'El análisis finalizó sin una conclusión registrada.';
  }
  contextoComprensible(e: EvaluacionIaDetalle, c: ContextualDetalle): string {
    if (!e.coincideVersionActual || e.estado === 'OBSOLETA' || c.evaluacionInicialId !== e.id || c.estado === 'OBSOLETA')
      return 'La comprobación de contexto es histórica y no confirma el estado actual.';
    if (c.estado === 'ADMIN_PRIORITARIO') return 'La decisión del moderador tiene prioridad sobre este análisis.';
    if (c.estado === 'SUSPENDIDA') return 'La comprobación de contexto no pudo completarse.';
    if (c.estado !== 'COMPLETADA' || e.estado !== 'COMPLETADA') return 'La comprobación de contexto todavía no tiene una conclusión aplicable.';
    if (c.decisionContextual === 'BLOQUEADO') return 'La comprobación de contexto señaló una posible infracción.';
    if (c.decisionContextual === 'APROBADO') return 'La comprobación de contexto no señaló una infracción.';
    if (c.decisionContextual === 'REVISION') return 'La comprobación de contexto recomienda una revisión humana.';
    return 'La comprobación de contexto finalizó sin una conclusión registrada.';
  }
  puntuacion(valor: number): string {
    if (valor > 0 && valor * 100 < 0.01) return '< 0,01 %';
    return new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 2 }).format(valor);
  }
  fotoDisponible(id: number): boolean { return this.fotos().some(foto => foto.id === id); }

  cargarFotos(): void {
    const objetivo = `${this.incidenteId()}:${this.publicacionId()}`;
    if (this.seccion() !== 'fotos' || (this.cargandoFotos() && objetivo === this.objetivoFotos)) return;
    this.consultaFotos?.unsubscribe();
    // Una actualización vuelve a la vista protegida y descarta blobs anteriores.
    this.limpiarFotos();
    this.objetivoFotos = objetivo;
    const contexto = this.contextoFotos;
    const listado = ++this.listadoFotos;
    this.cargandoFotos.set(true);
    this.errorFotos.set('');
    this.consultaFotos = this.api.fotografias(this.publicacionId()).subscribe({
      next: fotos => {
        if (this.destruido || contexto !== this.contextoFotos || listado !== this.listadoFotos) return;
        const anteriores = new Map(this.fotos().map(foto => [foto.id, foto]));
        const vigentes = new Set(fotos.map(foto => foto.id));
        anteriores.forEach(foto => {
          if (!vigentes.has(foto.id)) {
            this.descargas.get(foto.id)?.unsubscribe();
            this.descargas.delete(foto.id);
            if (foto.urlLocal) URL.revokeObjectURL(foto.urlLocal);
          }
        });
        this.fotos.set(fotos.map(foto => {
          const anterior = anteriores.get(foto.id);
          return anterior ? { ...anterior, ...foto } : { ...foto, urlLocal: null, cargando: false, error: '' };
        }));
        this.cargandoFotos.set(false);
        this.fotos().filter(foto => !foto.error).forEach(foto => this.cargarFoto(foto.id));
      },
      error: error => {
        if (this.destruido || contexto !== this.contextoFotos || listado !== this.listadoFotos) return;
        this.errorFotos.set(errorExperiencias(error)); this.cargandoFotos.set(false); this.toast.error(this.errorFotos());
      }
    });
  }

  cargarFoto(id: number): void {
    const foto = this.fotos().find(fila => fila.id === id);
    if (this.seccion() !== 'fotos' || !foto || foto.cargando || foto.urlLocal) return;
    this.descargas.get(id)?.unsubscribe();
    if (foto.urlLocal) URL.revokeObjectURL(foto.urlLocal);
    this.actualizarFoto(id, { cargando: true, error: '', urlLocal: null });
    const contexto = this.contextoFotos;
    this.descargas.set(id, this.api.fotografia(this.publicacionId(), id).subscribe({
      next: archivo => {
        if (this.destruido || contexto !== this.contextoFotos || !this.fotos().some(foto => foto.id === id)) return;
        this.descargas.delete(id);
        this.actualizarFoto(id, { cargando: false, urlLocal: URL.createObjectURL(archivo) });
      },
      error: error => {
        if (this.destruido || contexto !== this.contextoFotos || !this.fotos().some(foto => foto.id === id)) return;
        this.descargas.delete(id);
        // Los errores de una respuesta blob no se muestran como texto bruto del servidor.
        const mensaje = error instanceof HttpErrorResponse && [0, 401, 403].includes(error.status)
          ? errorExperiencias(error)
          : 'No se pudo cargar la fotografía. Puede haber sido retirada o no estar disponible.';
        this.actualizarFoto(id, { cargando: false, error: mensaje });
        this.toast.error(mensaje);
      }
    }));
  }

  imagenNoDisponible(id: number): void {
    const foto = this.fotos().find(fila => fila.id === id);
    if (!foto || (!foto.urlLocal && foto.error)) return;
    if (foto?.urlLocal) URL.revokeObjectURL(foto.urlLocal);
    this.actualizarFoto(id, { urlLocal: null, cargando: false, error: 'No se pudo visualizar el archivo de imagen.' });
  }

  abrirVisor(id: number, evento: Event): void {
    const dialogo = this.visor()?.nativeElement;
    const foto = this.fotos().find(foto => foto.id === id);
    if (!dialogo || dialogo.open || this.confirmacion.solicitud() || !foto) return;
    this.disparadorVisor = evento.currentTarget instanceof HTMLElement ? evento.currentTarget : null;
    this.fotoSeleccionadaId.set(id);
    dialogo.showModal();
    if (!foto.error) this.cargarFoto(id);
  }

  cerrarVisor(devolverFoco = true): void {
    this.ocultarOriginal();
    const dialogo = this.visor()?.nativeElement;
    const estabaAbierto = !!dialogo?.open;
    dialogo?.close();
    this.fotoSeleccionadaId.set(null);
    if (devolverFoco && estabaAbierto) requestAnimationFrame(() => {
      if (!this.destruido && !this.visor()?.nativeElement.open && this.disparadorVisor?.isConnected) this.disparadorVisor.focus({ preventScroll: true });
    });
  }

  navegarFoto(direccion: -1 | 1): void {
    const siguiente = this.fotos()[this.indiceFoto() + direccion];
    if (!siguiente) return;
    this.ocultarOriginal();
    this.fotoSeleccionadaId.set(siguiente.id);
    if (!siguiente.error) this.cargarFoto(siguiente.id);
  }

  tecladoVisor(evento: KeyboardEvent): void {
    if (evento.key === 'Escape') { evento.preventDefault(); evento.stopPropagation(); this.cerrarVisor(); return; }
    if (evento.key === 'ArrowLeft' || evento.key === 'ArrowRight') {
      evento.preventDefault(); evento.stopPropagation(); this.navegarFoto(evento.key === 'ArrowLeft' ? -1 : 1);
    }
    if (evento.key === 'Home' || evento.key === 'End') {
      evento.preventDefault(); evento.stopPropagation();
      const foto = evento.key === 'Home' ? this.fotos()[0] : this.fotos()[this.fotos().length - 1];
      if (foto) { this.ocultarOriginal(); this.fotoSeleccionadaId.set(foto.id); if (!foto.error) this.cargarFoto(foto.id); }
    }
  }

  estado(estado: EstadoEvaluacionIa): string {
    return { PENDIENTE: 'Pendiente', EN_PROCESO: 'En proceso', COMPLETADA: 'Completada', OBSOLETA: 'Obsoleta' }[estado];
  }
  decision(decision: DecisionEvaluacionIa | null): string {
    return decision === null ? 'Sin decisión registrada' : { APROBADO: 'Aprobado', REVISION: 'Requiere revisión', BLOQUEADO: 'Infracción señalada' }[decision];
  }
  claseDecision(decision: DecisionEvaluacionIa | null): string {
    return decision === 'APROBADO' ? 'bg-emerald-50 text-emerald-700' : decision === 'REVISION' ? 'bg-amber-50 text-amber-700' :
      decision === 'BLOQUEADO' ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-600';
  }
  errorSeguro(codigo: string): string {
    if (codigo === 'OPENAI_HTTP_401' || codigo === 'OPENAI_HTTP_403') return 'El proveedor rechazó la autenticación o el acceso.';
    if (codigo === 'OPENAI_HTTP_429') return 'Límite de uso o cuota del proveedor. El registro no distingue la causa específica.';
    if (codigo === 'PROVEEDOR_NO_DISPONIBLE') return 'Proveedor no disponible; no se ha aprobado la evaluación.';
    if (codigo === 'CUOTA_LOCAL') return 'Procesamiento aplazado por el límite local.';
    if (codigo === 'OPENAI_RED_O_TIMEOUT') return 'Fallo de red o tiempo de espera del proveedor.';
    if (codigo === 'ENTRADA_NO_DISPONIBLE') return 'La entrada no está disponible para el procesamiento.';
    if (codigo === 'EVALUACION_OBSOLETA') return 'La evaluación quedó obsoleta.';
    return 'El procesamiento registró un error. Consulta el código seguro y su estado.';
  }

  private actualizarFoto(id: number, cambios: Partial<FotoInspeccion>): void {
    this.fotos.update(fotos => fotos.map(foto => foto.id === id ? { ...foto, ...cambios } : foto));
  }
  revelarOriginal(): void {
    const foto = this.fotoActual();
    if (!foto?.protegida || this.revelando() || this.originalUrl()) return;
    const contexto = this.contextoFotos;
    this.revelando.set(true);
    this.revelacion = this.api.revelarFotografia(this.publicacionId(), foto.id).subscribe({
      next: archivo => {
        if (this.destruido || contexto !== this.contextoFotos || this.fotoSeleccionadaId() !== foto.id) return;
        this.originalUrl.set(URL.createObjectURL(archivo));
        this.revelando.set(false);
      },
      error: () => {
        this.revelando.set(false);
        this.toast.error('No se pudo revelar el original con su auditoría. Se conserva la vista protegida.');
      }
    });
  }
  ocultarOriginal(): void {
    this.revelacion?.unsubscribe();
    this.revelacion = undefined;
    const url = this.originalUrl();
    if (url) URL.revokeObjectURL(url);
    this.originalUrl.set(null);
    this.revelando.set(false);
  }
  private limpiarFotos(): void {
    this.cerrarVisor(false);
    this.contextoFotos++;
    this.listadoFotos++;
    this.descargas.forEach(solicitud => solicitud.unsubscribe());
    this.descargas.clear();
    this.fotos().forEach(foto => { if (foto.urlLocal) URL.revokeObjectURL(foto.urlLocal); });
    this.fotos.set([]);
  }
}
