import { inicioPorRol, reservasPorRol } from '../../navigation';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { afterNextRender, Component, DestroyRef, ElementRef, HostListener, inject, input, OnDestroy, signal, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { timeout } from 'rxjs';
import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { ExperienciasService } from '../../services/experiencias/experiencias.service';

@Component({
  selector: 'app-inicio',
  imports: [RouterLink, AvatarUsuario],
  templateUrl: './inicio.html',
  styleUrl: './home.css'
})
export class Inicio implements OnDestroy {
  readonly inicioPorRol = inicioPorRol;
  readonly reservasPorRol = reservasPorRol;
  readonly auth = inject(AuthService);
  readonly reproducirVideo = input(false);
  readonly videoDisponible = signal(true);
  @ViewChild('videoBienvenida') private videoBienvenida?: ElementRef<HTMLVideoElement>;
  readonly autoresExperiencias = signal<{ id: number; nombre: string }[]>([]);
  private readonly experiencias = inject(ExperienciasService);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    afterNextRender(() => this.cargarAutoresExperiencias());
  }

  private cargarAutoresExperiencias(pagina = 0): void {
    this.experiencias.feed(pagina, 20).pipe(
      timeout(15000), takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: resultado => {
        const autores = new Map(this.autoresExperiencias().map(autor => [autor.id, autor]));
        for (const publicacion of resultado.publicaciones) {
          const id = publicacion.autorId;
          if (id !== null && Number.isSafeInteger(id) && id > 0 && !autores.has(id)) {
            autores.set(id, { id, nombre: publicacion.autorNombre });
          }
          if (autores.size === 3) break;
        }
        this.autoresExperiencias.set([...autores.values()]);
        if (autores.size < 3 && resultado.haySiguiente) {
          this.cargarAutoresExperiencias(pagina + 1);
        }
      },
      error: () => { /* Conservar solo los autores reales recuperados. */ }
    });
  }

  cerrarMenuMovil(event: Event): void {
    (event.currentTarget as HTMLElement).closest<HTMLElement>('[popover]')?.hidePopover();
  }

  ensureVideoPlays(event: Event): void {
    if (!this.videoDisponible()) return;
    const video = event.target as HTMLVideoElement;

    video.muted = true;
    video.loop = true;

    video.play().catch(() => {});
  }

  restartVideo(event: Event): void {
    if (!this.videoDisponible()) return;
    const video = event.target as HTMLVideoElement;

    video.currentTime = 0;
    video.play().catch(() => {});
  }

  @HostListener('window:pagehide')
  detenerVideo(): void {
    this.videoDisponible.set(false);
    const video = this.videoBienvenida?.nativeElement;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.querySelectorAll('source').forEach(source => source.removeAttribute('src'));
    // Reinicia la selección sin fuentes: aborta la descarga y libera el medio.
    video.load();
  }

  ngOnDestroy(): void {
    this.detenerVideo();
  }
}
