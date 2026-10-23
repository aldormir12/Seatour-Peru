import { afterEveryRender, afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, signal, TemplateRef, viewChild, viewChildren } from '@angular/core';
import { DOCUMENT, DecimalPipe, NgTemplateOutlet } from '@angular/common';
import { EmbarcacionActivaSalida, EstadoSalida, SalidaProgramada } from '../../services/salidas.service';

interface EntradaCalendario {
  salida: SalidaProgramada;
  minuto: number;
  carril: number;
  alto: number;
}

// Fecha/hora del contrato: LocalDate y LocalTime de America/Lima, no instantes UTC.
// UTC se utiliza exclusivamente como soporte para aritmética de días sin DST del navegador.
function fechaPeru(): string {
  const partes = new Intl.DateTimeFormat('en', {
    timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date());
  const parte = (tipo: string) => partes.find(p => p.type === tipo)!.value;
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

function sumarDias(fecha: string, dias: number): string {
  const valor = new Date(`${fecha}T00:00:00Z`);
  valor.setUTCDate(valor.getUTCDate() + dias);
  return valor.toISOString().slice(0, 10);
}

function lunes(fecha: string): string {
  return sumarDias(fecha, -((new Date(`${fecha}T00:00:00Z`).getUTCDay() + 6) % 7));
}

@Component({
  selector: 'app-calendario-salidas',
  standalone: true,
  imports: [DecimalPipe, NgTemplateOutlet],
  templateUrl: './calendario-salidas.html',
  styleUrl: './calendario-salidas.css'
})
export class CalendarioSalidas {
  readonly salidas = input.required<SalidaProgramada[]>();
  readonly cargando = input(false);
  readonly embarcaciones = input<EmbarcacionActivaSalida[]>([]);
  readonly acciones = input.required<TemplateRef<{
    $implicit: SalidaProgramada; antesDeAccion?: () => Promise<boolean>; destacado?: boolean;
  }>>();
  readonly antesDeAccion = () => this.cerrarDetalle(false);
  readonly filtros = input.required<TemplateRef<{
    calendario: boolean; fecha: string; elegirFecha: (fecha: string) => void;
  }>>();
  readonly hayFiltros = input(false);
  readonly salidaSeleccionadaId = signal<number | null>(null);
  readonly salidaDetalle = computed(() => this.salidas().find(s => s.id === this.salidaSeleccionadaId()) ?? null);
  private readonly documento = inject(DOCUMENT);
  private readonly detalle = viewChild<ElementRef<HTMLDialogElement>>('detalle');
  private retorno: HTMLElement | null = null;
  private scrollAnterior: { overflow: string; paddingRight: string } | null = null;
  readonly cerrando = signal(false);
  private animaciones: Animation[] = [];
  private cierrePendiente: Promise<boolean> | null = null;
  private destruido = false;
  readonly seleccion = signal(fechaPeru());
  readonly inicioSemana = signal(lunes(this.seleccion()));
  readonly horas = Array.from({ length: 24 }, (_, hora) => `${String(hora).padStart(2, '0')}:00`);
  readonly estados: { valor: EstadoSalida; nombre: string }[] = [
    { valor: 'PROGRAMADA', nombre: 'Programada' },
    { valor: 'EN_CURSO', nombre: 'En curso' },
    { valor: 'COMPLETADA', nombre: 'Completada' },
    { valor: 'CANCELADA', nombre: 'Cancelada' },
    { valor: 'NO_REALIZADA', nombre: 'No realizada' }
  ];
  private readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');
  private readonly tarjetas = viewChildren<ElementRef<HTMLElement>>('tarjetaCalendario');
  private readonly alturas = signal<ReadonlyMap<number, number>>(new Map());
  readonly altoHora = 80;
  readonly altoTarjeta = 136;
  readonly altoAgenda = computed(() => Math.max(24 * this.altoHora + this.altoTarjeta,
    ...this.dias().flatMap(dia => dia.entradas.map(e => e.minuto / 60 * this.altoHora + e.alto + 8))));

  constructor() {
    // Medir texto real: una tarjeta crece sin recortes y el cálculo de carriles
    // reserva su altura completa. ResizeObserver cubre cambios de ancho y fuente.
    let observador: ResizeObserver | undefined;
    let observadas = new Set<HTMLElement>();
    const medir = () => {
      const cambios = new Map(this.alturas());
      let cambio = false;
      for (const tarjeta of observadas) {
        if (!tarjeta.getClientRects().length) continue;
        const id = Number(tarjeta.dataset['salidaId']);
        const alto = Math.max(this.altoTarjeta, Math.ceil(tarjeta.getBoundingClientRect().height));
        if (cambios.get(id) !== alto) { cambios.set(id, alto); cambio = true; }
      }
      if (cambio) this.alturas.set(cambios);
    };
    afterEveryRender(() => {
      const actuales = new Set(this.tarjetas().map(t => t.nativeElement));
      if (typeof ResizeObserver !== 'undefined') {
        observador ??= new ResizeObserver(medir);
        for (const anterior of observadas) if (!actuales.has(anterior)) observador.unobserve(anterior);
        for (const actual of actuales) if (!observadas.has(actual)) observador.observe(actual);
      }
      observadas = actuales;
      medir();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      this.animaciones.forEach(animacion => animacion.cancel());
      observador?.disconnect();
      this.detalle()?.nativeElement.close();
      this.restaurarScroll();
    });
    afterNextRender(() => {
      // Comenzar en la mañana; todas las horas siguen accesibles mediante scroll.
      const contenedor = this.scroll()?.nativeElement;
      if (contenedor) contenedor.scrollTop = 6 * this.altoHora;
    });
  }

  readonly dias = computed(() => Array.from({ length: 7 }, (_, indice) => {
    const fecha = sumarDias(this.inicioSemana(), indice);
    const entradas: EntradaCalendario[] = [];
    const finales: number[] = [];
    const salidas = this.salidas().filter(s => !s.esDemo && s.fecha === fecha)
      .map(salida => ({ salida, minuto: this.minuto(salida.horaSalida) }))
      .filter((item): item is { salida: SalidaProgramada; minuto: number } => item.minuto !== null)
      .sort((a, b) => a.minuto - b.minuto || a.salida.id - b.salida.id);
    for (const item of salidas) {
      const arriba = item.minuto / 60 * this.altoHora;
      let carril = finales.findIndex(fin => fin <= arriba);
      if (carril < 0) carril = finales.length;
      // Reservar el espacio visual completo, incluso para salidas cercanas no simultáneas.
      const alto = this.alturas().get(item.salida.id) ?? this.altoTarjeta;
      finales[carril] = arriba + alto + 8;
      entradas.push({ ...item, carril, alto });
    }
    return {
      fecha,
      nombre: this.rotulo(fecha, { weekday: 'long' }),
      numero: Number(fecha.slice(8)),
      etiqueta: this.rotulo(fecha, { dateStyle: 'full' }),
      entradas,
      carriles: Math.max(1, finales.length),
      ancho: Math.max(1, finales.length) * 140
    };
  }));

  readonly columnas = computed(() => `56px ${this.dias().map(d => `minmax(${d.ancho}px, 1fr)`).join(' ')}`);
  readonly total = computed(() => this.dias().reduce((suma, dia) => suma + dia.entradas.length, 0));
  readonly rango = computed(() => `${this.rotulo(this.inicioSemana(), { day: 'numeric', month: 'short', year: 'numeric' })} — ${this.rotulo(sumarDias(this.inicioSemana(), 6), { day: 'numeric', month: 'short', year: 'numeric' })}`);
  readonly fechaSeleccionada = computed(() => this.rotulo(this.seleccion(), { dateStyle: 'full' }));
  readonly elegirFecha = (fecha: string): void => {
    // El selector fecha navega, no restringe toda la semana a un único día.
    const destino = fecha || this.seleccion();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(destino)) return;
    const valor = new Date(`${destino}T00:00:00Z`);
    if (!Number.isFinite(valor.getTime()) || valor.toISOString().slice(0, 10) !== destino) return;
    this.inicioSemana.set(lunes(destino));
    this.seleccionarDia(destino);
  };
  readonly salidasDelDia = computed(() => this.salidas()
    .filter(s => !s.esDemo && s.fecha === this.seleccion())
    .sort((a, b) => a.horaSalida.localeCompare(b.horaSalida) || a.id - b.id));

  seleccionarDia(fecha: string): void {
    this.seleccion.set(fecha);
    this.salidaSeleccionadaId.set(null);
  }

  seleccionarSalida(salida: SalidaProgramada, evento?: Event): void {
    this.seleccion.set(salida.fecha);
    this.salidaSeleccionadaId.set(salida.id);
    const panel = this.detalle()?.nativeElement;
    if (!panel || panel.open) return;
    this.retorno = evento?.currentTarget instanceof HTMLElement
      ? evento.currentTarget : this.documento.activeElement as HTMLElement | null;
    const cuerpo = this.documento.body;
    this.scrollAnterior = { overflow: cuerpo.style.overflow, paddingRight: cuerpo.style.paddingRight };
    const ventana = this.documento.defaultView;
    const compensacion = Math.max(0, (ventana?.innerWidth ?? 0) - this.documento.documentElement.clientWidth);
    if (compensacion) cuerpo.style.paddingRight = `${parseFloat(ventana!.getComputedStyle(cuerpo).paddingRight) + compensacion}px`;
    cuerpo.style.overflow = 'hidden';
    panel.showModal();
    panel.querySelectorAll('details[open]').forEach(menu => menu.removeAttribute('open'));
    void this.animarDetalle(true);
    const contenido = panel.querySelector<HTMLElement>('.salida-offcanvas-cuerpo');
    if (contenido) contenido.scrollTop = 0;
  }

  cerrarDetalle(devolverFoco = true): Promise<boolean> {
    if (this.cierrePendiente) return this.cierrePendiente;
    if (!this.detalle()?.nativeElement.open) return Promise.resolve(!this.destruido);
    this.cerrando.set(true);
    this.cierrePendiente = this.animarDetalle(false).then(() => {
      if (this.destruido) return false;
      this.detalle()?.nativeElement.close();
      this.animaciones.forEach(animacion => animacion.cancel());
      this.animaciones = [];
      this.restaurarScroll();
      const retorno = this.retorno;
      this.retorno = null;
      this.cerrando.set(false);
      this.cierrePendiente = null;
      if (devolverFoco && retorno?.isConnected && retorno.getClientRects().length) retorno.focus({ preventScroll: true });
      return true;
    });
    return this.cierrePendiente;
  }

  private async animarDetalle(entrada: boolean): Promise<void> {
    const ventana = this.documento.defaultView;
    const panel = this.detalle()?.nativeElement.querySelector<HTMLElement>('.salida-offcanvas-panel');
    const overlay = this.detalle()?.nativeElement.querySelector<HTMLElement>('.salida-offcanvas-overlay');
    const transformacion = panel && ventana ? ventana.getComputedStyle(panel).transform : 'none';
    const opacidad = overlay && ventana ? ventana.getComputedStyle(overlay).opacity : '1';
    this.animaciones.forEach(animacion => animacion.cancel());
    this.animaciones = [];
    if (!panel || !overlay || !panel.animate || ventana?.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const opciones: KeyframeAnimationOptions = { duration: 250, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'forwards' };
    this.animaciones = [
      panel.animate([{ transform: entrada ? 'translateX(100%)' : transformacion }, { transform: entrada ? 'translateX(0)' : 'translateX(100%)' }], opciones),
      overlay.animate([{ opacity: entrada ? 0 : opacidad }, { opacity: entrada ? 1 : 0 }], opciones)
    ];
    await Promise.allSettled(this.animaciones.map(animacion => animacion.finished));
  }

  cerrarDesdeOverlay(evento: MouseEvent): void {
    if (evento.target === this.detalle()?.nativeElement || (evento.target as Element).classList.contains('salida-offcanvas-overlay')) {
      void this.cerrarDetalle();
    } else {
      const menu = this.detalle()?.nativeElement.querySelector<HTMLDetailsElement>('details[open]');
      if (menu && !menu.contains(evento.target as Node)) menu.open = false;
    }
  }

  private restaurarScroll(): void {
    if (!this.scrollAnterior) return;
    Object.assign(this.documento.body.style, this.scrollAnterior);
    this.scrollAnterior = null;
  }

  capacidad(salida: SalidaProgramada): number {
    return this.embarcaciones().find(e => e.id === salida.embarcacionId)?.capacidad
      // El backend descuenta/reintegra los pasajeros al reservar/cancelar.
      ?? salida.cuposDisponibles + salida.pasajerosReservados;
  }

  operador(salida: SalidaProgramada): string {
    return [salida.operadorNombre, salida.operadorApellido].filter(Boolean).join(' ').trim();
  }

  esHoy(fecha: string): boolean { return fecha === fechaPeru(); }

  moverSemana(paso: number): void {
    this.inicioSemana.update(fecha => sumarDias(fecha, paso * 7));
    this.seleccion.update(fecha => sumarDias(fecha, paso * 7));
    this.salidaSeleccionadaId.set(null);
  }

  hoy(): void {
    const fecha = fechaPeru();
    this.inicioSemana.set(lunes(fecha));
    this.seleccion.set(fecha);
    this.salidaSeleccionadaId.set(null);
  }

  estado(estado: EstadoSalida): string {
    return this.estados.find(item => item.valor === estado)?.nombre ?? estado;
  }

  hora(hora: string): string { return hora.slice(0, 5); }

  private minuto(hora: string): number | null {
    const partes = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(hora);
    if (!partes || Number(partes[1]) > 23 || Number(partes[2]) > 59 || Number(partes[3] ?? 0) > 59) return null;
    return Number(partes[1]) * 60 + Number(partes[2]) + Number(partes[3] ?? 0) / 60;
  }

  private rotulo(fecha: string, opciones: Intl.DateTimeFormatOptions): string {
    return new Intl.DateTimeFormat('es-PE', { ...opciones, timeZone: 'UTC' }).format(new Date(`${fecha}T00:00:00Z`));
  }
}
