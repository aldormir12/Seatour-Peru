import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { AuthService } from '../../services/auth.service';
import { FotoPerfilService } from '../../services/foto-perfil.service';
import { AvataresExperienciasService } from '../../services/avatares-experiencias.service';

@Component({
  selector: 'app-avatar-usuario', standalone: true,
  host: {
    '[style.width.px]': 'tamano()', '[style.height.px]': 'tamano()',
    '[style.font-size.px]': 'tamano() <= 32 ? 12 : tamano() <= 40 ? 14 : 20',
    'role': 'img', '[attr.aria-label]': "'Avatar de ' + (nombre() || 'usuario')"
  },
  template: `
    @if (imagen(); as url) {
      @if (!fallida()) { <img [src]="url" alt="" aria-hidden="true" (error)="fallida.set(true)" decoding="async" /> }
      @else { <span aria-hidden="true">{{ iniciales() }}</span> }
    } @else { <span aria-hidden="true">{{ iniciales() }}</span> }
  `,
  styles: `
    :host { display: inline-flex; flex-shrink: 0; align-items: center; justify-content: center; overflow: hidden; border-radius: 50%; background: #eff8f8; color: #287f89; font-family: inherit; font-weight: 600; line-height: 1; vertical-align: middle; }
    img { display: block; width: 100%; height: 100%; object-fit: cover; }
    span { text-transform: uppercase; }
  `
})
export class AvatarUsuario {
  readonly usuarioId = input<number | null | undefined>(null);
  readonly nombre = input<string | null | undefined>('');
  readonly tamano = input(32);
  private readonly auth = inject(AuthService);
  private readonly propia = inject(FotoPerfilService);
  private readonly avatares = inject(AvataresExperienciasService);
  readonly fallida = signal(false);
  readonly iniciales = computed(() => (this.nombre()?.trim().split(/\s+/).slice(0, 2).map(p => p.charAt(0)).join('') || 'U').toUpperCase());
  readonly imagen = computed(() => {
    const id = this.usuarioId();
    if (!id) return null;
    return id === this.auth.usuario()?.id ? this.propia.imagen() : this.avatares.porAutor()[id] ?? null;
  });
  constructor() {
    effect(() => {
      const id = this.usuarioId();
      const propio = id === this.auth.usuario()?.id;
      if (id && !propio) untracked(() => this.avatares.cargar(id));
    });
    effect(() => { this.imagen(); this.fallida.set(false); });
  }
}
