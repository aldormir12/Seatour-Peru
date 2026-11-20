import { CommonModule } from '@angular/common';
import { afterNextRender, Component, DestroyRef, ElementRef, inject, Injector, OnInit, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../services/auth.service';

import {
  PreferenciasService,
  ActualizarPreferenciasCliente,
  CategoriaPreferencia
} from '../../services/preferencias.service';

import {
  horarios,
  actividades,
  grupos,
  opcionesPrioridad,
  opcionesRestriccion
} from '../../services/preferencias-opciones';

@Component({
  selector: 'app-perfil-cliente',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule
  ],
  templateUrl: './perfil-cliente.html',
  styleUrls: ['./perfil-cliente.css', './perfil-cliente.responsive.scss']
})
export class PerfilCliente implements OnInit {

  readonly auth = inject(AuthService);
  readonly categoriaActiva = signal<number | null>(null);
  readonly confirmarDescarte = signal(false);
  readonly toastActualizado = signal(false);
  private temporizadorToast?: ReturnType<typeof setTimeout>;
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly scrollResumen = viewChild<ElementRef<HTMLElement>>('scrollResumen');
  private readonly scrollEditor = viewChild<ElementRef<HTMLElement>>('scrollEditor');
  private readonly tituloEditor = viewChild<ElementRef<HTMLElement>>('tituloEditor');
  private posicionResumen = 0;

  get tituloCategoria(): string {
    const indice = this.categoriaActiva();
    return indice === null ? '' : this.centroPreferencias[indice]?.titulo ?? '';
  }

