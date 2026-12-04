import { Component, ElementRef, afterRenderEffect, effect, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ComentariosLive } from '../../services/comentarios-live';

@Component({
  selector: 'app-live-chat',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './live-chat.html',
  styleUrl: './live-chat.css'
})
export class LiveChat {
  readonly servicio = input.required<ComentariosLive>();
  readonly animarMensajes = input(false);
  readonly seguirFinal = signal(true);
  private readonly lista = viewChild<ElementRef<HTMLUListElement>>('lista');
  borrador = '';

  constructor() {
    effect(() => {
      this.servicio().sesionActual();
      this.borrador = '';
      this.seguirFinal.set(true);
    });
    afterRenderEffect(() => {
      this.servicio().mensajes();
      const lista = this.lista()?.nativeElement;
      if (lista && this.seguirFinal()) lista.scrollTop = lista.scrollHeight;
    });
  }

  revisarScroll(): void {
    const lista = this.lista()?.nativeElement;
    if (lista) this.seguirFinal.set(lista.scrollHeight - lista.scrollTop - lista.clientHeight < 64);
  }

  get longitud(): number { return Array.from(this.borrador.trim()).length; }

  async enviar(): Promise<void> {
    const servicio = this.servicio();
    if (!servicio.puedeEnviar() || !this.longitud || this.longitud > servicio.longitudMaxima) return;
    const texto = this.borrador;
    const sesion = servicio.sesionActual();
    if (await servicio.enviar(texto)) {
      if (servicio === this.servicio() && sesion === servicio.sesionActual() && this.borrador === texto) {
        this.borrador = '';
        this.seguirFinal.set(true);
      }
    }
  }
}
