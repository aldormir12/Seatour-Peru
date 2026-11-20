import { Component, computed, input, output, signal } from '@angular/core';
import { FotografiaExperiencia } from '../../services/experiencias/experiencias.models';

@Component({
  selector: 'app-carrusel-experiencia', standalone: true,
  templateUrl: './carrusel-experiencia.html',
  styleUrls: ['./carrusel-experiencia.css', './carrusel-experiencia.responsive.scss']
})
export class CarruselExperiencia {
  readonly fotografias = input<FotografiaExperiencia[]>([]);
  readonly meGustaSolicitado = output<void>();
  readonly corazones = signal<{ id: number; fotoId: number; x: number; y: number }[]>([]);
  private secuencia = 0;
  private inicioToque?: { id: number; x: number; y: number; tiempo: number };
  private ultimoToque?: { fotoId: number; x: number; y: number; tiempo: number };
  private ultimoPunteroTactil = -Infinity;
  readonly indice = signal(0);
  readonly total = computed(() => this.fotografias().length);
  readonly indiceActual = computed(() => Math.min(this.indice(), Math.max(0, this.total() - 1)));
  readonly actual = computed(() => this.fotografias()[this.indiceActual()] ?? null);
  readonly hayAnterior = computed(() => this.indiceActual() > 0);
  readonly haySiguiente = computed(() => this.indiceActual() + 1 < this.total());
  anterior(): void { this.irA(this.indiceActual() - 1); }
  siguiente(): void { this.irA(this.indiceActual() + 1); }
  irA(indice: number): void {
    if (Number.isInteger(indice) && indice >= 0 && indice < this.total()) {
      this.cancelarToque(); this.corazones.set([]); this.indice.set(indice);
    }
  }
  iniciarToque(evento: PointerEvent): void {
    if (evento.pointerType === 'mouse') return;
    this.ultimoPunteroTactil = evento.timeStamp;
    if (!evento.isPrimary) { this.cancelarToque(); return; }
    this.inicioToque = { id: evento.pointerId, x: evento.clientX, y: evento.clientY, tiempo: evento.timeStamp };
  }
  moverToque(evento: PointerEvent): void {
    const inicio = this.inicioToque;
    if (inicio?.id === evento.pointerId && Math.hypot(evento.clientX - inicio.x, evento.clientY - inicio.y) > 12) {
      this.cancelarToque();
    }
  }
  terminarToque(evento: PointerEvent): void {
    if (evento.pointerType === 'mouse') return;
    this.ultimoPunteroTactil = evento.timeStamp;
    const inicio = this.inicioToque;
    this.inicioToque = undefined;
    const foto = this.actual();
    if (!inicio || !foto || inicio.id !== evento.pointerId || evento.timeStamp - inicio.tiempo > 350
        || Math.hypot(evento.clientX - inicio.x, evento.clientY - inicio.y) > 12) {
      this.ultimoToque = undefined; return;
    }
    const anterior = this.ultimoToque;
    if (anterior?.fotoId === foto.id && evento.timeStamp - anterior.tiempo <= 300
        && Math.hypot(evento.clientX - anterior.x, evento.clientY - anterior.y) <= 32) {
      this.ultimoToque = undefined;
      this.animarMeGusta(evento);
    } else {
      this.ultimoToque = { fotoId: foto.id, x: evento.clientX, y: evento.clientY, tiempo: evento.timeStamp };
    }
  }
  cancelarToque(): void { this.inicioToque = undefined; this.ultimoToque = undefined; }
  salirToque(evento: PointerEvent): void {
    // En pantallas táctiles pointerleave también llega al levantar el dedo.
    // Conservar ese primer toque para poder reconocer el segundo.
    if (this.inicioToque?.id === evento.pointerId) this.cancelarToque();
  }
  dobleClic(evento: MouseEvent): void {
    // Los navegadores táctiles pueden emitir dblclick después de los pointerup.
    if (evento.button !== 0 || evento.timeStamp - this.ultimoPunteroTactil < 700) return;
    evento.preventDefault();
    this.animarMeGusta(evento);
  }
  terminarAnimacion(id: number): void {
    this.corazones.update(corazones => corazones.filter(corazon => corazon.id !== id));
  }
  private animarMeGusta(evento: MouseEvent | PointerEvent): void {
    const foto = this.actual();
    const diapositiva = (evento.currentTarget as HTMLElement).parentElement;
    if (!foto || !diapositiva) return;
    const limites = diapositiva.getBoundingClientRect();
    this.corazones.set([{ id: ++this.secuencia, fotoId: foto.id,
      x: evento.clientX - limites.left, y: evento.clientY - limites.top }]);
    this.meGustaSolicitado.emit();
  }
}
