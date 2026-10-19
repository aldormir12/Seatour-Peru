import { Component, computed, effect, input, output, signal } from '@angular/core';
import { CurrencyPipe } from '@angular/common';
import { FormControl } from '@angular/forms';
import { merge } from 'rxjs';

let siguienteId = 0;

@Component({
  selector: 'app-pago-yape',
  standalone: true,
  imports: [CurrencyPipe],
  templateUrl: './pago-yape.html',
  styleUrl: './pago-yape.css'
})
export class PagoYape {
  readonly celular = input.required<FormControl<string>>();
  readonly codigo = input.required<FormControl<string>>();
  readonly importe = input<number | null | undefined>();
  readonly procesando = input(false);
  readonly confirmado = input(false);
  readonly rechazado = input(false);
  readonly confirmacionMostrada = output<void>();
  readonly rechazoMostrado = output<void>();

  terminarConfirmacion(evento: AnimationEvent): void {
    if (this.confirmado() && evento.target === evento.currentTarget) this.confirmacionMostrada.emit();
  }
  terminarRechazo(evento: AnimationEvent): void {
    if (this.rechazado() && evento.target === evento.currentTarget) this.rechazoMostrado.emit();
  }
  readonly identificador = `pago-yape-${++siguienteId}`;
  readonly casillas = [0, 1, 2, 3, 4, 5];
  readonly codigoEnfocado = signal(false);
  readonly posicion = signal(0);
  private readonly revision = signal(0);
  readonly celularVisible = computed(() => {
    this.revision();
    return this.celular().value.replace(/\D/g, '').slice(0, 9).match(/.{1,3}/g)?.join(' ') ?? '';
  });
  readonly digitos = computed(() => { this.revision(); return this.codigo().value; });
  readonly codigoCompleto = computed(() => {
    this.revision();
    return this.codigo().value.length === 6 && this.codigo().valid;
  });

  constructor() {
    effect(onCleanup => {
      const suscripcion = merge(this.celular().events, this.codigo().events)
        .subscribe(() => this.revision.update(n => n + 1));
      onCleanup(() => suscripcion.unsubscribe());
    });
  }

  invalido(control: FormControl<string>): boolean {
    this.revision();
    return control.touched && control.invalid;
  }

  deshabilitado(control: FormControl<string>): boolean {
    this.revision();
    return control.disabled;
  }

  escribirCelular(evento: Event): void {
    const elemento = evento.target as HTMLInputElement;
    const original = elemento.value;
    const cursor = elemento.selectionStart ?? original.length;
    let digitos = original.replace(/\D/g, '');
    const prefijoPegado = digitos.length === 11 && digitos.startsWith('51');
    if (prefijoPegado) digitos = digitos.slice(2);
    const valor = digitos.slice(0, 9);
    let anteriores = original.slice(0, cursor).replace(/\D/g, '').length - (prefijoPegado ? 2 : 0);
    anteriores = Math.max(0, Math.min(anteriores, valor.length));
    this.celular().markAsDirty();
    this.celular().setValue(valor);
    elemento.value = valor.match(/.{1,3}/g)?.join(' ') ?? '';
    const nuevaPosicion = anteriores + Math.min(2, Math.floor(Math.max(0, anteriores - 1) / 3));
    elemento.setSelectionRange(nuevaPosicion, nuevaPosicion);
  }

  borrarSeparador(evento: KeyboardEvent): void {
    const elemento = evento.target as HTMLInputElement;
    const posicion = elemento.selectionStart ?? 0;
    if (elemento.selectionEnd !== posicion) return;
    // Saltar el espacio permite borrar el dígito contiguo sin quedar atrapado en el formato.
    if (evento.key === 'Backspace' && elemento.value[posicion - 1] === ' ')
      elemento.setSelectionRange(posicion - 1, posicion - 1);
    if (evento.key === 'Delete' && elemento.value[posicion] === ' ')
      elemento.setSelectionRange(posicion + 1, posicion + 1);
  }

  antesDeEscribirCelular(evento: Event): void {
    const entrada = evento as InputEvent;
    const elemento = evento.target as HTMLInputElement;
    const posicion = elemento.selectionStart ?? 0;
    if (!evento.cancelable || elemento.selectionEnd !== posicion) return;
    const atras = entrada.inputType === 'deleteContentBackward' && elemento.value[posicion - 1] === ' ';
    const adelante = entrada.inputType === 'deleteContentForward' && elemento.value[posicion] === ' ';
    if (!atras && !adelante) return;
    evento.preventDefault();
    const desde = atras ? Math.max(0, posicion - 2) : posicion;
    const hasta = atras ? posicion : posicion + 2;
    elemento.value = elemento.value.slice(0, desde) + elemento.value.slice(hasta);
    elemento.setSelectionRange(desde, desde);
    this.escribirCelular(evento);
  }

  escribirCodigo(evento: Event): void {
    const elemento = evento.target as HTMLInputElement;
    const cursor = elemento.selectionStart ?? elemento.value.length;
    const posicion = Math.min(6, elemento.value.slice(0, cursor).replace(/\D/g, '').length);
    const valor = elemento.value.replace(/\D/g, '').slice(0, 6);
    this.codigo().markAsDirty();
    this.codigo().setValue(valor);
    elemento.value = valor;
    elemento.setSelectionRange(posicion, posicion);
    this.posicion.set(Math.min(posicion, 5));
  }

  pegarCodigo(evento: ClipboardEvent): void {
    const digitos = evento.clipboardData?.getData('text').replace(/\D/g, '') ?? '';
    if (digitos.length < 6) return;
    // Un código completo reemplaza el anterior incluso si se pega desde una casilla intermedia.
    evento.preventDefault();
    const elemento = evento.target as HTMLInputElement;
    elemento.value = digitos.slice(0, 6);
    elemento.setSelectionRange(6, 6);
    this.escribirCodigo(evento);
  }

  actualizarCursor(evento: Event): void {
    const elemento = evento.target as HTMLInputElement;
    this.posicion.set(Math.min(elemento.selectionStart ?? elemento.value.length, 5));
  }

  elegirCasilla(evento: MouseEvent): void {
    const elemento = evento.target as HTMLInputElement;
    const area = elemento.getBoundingClientRect();
    const indice = Math.max(0, Math.min(5, Math.floor((evento.clientX - area.left) / (area.width / 6))));
    const cursor = Math.min(indice, elemento.value.length);
    elemento.setSelectionRange(cursor, Math.min(cursor + 1, elemento.value.length));
    this.posicion.set(cursor);
  }
}
