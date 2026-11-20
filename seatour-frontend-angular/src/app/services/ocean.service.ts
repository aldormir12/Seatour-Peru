import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { catchError, forkJoin, interval, map, of, timeout, Observable, shareReplay } from 'rxjs';
import { ZonaMaritima } from '../components/dashboard-cliente/zonas-maritimas';

export interface CondicionesOpenMeteo {
  current?: { time?: string; [variable: string]: number | string | null | undefined };
  current_units?: Record<string, string>;
}

interface PronosticoOpenMeteo {
  hourly?: { time: string[]; [variable: string]: (number | string | null)[] };
  hourly_units?: Record<string, string>;
}

export type CoberturaPronostico = 'COMPLETO' | 'PARCIAL' | 'NO_DISPONIBLE';
export type EstadoPronostico = CoberturaPronostico | 'DESACTUALIZADO';
export interface InformacionPronostico {
  cobertura: CoberturaPronostico;
  consultadoEn: string | null;
  vigenteHasta: string | null;
  fuentes: readonly string[];
  unidades: Readonly<Record<string, string>>;
}
export interface ResultadoPronostico extends InformacionPronostico {
  items: HoraMarina[];
  parcial: boolean;
  horasEsperadas: number;
  horasCompletas: number;
}

export interface HoraMarina {
  hora: string;
  oleaje: number | null;
  viento: number | null;
  visibilidad: number | null;
  temperaturaMar: number | null;
  condicion: string;
  codigoClima?: number | null;
  esDia?: boolean | null;
}

@Injectable({ providedIn: 'root' })
export class OceanService {
  private readonly http = inject(HttpClient);
  private readonly ahora = signal(Date.now());
  private readonly fuentes = ['Open-Meteo', 'Open-Meteo Marine'] as const;
  private readonly unidades = { oleaje: 'm', viento: 'km/h', visibilidad: 'm', temperaturaMar: '°C' };
  private readonly cacheEtiquetas = new Map<string, {
    expira: number; datos: Observable<ResultadoPronostico>;
  }>();

