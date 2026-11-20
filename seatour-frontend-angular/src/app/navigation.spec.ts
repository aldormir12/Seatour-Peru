import { destinoTrasLogin, inicioPorRol } from './navigation';

describe('Destino después de autenticar', () => {
  it.each(['CLIENTE', 'OPERADOR', 'ADMIN'] as const)('elige el inicio de %s', rol => {
    expect(destinoTrasLogin(rol, null)).toBe(inicioPorRol(rol));
    for (const url of ['//example.com', 'https://example.com', '/login', '/app/admin/usuarios/otro']) {
      expect(destinoTrasLogin(rol, url)).toBe(inicioPorRol(rol));
    }
  });
  it('conserva una reserva pendiente y los filtros del mapa', () => {
    expect(destinoTrasLogin('CLIENTE', '/reservar/3')).toBe('/app/reservar/3');
    expect(destinoTrasLogin('CLIENTE', '/app/tours?tourId=8')).toBe('/app/tours?tourId=8');
    // La gestión de reservas antigua ya no es un destino admitido del operador.
    expect(destinoTrasLogin('OPERADOR', '/gestion/reservas')).toBe('/app/operador');
    expect(destinoTrasLogin('OPERADOR', '/app/operador/mis-salidas?fecha=2099-01-01'))
      .toBe('/app/operador/mis-salidas?fecha=2099-01-01');
  });
  it('rechaza destinos de otros roles', () => {
    expect(destinoTrasLogin('CLIENTE', '/app/admin')).toBe('/app/dashboard');
    expect(destinoTrasLogin('ADMIN', '/app/operador/reservas')).toBe('/app/admin');
    expect(destinoTrasLogin('OPERADOR', '/app/reservar/3')).toBe('/app/operador');
  });
});
