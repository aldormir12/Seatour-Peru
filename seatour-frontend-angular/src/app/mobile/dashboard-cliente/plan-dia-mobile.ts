import { CurrencyPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, HostListener, OnInit, PLATFORM_ID, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subscription, map, of, switchMap } from 'rxjs';
import { OPCIONES_ZONAS } from '../../components/dashboard-cliente/zonas-maritimas';
import { ReservaPlanComponent } from '../../components/dashboard-cliente/recomendaciones/reserva-plan';
import { AuthService } from '../../services/auth.service';
import { IntelligenceService, PlanDiaItem, PlanDiaRespuesta } from '../../services/intelligence.service';
import { PreferenciasService } from '../../services/preferencias.service';
import { Tours, ZonaMaritimaTour } from '../../services/tours';

@Component({
  selector: 'app-plan-dia-mobile',
  standalone: true,
  imports: [CurrencyPipe, DatePipe, RouterLink, ReservaPlanComponent],
  templateUrl: './plan-dia-mobile.html',
  styleUrl: './plan-dia-mobile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class PlanDiaMobileComponent implements OnInit {
  private readonly esPreview = !inject(ActivatedRoute).snapshot.pathFromRoot.some(
    ruta => ruta.routeConfig?.path === 'dashboard'
  );
  private readonly navegador = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly destroyRef = inject(DestroyRef);
  private readonly intelligence = this.esPreview ? null : inject(IntelligenceService);
  private readonly preferencias = this.esPreview ? null : inject(PreferenciasService);
  private readonly auth = this.esPreview ? null : inject(AuthService);
  private readonly tours = this.esPreview ? null : inject(Tours);
  private consulta?: Subscription;
  private fechaManual: string | null = null;

  readonly zonas = OPCIONES_ZONAS;
  readonly zona = signal<ZonaMaritimaTour>('MANCORA');
  readonly fecha = signal('');
  readonly fechaMinima = signal('');
  readonly fechaMaxima = signal('');
  readonly plan = signal<PlanDiaRespuesta | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly imagenesFallidas = signal<Set<number>>(new Set());

  ngOnInit(): void {
    if (this.esPreview || !this.navegador) return;
    this.actualizarLimites();
    try {
      const clave = this.claveFecha();
      const guardada = clave ? localStorage.getItem(clave) : null;
      this.fechaManual = guardada && this.fechaValida(guardada) ? guardada : null;
      if (guardada && !this.fechaManual) this.persistirFecha(null);
    } catch { /* La selección en memoria funciona sin almacenamiento. */ }
    this.preferencias?.actualizadas.pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.consultar());
    this.consultar();
  }

  cambiarZona(valor: string): void {
    const zona = this.zonas.find(item => item.valor === valor);
    if (this.esPreview || !zona || zona.valor === this.zona()) return;
    this.zona.set(zona.valor);
    this.consultar();
  }

  elegirFecha(valor: string): void {
    if (this.esPreview || !this.navegador) return;
    this.actualizarLimites();
    if (!this.fechaValida(valor)) return;
    this.fechaManual = valor;
    this.persistirFecha(valor);
    this.consultar();
  }

  consultar(): void {
    if (this.esPreview || !this.navegador || !this.intelligence) return;
    this.actualizarLimites();
    if (this.fechaManual && !this.fechaValida(this.fechaManual)) {
      this.fechaManual = null;
      this.persistirFecha(null);
    }
    const manual = this.fechaManual;
    const fecha = manual ?? this.fechaMinima();
    const zona = this.zona();
    this.consulta?.unsubscribe();
    this.fecha.set(fecha);
    this.plan.set(null);
    this.error.set('');
    this.imagenesFallidas.set(new Set());
    this.cargando.set(true);

    // El backend existente elige y ordena experiencias y calcula importes/duración.
    // Como en escritorio, solo la selección automática prueba mañana si hoy está vacío.
    const api = this.intelligence;
    this.consulta = api.planDia(fecha, zona).pipe(
      switchMap(plan => {
        if (manual !== null || plan.items.length > 0) return of({ plan, fecha });
        const manana = this.sumarDias(fecha, 1);
        this.fecha.set(manana);
        return api.planDia(manana, zona).pipe(map(plan => ({ plan, fecha: manana })));
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe({
      next: resultado => {
        this.fecha.set(resultado.fecha);
        this.plan.set(resultado.plan);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No pudimos preparar tu plan. Inténtalo nuevamente.');
        this.cargando.set(false);
      }
    });
  }

  imagen(item: PlanDiaItem): string | null {
    return item.imagenUrl && !this.imagenesFallidas().has(item.salidaId)
      ? this.tours?.urlImagen(item.imagenUrl) ?? null : null;
  }

  imagenFallida(salidaId: number): void {
    this.imagenesFallidas.update(ids => new Set([...ids, salidaId]));
  }

  @HostListener('window:focus')
  @HostListener('document:visibilitychange')
  revalidarDia(): void {
    if (this.esPreview || !this.navegador || document.hidden) return;
    if (this.fechaMinima() !== this.hoyPeru()) this.consultar();
  }

  private hoyPeru(): string {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(new Date());
    const parte = (tipo: string) => partes.find(valor => valor.type === tipo)!.value;
    return `${parte('year')}-${parte('month')}-${parte('day')}`;
  }

  private sumarDias(fecha: string, cantidad: number): string {
    const dia = new Date(`${fecha}T12:00:00Z`);
    dia.setUTCDate(dia.getUTCDate() + cantidad);
    return dia.toISOString().slice(0, 10);
  }

  private actualizarLimites(): void {
    const hoy = this.hoyPeru();
    this.fechaMinima.set(hoy);
    this.fechaMaxima.set(this.sumarDias(hoy, 45));
  }

  private fechaValida(fecha: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || fecha < this.fechaMinima() || fecha > this.fechaMaxima()) return false;
    const dia = new Date(`${fecha}T12:00:00Z`);
    return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === fecha;
  }

  private claveFecha(): string | null {
    const id = this.auth?.usuario()?.id;
    return id == null ? null : `seatour:intelligence:plan-dia:fecha-manual:${id}`;
  }

  private persistirFecha(fecha: string | null): void {
    const clave = this.claveFecha();
    if (!this.navegador || !clave) return;
    try {
      if (fecha === null) localStorage.removeItem(clave);
      else localStorage.setItem(clave, fecha);
    } catch { /* Mantener la selección en memoria. */ }
  }
}
