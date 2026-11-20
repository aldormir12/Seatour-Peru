import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription, timeout } from 'rxjs';
import { API_URL } from '../../services/auth.service';

interface ConsultaReserva {
  tour: string; fecha: string; horaSalida: string; embarcacion: string; pasajeros: number;
  estadoReserva: 'PENDIENTE' | 'CONFIRMADA' | 'CANCELADA';
  estadoSalida: 'PROGRAMADA' | 'EN_CURSO' | 'COMPLETADA' | 'CANCELADA' | 'NO_REALIZADA';
  consultadaEn: string;
}

@Component({
  selector: 'app-consulta-reserva-publica',
  standalone: true,
  imports: [CommonModule, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <article aria-labelledby="consulta-titulo" [attr.aria-busy]="cargando()">
        <header><p class="marca">SEATOUR</p><h1 id="consulta-titulo">Consulta de reserva</h1>
          <p>Información básica del comprobante. Consulta de solo lectura.</p></header>
        @if (cargando()) { <p role="status">Consultando el estado actual…</p> }
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        @if (reserva(); as datos) {
          <section aria-label="Estado actual de la reserva" aria-live="polite">
            <p class="estado" [class.cancelada]="datos.estadoReserva === 'CANCELADA'">Reserva {{ estadoReserva(datos.estadoReserva) }}</p>
            <p><strong>Salida: {{ estadoSalida(datos.estadoSalida) }}</strong></p>
            @if (datos.estadoSalida === 'CANCELADA' || datos.estadoSalida === 'NO_REALIZADA') {
              <p class="error">La salida no está disponible para realizar el tour.</p>
            }
            <dl>
              <div><dt>Tour</dt><dd>{{ datos.tour }}</dd></div>
              <div><dt>Fecha</dt><dd>{{ datos.fecha | date:'dd/MM/yyyy' }}</dd></div>
              <div><dt>Hora de salida (Perú)</dt><dd>{{ datos.horaSalida.slice(0, 5) }}</dd></div>
              <div><dt>Embarcación</dt><dd>{{ datos.embarcacion }}</dd></div>
              <div><dt>Pasajeros</dt><dd>{{ datos.pasajeros }}</dd></div>
            </dl>
            <p class="ayuda">Consultado el {{ datos.consultadaEn | date:'dd/MM/yyyy HH:mm:ss':'-0500' }} (Perú). Actualiza para comprobar cambios posteriores.</p>
          </section>
        }
        @if (codigoActual) {
          <button type="button" (click)="consultar()" [disabled]="cargando()">{{ error() ? 'Reintentar consulta' : 'Actualizar estado' }}</button>
        }
        <form (ngSubmit)="abrirCodigo()">
          <label for="codigo-reserva">Código del comprobante o texto de un QR anterior</label>
          <input id="codigo-reserva" name="codigo" [(ngModel)]="codigoIngresado" maxlength="100"
            autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ST-…" required />
          <button type="submit" [disabled]="cargando()">Consultar código</button>
        </form>
        <footer>El estado de la reserva y el de la salida se muestran por separado. Esta consulta no registra asistencia ni autoriza el embarque. El personal autorizado debe realizar la validación correspondiente. Conserva tu QR y su enlace en privado.</footer>
      </article>
    </main>
  `,
  styles: `
    :host { display:block; min-height:100dvh; background:#eef5f8; color:#173449; font-family:inherit; }
    main { padding:clamp(16px, 4vw, 48px); }
    article { max-width:560px; margin:auto; padding:clamp(20px, 5vw, 36px); border-radius:20px; background:white; box-shadow:0 12px 40px #17344912; overflow-wrap:anywhere; }
    header { border-bottom:1px solid #dce7ed; padding-bottom:20px; margin-bottom:20px; }
    .marca { color:#08628a; font-weight:800; letter-spacing:.2em; }
    h1 { font-size:clamp(24px, 6vw, 32px); line-height:1.2; margin:12px 0; }
    p, footer { line-height:1.6; }
    .estado { background:#edf5fa; border-radius:12px; padding:12px; font-size:20px; font-weight:700; }
    .cancelada, .error { color:#9d2424; background:#fff0f0; padding:12px; border-radius:10px; }
    dl { margin:20px 0; } dl div { padding:12px 0; border-bottom:1px solid #e4edf2; }
    dt { font-size:13px; color:#526577; } dd { margin:4px 0 0; font-weight:600; }
    button { min-height:44px; border:0; border-radius:10px; background:#08628a; color:white; padding:12px 18px; cursor:pointer; font:inherit; font-weight:600; }
    button:disabled { opacity:.55; cursor:wait; } button:focus-visible, input:focus-visible { outline:3px solid #41b5e8; outline-offset:3px; }
    form { display:grid; gap:10px; margin-top:24px; } label, .ayuda, footer { font-size:13px; }
    input { box-sizing:border-box; width:100%; min-width:0; border:1px solid #b9cdd8; border-radius:10px; min-height:44px; padding:10px; font:inherit; }
    footer { margin-top:24px; color:#526577; }
  `
})
export class ConsultaReservaPublica {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private solicitud?: Subscription;
  codigoIngresado = '';
  codigoActual = '';
  readonly reserva = signal<ConsultaReserva | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => this.solicitud?.unsubscribe());
    inject(ActivatedRoute).fragment.pipe(takeUntilDestroyed(destroyRef)).subscribe(fragmento => {
      this.solicitud?.unsubscribe();
      this.codigoActual = this.normalizar(fragmento ?? '');
      this.reserva.set(null); this.error.set(''); this.cargando.set(false);
      if (this.codigoActual) this.consultar();
      else if (fragmento) this.error.set('El código del enlace no es válido. Revisa el comprobante.');
    });
  }

  abrirCodigo(): void {
    const codigo = this.normalizar(this.codigoIngresado);
    if (!codigo) { this.error.set('Introduce el código ST- completo o el texto del QR de SeaTour.'); return; }
    if (codigo === this.codigoActual) this.consultar();
    else void this.router.navigate(['/reserva/consulta'], { fragment: codigo, replaceUrl: true });
  }

  consultar(): void {
    if (!this.codigoActual) return;
    this.solicitud?.unsubscribe();
    this.reserva.set(null); this.error.set(''); this.cargando.set(true);
    // Capacidad de lectura en cabecera, sin enviarla en la URL de la API ni en registros de acceso.
    this.solicitud = this.http.get<ConsultaReserva>(`${API_URL}/publico/reservas/consulta`, {
      headers: { 'X-Reserva-Codigo': this.codigoActual }
    }).pipe(timeout(15000)).subscribe({
      next: datos => { this.reserva.set(datos); this.cargando.set(false); },
      error: (error: unknown) => {
        this.cargando.set(false);
        this.error.set(error instanceof HttpErrorResponse && error.status === 404
          ? 'No se encontró un comprobante con ese código.'
          : 'No se pudo consultar el estado actual. Comprueba la conexión e inténtalo otra vez.');
      }
    });
  }
  private normalizar(valor: string): string {
    const codigo = valor.trim().toUpperCase().replace(/^SEATOUR:RESERVA:V1:/, '');
    return /^ST-[A-F0-9]{32}$/.test(codigo) ? codigo : '';
  }
  estadoReserva(estado: ConsultaReserva['estadoReserva']): string {
    return { PENDIENTE: 'pendiente', CONFIRMADA: 'confirmada', CANCELADA: 'cancelada' }[estado];
  }
  estadoSalida(estado: ConsultaReserva['estadoSalida']): string {
    return { PROGRAMADA: 'programada', EN_CURSO: 'en curso', COMPLETADA: 'completada', CANCELADA: 'cancelada', NO_REALIZADA: 'no realizada' }[estado];
  }
}
