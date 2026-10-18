import { Component, computed, input, signal } from '@angular/core';
import { FotografiaExperiencia } from '../../services/experiencias/experiencias.models';

@Component({
  selector: 'app-carrusel-experiencia', standalone: true,
  templateUrl: './carrusel-experiencia.html', styleUrl: './carrusel-experiencia.css'
})
export class CarruselExperiencia {
  readonly fotografias = input<FotografiaExperiencia[]>([]);
  readonly indice = signal(0);
  readonly total = computed(() => this.fotografias().length);
  readonly indiceActual = computed(() => Math.min(this.indice(), Math.max(0, this.total() - 1)));
  readonly actual = computed(() => this.fotografias()[this.indiceActual()] ?? null);
  readonly hayAnterior = computed(() => this.indiceActual() > 0);
  readonly haySiguiente = computed(() => this.indiceActual() + 1 < this.total());
  anterior(): void { this.irA(this.indiceActual() - 1); }
  siguiente(): void { this.irA(this.indiceActual() + 1); }
  irA(indice: number): void {
    if (Number.isInteger(indice) && indice >= 0 && indice < this.total()) this.indice.set(indice);
  }
}
