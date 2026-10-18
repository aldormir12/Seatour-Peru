import { formatearFechaRelativaExperiencia, relojExperiencias } from './fecha-relativa-experiencia';
import { afterEveryRender, ChangeDetectorRef, Component, computed, DestroyRef, effect, ElementRef, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subscription } from 'rxjs';
import { ExperienciasInteraccionesService } from '../../services/experiencias/experiencias-interacciones.service';
import { ExperienciasPermisosService } from '../../services/experiencias/experiencias-permisos.service';
import { ComentarioExperiencia } from '../../services/experiencias/experiencias.models';
import { errorExperiencias } from '../../services/experiencias/experiencias-error';

@Component({
  selector: 'app-comentarios-experiencia', standalone: true, imports: [FormsModule],
  templateUrl: './comentarios-experiencia.html', styleUrl: './comentarios-experiencia.css'
})
export class ComentariosExperiencia {
  readonly publicacionId = input.required<number>();
  readonly autorPublicacionId = input.required<number | null>();
  readonly cambioCantidad = output<number>();
  readonly permisos = inject(ExperienciasPermisosService);
  readonly comentarios = signal<ComentarioExperiencia[]>([]);
  private readonly ahora = relojExperiencias();
  readonly fechasComentarios = computed(() => {
    const ahora = this.ahora();
    return new Map(this.comentarios().map(comentario => [
      comentario.id, formatearFechaRelativaExperiencia(comentario.creadaEn, ahora)
    ]));
  });
  readonly cargando = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly haySiguiente = signal(false);
  readonly editando = signal<ComentarioExperiencia | null>(null);
  readonly emojisAbiertos = signal(false);
  readonly cargandoEmojis = signal(false);
  readonly errorEmojis = signal('');
  private readonly campoComentario = viewChild<ElementRef<HTMLTextAreaElement>>('campoComentario');
  private seleccionInicio = 0;
  private seleccionFin = 0;
  texto = '';
  textoEdicion = '';
  private pagina = -1;
  private lectura?: Subscription;
  private escritura?: Subscription;
  private readonly api = inject(ExperienciasInteraccionesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly detector = inject(ChangeDetectorRef);
  constructor() {
    afterEveryRender(() => {
      const campo = this.campoComentario()?.nativeElement;
      if (!campo) return;
      campo.style.height = 'auto';
      campo.style.height = `${Math.min(campo.scrollHeight, 60)}px`;
    });
    effect(onCleanup => {
      this.publicacionId();
      untracked(() => { this.ocupado.set(false); this.cancelarEdicion(); this.texto = ''; this.recargar(); });
      onCleanup(() => { this.lectura?.unsubscribe(); this.escritura?.unsubscribe(); });
    });
  }
  async abrirEmojis(campo: HTMLTextAreaElement, selector: HTMLElement, boton: HTMLElement, contenido: HTMLElement): Promise<void> {
    if (this.ocupado()) return;
    if (selector.matches(':popover-open')) { selector.hidePopover(); return; }
    this.seleccionInicio = campo.selectionStart;
    this.seleccionFin = campo.selectionEnd;
    const ventana = boton.ownerDocument.defaultView;
    if (!ventana) return;
    const rect = boton.getBoundingClientRect();
    const ancho = Math.min(352, ventana.innerWidth - 16);
    const altura = Math.min(380, ventana.innerHeight - 16);
    const arriba = rect.top >= altura + 8;
    const top = arriba ? rect.top - altura - 8 : Math.max(8, Math.min(rect.bottom + 8, ventana.innerHeight - altura - 8));
    selector.style.width = `${ancho}px`;
    selector.style.height = `${altura}px`;
    selector.style.left = `${Math.max(8, Math.min(rect.left, ventana.innerWidth - ancho - 8))}px`;
    selector.style.top = `${top}px`;
    selector.showPopover();
    if (contenido.childElementCount || this.cargandoEmojis()) return;
    this.cargandoEmojis.set(true);
    this.errorEmojis.set('');
    try {
      const [{ Picker }, { default: i18n }] = await Promise.all([
        import('emoji-picker-element'), import('emoji-picker-element/i18n/es.js')
      ]);
      if (this.destroyRef.destroyed) return;
      const picker = new Picker({ i18n, locale: 'es', dataSource: new URL('emoji/es.json', boton.ownerDocument.baseURI).href });
      picker.classList.add('light');
      picker.addEventListener('emoji-click', evento => {
        const unicode = evento.detail.unicode;
        if (unicode) this.insertarEmoji(unicode, campo, selector);
      });
      contenido.replaceChildren(picker);
    } catch {
      this.errorEmojis.set('No se pudo abrir el selector. Cierra y vuelve a intentarlo.');
    } finally {
      this.cargandoEmojis.set(false);
    }
  }
  cabeEmoji(emoji: string): boolean {
    return this.texto.length - (this.seleccionFin - this.seleccionInicio) + emoji.length <= 500;
  }
  insertarEmoji(emoji: string, campo: HTMLTextAreaElement, selector: HTMLElement): void {
    if (this.ocupado() || !this.cabeEmoji(emoji)) return;
    this.texto = this.texto.slice(0, this.seleccionInicio) + emoji + this.texto.slice(this.seleccionFin);
    const posicion = this.seleccionInicio + emoji.length;
    campo.value = this.texto;
    selector.hidePopover();
    campo.focus({ preventScroll: true });
    campo.setSelectionRange(posicion, posicion);
    this.detector.markForCheck();
  }
  recargar(): void { this.lectura?.unsubscribe(); this.pagina = -1; this.comentarios.set([]); this.cargar(0); }
  cargarMas(): void { if (!this.cargando() && this.haySiguiente()) this.cargar(this.pagina + 1); }
  private cargar(pagina: number): void {
    this.cargando.set(true); this.error.set('');
    this.lectura = this.api.comentarios(this.publicacionId(), pagina).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: r => { this.comentarios.update(lista => pagina === 0 ? r.comentarios : [...lista, ...r.comentarios]);
        this.pagina = r.pagina; this.haySiguiente.set(r.haySiguiente); this.cargando.set(false); },
      error: e => { this.cargando.set(false); this.error.set(errorExperiencias(e)); }
    });
  }
  crear(): void {
    if (!this.autorizado()) return;
    if (!this.texto.trim() || this.texto.trim().length > 500) { this.error.set('Escribe un comentario de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.comentar(this.publicacionId(), this.texto).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.texto = ''; this.ocupado.set(false); this.cambioCantidad.emit(1); this.recargar(); },
      error: e => this.fallo(e)
    });
  }
  comenzarEdicion(comentario: ComentarioExperiencia): void {
    if (!this.ocupado() && this.permisos.esAutor(comentario.autorId)) {
      this.editando.set(comentario); this.textoEdicion = comentario.texto; this.error.set('');
    }
  }
  cancelarEdicion(): void { this.editando.set(null); this.textoEdicion = ''; }
  guardarEdicion(): void {
    const comentario = this.editando();
    if (!comentario || !this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    if (!this.textoEdicion.trim() || this.textoEdicion.trim().length > 500) { this.error.set('Escribe de 1 a 500 caracteres.'); return; }
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.editarComentario(this.publicacionId(), comentario, this.textoEdicion)
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: r => { this.comentarios.update(lista => lista.map(c => c.id === r.id ? r : c)); this.ocupado.set(false); this.cancelarEdicion(); },
        error: e => this.fallo(e)
      });
  }
  eliminar(comentario: ComentarioExperiencia): void {
    if (!this.autorizado() || !this.permisos.esAutor(comentario.autorId)) return;
    this.ocupado.set(true); this.error.set('');
    this.escritura = this.api.eliminarComentario(this.publicacionId(), comentario.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => { this.ocupado.set(false); this.cancelarEdicion(); this.cambioCantidad.emit(-1); this.recargar(); },
      error: e => this.fallo(e)
    });
  }
  private autorizado(): boolean {
    if (!this.permisos.puedeInteractuar()) { this.permisos.iniciarSesion(); return false; }
    return !this.ocupado();
  }
  private fallo(error: unknown): void { this.ocupado.set(false); this.error.set(errorExperiencias(error)); }
}
