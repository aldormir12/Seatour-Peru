import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { CarruselExperiencia } from './carrusel-experiencia';
import { MeGustaExperiencia } from './me-gusta-experiencia';
import { ComentariosExperiencia } from './comentarios-experiencia';
import { PublicacionExperiencia as Publicacion, MeGustaRespuesta } from '../../services/experiencias/experiencias.models';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';

@Component({
  selector: 'app-publicacion-experiencia', standalone: true,
  imports: [RouterLink, DatePipe, CarruselExperiencia, MeGustaExperiencia, ComentariosExperiencia],
  templateUrl: './publicacion-experiencia.html', styleUrl: './publicacion-experiencia.css'
})
export class PublicacionExperiencia {
  readonly publicacion = input.required<Publicacion>();
  readonly mostrarComentarios = input(false);
  readonly editar = output<Publicacion>();
  readonly eliminar = output<Publicacion>();
  readonly actualizada = output<Publicacion>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly puedeGestionar = computed(() => this.permisos.puedeEditarPublicacion(this.publicacion().autorId));
  solicitarEdicion(): void { if (this.puedeGestionar()) this.editar.emit(this.publicacion()); }
  solicitarEliminacion(): void { if (this.puedeGestionar()) this.eliminar.emit(this.publicacion()); }
  actualizarMeGusta(respuesta: MeGustaRespuesta): void {
    this.actualizada.emit({ ...this.publicacion(), meGusta: respuesta.total });
  }
  actualizarComentarios(delta: number): void {
    this.actualizada.emit({ ...this.publicacion(), comentarios: Math.max(0, this.publicacion().comentarios + delta) });
  }
}
