import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { API_URL, AuthService } from '../app/services/auth.service';
import { vi } from 'vitest';

export const tarifasPrueba = [
  { tipo: 'NINO', nombre: 'Niño', edadMinima: 0, edadMaxima: 12, porcentajeDescuento: 30 },
  { tipo: 'ADULTO', nombre: 'Adulto', edadMinima: 13, edadMaxima: 59, porcentajeDescuento: 0 },
  { tipo: 'ADULTO_MAYOR', nombre: 'Adulto mayor', edadMinima: 60, edadMaxima: null, porcentajeDescuento: 20 }
];

export function prepararNavegadorPrueba(): void {
  // JSDOM no implementa matchMedia. Estas pruebas usan escritorio y movimiento
  // reducido; no prueban animaciones ni necesitan la Web Animations API.
  vi.stubGlobal('matchMedia', vi.fn((media: string): MediaQueryList => Object.assign(new EventTarget(), {
    media, matches: media === '(prefers-reduced-motion: reduce)', onchange: null,
    addListener: vi.fn(), removeListener: vi.fn()
  })));
}

// Solo lecturas auxiliares de las vistas reales. Login, logout, mutaciones y
// solicitudes específicas del caso se comprueban con expectOne en cada spec.
export function responderLecturasDeVista(http: HttpTestingController, cargarCatalogo = false): void {
  const respuestas: Record<string, object | null> = {
    '/notificaciones/no-leidas/contador': { noLeidas: 0 },
    '/categorias': [],
    '/tours': [],
    '/reservas/mis-reservas': [],
    '/reservas/tarifas': tarifasPrueba,
    '/intelligence/recomendaciones': [],
    '/intelligence/afinidades': [],
    '/intelligence/plan-dia': { items: [], precioTotalPorPersona: 0,
      duracionExperienciasMinutos: 0, horaInicioPlan: null, horaFinPlan: null },
    '/intelligence/mejor-opcion': { estado: 'SIN_SALIDAS', mejorZona: null,
      mejorVentanaHoraria: null, mejorTourSalida: null,
      condicionesMaritimas: { estado: 'NO_DISPONIBLE', oleajeMaximoMetros: null,
        vientoMaximoKmh: null, visibilidadMinimaMetros: null },
      disponibilidad: { disponible: false, cuposDisponibles: 0 }, insight: '' },
    '/usuarios/me/preferencias': { preferenciasConfiguradas: true, categoriasFavoritas: [],
      presupuestoMaximo: null, horarioPreferido: [], duracionPreferidaMinutos: null,
      nivelActividad: null, tipoGrupo: null, prioridades: [], restricciones: [] },
    '/usuarios/me/foto': null,
    '/live/salidas': [],
    '/salidas/mis-salidas': [],
    '/admin/modo-demo': { activo: false, simulacionMeteorologica: null },
    '/admin/dashboard': { desde: '2026-11-01', hasta: '2026-11-30', zonaHoraria: 'America/Lima',
      moneda: 'PEN', ingresosRegistrados: 0, pagosAprobados: 0,
      ocupacionPromedioPorcentaje: null, salidasConOcupacion: 0, salidasSinOcupacionCalculable: 0,
      puntualidadInicio: { salidasEvaluables: 0, salidasSinDatosEvaluables: 0,
        desviacionMediaMinutos: null, errorAbsolutoMedioMinutos: null },
      puntualidadCierre: { salidasEvaluables: 0, salidasSinDatosEvaluables: 0,
        desviacionMediaMinutos: null, errorAbsolutoMedioMinutos: null },
      demandaPorTour: [], ingresosPorTour: [], toursMayorDemanda: [], adicionalesMasVendidos: [], criterios: [] },
    '/experiencias': { publicaciones: [], pagina: 0, tamanio: 20, totalElementos: 0,
      totalPaginas: 0, haySiguiente: false }
  };
  // Una respuesta puede originar otra lectura (forkJoin, onboarding, etc.).
  // No se consumen URLs desconocidas: verify() sigue detectándolas.
  for (let ronda = 0; ronda < 10; ronda++) {
    let respondidas = 0;
    for (const [ruta, cuerpo] of Object.entries(respuestas)) {
      // Las pruebas de la portada prohíben cargar tours. Solo las vistas que
      // realmente usan el catálogo pueden activar esta respuesta auxiliar.
      if (ruta === '/tours' && !cargarCatalogo) continue;
      for (const req of http.match(r => r.method === 'GET' && r.url === `${API_URL}${ruta}`)) {
        req.flush(cuerpo);
        respondidas++;
      }
    }
    for (const url of ['https://api.open-meteo.com/v1/forecast', 'https://marine-api.open-meteo.com/v1/marine']) {
      // El pronóstico horario no es la consulta de condiciones actuales.
      for (const req of http.match(r => r.method === 'GET' && r.url === url && r.params.has('hourly'))) {
        req.flush({ hourly: { time: [] }, hourly_units: {} });
        respondidas++;
      }
    }
    if (respondidas === 0) return;
  }
  throw new Error('Las lecturas auxiliares no terminaron tras diez rondas');
}

export async function estabilizarVista<T>(fixture: ComponentFixture<T>, http: HttpTestingController,
    cargarCatalogo = false): Promise<void> {
  fixture.detectChanges();
  responderLecturasDeVista(http, cargarCatalogo);
  await fixture.whenStable();
  fixture.detectChanges();
  responderLecturasDeVista(http, cargarCatalogo);
  await fixture.whenStable();
}

export function finalizarPruebaHttp(http: HttpTestingController, auth?: AuthService): void {
  try {
    http.verify();
  } finally {
    // Incluso si verify falla, el siguiente caso recibe un inyector nuevo.
    // Usar referencias capturadas evita instanciar TestBed desde afterEach.
    try { TestBed.resetTestingModule(); }
    finally {
      auth?.limpiarSesionLocal();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  }
}
