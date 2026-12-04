import { Component, input, output } from '@angular/core';
import { MusicaPublicacion } from '../../services/music/music.models';

@Component({
  selector: 'app-encabezado-musical',
  standalone: true,
  templateUrl: './encabezado-musical.html',
  styleUrl: './encabezado-musical.css',
})
export class EncabezadoMusical {
  readonly musica = input.required<MusicaPublicacion>();
  readonly tour = input.required<string>();
  readonly ubicacion = input<string | null>();
  readonly fecha = input.required<string>();
  readonly fechaCompleta = input.required<string>();
  readonly creadaEn = input.required<string>();
  readonly abrirTour = output<void>();
}
