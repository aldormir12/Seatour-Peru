import { Injectable, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../auth.service';

@Injectable({ providedIn: 'root' })
export class ExperienciasPermisosService {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  readonly usuario = this.auth.usuario;
  readonly puedeInteractuar = computed(() => !!this.usuario());
  readonly esCliente = computed(() => this.usuario()?.rol === 'CLIENTE');
  readonly esAdmin = computed(() => this.usuario()?.rol === 'ADMIN');
  esAutor(autorId: number | null): boolean { return autorId != null && this.usuario()?.id === autorId; }
  puedeEditarPublicacion(autorId: number | null): boolean { return this.esCliente() && this.esAutor(autorId); }
  iniciarSesion(): void {
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
  }
}
