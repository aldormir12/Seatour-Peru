import { RolUsuario } from './services/auth.service';
export function inicioPorRol(rol?: RolUsuario): string {
  return rol === 'ADMIN' ? '/app/admin' : rol === 'OPERADOR' ? '/app/operador' : '/app/dashboard';
}
export function reservasPorRol(rol?: RolUsuario): string {
  if (rol === 'ADMIN') return '/app/admin';
  return rol === 'CLIENTE' ? '/app/mis-reservas' : `${inicioPorRol(rol)}/reservas`;
}
// Retomar solo destinos conocidos del mismo rol, incluidos enlaces antiguos.
export function destinoTrasLogin(rol: RolUsuario, destino: string | null): string {
  if (!destino) return inicioPorRol(rol);
  if (/^\/experiencias(?:\/[1-9]\d*)?(?:[?#].*)?$/.test(destino)) return destino;
  destino = destino.replace(/^\/reservar\//, '/app/reservar/')
    .replace(/^\/salidas(?=[?#]|$)/, '/app/tours')
    .replace(/^\/mis-reservas(?=[?#]|$)/, '/app/mis-reservas')
    .replace(/^\/gestion\/reservas(?=[?#]|$)/, reservasPorRol(rol))
    .replace(/^\/reservas\//, `${reservasPorRol(rol)}/`);
  if (rol === 'CLIENTE') {
    destino = destino.replace(/^\/app\/mis-reservas\/([1-9]\d*)(?=[?#]|$)([^#]*)(#.*)?$/,
      (_, id: string, consulta: string, fragmento: string = '') => {
        const parametros = new URLSearchParams(consulta);
        parametros.set('reservaId', id);
        return `/app/mis-reservas?${parametros.toString()}${fragmento}`;
      });
  }
  const patron = rol === 'CLIENTE'
    ? /^\/app\/(dashboard|tours|rutas|mis-reservas|reservar\/\d+)(?:[?#].*)?$/
    : rol === 'ADMIN'
      ? /^\/app\/admin(?:\/(usuarios|tours|categorias|salidas|embarcaciones))?(?:[?#].*)?$/
      : /^\/app\/operador(?:\/mis-salidas(?:\/\d+)?)?(?:[?#].*)?$/;
  return patron.test(destino) ? destino : inicioPorRol(rol);
}
