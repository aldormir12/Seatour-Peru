import { afterEveryRender, afterNextRender, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild, viewChildren } from '@angular/core';
import { CorazonVueloService } from '../../services/experiencias/corazon-vuelo.service';
import { FotografiaExperiencia } from '../../services/experiencias/experiencias.models';
import { MusicaPublicacionComponent } from './musica-publicacion';
import { MusicaPublicacion } from '../../services/music/music.models';

@Component({
  selector: 'app-carrusel-experiencia', standalone: true, imports: [MusicaPublicacionComponent],
  templateUrl: './carrusel-experiencia.html',
  styleUrls: ['./carrusel-experiencia.css', './carrusel-experiencia.responsive.scss']
})
export class CarruselExperiencia {
  readonly fotografias = input<FotografiaExperiencia[]>([]);
  readonly musica = input<MusicaPublicacion | null | undefined>(null);
  private readonly ventana = viewChild<ElementRef<HTMLElement>>('ventana');
  private readonly imagenes = viewChildren<ElementRef<HTMLImageElement>>('fotoVisible');
  readonly posicionMusica = signal<{ derecha: number; inferior: number } | null>(null);
  readonly meGustaSolicitado = output<void>();
  readonly destinoMeGusta = input<HTMLElement | null>(null);
  readonly corazonLlegado = output<void>();
  private readonly vuelo = inject(CorazonVueloService);
  private readonly propietarioVuelo = {};
  private inicioToque?: { id: number; x: number; y: number; tiempo: number };
  private ultimoToque?: { fotoId: number; tipo: string; x: number; y: number; tiempo: number };
  readonly indice = signal(0);
  readonly total = computed(() => this.fotografias().length);
  readonly indiceActual = computed(() => Math.min(this.indice(), Math.max(0, this.total() - 1)));
  readonly actual = computed(() => this.fotografias()[this.indiceActual()] ?? null);
  readonly hayAnterior = computed(() => this.indiceActual() > 0);
  readonly haySiguiente = computed(() => this.indiceActual() + 1 < this.total());
  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => { this.actual()?.id; this.destinoMeGusta(); this.vuelo.cancelar(this.propietarioVuelo); });
    destroyRef.onDestroy(() => this.vuelo.cancelar(this.propietarioVuelo));
    afterEveryRender({ read: () => this.medirFoto() });
    afterNextRender(() => {
      const ventana = this.ventana()?.nativeElement;
      if (!ventana || typeof ResizeObserver === 'undefined') return;
      const observador = new ResizeObserver(() => this.medirFoto());
      observador.observe(ventana);
      destroyRef.onDestroy(() => observador.disconnect());
    });
  }
  medirFoto(): void {
    const ventana = this.ventana()?.nativeElement;
    const imagen = this.imagenes()[this.indiceActual()]?.nativeElement;
    if (!this.musica() || !ventana || !imagen?.naturalWidth || !imagen.naturalHeight
      || !imagen.clientWidth || !imagen.clientHeight) {
      if (this.posicionMusica()) this.posicionMusica.set(null);
      return;
    }
    // La imagen esta centrada; descontar tanto las bandas del grid como object-contain.
    const escala = Math.min(imagen.clientWidth / imagen.naturalWidth, imagen.clientHeight / imagen.naturalHeight);
    const posicion = {
      derecha: Math.max(0, (ventana.clientWidth - imagen.naturalWidth * escala) / 2) + 10,
      inferior: Math.max(0, (ventana.clientHeight - imagen.naturalHeight * escala) / 2) + 10
    };
    const anterior = this.posicionMusica();
    if (!anterior || anterior.derecha !== posicion.derecha || anterior.inferior !== posicion.inferior) {
      this.posicionMusica.set(posicion);
    }
  }
  anterior(): void { this.irA(this.indiceActual() - 1); }
  siguiente(): void { this.irA(this.indiceActual() + 1); }
  irA(indice: number): void {
    if (Number.isInteger(indice) && indice >= 0 && indice < this.total()) {
      this.cancelarToque(); this.vuelo.cancelar(this.propietarioVuelo); this.indice.set(indice);
    }
  }
  iniciarToque(evento: PointerEvent): void {
    if (!evento.isPrimary || evento.button !== 0) { this.cancelarToque(); return; }
    this.inicioToque = { id: evento.pointerId, x: evento.clientX, y: evento.clientY, tiempo: evento.timeStamp };
  }
  moverToque(evento: PointerEvent): void {
    const inicio = this.inicioToque;
    if (inicio?.id === evento.pointerId && Math.hypot(evento.clientX - inicio.x, evento.clientY - inicio.y) > 12) {
      this.cancelarToque();
    }
  }
  terminarToque(evento: PointerEvent): void {
    const inicio = this.inicioToque;
    this.inicioToque = undefined;
    const foto = this.actual();
    if (!inicio || !foto || inicio.id !== evento.pointerId || evento.timeStamp - inicio.tiempo > 350
        || Math.hypot(evento.clientX - inicio.x, evento.clientY - inicio.y) > 12) {
      this.ultimoToque = undefined; return;
    }
    const anterior = this.ultimoToque;
    if (anterior?.fotoId === foto.id && anterior.tipo === evento.pointerType
        && evento.timeStamp - anterior.tiempo <= 350
        && Math.hypot(evento.clientX - anterior.x, evento.clientY - anterior.y) <= 40) {
      this.ultimoToque = undefined;
      this.animarMeGusta(evento);
    } else {
      this.ultimoToque = { fotoId: foto.id, tipo: evento.pointerType, x: evento.clientX, y: evento.clientY, tiempo: evento.timeStamp };
    }
  }
  cancelarToque(): void { this.inicioToque = undefined; this.ultimoToque = undefined; }
  salirToque(evento: PointerEvent): void {
    // En pantallas táctiles pointerleave también llega al levantar el dedo.
    // Conservar ese primer toque para poder reconocer el segundo.
    if (this.inicioToque?.id === evento.pointerId) this.cancelarToque();
  }
  private animarMeGusta(evento: MouseEvent | PointerEvent): void {
    const foto = this.actual();
    const fuente = evento.currentTarget as HTMLElement;
    if (!foto || !fuente) return;
    const limites = fuente.getBoundingClientRect();
    const punto = { x: evento.clientX - limites.left, y: evento.clientY - limites.top };
    // Functional action is immediate and independent of animation availability/completion.
    this.meGustaSolicitado.emit();
    this.vuelo.volar(this.propietarioVuelo, fuente, punto, this.destinoMeGusta(), () => this.corazonLlegado.emit());
  }
}
