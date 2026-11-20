import { Component, DestroyRef, ElementRef, computed, effect, inject, input, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ConfirmacionModal } from '../confirmacion-modal/confirmacion-modal';
import { ConfirmacionService } from '../../services/confirmacion.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ExperienciasDenunciasService, MOTIVOS_DENUNCIA, MotivoDenuncia } from '../../services/experiencias/experiencias-denuncias.service';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';
import { ToastService } from '../../services/toast.service';

@Component({
  selector: 'app-reportar-experiencia', standalone: true,
  imports: [FormsModule, ConfirmacionModal],
  // Cada menú utiliza una instancia local del modal existente, sin interferir con otras confirmaciones.
  providers: [ConfirmacionService],
  host: { '[style.display]': "puedeReportar() ? 'block' : 'none'" },
  template: `
    @if (puedeReportar()) {
      <details #menu class="relative shrink-0" (click)="$event.stopPropagation()"
        (keydown.escape)="$event.preventDefault(); $event.stopPropagation(); menu.open = false">
        <summary aria-label="Opciones del contenido" title="Opciones"
          class="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-full text-xl leading-none text-slate-500 hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600 [&::-webkit-details-marker]:hidden">⋯</summary>
        <div class="absolute right-0 top-full z-40 min-w-36 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
          <button type="button" (click)="reportar()" [disabled]="ocupado() || api.formularioAbierto()"
            class="flex min-h-11 w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-sky-600 disabled:cursor-not-allowed disabled:opacity-40">
            {{ ocupado() ? 'Enviando…' : 'Reportar' }}
          </button>
        </div>
      </details>
      <app-confirmacion-modal [identificador]="identificador" [contenidoDesplazable]="true"
        [confirmarDeshabilitado]="!motivo || detalle.length > 1000">
        <div class="mt-5 space-y-4">
          <label class="block text-sm font-medium text-slate-700" [attr.for]="identificador + '-motivo'">
            Motivo <span class="text-slate-500">(obligatorio)</span>
          </label>
          <select [id]="identificador + '-motivo'" name="motivoDenuncia" [(ngModel)]="motivo" required
            class="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-100">
            <option value="" disabled>Selecciona un motivo</option>
            @for (opcion of motivos; track opcion.valor) {
              <option [value]="opcion.valor">{{ opcion.etiqueta }}</option>
            }
          </select>
          <label class="block text-sm font-medium text-slate-700" [attr.for]="identificador + '-detalle'">Detalle (opcional)</label>
          <textarea [id]="identificador + '-detalle'" name="detalleDenuncia" [(ngModel)]="detalle" rows="4" maxlength="1000"
            placeholder="Cuéntanos qué deberíamos revisar."
            class="block w-full resize-y rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700 outline-none focus:border-sky-500 focus:bg-white focus:ring-2 focus:ring-sky-100"></textarea>
          <p class="text-right text-xs tabular-nums text-slate-500">{{ detalle.length }} / 1000</p>
        </div>
      </app-confirmacion-modal>
    }
  `
})
export class ReportarExperiencia {
  private static secuencia = 0;
  readonly identificador = 'denuncia-experiencia-' + ++ReportarExperiencia.secuencia;
  readonly publicacionId = input.required<number>();
  readonly comentarioId = input<number | null>(null);
  readonly autorId = input.required<number | null>();
  readonly tipo = input<'publicacion' | 'comentario' | 'respuesta'>('publicacion');
  readonly api = inject(ExperienciasDenunciasService);
  private readonly permisos = inject(ExperienciasPermisosService);
  private readonly confirmacion = inject(ConfirmacionService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly menu = viewChild<ElementRef<HTMLDetailsElement>>('menu');
  readonly motivos = MOTIVOS_DENUNCIA;
  readonly puedeReportar = computed(() => this.permisos.puedeInteractuar()
    && this.autorId() !== null && !this.permisos.esAutor(this.autorId()));
  readonly ocupado = computed(() => this.api.ocupado(this.publicacionId(), this.comentarioId()));
  motivo: MotivoDenuncia | '' = '';
  detalle = '';

  constructor() {
    effect(() => {
      this.publicacionId(); this.comentarioId(); this.autorId(); this.permisos.usuario()?.id;
      untracked(() => {
        this.confirmacion.responder(false);
        this.motivo = ''; this.detalle = '';
      });
    });
  }

  async reportar(): Promise<void> {
    if (!this.puedeReportar() || this.ocupado() || !this.api.reservarFormulario()) return;
    if (this.menu()) this.menu()!.nativeElement.open = false;
    const publicacionId = this.publicacionId();
    const comentarioId = this.comentarioId();
    const usuarioId = this.permisos.usuario()?.id;
    this.motivo = ''; this.detalle = '';
    let confirmar = false;
    try {
      confirmar = await this.confirmacion.confirmar({
        titulo: this.tipo() === 'publicacion' ? 'Reportar publicación' : this.tipo() === 'respuesta' ? 'Reportar respuesta' : 'Reportar comentario',
        mensaje: 'Selecciona el motivo para que el equipo pueda revisar este contenido.',
        variante: 'warning', textoConfirmar: 'Enviar reporte'
      });
    } finally {
      this.api.formularioAbierto.set(false);
    }
    if (!confirmar || this.destroyRef.destroyed || !this.puedeReportar()
      || usuarioId !== this.permisos.usuario()?.id || publicacionId !== this.publicacionId()
      || comentarioId !== this.comentarioId() || !this.motivo || this.detalle.length > 1000
      || !this.motivos.some(opcion => opcion.valor === this.motivo)) return;
    this.api.enviar(publicacionId, comentarioId, { motivo: this.motivo, detalle: this.detalle.trim() || null })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: respuesta => {
          if (usuarioId !== this.permisos.usuario()?.id) return;
          switch (respuesta.codigo) {
            case 'DENUNCIA_REGISTRADA': this.toast.success(respuesta.mensaje); break;
            case 'YA_DENUNCIADO': this.toast.info(respuesta.mensaje); break;
            case 'YA_REVISADO': this.toast.info(respuesta.mensaje); break;
            default: this.toast.info('El reporte fue procesado.');
          }
        },
        error: error => {
          if (usuarioId === this.permisos.usuario()?.id) this.toast.error(errorExperiencias(error));
        }
      });
  }
}
