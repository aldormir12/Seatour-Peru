import { afterNextRender, Component, computed, effect, DestroyRef, ElementRef, inject, Injector, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, finalize, of, switchMap } from 'rxjs';
import { MusicService } from '../../services/music/music.service';
import { ReproductorMusicService } from '../../services/music/reproductor-music.service';
import { OndasMusicService } from '../../services/music/ondas-music.service';
import { amplitudesParaAncho } from '../../services/music/ondas-music.procesamiento';
import { CancionMusic, MusicaPublicacion } from '../../services/music/music.models';

@Component({
  selector: 'app-selector-musica', standalone: true, imports: [FormsModule],
  templateUrl: './selector-musica.html', styleUrl: './selector-musica.css'
})
export class SelectorMusica {
  readonly compacto = input(false);
  readonly seleccion = input<MusicaPublicacion | null>(null);
  readonly seleccionada = output<MusicaPublicacion | null>();
  readonly abierto = signal(false);
  readonly cerrando = signal(false);
  readonly confirmado = signal(false);
  readonly ajustando = signal(false);
  private cierre?: ReturnType<typeof setTimeout>;
  private readonly movimientoReducido = signal(false);
  readonly mostrandoFragmento = signal(false);
  readonly escritorio = signal(false);
  readonly editorVisible = computed(() => this.escritorio() || this.mostrandoFragmento());
  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');
  private readonly injector = inject(Injector);
  readonly resultados = signal<CancionMusic[]>([]);
  readonly generos = signal<string[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly siguiente = signal(false);
  readonly candidata = signal<CancionMusic | null>(null);
  readonly inicio = signal(0);
  readonly portadaSeleccionada = signal<string | null>(null);
  readonly picos = signal<number[]>([]);
  private readonly elementoOnda = viewChild<ElementRef<HTMLElement>>('onda');
  private readonly cursorOnda = viewChild<ElementRef<HTMLElement>>('cursorOnda');
  private readonly progresoOnda = viewChild<ElementRef<HTMLElement>>('progresoOnda');
  readonly anchoOnda = signal(0);
  readonly barrasOnda = computed(() => {
    const ancho = this.anchoOnda();
    const amplitudes = amplitudesParaAncho(this.picos(), ancho);
    const paso = ancho / (amplitudes.length || 1);
    return amplitudes.map((amplitud, i) => ({
      x: (i + 0.5) * paso - Math.min(2, paso / 2) / 2,
      y: 60 - amplitud * 46,
      ancho: Math.min(2, paso / 2),
      alto: amplitud * 92
    }));
  });
  readonly cargandoOnda = signal(false);
  readonly errorOnda = signal('');
  private descargaOnda?: AbortController;
  private revisionOnda = 0;
  private cargaActual?: { clave: string; resultado: Promise<void> };
  private claveOnda = '';
  private ajusteAlternativo = false;
  private readonly ondas = inject(OndasMusicService);
  private inicioTeclado?: number;
  private fragmentoEnBucle = false;
  private arrastre?: { id: number; elemento: HTMLElement; x: number; inicio: number; ancho: number; original: number };
  readonly reproductor = inject(ReproductorMusicService);
  readonly api = inject(MusicService);
  readonly propietario = {};
  busqueda = '';
  genero = '';
  private pagina = 0;
  private cargadosGeneros = false;
  private apertura = 0;
  private readonly destroyRef = inject(DestroyRef);
  private readonly consultas = new Subject<{ q: string; genero: string; pagina: number }>();

  constructor() {
    effect(onCleanup => {
      const c = this.candidata();
      const cursor = this.cursorOnda()?.nativeElement;
      const progreso = this.progresoOnda()?.nativeElement;
      const ancho = this.anchoOnda();
      if (!c || !cursor || !progreso || !this.abierto() || this.cerrando() || !this.estaSonando(c)) return;
      const dibujar = (segundos: number) => {
        const proporcion = Math.max(0, Math.min(1, segundos / (c.duracionMs / 1000)));
        cursor.style.transform = `translateX(${proporcion * ancho}px)`;
        progreso.style.transform = `scaleX(${proporcion})`;
      };
      if (this.movimientoReducido()) { dibujar(this.reproductor.posicion()); return; }
      const url = this.api.urlRecurso(c.audioUrl);
      let frame = 0;
      const pintar = () => {
        const posicion = this.reproductor.posicionActual(this.propietario, url);
        if (posicion !== null) dibujar(posicion);
        frame = requestAnimationFrame(pintar);
      };
      frame = requestAnimationFrame(pintar);
      onCleanup(() => cancelAnimationFrame(frame));
    });
    effect(onCleanup => {
      const elemento = this.elementoOnda()?.nativeElement;
      if (!elemento) return;
      this.anchoOnda.set(elemento.clientWidth);
      if (typeof ResizeObserver === 'undefined') return;
      const observador = new ResizeObserver(entradas => {
        this.anchoOnda.set(entradas[0]?.contentRect.width ?? elemento.clientWidth);
      });
      observador.observe(elemento);
      onCleanup(() => observador.disconnect());
    });
    afterNextRender(() => {
      const reducido = window.matchMedia('(prefers-reduced-motion: reduce)');
      const actualizarMovimiento = () => this.movimientoReducido.set(reducido.matches);
      actualizarMovimiento();
      reducido.addEventListener('change', actualizarMovimiento);
      this.destroyRef.onDestroy(() => reducido.removeEventListener('change', actualizarMovimiento));
      const media = window.matchMedia('(min-width: 601px)');
      const actualizar = () => {
        this.escritorio.set(media.matches);
        if (media.matches && this.abierto() && this.candidata()) void this.cargarOnda();
        if (this.abierto()) this.enfocarVista();
      };
      actualizar();
      media.addEventListener('change', actualizar);
      this.destroyRef.onDestroy(() => media.removeEventListener('change', actualizar));
    });
    // La publicación no incluye portada: se consulta el catálogo sin alterar su contrato.
    toObservable(this.seleccion).pipe(switchMap(actual => {
      this.portadaSeleccionada.set(null);
      this.reproductor.detener(this.propietario);
      return actual ? this.api.consultar(actual.cancionId).pipe(catchError(() => of(null))) : of(null);
    }), takeUntilDestroyed()).subscribe(cancion => {
      this.portadaSeleccionada.set(cancion?.portadaUrl ? this.api.urlRecurso(cancion.portadaUrl) : null);
    });
    this.consultas.pipe(debounceTime(200), switchMap(consulta => {
      this.cargando.set(true);
      this.error.set('');
      return this.api.buscar(consulta.q, consulta.genero, consulta.pagina).pipe(
        catchError(() => { this.error.set('No se pudo cargar el catálogo. Intenta buscar de nuevo.'); return of(null); }),
        finalize(() => this.cargando.set(false))
      );
    }), takeUntilDestroyed()).subscribe(pagina => {
      if (!pagina) return;
      this.pagina = pagina.pagina;
      this.siguiente.set(pagina.haySiguiente);
      this.resultados.update(actuales => pagina.pagina === 0 ? pagina.canciones : [...actuales, ...pagina.canciones]);
    });
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.cierre);
      this.cancelarOnda();
      this.reproductor.detener(this.propietario);
    });
  }

  abrir(): void {
    if (this.abierto() && !this.cerrando()) return;
    clearTimeout(this.cierre);
    if (this.cerrando()) this.finalizarCierre();
    this.cerrando.set(false);
    this.confirmado.set(false);
    ++this.apertura;
    this.abierto.set(true);
    this.mostrandoFragmento.set(false);
    this.dialogo().nativeElement.showModal();
    this.enfocarVista();
    this.buscar();
    if (!this.cargadosGeneros) this.api.clasificaciones().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: generos => { this.generos.set(generos); this.cargadosGeneros = true; },
      error: () => this.error.set('No se pudieron cargar los géneros. Puedes buscar por título o artista.')
    });
  }
  buscar(): void {
    this.resultados.set([]);
    this.siguiente.set(false);
    this.consultas.next({ q: this.busqueda, genero: this.genero, pagina: 0 });
  }
  mas(): void { this.consultas.next({ q: this.busqueda, genero: this.genero, pagina: this.pagina + 1 }); }
  elegir(cancion: CancionMusic): void {
    if (this.cerrando() || cancion.duracionMs < 30000) return;
    if (this.candidata()?.id === cancion.id) return;
    this.cancelarOnda();
    this.picos.set([]);
    this.claveOnda = '';
    this.errorOnda.set('');
    this.reproductor.detener(this.propietario);
    this.candidata.set(cancion);
    this.fragmentoEnBucle = false;
    this.inicio.set(this.seleccion()?.cancionId === cancion.id ? Math.min(this.seleccion()!.inicioSegundo, this.maximo(cancion)) : 0);
    if (this.editorVisible()) void this.cargarOnda();
  }
  elegirYReproducir(cancion: CancionMusic): void {
    if (this.cerrando() || cancion.duracionMs < 30000) return;
    // La misma candidata conserva el fragmento y la posición de la preescucha.
    if (this.candidata()?.id !== cancion.id) this.elegir(cancion);
    this.escuchar(cancion, this.fragmentoEnBucle);
  }
  estaSonando(cancion: CancionMusic): boolean {
    return this.reproductor.propietario() === this.propietario &&
      this.reproductor.fuente() === this.api.urlRecurso(cancion.audioUrl) &&
      this.reproductor.sonando();
  }
  editarFragmento(): void {
    const actual = this.seleccion();
    if (!actual) return;
    this.abrir();
    // Los datos guardados permiten abrir sin esperar la consulta de portada/metadatos.
    this.elegir({ id: actual.cancionId, titulo: actual.titulo, artista: actual.artista,
      audioUrl: actual.audioUrl, duracionMs: actual.duracionMs,
      album: null, clasificacion: null, portadaUrl: null });
    this.continuar();
    const apertura = this.apertura;
    this.api.consultar(actual.cancionId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: cancion => {
        if (apertura === this.apertura && this.abierto() && this.candidata()?.id === cancion.id) {
          // Solo refrescar la portada: no interrumpir un arrastre ni reiniciar la carga.
          this.candidata.update(c => c ? { ...c, portadaUrl: cancion.portadaUrl } : c);
        }
      },
      error: () => { if (apertura === this.apertura) this.error.set('Esta canción ya no está disponible. Elige otra o retírala.'); }
    });
  }
  continuar(): void {
    if (!this.candidata()) return;
    this.reproductor.detener(this.propietario);
    this.mostrandoFragmento.set(true);
    void this.cargarOnda();
    this.enfocarVista();
  }
  volverAlCatalogo(): void {
    this.cancelarOnda();
    this.reproductor.detener(this.propietario);
    this.mostrandoFragmento.set(false);
    this.enfocarVista();
  }
  private enfocarVista(): void {
    afterNextRender(() => {
      if (this.abierto()) this.dialogo().nativeElement.querySelector<HTMLElement>(
        !this.escritorio() && this.mostrandoFragmento() ? '.music-onda' : 'input[type="search"]'
      )?.focus();
    }, { injector: this.injector });
  }
  escuchar(cancion: CancionMusic, fragmento = false): void {
    if (this.cerrando()) return;
    const inicio = fragmento ? this.inicio() : 0;
    this.fragmentoEnBucle = fragmento;
    if (fragmento) {
      this.reproductor.alternar(this.propietario, this.api.urlRecurso(cancion.audioUrl), inicio, inicio + 30, true);
    } else {
      this.reproductor.alternar(this.propietario, this.api.urlRecurso(cancion.audioUrl), inicio, cancion.duracionMs / 1000);
    }
  }
  escucharSeleccion(): void {
    const actual = this.seleccion();
    if (!actual) return;
    this.reproductor.alternar(this.propietario, this.api.urlRecurso(actual.audioUrl),
      actual.inicioSegundo, actual.inicioSegundo + 30);
  }
  private actualizarInicio(valor: number): void {
    const c = this.candidata();
    if (!c || !Number.isFinite(valor)) return;
    this.inicio.set(Math.max(0, Math.min(this.maximo(c), Math.round(valor))));
  }
  private reproducirFragmento(): void {
    const c = this.candidata();
    if (!c || !this.abierto() || this.cerrando() || !this.editorVisible()) return;
    this.reproductor.detener(this.propietario);
    this.escuchar(c, true);
  }
  tecladoOnda(evento: KeyboardEvent): void {
    const c = this.candidata();
    if (!c || !this.picos().length || this.cargandoOnda()) return;
    if (evento.key === ' ' || evento.key === 'Enter') {
      evento.preventDefault();
      if (!evento.repeat) this.escuchar(c, true);
      return;
    }
    const paso = evento.shiftKey ? 5 : 1;
    const valores: Record<string, number> = {
      ArrowLeft: this.inicio() - paso, ArrowDown: this.inicio() - paso,
      ArrowRight: this.inicio() + paso, ArrowUp: this.inicio() + paso,
      PageDown: this.inicio() - 10, PageUp: this.inicio() + 10,
      Home: 0, End: this.maximo(c)
    };
    if (!(evento.key in valores)) return;
    evento.preventDefault();
    if (this.inicioTeclado === undefined) {
      this.inicioTeclado = this.inicio();
      this.reproductor.detener(this.propietario);
    }
    this.actualizarInicio(valores[evento.key]);
  }
  terminarTeclado(evento?: KeyboardEvent): void {
    if (evento && !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','PageUp','PageDown','Home','End'].includes(evento.key)) return;
    const original = this.inicioTeclado;
    this.inicioTeclado = undefined;
    if (evento && original !== undefined && original !== this.inicio()) this.reproducirFragmento();
  }
  ajustarAlternativo(valor: string): void {
    if (this.cerrando()) return;
    if (!this.ajusteAlternativo) this.reproductor.detener(this.propietario);
    this.ajusteAlternativo = true;
    this.ajustando.set(true);
    this.actualizarInicio(Number(valor));
  }
  terminarAlternativo(): void {
    if (!this.ajusteAlternativo) return;
    this.ajusteAlternativo = false;
    this.ajustando.set(false);
    this.reproducirFragmento();
  }
  iniciarArrastre(evento: PointerEvent): void {
    const c = this.candidata();
    if (this.cerrando() || !c || !this.picos().length || !evento.isPrimary || evento.button !== 0) return;
    const elemento = evento.currentTarget as HTMLElement;
    const limites = elemento.getBoundingClientRect();
    if (limites.width <= 0) return;
    evento.preventDefault();
    elemento.focus();
    const original = this.inicio();
    this.inicioTeclado = undefined;
    this.reproductor.detener(this.propietario);
    const segundo = (evento.clientX - limites.left) / limites.width * (c.duracionMs / 1000);
    if (segundo < this.inicio() || segundo > this.inicio() + 30) this.actualizarInicio(segundo - 15);
    this.arrastre = { id: evento.pointerId, elemento, x: evento.clientX, inicio: this.inicio(), ancho: limites.width, original };
    this.ajustando.set(true);
    elemento.setPointerCapture(evento.pointerId);
  }
  arrastrar(evento: PointerEvent): void {
    const a = this.arrastre;
    const c = this.candidata();
    if (!a || !c || evento.pointerId !== a.id) return;
    this.actualizarInicio(a.inicio + (evento.clientX - a.x) / a.ancho * (c.duracionMs / 1000));
  }
  terminarArrastre(reproducir = false): void {
    const a = this.arrastre;
    this.arrastre = undefined;
    this.ajustando.set(false);
    if (a?.elemento.hasPointerCapture(a.id)) a.elemento.releasePointerCapture(a.id);
    if (reproducir && a) this.reproducirFragmento();
  }
  cargarOnda(): Promise<void> {
    const c = this.candidata();
    if (!c || !this.abierto() || this.cerrando() || !this.editorVisible()) return Promise.resolve();
    const url = this.api.urlRecurso(c.audioUrl);
    const clave = `${c.id}:${url}:${c.duracionMs}`;
    if (this.claveOnda === clave && this.picos().length) return Promise.resolve();
    if (this.cargaActual?.clave === clave) return this.cargaActual.resultado;
    this.cancelarOnda();
    const revision = this.revisionOnda;
    const descarga = new AbortController();
    this.descargaOnda = descarga;
    this.picos.set([]);
    this.errorOnda.set('');
    this.cargandoOnda.set(true);
    const resultado = this.ondas.obtener(clave, url, descarga.signal).then(onda => {
      if (revision !== this.revisionOnda || descarga.signal.aborted) return;
      this.picos.set(onda.picos);
      this.claveOnda = clave;
    }).catch(() => {
      if (revision === this.revisionOnda && !descarga.signal.aborted) {
        this.errorOnda.set('No se pudo analizar el audio. Ajusta el inicio con el control inferior o reintenta.');
      }
    }).finally(() => {
      if (revision === this.revisionOnda) {
        this.cargandoOnda.set(false);
        this.descargaOnda = undefined;
        this.cargaActual = undefined;
      }
    });
    this.cargaActual = { clave, resultado };
    return resultado;
  }
  private cancelarOnda(): void {
    ++this.revisionOnda;
    this.cargaActual = undefined;
    this.inicioTeclado = undefined;
    this.ajusteAlternativo = false;
    this.descargaOnda?.abort();
    this.descargaOnda = undefined;
    this.cargandoOnda.set(false);
    this.terminarArrastre();
  }
  maximo(cancion: CancionMusic): number { return Math.max(0, Math.floor(cancion.duracionMs / 1000) - 30); }
  tiempo(segundos: number): string {
    const valor = Math.max(0, Math.floor(segundos));
    return `${Math.floor(valor / 60)}:${String(valor % 60).padStart(2, '0')}`;
  }
  confirmar(): void {
    const c = this.candidata();
    if (this.cerrando() || !c || c.duracionMs < (this.inicio() + 30) * 1000) return;
    this.confirmado.set(true);
    this.seleccionada.emit({ cancionId: c.id, titulo: c.titulo, artista: c.artista, duracionMs: c.duracionMs,
      inicioSegundo: this.inicio(), audioUrl: c.audioUrl });
    this.cerrar();
  }
  retirar(): void { this.seleccionada.emit(null); this.cerrar(); }
  cerrar(): void {
    if (!this.abierto()) { this.reproductor.detener(this.propietario); return; }
    if (this.cerrando()) return;
    this.cerrando.set(true);
    // Detener recursos inmediatamente; solo la desaparicion visual espera 150 ms.
    this.cancelarOnda();
    ++this.apertura;
    this.reproductor.detener(this.propietario);
    if (this.movimientoReducido()) this.finalizarCierre();
    else this.cierre = setTimeout(() => this.finalizarCierre(), 150);
  }
  private finalizarCierre(): void {
    this.picos.set([]);
    this.claveOnda = '';
    this.errorOnda.set('');
    this.candidata.set(null);
    this.abierto.set(false);
    this.cerrando.set(false);
    this.mostrandoFragmento.set(false);
    this.dialogo().nativeElement.close();
  }
}
