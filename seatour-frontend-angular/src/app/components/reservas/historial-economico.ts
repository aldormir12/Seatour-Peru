import { MovimientoReserva } from '../../services/reservas.service';

interface ExtraHistorico {
  id: number; nombre: string; cantidad: number; precio: number; subtotal: number; cobro: string;
}
interface DetalleHistorico {
  pasajeros?: number[];
  extras?: ExtraHistorico[];
}
interface CambioHistorico { etiqueta: string; anterior: string; nuevo: string; }

const importe = (valor: number) => new Intl.NumberFormat('es-PE', {
  style: 'currency', currency: 'PEN', minimumFractionDigits: 2
}).format(valor);
const cobros: Record<string, string> = {
  POR_PERSONA: 'Por persona', POR_RESERVA: 'Por reserva', POR_UNIDAD: 'Por unidad'
};

// Lee exclusivamente el formato emitido por detalleEconomico(). Nunca evalúa código
// ni utiliza los datos actuales para reconstruir un movimiento del pasado.
function interpretar(texto: string): DetalleHistorico {
  if (typeof texto !== 'string' || texto.length > 100000) return {};
  const personas = /^Niños=(\d+); adultos=(\d+); adultos mayores=(\d+); pasajeros=(\d+); tarifa base=/.exec(texto);
  const pasajeros = personas?.slice(1).map(Number);
  const resultado: DetalleHistorico = {};
  if (pasajeros?.every(Number.isSafeInteger)) resultado.pasajeros = pasajeros;
  const lista = /; adicionales=\[(.*)\]; subtotal adicionales=\d+(?:\.\d+)?; total=\d+(?:\.\d+)?; moneda=PEN$/s.exec(texto);
  if (!lista) return resultado;
  if (!lista[1]) return { ...resultado, extras: [] };
  const registro = /ReservaAdicionalRespuesta\[adicionalId=(\d+), nombre=([^\r\n]*?), descripcion=[^\r\n]*?, tipoCobro=(POR_PERSONA|POR_RESERVA|POR_UNIDAD), cantidad=(\d+), precioUnitario=(\d+(?:\.\d+)?), subtotal=(\d+(?:\.\d+)?)\]/y;
  const extras: ExtraHistorico[] = [];
  let cursor = 0;
  while (cursor < lista[1].length) {
    registro.lastIndex = cursor;
    const dato = registro.exec(lista[1]);
    if (!dato) return resultado;
    const [id, cantidad, precio, subtotal] = [dato[1], dato[4], dato[5], dato[6]].map(Number);
    const nombre = dato[2].trim();
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(cantidad) || !Number.isFinite(precio)
        || !Number.isFinite(subtotal) || !nombre || /ReservaAdicionalRespuesta|(?:adicionalId|tipoCobro|precioUnitario)=/.test(nombre)
        || extras.some(extra => extra.id === id)) return resultado;
    extras.push({ id, nombre, cantidad, precio, subtotal, cobro: dato[3] });
    cursor = registro.lastIndex;
    if (cursor < lista[1].length) {
      if (lista[1].slice(cursor, cursor + 2) !== ', ') return resultado;
      cursor += 2;
      if (cursor === lista[1].length) return resultado;
    }
  }
  return { ...resultado, extras };
}

export function presentarMovimiento(movimiento: MovimientoReserva) {
  const antes = interpretar(movimiento.detalleAnterior);
  const despues = interpretar(movimiento.detalleNuevo);
  const cambios: CambioHistorico[] = [];
  const agregar = (etiqueta: string, anterior: string | number, nuevo: string | number) => {
    if (anterior !== nuevo) cambios.push({ etiqueta, anterior: String(anterior), nuevo: String(nuevo) });
  };
  if (antes.pasajeros && despues.pasajeros) {
    ['Niños', 'Adultos', 'Adultos mayores', 'Total de pasajeros'].forEach((etiqueta, i) =>
      agregar(etiqueta, antes.pasajeros![i], despues.pasajeros![i]));
  }
  if (antes.extras && despues.extras) {
    const anteriores = new Map(antes.extras.map(extra => [extra.id, extra]));
    const nuevos = new Map(despues.extras.map(extra => [extra.id, extra]));
    for (const id of new Set([...anteriores.keys(), ...nuevos.keys()])) {
      const a = anteriores.get(id);
      const n = nuevos.get(id);
      const resumen = (extra: ExtraHistorico) => `${extra.cantidad} × ${importe(extra.precio)} · Total ${importe(extra.subtotal)}`;
      if (!a || !n) {
        agregar((n ?? a)!.nombre, a ? resumen(a) : 'No incluido', n ? resumen(n) : 'No incluido');
        continue;
      }
      agregar('Nombre del adicional', a.nombre, n.nombre);
      agregar(`${n.nombre} · Cantidad`, a.cantidad, n.cantidad);
      agregar(`${n.nombre} · Tarifa`, importe(a.precio), importe(n.precio));
      agregar(`${n.nombre} · Importe`, importe(a.subtotal), importe(n.subtotal));
      agregar(`${n.nombre} · Forma de cobro`, cobros[a.cobro], cobros[n.cobro]);
    }
  }
  const motivos: Record<string, string> = {
    COBRO_ADICIONAL_SIMULADO: 'Aumento de importe', REEMBOLSO_SIMULADO: 'Reducción de importe',
    REVALORIZACION: 'Actualización de tarifas', SIN_AJUSTE: 'Sin diferencia de importe'
  };
  return {
    ...movimiento, motivo: motivos[movimiento.tipo] ?? 'Actualización de reserva',
    diferencia: Math.round((movimiento.totalNuevo - movimiento.totalAnterior) * 100) / 100,
    cambios,
    detalleIncompleto: !antes.pasajeros || !despues.pasajeros || !antes.extras || !despues.extras
  };
}
