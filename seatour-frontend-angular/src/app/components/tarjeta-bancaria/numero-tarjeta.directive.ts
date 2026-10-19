import { Directive, ElementRef, HostListener, forwardRef, inject } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { agruparNumero } from './tarjeta-formato';

/** Solo formatea la vista: el FormControl conserva el número sin separadores. */
@Directive({
  selector: 'input[appNumeroTarjeta]',
  standalone: true,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => NumeroTarjetaDirective), multi: true }]
})
export class NumeroTarjetaDirective implements ControlValueAccessor {
  private readonly campo = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private cambiar: (valor: string) => void = () => {};
  private tocar: () => void = () => {};

  writeValue(valor: string | null): void { this.campo.value = agruparNumero(valor ?? ''); }
  registerOnChange(fn: (valor: string) => void): void { this.cambiar = fn; }
  registerOnTouched(fn: () => void): void { this.tocar = fn; }
  setDisabledState(deshabilitado: boolean): void { this.campo.disabled = deshabilitado; }

  @HostListener('blur') alSalir(): void { this.tocar(); }

  @HostListener('input') alEscribir(): void {
    const posicion = this.campo.selectionStart ?? this.campo.value.length;
    const digitosAntes = this.campo.value.slice(0, posicion).replace(/\D/g, '').length;
    this.actualizar(this.campo.value.replace(/\D/g, '').slice(0, 19), digitosAntes);
  }

  @HostListener('beforeinput', ['$event']) antesDeBorrar(evento: InputEvent): void {
    const inicio = this.campo.selectionStart;
    if (inicio === null || inicio !== this.campo.selectionEnd) return;
    const atras = evento.inputType === 'deleteContentBackward';
    const delante = evento.inputType === 'deleteContentForward';
    if ((!atras && !delante) || this.campo.value[atras ? inicio - 1 : inicio] !== ' ') return;
    evento.preventDefault();
    const numero = this.campo.value.replace(/\D/g, '');
    const anteriores = this.campo.value.slice(0, inicio).replace(/\D/g, '').length;
    const indice = atras ? anteriores - 1 : anteriores;
    this.actualizar(numero.slice(0, indice) + numero.slice(indice + 1), atras ? indice : anteriores);
  }

  private actualizar(numero: string, digitosAntes: number): void {
    const formato = agruparNumero(numero);
    this.campo.value = formato;
    let posicion = 0;
    let cantidad = 0;
    while (posicion < formato.length && cantidad < digitosAntes) {
      if (/\d/.test(formato[posicion])) ++cantidad;
      ++posicion;
    }
    this.campo.setSelectionRange(posicion, posicion);
    this.cambiar(numero);
  }
}