  constructor() {
    // Un reloj compartido actualiza la vigencia visible sin repetir consultas de red.
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      interval(60_000).pipe(takeUntilDestroyed()).subscribe(() => this.ahora.set(Date.now()));
    }
  }

  estado(datos: Pick<InformacionPronostico, 'cobertura' | 'vigenteHasta'>): EstadoPronostico {
    if (datos.cobertura === 'NO_DISPONIBLE') return 'NO_DISPONIBLE';
    const vence = datos.vigenteHasta ? Date.parse(datos.vigenteHasta) : NaN;
    return !Number.isFinite(vence) || vence <= Math.max(this.ahora(), Date.now())
      ? 'DESACTUALIZADO' : datos.cobertura;
  }

  etiquetaEstado(estado: EstadoPronostico): string {
    return { COMPLETO: 'Pronóstico completo', PARCIAL: 'Pronóstico parcial',
      NO_DISPONIBLE: 'Pronóstico no disponible', DESACTUALIZADO: 'Pronóstico desactualizado' }[estado];
  }

  fechaConsulta(fecha: string | null | undefined): string {
    return fecha && Number.isFinite(Date.parse(fecha))
      ? new Intl.DateTimeFormat('es-PE', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Lima' })
          .format(new Date(fecha)) : 'No disponible';
  }

  private numero(valor: unknown, unidad: string | undefined, esperada: string, negativo = false): number | null {
    return unidad === esperada && typeof valor === 'number' && Number.isFinite(valor)
      && (negativo || valor >= 0) ? valor : null;
  }

  pronosticoParaEtiqueta(zona: ZonaMaritima, fecha: string): Observable<ResultadoPronostico> {
    const ahora = Date.now();
    for (const [clave, entrada] of this.cacheEtiquetas) {
      if (entrada.expira <= ahora) this.cacheEtiquetas.delete(clave);
    }
    const clave = `${zona.id}:${fecha}`;
    const existente = this.cacheEtiquetas.get(clave);
    if (existente) return existente.datos;
    const datos = this.pronostico(zona, fecha).pipe(shareReplay({ bufferSize: 1, refCount: true }));
    this.cacheEtiquetas.set(clave, { expira: ahora + 5 * 60_000, datos });
    return datos;
  }
  pronostico(zona: ZonaMaritima, fecha: string) {
    const consultadoEn = new Date().toISOString();
    const params = {
      latitude: zona.latitud, longitude: zona.longitud, timezone: 'America/Lima',
      start_date: fecha, end_date: fecha
    };
    const consultar = (url: string, extras: Record<string, string>) =>
      this.http.get<PronosticoOpenMeteo>(url, { params: { ...params, ...extras } }).pipe(
        timeout(15000), catchError(() => of(null))
      );
    return forkJoin({
      weather: consultar('https://api.open-meteo.com/v1/forecast', {
        hourly: 'weather_code,is_day,wind_speed_10m,visibility', wind_speed_unit: 'kmh'
      }),
      marine: consultar('https://marine-api.open-meteo.com/v1/marine', {
        hourly: 'wave_height,sea_surface_temperature', cell_selection: 'sea'
      })
    }).pipe(map(({ weather, marine }) => {
      const w = weather?.hourly;
      const m = marine?.hourly;
      // Las 24 horas locales son esperadas; una respuesta truncada no es completa.
      const horas = Array.from({ length: 24 }, (_, h) => `${fecha}T${String(h).padStart(2, '0')}:00`);
      const numero = (datos: PronosticoOpenMeteo | null, campo: string, indice: number, unidad: string) =>
        this.numero(datos?.hourly?.[campo]?.[indice], datos?.hourly_units?.[campo], unidad,
          campo === 'sea_surface_temperature');
      const indiceHora = (horarios: string[] | undefined, hora: string) => horarios?.findIndex(t =>
        typeof t === 'string' && (t === hora || t === `${hora}:00`)) ?? -1;
      const items: HoraMarina[] = horas.map(hora => {
        const wi = indiceHora(w?.time, hora);
        const mi = indiceHora(m?.time, hora);
        return {
          hora, oleaje: numero(marine, 'wave_height', mi, 'm'), viento: numero(weather, 'wind_speed_10m', wi, 'km/h'),
          visibilidad: numero(weather, 'visibility', wi, 'm'),
          temperaturaMar: numero(marine, 'sea_surface_temperature', mi, '°C'),
          condicion: estadoClima(numero(weather, 'weather_code', wi, 'wmo code')),
          codigoClima: numero(weather, 'weather_code', wi, 'wmo code'),
          esDia: numero(weather, 'is_day', wi, '') === 1 ? true
            : numero(weather, 'is_day', wi, '') === 0 ? false : null
        };
      });
      const campos = (h: HoraMarina) => [h.oleaje, h.viento, h.visibilidad, h.temperaturaMar, h.codigoClima, h.esDia];
      const horasCompletas = items.filter(h => campos(h).every(v => v != null)).length;
      const disponibles = items.filter(h => campos(h).some(v => v != null));
      const cobertura: CoberturaPronostico = !disponibles.length ? 'NO_DISPONIBLE'
        : horasCompletas === horas.length ? 'COMPLETO' : 'PARCIAL';
      return { items: disponibles, parcial: cobertura !== 'COMPLETO', cobertura, horasCompletas,
        horasEsperadas: horas.length, consultadoEn: disponibles.length ? consultadoEn : null,
        vigenteHasta: disponibles.length ? new Date(Date.parse(consultadoEn) + 60 * 60_000).toISOString() : null,
        fuentes: this.fuentes, unidades: this.unidades } satisfies ResultadoPronostico;
    }));
  }
  consultar(zona: ZonaMaritima) {
    const consultadoEn = new Date().toISOString();
    const params = { latitude: zona.latitud, longitude: zona.longitud, timezone: 'America/Lima' };
    const consultar = (url: string, extras: Record<string, string>) =>
      this.http.get<CondicionesOpenMeteo>(url, { params: { ...params, ...extras } }).pipe(
        timeout(15000), catchError(() => of(null))
      );
    return forkJoin({
      weather: consultar('https://api.open-meteo.com/v1/forecast', {
        current: 'temperature_2m,weather_code,wind_speed_10m,visibility',
        temperature_unit: 'celsius', wind_speed_unit: 'kmh'
      }),
      marine: consultar('https://marine-api.open-meteo.com/v1/marine', {
        current: 'wave_height,sea_surface_temperature', cell_selection: 'sea'
      })
    }).pipe(map(({ weather, marine }) => {
      const normalizar = (datos: CondicionesOpenMeteo | null, campos: Record<string, string>) => {
        if (!datos?.current) return null;
        return { ...datos, current: { time: datos.current.time, ...Object.fromEntries(
          Object.entries(campos).map(([campo, unidad]) => [campo,
            this.numero(datos.current?.[campo], datos.current_units?.[campo], unidad, campo.includes('temperature'))])
        ) } };
      };
      const w = normalizar(weather, { temperature_2m: '°C', weather_code: 'wmo code', wind_speed_10m: 'km/h', visibility: 'm' });
      const m = normalizar(marine, { wave_height: 'm', sea_surface_temperature: '°C' });
      const valores = [w?.current, m?.current].flatMap(d => Object.entries(d ?? {})
        .filter(([k]) => k !== 'time').map(([, v]) => v));
      const cobertura: CoberturaPronostico = !valores.some(v => v != null) ? 'NO_DISPONIBLE'
        : w && m && valores.every(v => v != null) ? 'COMPLETO' : 'PARCIAL';
      // La hora de validez de current no es la hora de descarga. Datos actuales >90 min son obsoletos.
      const vencimientos = [w, m].filter(d => d && Object.entries(d.current).some(([k, v]) => k !== 'time' && v != null))
        .map(d => {
          const hora = d?.current.time;
          return hora && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(hora)
            ? Date.parse(`${hora}-05:00`) : NaN;
        });
      const limite = Math.min(Date.parse(consultadoEn) + 60 * 60_000,
        ...vencimientos.map(t => t + 90 * 60_000));
      return { weather: w, marine: m, cobertura, consultadoEn: cobertura === 'NO_DISPONIBLE' ? null : consultadoEn,
        vigenteHasta: Number.isFinite(limite) ? new Date(limite).toISOString() : null,
        fuentes: this.fuentes, unidades: this.unidades };
    }));
  }
}

export function estadoClima(codigo: unknown): string {
  if (typeof codigo !== 'number') return 'No disponible';
  const estados: Record<number, string> = {
    0: 'Cielo despejado', 1: 'Mayormente despejado', 2: 'Parcialmente nublado', 3: 'Nublado',
    45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna ligera', 53: 'Llovizna moderada',
    55: 'Llovizna intensa', 56: 'Llovizna helada ligera', 57: 'Llovizna helada intensa',
    61: 'Lluvia ligera', 63: 'Lluvia moderada', 65: 'Lluvia intensa',
    66: 'Lluvia helada ligera', 67: 'Lluvia helada intensa',
    71: 'Nieve ligera', 73: 'Nieve moderada', 75: 'Nieve intensa', 77: 'Granos de nieve',
    80: 'Chubascos ligeros', 81: 'Chubascos moderados', 82: 'Chubascos intensos',
    85: 'Chubascos de nieve ligeros', 86: 'Chubascos de nieve intensos',
    95: 'Tormenta', 96: 'Tormenta con granizo ligero', 97: 'Tormenta intensa', 99: 'Tormenta con granizo intenso'
  };
  return estados[codigo] ?? 'No disponible';
}
