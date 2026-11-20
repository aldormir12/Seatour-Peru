import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { API_URL, AuthService, RolUsuario } from './services/auth.service';
import { inicioPorRol } from './navigation';
import { estabilizarVista, finalizarPruebaHttp, prepararNavegadorPrueba } from '../testing/fixtures-http';

describe('Áreas por rol', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(() => {
    TestBed.resetTestingModule();
    prepararNavegadorPrueba();
    localStorage.removeItem('seatour_token');
    localStorage.removeItem('seatour_usuario');
    TestBed.configureTestingModule({ imports: [App], providers: [
      provideRouter(routes), provideHttpClient(), provideHttpClientTesting()
    ] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => finalizarPruebaHttp(http, auth));

  function login(rol: RolUsuario) {
    auth.login('ana@example.com', 'abc').subscribe();
    const token = `e30.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).replace(/=/g, '')}.firma`;
    http.expectOne(`${API_URL}/auth/login`).flush({
      id: 1, nombre: 'Ana', correo: 'ana@example.com', rol, token
    });
  }

  it.each(['CLIENTE', 'OPERADOR', 'ADMIN'] as const)('monta el layout de %s y rechaza áreas ajenas', async rol => {
    login(rol);
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    fixture.detectChanges();
    await router.navigateByUrl('/app');
    fixture.detectChanges();
    if (rol === 'CLIENTE') {
      // Dashboard y pronóstico usan las mismas URLs con parámetros distintos.
      // Cada consulta actual debe ocurrir exactamente una vez.
      http.expectOne(r => r.url === 'https://api.open-meteo.com/v1/forecast' && r.params.has('current'))
        .flush({ current: {}, current_units: {} });
      http.expectOne(r => r.url === 'https://marine-api.open-meteo.com/v1/marine' && r.params.has('current'))
        .flush({ current: {}, current_units: {} });
    }
    await estabilizarVista(fixture, http, true);
    expect(router.url).toBe(inicioPorRol(rol));
    const selector = rol === 'CLIENTE' ? 'app-private-layout' : rol === 'ADMIN' ? 'app-admin-layout' : 'app-operator-layout';
    expect(fixture.nativeElement.querySelectorAll(selector).length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('app-reservas-nav').length).toBe(rol === 'CLIENTE' ? 1 : 0);
    if (rol === 'CLIENTE') expect(fixture.nativeElement.querySelector('app-role-layout')).not.toBeNull();

    const propia = rol === 'CLIENTE' ? '/app/tours' : rol === 'OPERADOR' ? '/app/operador/mis-salidas' : '/app/admin/embarcaciones';
    await router.navigateByUrl(propia);
    // La administración de embarcaciones tiene su propia carga inicial.
    if (rol === 'ADMIN') {
      fixture.detectChanges();
      http.expectOne(`${API_URL}/admin/embarcaciones`).flush([]);
    }
    await estabilizarVista(fixture, http, true);
    expect(router.url).toBe(propia);

    const listado = rol === 'CLIENTE' ? '/app/mis-reservas' : rol === 'OPERADOR' ? '/app/operador/mis-salidas' : '/app/admin';
    await router.navigateByUrl(listado);
    fixture.detectChanges();
    if (rol === 'CLIENTE') http.expectOne(`${API_URL}/reservas/mis-reservas`).flush([]);
    await estabilizarVista(fixture, http, true);
    expect(router.url).toBe(listado);
    expect(fixture.nativeElement.querySelectorAll(selector).length).toBe(1);
    expect(fixture.nativeElement.querySelectorAll('app-reservas-nav').length).toBe(rol === 'CLIENTE' ? 1 : 0);
    for (const [dueno, ajena] of [
      ['CLIENTE', '/app/tours'], ['OPERADOR', '/app/operador/mis-salidas'], ['ADMIN', '/app/admin/usuarios']
    ]) {
      if (dueno === rol) continue;
      await router.navigateByUrl(ajena);
      await estabilizarVista(fixture, http, true);
      expect(router.url).toBe('/sin-acceso');
    }
  });

  it('protege enlaces directos y conserva parámetros de URLs antiguas', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/salidas?tourId=8');
    expect(router.url).toBe('/login?returnUrl=%2Fapp%2Ftours%3FtourId%3D8');
    // El detalle antiguo del cliente se abre ahora en el panel del listado.
    login('CLIENTE');
    await router.navigateByUrl('/reservas/7?creada=1');
    fixture.detectChanges();
    http.expectOne(`${API_URL}/reservas/mis-reservas`).flush([]);
    await estabilizarVista(fixture, http, true);
    http.expectOne(`${API_URL}/reservas/7`).flush({}, { status: 404, statusText: 'Not Found' });
    await estabilizarVista(fixture, http, true);
    expect(router.url).toBe('/app/mis-reservas?creada=1&reservaId=7');
  });

  it('expulsa la sesión perdida también con el perfil abierto', async () => {
    login('CLIENTE');
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    fixture.detectChanges();
    await router.navigateByUrl('/app/tours');
    await estabilizarVista(fixture, http, true);
    const boton: HTMLButtonElement = fixture.nativeElement.querySelector('[aria-label="Ver mi perfil"]');
    expect(boton).not.toBeNull();
    const dialogo: HTMLDialogElement = fixture.nativeElement.querySelector('dialog[aria-label="Mi perfil"]');
    expect(dialogo).not.toBeNull();
    // Solo se simula la API nativa ausente en JSDOM; el perfil real se monta.
    dialogo.showModal = vi.fn(() => { dialogo.open = true; });
    boton.click();
    expect(dialogo.showModal).toHaveBeenCalledTimes(1);
    expect(dialogo.open).toBe(true);
    await estabilizarVista(fixture, http, true);
    expect(fixture.nativeElement.querySelector('app-perfil-cliente')).not.toBeNull();
    auth.limpiarSesionLocal();
    await estabilizarVista(fixture, http, true);
    expect(router.url).toContain('/login?');
    expect(router.url).toContain('sesion=expirada');
    expect(fixture.nativeElement.querySelector('app-private-layout')).toBeNull();
  });
});
