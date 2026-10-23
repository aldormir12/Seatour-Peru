import { Component, computed, inject, input, output, signal } from '@angular/core';
import { EnvioExperiencia, ExperienciasEnviosService } from '../../services/experiencias/experiencias-envios.service';
import { PublicacionExperiencia } from '../../services/experiencias/experiencias.models';

@Component({
  selector: 'app-progreso-publicacion', standalone: true,
  template: `
    <section class="rounded-2xl border border-sky-100 bg-gradient-to-br from-sky-50 to-cyan-50/70 p-5 shadow-sm"
      aria-label="Estado de tu publicación" [attr.aria-busy]="ocupado()">
      <p class="text-xs font-semibold text-sky-700">Tu publicación · Solo tú</p>
      <p class="mt-2 text-sm font-semibold text-slate-900" role="status" aria-live="polite" aria-atomic="true">{{ mensaje() }}</p>
      <ol class="etapas mt-5" aria-label="Etapas del envío">
        <li [class.completa]="envio().envioCompleto" [class.activa]="envio().fase === 'cargando'" [attr.aria-current]="envio().fase === 'cargando' ? 'step' : null">
          <span class="indicador" aria-hidden="true">{{ envio().envioCompleto ? '✓' : '1' }}</span>
          <span>Cargando tu publicación<span class="sr-only">{{ envio().envioCompleto ? ': completado' : '' }}</span></span>
        </li>
        <li [class.completa]="envio().fase === 'lista'" [class.activa]="envio().fase === 'revisando'" [attr.aria-current]="envio().fase === 'revisando' ? 'step' : null">
          <span class="indicador" aria-hidden="true">{{ envio().fase === 'lista' ? '✓' : '2' }}</span>
          <span>Revisando tu contenido<span class="sr-only">{{ envio().fase === 'lista' ? ': completado' : '' }}</span></span>
        </li>
        <li [class.completa]="envio().fase === 'lista'">
          <span class="indicador" aria-hidden="true">{{ envio().fase === 'lista' ? '✓' : '3' }}</span>
          <span>{{ envio().fase === 'lista' ? '¡Publicación lista!' : 'Publicación disponible' }}</span>
        </li>
      </ol>
      @if (ocupado()) {
        <div class="barra mt-5" role="progressbar" aria-label="Publicación en curso" [attr.aria-valuetext]="mensaje()"><span></span></div>
        <p class="mt-3 text-xs leading-5 text-slate-600">Actualizamos el estado automáticamente. Mostraremos tu publicación cuando esté disponible.</p>
      }
      @if (envio().fase === 'error' && envio().envioCompleto) {
        <button type="button" (click)="envios.reintentar(envio())" class="mt-3 rounded px-1 py-2 text-sm font-semibold text-sky-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-sky-600">Consultar estado de nuevo</button>
      }
      @if (!ocupado() && envio().fase !== 'lista') {
        @if (envio().publicacion; as p) {
          <button type="button" (click)="revisar()" [disabled]="recuperando()" class="mt-3 rounded px-1 py-2 text-sm font-semibold text-sky-800 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:opacity-50">{{ recuperando() ? 'Consultando tu publicación…' : 'Revisar mi publicación' }}</button>
          @if (errorEdicion()) { <p class="mt-2 text-xs text-rose-700" role="alert">{{ errorEdicion() }}</p> }
        }
      }
    </section>`,
  styles: `
    :host { display: block; width: 100%; }
    .etapas { display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: .75rem; }
    .etapas li { display: flex; flex-direction: column; align-items: center; gap: .6rem; text-align: center; font-size: .7rem; line-height: 1.4; color: #64748b; }
    .indicador { display: flex; align-items: center; justify-content: center; width: 2rem; height: 2rem; flex-shrink: 0; border-radius: 50%; border: 2px solid #cbd5e1; background: white; font-size: .8rem; font-weight: 700; }
    .activa { color: #075985 !important; font-weight: 600; }
    .activa .indicador { color: #0369a1; border-color: #0891b2; animation: pulso-envio 1.4s ease-in-out infinite; }
    .completa { color: #047857 !important; }
    .completa .indicador { border-color: #059669; background: #ecfdf5; color: #047857; }
    .barra { height: .65rem; overflow: hidden; border-radius: 999px; background: #cce8f4; box-shadow: inset 0 1px 2px #07598518; }
    .barra > span { display: block; width: 45%; height: 100%; border-radius: inherit; background: linear-gradient(90deg,#0877c6,#06b6d4,#0877c6); animation: avance-envio 1.35s linear infinite; }
    @keyframes avance-envio { from { transform: translateX(-105%); } to { transform: translateX(325%); } }
    @keyframes pulso-envio { 50% { box-shadow: 0 0 0 5px #0891b21c; } }
    @media (prefers-reduced-motion: reduce) { .activa .indicador, .barra > span { animation: none; } .barra > span { width: 100%; } }
  `
})
export class ProgresoPublicacion {
  readonly envio = input.required<EnvioExperiencia>();
  readonly editar = output<PublicacionExperiencia>();
  readonly envios = inject(ExperienciasEnviosService);
  readonly recuperando = signal(false);
  readonly errorEdicion = signal('');
  async revisar(): Promise<void> {
    if (this.recuperando()) return;
    this.recuperando.set(true); this.errorEdicion.set('');
    try { this.editar.emit(await this.envios.paraEditar(this.envio())); }
    catch { this.errorEdicion.set('No se pudo recuperar la publicación actual. Puede haber sido retirada.'); }
    finally { this.recuperando.set(false); }
  }
  readonly ocupado = computed(() => this.envio().fase === 'cargando' || this.envio().fase === 'revisando');
  readonly mensaje = computed(() => {
    switch (this.envio().fase) {
      case 'cargando': return 'Cargando tu publicación';
      case 'revisando': return 'Revisando tu contenido';
      case 'lista': return '¡Publicación lista!';
      case 'revision': return 'Tu publicación necesita una revisión del equipo de SeaTour. Todavía no es pública.';
      case 'bloqueada': return 'Tu publicación está bloqueada y no está disponible públicamente.';
      case 'error': return this.envio().mensaje ?? 'No pudimos confirmar el estado de tu publicación.';
    }
  });
}
