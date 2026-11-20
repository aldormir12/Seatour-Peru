import { Component, computed, effect, input, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { merge } from 'rxjs';
import { NumeroTarjetaDirective } from './numero-tarjeta.directive';
import { agruparNumero, marcaTarjeta } from './tarjeta-formato';

let siguienteId = 0;

@Component({
  selector: 'app-tarjeta-bancaria', standalone: true,
  imports: [ReactiveFormsModule, NumeroTarjetaDirective],
  templateUrl: './tarjeta-bancaria.html',
  styleUrls: ['./tarjeta-bancaria.css', './tarjeta-bancaria.responsive.scss']
})
export class TarjetaBancaria {
  readonly numero = input.required<FormControl<string>>();
  readonly titular = input.required<FormControl<string>>();
  readonly mes = input.required<FormControl<string>>();
  readonly anio = input.required<FormControl<string>>();
  readonly cvv = input.required<FormControl<string>>();
  readonly vencida = input(false);
  readonly limiteTitular = input(150);
  readonly identificador = `tarjeta-visual-${++siguienteId}`;
  readonly reverso = signal(false);
  private readonly revision = signal(0);

  // Derivados de los controles recibidos; no existe otro formulario ni estado de pago.
  readonly marca = computed(() => { this.revision(); return marcaTarjeta(this.numero().value); });
  readonly numeroVisible = computed(() => { this.revision(); return agruparNumero(this.numero().value) || '•••• •••• •••• ••••'; });
  readonly titularVisible = computed(() => { this.revision(); return this.titular().value.trim() || 'NOMBRE DEL TITULAR'; });
  readonly vencimiento = computed(() => {
    this.revision();
    const mes = this.mes().value.trim();
    const anio = this.anio().value.trim();
    return `${mes ? mes.padStart(2, '0') : 'MM'} / ${anio ? anio.slice(-2) : 'AA'}`;
  });
  readonly puntosCvv = computed(() => { this.revision(); return '•'.repeat(Math.min(4, this.cvv().value.length) || 3); });

  constructor() {
    effect(onCleanup => {
      const controles = [this.numero(), this.titular(), this.mes(), this.anio(), this.cvv()];
      const suscripcion = merge(...controles.map(control => control.events)).subscribe(() => this.revision.update(n => n + 1));
      onCleanup(() => suscripcion.unsubscribe());
    });
  }

  invalido(control: FormControl<string>): boolean {
    this.revision();
    return control.touched && control.invalid;
  }
}