  abrirCategoria(indice: number): void {
    if (this.guardando() || !this.centroPreferencias[indice]) return;
    if (!this.formularioOriginal || this.categoriaActiva() !== null) return;
    this.formulario = this.copiar(this.formularioOriginal);
    this.confirmarDescarte.set(false);
    this.posicionResumen = this.scrollResumen()?.nativeElement.scrollTop ?? 0;
    this.categoriaActiva.set(indice);
    this.error.set('');
    this.exito.set('');
    afterNextRender(() => {
      this.scrollEditor()?.nativeElement.scrollTo({ top: 0, behavior: 'instant' });
      this.tituloEditor()?.nativeElement.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  volverAlResumen(): void {
    if (this.guardando()) return;
    if (this.hayCambios()) {
      this.confirmarDescarte.set(true);
      afterNextRender(() => this.scrollEditor()?.nativeElement.parentElement
        ?.querySelector<HTMLButtonElement>('.perfil-seguir')?.focus(), { injector: this.injector });
      return;
    }
    this.regresarAlResumen();
  }

  seguirEditando(): void {
    this.confirmarDescarte.set(false);
    afterNextRender(() => this.tituloEditor()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  descartarCambios(): void {
    if (this.guardando() || !this.formularioOriginal) return;
    this.formulario = this.copiar(this.formularioOriginal);
    this.regresarAlResumen();
  }

  private regresarAlResumen(): void {
    const indice = this.categoriaActiva();
    this.confirmarDescarte.set(false);
    this.error.set('');
    this.categoriaActiva.set(null);
    afterNextRender(() => {
      const resumen = this.scrollResumen()?.nativeElement;
      if (!resumen) return;
      resumen.scrollTop = this.posicionResumen;
      resumen.querySelectorAll<HTMLButtonElement>('.perfil-centro-abrir')[indice ?? 0]?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }


  private readonly preferencias =
    inject(PreferenciasService);

  readonly cargando = signal(true);
  readonly guardando = signal(false);

  readonly error = signal('');
  readonly exito = signal('');

  readonly categorias =
    signal<CategoriaPreferencia[]>([]);

  readonly horarios = horarios;
  readonly actividades = actividades;
  readonly grupos = grupos;

  readonly prioridades =
    opcionesPrioridad;

  readonly restricciones =
    opcionesRestriccion;

  readonly duraciones = [
    90,
    120,
    180,
    240,
    300
  ];

  formulario:
    ActualizarPreferenciasCliente | null =
    null;

  private formularioOriginal:
    ActualizarPreferenciasCliente | null =
    null;


  get centroPreferencias(): { titulo: string; resumen: string; icono: string; trazos: string[] }[] {
    const datos = this.formularioOriginal;
    if (!datos) return [];
    const nombres = (valores: string[], opciones: typeof horarios) => valores.map(valor =>
      opciones.find(opcion => opcion.valor === valor)?.titulo ?? valor).join(', ');
    const presupuesto = datos.presupuestoMaximo === null ? 'Sin presupuesto definido'
      : new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' }).format(datos.presupuestoMaximo);
    const duracion = datos.duracionPreferidaMinutos === null ? 'Sin duración definida' : `${datos.duracionPreferidaMinutos} min`;
    const actividad = datos.nivelActividad ? nombres([datos.nivelActividad], actividades) : '';
    const compania = datos.tipoGrupo ? nombres([datos.tipoGrupo], grupos) : '';
    return [
      { titulo: 'Experiencias favoritas', resumen: datos.categoriasFavoritas.map(id =>
          this.categorias().find(categoria => categoria.id === id)?.nombre ?? `Categoría #${id}`).join(', ') || 'Sin seleccionar',
        icono: 'heart', trazos: ['M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z'] },
      { titulo: 'Tiempo y presupuesto', resumen: `${duracion} · ${presupuesto}`,
        icono: 'sliders-horizontal', trazos: ['M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4'] },
      { titulo: 'Horarios preferidos', resumen: nombres(datos.horarioPreferido, horarios) || 'Sin seleccionar',
        icono: 'clock', trazos: ['M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', 'M12 6v6l4 2'] },
      { titulo: 'Forma de viajar', resumen: [actividad, compania].filter(Boolean).join(' · ') || 'Sin seleccionar',
        icono: 'users', trazos: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0', 'M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75'] },
      { titulo: 'Prioridades', resumen: datos.prioridades.join(', ') || 'Sin seleccionar',
        icono: 'star', trazos: ['m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z'] },
      { titulo: 'Prefiero evitar', resumen: datos.restricciones.join(', ') || 'Sin restricciones seleccionadas',
        icono: 'shield', trazos: ['M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11', 'm9 9 6 6m0-6-6 6'] }
    ];
  }

  trazoIconoOpcion(nombre: string): string {
    const iconos: Record<string, string> = {
      compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 8l-3 5-5 3 3-5 5-3Z',
      sunrise: 'M12 2v2M4.93 4.93l1.42 1.42M2 12h2m16 0h2M17.66 6.34l1.41-1.41M8 16a4 4 0 0 1 8 0M2 20h20M12 8v4m-3-1 3-3 3 3',
      sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
      'cloud-sun': 'M12 2v2M4.93 4.93l1.42 1.42M2 12h2M20 12h2M17.66 6.34l1.41-1.41M8 12a4 4 0 1 1 8-1M6 21h12a4 4 0 0 0 0-8 6 6 0 0 0-11-1 4.5 4.5 0 0 0-1 9',
      sunset: 'M12 2v6m-3-3 3 3 3-3M4.93 9l1.42 1.42M2 16h2m16 0h2M17.66 10.42 19.07 9M8 16a4 4 0 0 1 8 0M2 20h20',
      clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
      user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M20 21v-2a7 7 0 0 0-14 0v2',
      heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z',
      users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75',
      party: 'm3 21 4-14 10 10-14 4ZM14 2v3m5-1-2 3m5 1-4 2m3 4-3-1'
    };
    return iconos[nombre] ?? 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M16 8l-3 5-5 3 3-5 5-3Z';
  }

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => clearTimeout(this.temporizadorToast));
    this.cargar();
  }


  cargar(): void {

    this.cargando.set(true);
    this.error.set('');
    this.exito.set('');

    forkJoin({
      datos:
        this.preferencias.obtener(),

      categorias:
        this.preferencias.listarCategorias()
    })
      .subscribe({

        next: ({
          datos,
          categorias
        }) => {

          this.formulario =
            this.copiar(datos);

          this.formularioOriginal =
            this.copiar(datos);

          this.categorias.set([
            ...categorias,

            ...datos.categoriasFavoritas

              .filter(
                id =>
                  !categorias.some(
                    categoria =>
                      categoria.id === id
                  )
              )

              .map(id => ({
                id,
                nombre:
                  `Categoría #${id} (no disponible)`
              }))
          ]);

          this.cargando.set(false);
        },


        error: error => {

          this.error.set(
            this.mensaje(error)
          );

          this.cargando.set(false);
        }

      });
  }


  toggle<T>(
    lista: T[],
    valor: T,
    maximo = Infinity
  ): void {

    if (this.guardando()) {
      return;
    }

    this.exito.set('');

    const indice =
      lista.indexOf(valor);

    if (indice >= 0) {

      lista.splice(
        indice,
        1
      );

      return;
    }

    if (
      lista.length <
      maximo
    ) {

      lista.push(valor);
    }
  }


  seleccionarActividad(
    datos: ActualizarPreferenciasCliente,
    valor: string
  ): void {

    if (this.guardando()) {
      return;
    }

    this.exito.set('');

    datos.nivelActividad =
      valor;
  }


  seleccionarGrupo(
    datos: ActualizarPreferenciasCliente,
    valor: string
  ): void {

    if (this.guardando()) {
      return;
    }

    this.exito.set('');

    datos.tipoGrupo =
      valor;
  }


  private solicitudCategoria(): ActualizarPreferenciasCliente | null {
    if (!this.formularioOriginal || !this.formulario) return null;
    const solicitud = this.copiar(this.formularioOriginal);
    const datos = this.formulario;
    switch (this.categoriaActiva()) {
      case 0: solicitud.categoriasFavoritas = [...datos.categoriasFavoritas]; break;
      case 1: solicitud.presupuestoMaximo = datos.presupuestoMaximo; solicitud.duracionPreferidaMinutos = datos.duracionPreferidaMinutos; break;
      case 2: solicitud.horarioPreferido = [...datos.horarioPreferido]; break;
      case 3: solicitud.nivelActividad = datos.nivelActividad; solicitud.tipoGrupo = datos.tipoGrupo; break;
      case 4: solicitud.prioridades = [...datos.prioridades]; break;
      case 5: solicitud.restricciones = [...datos.restricciones]; break;
      default: return null;
    }
    return solicitud;
  }

  motivoBloqueoGuardado(): string {
    const datos = this.solicitudCategoria();
    if (!datos) return '';
    if (datos.horarioPreferido.length < 1 || datos.horarioPreferido.length > 2)
      return 'Selecciona uno o dos horarios en Horarios preferidos para poder guardar tus preferencias.';
    if (this.categoriaActiva() === 1) {
      const presupuesto = datos.presupuestoMaximo;
      const duracion = datos.duracionPreferidaMinutos;
      if (presupuesto !== null && (!Number.isFinite(presupuesto) || presupuesto < 0 || presupuesto >= 1e17))
        return 'Introduce un presupuesto válido, mayor o igual que cero.';
      if (duracion !== null && (!Number.isInteger(duracion) || duracion <= 0))
        return 'Selecciona una duración válida.';
    }
    return '';
  }

  puedeGuardar(): boolean {
    return this.categoriaActiva() !== null && !this.guardando() && !this.confirmarDescarte()
      && this.hayCambios() && !this.motivoBloqueoGuardado();
  }

  guardar(formularioValido = true): void {
    if (this.guardando() || this.confirmarDescarte()) return;
    if (!formularioValido) { this.error.set('Revisa el valor del presupuesto.'); return; }
    const motivo = this.motivoBloqueoGuardado();
    if (motivo) { this.error.set(motivo); return; }
    if (!this.puedeGuardar()) return;
    const solicitud = this.solicitudCategoria();
    if (!solicitud) return;
    this.error.set('');
    this.exito.set('');
    this.guardando.set(true);
    this.preferencias.guardar(solicitud).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: respuesta => {
        this.formularioOriginal = this.copiar(respuesta);
        this.formulario = this.copiar(respuesta);
        this.guardando.set(false);
        this.regresarAlResumen();
        clearTimeout(this.temporizadorToast);
        this.toastActualizado.set(true);
        this.temporizadorToast = setTimeout(() => this.toastActualizado.set(false), 4000);
      },
      error: error => {
        this.guardando.set(false);
        this.error.set(this.mensaje(error));
      }
    });
  }

  hayCambios(): boolean {

    if (
      !this.formulario ||
      !this.formularioOriginal
    ) {
      return false;
    }

    const solicitud = this.solicitudCategoria();
    if (!solicitud) return false;
    return (
      JSON.stringify(
        this.normalizar(
          solicitud
        )
      ) !==
      JSON.stringify(
        this.normalizar(
          this.formularioOriginal
        )
      )
    );
  }


  formatoDuracion(
    minutos: number | null
  ): string {

    if (!minutos) {
      return 'Sin preferencia';
    }

    const horas =
      Math.floor(
        minutos / 60
      );

    const restantes =
      minutos % 60;

    if (
      horas > 0 &&
      restantes > 0
    ) {
      return `${horas} h ${restantes} min`;
    }

    if (horas > 0) {
      return `${horas} h`;
    }

    return `${restantes} min`;
  }


  inicial(): string {

    const nombre =
      this.auth.usuario()
        ?.nombre
        ?.trim();

    return nombre
      ? nombre.charAt(0).toUpperCase()
      : 'S';
  }


  private normalizar(
    datos:
      ActualizarPreferenciasCliente
  ): ActualizarPreferenciasCliente {

    return {
      ...datos,

      categoriasFavoritas: [
        ...datos.categoriasFavoritas
      ].sort(
        (a, b) =>
          a - b
      ),

      horarioPreferido: [
        ...datos.horarioPreferido
      ].sort(),

      prioridades: [
        ...datos.prioridades
      ].sort(),

      restricciones: [
        ...datos.restricciones
      ].sort()
    };
  }


  private copiar(
    datos:
      ActualizarPreferenciasCliente
  ): ActualizarPreferenciasCliente {

    return {

      categoriasFavoritas: [
        ...datos.categoriasFavoritas
      ],

      presupuestoMaximo:
        datos.presupuestoMaximo,

      horarioPreferido: [
        ...datos.horarioPreferido
      ],

      duracionPreferidaMinutos:
        datos.duracionPreferidaMinutos,

      nivelActividad:
        datos.nivelActividad,

      tipoGrupo:
        datos.tipoGrupo,

      prioridades: [
        ...datos.prioridades
      ],

      restricciones: [
        ...datos.restricciones
      ]
    };
  }


  private mensaje(
    error: any
  ): string {

    return (
      error?.error?.detail ??
      error?.error?.mensaje ??
      error?.error?.message ??
      'No se pudieron procesar las preferencias. Inténtalo nuevamente.'
    );
  }

}
