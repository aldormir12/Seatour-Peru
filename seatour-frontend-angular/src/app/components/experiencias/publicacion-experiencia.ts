import { EncabezadoMusical } from './encabezado-musical';
import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { ExperienciasTourService } from './experiencias-tour.service';
import { fechaRelativaExperiencia } from './fecha-relativa-experiencia';
import { afterEveryRender, Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { CarruselExperiencia } from './carrusel-experiencia';
import { MusicaPublicacionComponent } from './musica-publicacion';
import { MeGustaExperiencia } from './me-gusta-experiencia';
import { ComentariosExperiencia } from './comentarios-experiencia';
import { PublicacionExperiencia as Publicacion, MeGustaRespuesta } from '../../services/experiencias/experiencias.models';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ReportarExperiencia } from './reportar-experiencia';

@Component({
  selector: 'app-publicacion-experiencia', standalone: true,
  imports: [EncabezadoMusical, AvatarUsuario, CarruselExperiencia, MusicaPublicacionComponent, MeGustaExperiencia, ComentariosExperiencia, ReportarExperiencia],
  templateUrl: './publicacion-experiencia.html',
  styleUrls: ['./publicacion-experiencia.css', './publicacion-experiencia.responsive.scss']
})
export class PublicacionExperiencia {
  readonly reaccion = viewChild(MeGustaExperiencia);
  readonly publicacion = input.required<Publicacion>();
  readonly contextoPrivado = input(false);
  readonly ocupado = input(false);
  readonly mostrarComentarios = input(false);
  readonly abrirComentarios = output<number>();
  readonly editar = output<Publicacion>();
  readonly eliminar = output<Publicacion>();
  readonly actualizada = output<Publicacion>();
  readonly consultaTour = inject(ExperienciasTourService);
  readonly permisos = inject(ExperienciasPermisosService);
  readonly puedeGestionar = computed(() => this.permisos.puedeEditarPublicacion(this.publicacion().autorId));
  readonly fechaPublicacion = fechaRelativaExperiencia(() => this.publicacion().creadaEn);
  private readonly descripcion = viewChild<ElementRef<HTMLParagraphElement>>('descripcion');
  private readonly expandidaId = signal<number | null>(null);
  readonly descripcionExpandida = computed(() => this.expandidaId() === this.publicacion().id);
  readonly descripcionLarga = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    let observada: HTMLParagraphElement | undefined;
    let observador: ResizeObserver | undefined;
    const medir = () => {
      if (!observada || destroyRef.destroyed) return;
      const altoLinea = Number.parseFloat(getComputedStyle(observada).lineHeight);
      this.descripcionLarga.set(observada.scrollHeight > Math.ceil(altoLinea * 4) + 1);
    };
    afterEveryRender({ read: () => {
      const elemento = this.descripcion()?.nativeElement;
      if (elemento !== observada) {
        observador?.disconnect();
        observada = elemento;
        if (observada && typeof ResizeObserver !== 'undefined') {
          observador = new ResizeObserver(medir);
          observador.observe(observada);
        }
      }
      if (observada) medir();
      else this.descripcionLarga.set(false);
    } });
    destroyRef.onDestroy(() => observador?.disconnect());
  }

  alternarDescripcion(): void {
    this.expandidaId.set(this.descripcionExpandida() ? null : this.publicacion().id);
  }
  verComentarios(evento: MouseEvent): void {
    if (evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
    evento.preventDefault();
    this.abrirComentarios.emit(this.publicacion().id);
  }
  solicitarEdicion(): void { if (this.puedeGestionar()) this.editar.emit(this.publicacion()); }
  solicitarEliminacion(): void { if (this.puedeGestionar()) this.eliminar.emit(this.publicacion()); }
  actualizarMeGusta(respuesta: MeGustaRespuesta): void {
    this.actualizada.emit({ ...this.publicacion(), meGusta: respuesta.total, meGustaUsuario: respuesta.meGusta });
  }
  actualizarComentarios(delta: number): void {
    this.actualizada.emit({ ...this.publicacion(), comentarios: Math.max(0, this.publicacion().comentarios + delta) });
  }
}
