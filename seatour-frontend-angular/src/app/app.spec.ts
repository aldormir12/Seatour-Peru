import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { provideRouter, Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { routes } from './app.routes';
import { estabilizarVista, finalizarPruebaHttp, prepararNavegadorPrueba } from '../testing/fixtures-http';
import { API_URL, AuthService } from './services/auth.service';

describe('App', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(async () => {
    TestBed.resetTestingModule();
    prepararNavegadorPrueba();
    localStorage.removeItem('seatour_token');
    localStorage.removeItem('seatour_usuario');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => finalizarPruebaHttp(http, auth));

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders the home at / and replaces it with only login at /login', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    fixture.detectChanges();
    await router.navigateByUrl('/');
    fixture.detectChanges();
    await estabilizarVista(fixture, http);
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('h1')?.textContent).toContain('Explora el norte');
    expect(compiled.querySelector('.hero-layout')).not.toBeNull();
    expect(compiled.querySelector('.hero-layout')!.nextElementSibling).toBeNull();
    expect(compiled.querySelector('app-login')).toBeNull();

    await router.navigateByUrl('/login');
    await estabilizarVista(fixture, http);
    expect(compiled.querySelector('app-login form')).not.toBeNull();
    expect(compiled.querySelector('.hero-layout')).toBeNull();
    expect(compiled.querySelector('.landing-navbar')).toBeNull();
    TestBed.inject(HttpTestingController).expectNone(`${API_URL}/tours`);
  });

  it('renders a direct navigation to /login without creating the home', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/login');
    await estabilizarVista(fixture, http);
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('app-login form')).not.toBeNull();
    expect(compiled.querySelector('app-inicio')).toBeNull();
    TestBed.inject(HttpTestingController).expectNone(`${API_URL}/tours`);
  });

  it('renders registro directly and updates session navigation after login and logout', async () => {
    const fixture = TestBed.createComponent(App);
    const router = TestBed.inject(Router);
    const http = TestBed.inject(HttpTestingController);
    const auth = TestBed.inject(AuthService);
    auth.limpiarSesionLocal();
    fixture.detectChanges();
    await router.navigateByUrl('/registro');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('app-registro input').length).toBe(5);
    await router.navigateByUrl('/');
    fixture.detectChanges();
    await estabilizarVista(fixture, http);
    expect(fixture.nativeElement.querySelector('.navbar-actions').textContent).toContain('Regístrate');
    auth.login('ana@example.com', 'secreto').subscribe();
    const token = `e30.${btoa(JSON.stringify({ exp: Date.now() / 1000 + 3600 })).replace(/=/g, '')}.firma`;
    http.expectOne(`${API_URL}/auth/login`).flush({
      id: 1, nombre: 'Ana', correo: 'ana@example.com', rol: 'CLIENTE', token
    });
    await router.navigateByUrl('/app/tours');
    await estabilizarVista(fixture, http, true);
    const nav = fixture.nativeElement.querySelector('app-reservas-nav') as HTMLElement;
    expect(nav.textContent).toContain('Ana');
    expect(nav.textContent).not.toContain('Regístrate');
    const logout = vi.spyOn(auth, 'logout');
    (nav.querySelector('button.logout-btn') as HTMLButtonElement).click();
    expect(logout).toHaveBeenCalledTimes(1);
    http.expectOne({ method: 'POST', url: `${API_URL}/auth/logout` })
      .flush(null, { status: 204, statusText: 'No Content' });
    await logout.mock.results[0].value;
    await estabilizarVista(fixture, http);
    expect(router.url).toBe('/');
    expect(fixture.nativeElement.querySelector('.navbar-actions').textContent).toContain('Iniciar sesión');
    expect(auth.estaAutenticado()).toBe(false);
  });
});
