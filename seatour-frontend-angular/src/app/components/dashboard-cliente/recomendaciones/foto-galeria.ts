import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, input, output, signal, untracked } from '@angular/core';

/** Receives URLs already loaded by CacheGaleria; never starts a separate fetch. */
@Component({
  selector: 'app-foto-galeria',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './foto-galeria.css',
  template: `
    @for (foto of capas(); track foto.id) {
      <img [src]="foto.url" [alt]="foto.base || capas().length === 1 ? alt() : ''"
        [attr.aria-hidden]="foto.base || capas().length === 1 ? null : 'true'" [style.object-fit]="ajuste()"
        class="foto-nueva" [class.foto-base]="foto.base" [class.foto-lista]="foto.lista"
        [class.foto-destacada]="foto.lista && !foto.base && capas().length === 1 && revelar()"
        (load)="mostrar($event, foto.id)" (error)="fallo(foto.id)" />
    }
  `
})
export class FotoGaleria {
  readonly src = input.required<string>();
  readonly alt = input('');
  readonly ajuste = input<'cover' | 'contain'>('cover');
  readonly revelar = input(false);
  readonly errorFoto = output<void>();
  readonly capas = signal<{ id: number; url: string; lista: boolean; base: boolean }[]>([]);
  private readonly destroyRef = inject(DestroyRef);
  private revision = 0;
  private cierre?: ReturnType<typeof setTimeout>;

  constructor() {
    effect(() => {
      const url = this.src();
      untracked(() => {
        clearTimeout(this.cierre);
        // Finish the last loaded frame before a rapid navigation, retaining a solid base.
        const anterior = this.capas().filter(foto => foto.lista).at(-1);
        const id = ++this.revision;
        const base = anterior ? [{ ...anterior, base: true }] : [];
        this.capas.set(url === anterior?.url ? base : [...base, { id, url, lista: false, base: false }]);
      });
    });
    this.destroyRef.onDestroy(() => { ++this.revision; clearTimeout(this.cierre); });
  }

  async mostrar(event: Event, id: number): Promise<void> {
    const imagen = event.target as HTMLImageElement;
    // Decode the actual layer before fading; a successful load remains usable if decode rejects.
    try { await imagen.decode?.(); } catch { /* Native load has already succeeded. */ }
    if (this.destroyRef.destroyed || id !== this.revision) return;
    const foto = this.capas().find(foto => foto.id === id);
    if (!foto || foto.lista) return;
    // Commit its transparent starting style even for an immediately cached image.
    getComputedStyle(imagen).opacity;
    const lista = { ...foto, lista: true };
    this.capas.update(capas => capas.map(capa => capa.id === id ? lista : capa));
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.cierre = setTimeout(() => {
      if (this.destroyRef.destroyed || id !== this.revision) return;
      // Keep the same decoded DOM image; do not reload it into another base element.
      this.capas.set([{ ...lista, base: true }]);
    }, reducido ? 0 : (this.revelar() && this.capas().length === 1 ? 450 : 220));
  }

  fallo(id: number): void {
    if (id !== this.revision) return;
    this.capas.update(capas => capas.filter(foto => foto.id !== id));
    if (!this.capas().length) this.errorFoto.emit();
  }
}
