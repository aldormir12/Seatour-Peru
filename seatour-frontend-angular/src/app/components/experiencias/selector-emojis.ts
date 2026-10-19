import { Component, DestroyRef, inject, input, signal } from '@angular/core';

@Component({
  selector: 'app-selector-emojis', standalone: true,
  templateUrl: './selector-emojis.html', styleUrl: './selector-emojis.css'
})
export class SelectorEmojis {
  readonly campo = input.required<HTMLTextAreaElement>();
  readonly ocupado = input(false);
  readonly emojisAbiertos = signal(false);
  readonly cargandoEmojis = signal(false);
  readonly errorEmojis = signal('');
  private readonly destroyRef = inject(DestroyRef);
  private seleccionInicio = 0;
  private seleccionFin = 0;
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
    const campo = this.campo();
    return campo.maxLength < 0 || campo.value.length - (this.seleccionFin - this.seleccionInicio) + emoji.length <= campo.maxLength;
  }
  insertarEmoji(emoji: string, campo: HTMLTextAreaElement, selector: HTMLElement): void {
    if (this.ocupado() || !this.cabeEmoji(emoji)) return;
    campo.value = campo.value.slice(0, this.seleccionInicio) + emoji + campo.value.slice(this.seleccionFin);
    const posicion = this.seleccionInicio + emoji.length;
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    selector.hidePopover();
    campo.focus({ preventScroll: true });
    campo.setSelectionRange(posicion, posicion);

  }
}
