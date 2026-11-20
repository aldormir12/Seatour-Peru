import { Component, DestroyRef, effect, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { MeGustaRespuesta } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';

@Component({
  selector: 'app-me-gusta-experiencia', standalone: true,
  templateUrl: './me-gusta-experiencia.html', styleUrl: './me-gusta-experiencia.css'
})
export class MeGustaExperiencia {
  readonly publicacionId = input.required<number>();
  readonly total = input(0);
  readonly meGustaUsuario = input(false);
  readonly cambiado = output<MeGustaRespuesta>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly estado = signal<boolean | null>(null);
  readonly ocupado = signal(false);
  readonly error = signal('');
  private readonly api = inject(ExperienciasInteraccionesService);
  private readonly destroyRef = inject(DestroyRef);
  private peticion?: Subscription;
  constructor() {
    effect(onCleanup => {
      this.publicacionId(); this.permisos.usuario();
      this.estado.set(this.meGustaUsuario()); this.error.set(''); this.ocupado.set(false);
      onCleanup(() => this.peticion?.unsubscribe());
    });
  }
  dar(): void { if (this.estado() !== true) this.cambiar(true); }
  quitar(): void { this.cambiar(false); }
  alternar(): void { this.cambiar(this.estado() !== true); }
  private cambiar(dar: boolean): void {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return; }
    if (this.ocupado()) return;
    const id = this.publicacionId();
    this.ocupado.set(true); this.error.set('');
    this.peticion = (dar ? this.api.darMeGusta(id) : this.api.quitarMeGusta(id)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.ocupado.set(false);
        if (this.publicacionId() !== id) return;
        this.estado.set(respuesta.meGusta); this.cambiado.emit(respuesta);
      },
      error: error => { this.ocupado.set(false); if (this.publicacionId() === id) this.error.set(errorExperiencias(error)); }
    });
  }
}
