import { AvatarUsuario } from '../avatar-usuario/avatar-usuario';
import { ExperienciasTourService } from './experiencias-tour.service';
import { fechaRelativaExperiencia } from './fecha-relativa-experiencia';
import { Component, computed, inject, input, output, viewChild } from '@angular/core';
import { CarruselExperiencia } from './carrusel-experiencia';
import { MeGustaExperiencia } from './me-gusta-experiencia';
import { ComentariosExperiencia } from './comentarios-experiencia';
import { PublicacionExperiencia as Publicacion, MeGustaRespuesta, EstadoPreventivoRespuesta } from '../../services/experiencias/experiencias.models';
import { EstadoPublicacionExperiencia } from './estado-publicacion-experiencia';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ReportarExperiencia } from './reportar-experiencia';

@Component({
  selector: 'app-publicacion-experiencia', standalone: true,
  imports: [AvatarUsuario, CarruselExperiencia, MeGustaExperiencia, ComentariosExperiencia, ReportarExperiencia, EstadoPublicacionExperiencia],
  templateUrl: './publicacion-experiencia.html', styleUrl: './publicacion-experiencia.css'
})
export class PublicacionExperiencia {
  readonly reaccion = viewChild(MeGustaExperiencia);
  readonly publicacion = input.required<Publicacion>();
  readonly contextoPrivado = input(false);
  readonly ocupado = input(false);
  readonly consultaAutomatica = input(true);
  readonly estadoCambiado = output<EstadoPreventivoRespuesta>();
  readonly mostrarComentarios = input(false);
  readonly abrirComentarios = output<number>();
  readonly editar = output<Publicacion>();
  readonly eliminar = output<Publicacion>();
  readonly actualizada = output<Publicacion>();
  readonly consultaTour = inject(ExperienciasTourService);
  readonly permisos = inject(ExperienciasPermisosService);
  readonly puedeGestionar = computed(() => this.permisos.puedeEditarPublicacion(this.publicacion().autorId));
  readonly fechaPublicacion = fechaRelativaExperiencia(() => this.publicacion().creadaEn);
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
