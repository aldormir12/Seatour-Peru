import { afterEveryRender, afterNextRender, Component, computed, DestroyRef, ElementRef, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { MusicaPublicacion } from '../../services/music/music.models';
import { ReproductorMusicService } from '../../services/music/reproductor-music.service';
import { MusicService } from '../../services/music/music.service';

@Component({
  selector: 'app-musica-publicacion', standalone: true,
  templateUrl: './musica-publicacion.html', styleUrl: './musica-publicacion.css'
})
export class MusicaPublicacionComponent {
  readonly musica = input<MusicaPublicacion | null | undefined>(null);
  readonly sobreFoto = input(true);
  readonly soloControl = input(false);
  readonly posicionFoto = input<{ derecha: number; inferior: number } | null>({ derecha: 10, inferior: 10 });
  readonly reproductor = inject(ReproductorMusicService);
  readonly propietario = {};
  readonly desplazamiento = signal(0);
  private readonly api = inject(MusicService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly nombre = viewChild<ElementRef<HTMLElement>>('nombre');
  private readonly texto = viewChild<ElementRef<HTMLElement>>('texto');
  private readonly clave = computed(() => {
    const m = this.musica();
    return m ? `${m.cancionId}:${m.inicioSegundo}:${m.audioUrl}` : null;
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => { this.clave(); untracked(() => this.reproductor.detener(this.propietario)); });
    afterEveryRender({ read: () => this.medirNombre() });
    afterNextRender(() => {
      const nombre = this.nombre()?.nativeElement;
      const texto = this.texto()?.nativeElement;
      if (nombre && texto && typeof ResizeObserver !== 'undefined') {
        const medidas = new ResizeObserver(() => this.medirNombre());
        medidas.observe(nombre);
        medidas.observe(texto);
        destroyRef.onDestroy(() => medidas.disconnect());
      }
      if (typeof IntersectionObserver === 'undefined') return;
      // Observar la fotografia completa, no solo su pie, que puede quedar fuera de pantalla.
      const observador = new IntersectionObserver(entradas => {
        if (!entradas[0]?.isIntersecting) this.reproductor.detener(this.propietario);
      }, { threshold: 0 });
      observador.observe(this.host.nativeElement.parentElement ?? this.host.nativeElement);
      destroyRef.onDestroy(() => observador.disconnect());
    });
    destroyRef.onDestroy(() => this.reproductor.detener(this.propietario));
  }
  medirNombre(): void {
    const ancho = this.nombre()?.nativeElement.clientWidth ?? 0;
    const texto = this.texto()?.nativeElement.scrollWidth ?? 0;
    this.desplazamiento.set(Math.max(0, texto - ancho));
  }
  alternar(evento: Event): void {
    evento.stopPropagation();
    const m = this.musica();
    if (m) this.reproductor.alternar(this.propietario, this.api.urlRecurso(m.audioUrl), m.inicioSegundo, m.inicioSegundo + 30);
  }
}
