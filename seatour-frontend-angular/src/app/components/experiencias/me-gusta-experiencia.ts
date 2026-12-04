import { Component, DestroyRef, effect, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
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
  readonly celebrar = signal(false);
  private readonly api = inject(ExperienciasInteraccionesService);
  private readonly destroyRef = inject(DestroyRef);
  private peticion?: Subscription;
  private readonly boton = viewChild<ElementRef<HTMLButtonElement>>('botonMeGusta');
  private pulso?: Animation;
  constructor() {
    this.destroyRef.onDestroy(() => this.pulso?.cancel());
    effect(() => {
      this.publicacionId(); this.permisos.usuario();
      this.pulso?.cancel();
      this.celebrar.set(false);
    });
    effect(onCleanup => {
      this.publicacionId(); this.permisos.usuario();
      this.estado.set(this.meGustaUsuario()); this.error.set(''); this.ocupado.set(false);
      onCleanup(() => this.peticion?.unsubscribe());
    });
  }
  destinoCorazon(): HTMLButtonElement | null { return this.boton()?.nativeElement ?? null; }
  pulsarLlegada(): void {
    this.pulso?.cancel();
    const boton = this.destinoCorazon();
    if (!boton?.isConnected || typeof boton.animate !== 'function' || this.error()
      || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.pulso = boton.animate([{ scale: 1 }, { scale: 1.12, offset: .45 }, { scale: 1 }], {
      duration: 120, easing: 'ease-out'
    });
    this.pulso.onfinish = () => this.pulso?.cancel();
  }
  dar(): void { if (this.estado() !== true) this.cambiar(true, false); }
  quitar(): void { this.cambiar(false); }
  alternar(): void { this.cambiar(this.estado() !== true); }
  private cambiar(dar: boolean, celebrarRespuesta = true): void {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return; }
    if (this.ocupado()) return;
    this.pulso?.cancel();
    const id = this.publicacionId();
    this.ocupado.set(true); this.error.set(''); this.celebrar.set(false);
    this.peticion = (dar ? this.api.darMeGusta(id) : this.api.quitarMeGusta(id)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.ocupado.set(false);
        if (this.publicacionId() !== id) return;
        this.estado.set(respuesta.meGusta); this.celebrar.set(dar && respuesta.meGusta && celebrarRespuesta); this.cambiado.emit(respuesta);
      },
      error: error => { this.ocupado.set(false); if (this.publicacionId() === id) this.error.set(errorExperiencias(error)); }
    });
  }
}
