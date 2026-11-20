import { finalizarPruebaHttp } from '../../../testing/fixtures-http';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter, Router } from '@angular/router';
import { RegistroComponent } from './registro';
import { API_URL, AuthService } from '../../services/auth.service';

describe('Registro', () => {
  let http: HttpTestingController;
  let auth: AuthService;
  beforeEach(() => {
    TestBed.resetTestingModule();
    localStorage.removeItem('seatour_token');
    localStorage.removeItem('seatour_usuario');
    TestBed.configureTestingModule({ imports: [RegistroComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });
  afterEach(() => finalizarPruebaHttp(http, auth));

  it('valida campos vacios y confirmacion antes de enviar', () => {
    const fixture = TestBed.createComponent(RegistroComponent);
    const component = fixture.componentInstance;
    component.registrar();
    expect(component.formulario.touched).toBe(true);
    component.formulario.setValue({ nombre: 'Ana', apellido: 'Perez', correo: 'ana@example.com',
      password: 'secreto', confirmacion: 'distinta' });
    component.registrar();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('no coinciden');
    TestBed.inject(HttpTestingController).expectNone(`${API_URL}/usuarios`);
  });

  it('muestra correo duplicado y permite corregir sin envios simultaneos', () => {
    const component = TestBed.createComponent(RegistroComponent).componentInstance;
    component.formulario.setValue({ nombre: 'Ana', apellido: 'Perez', correo: 'ana@example.com',
      password: 'Secreto123', confirmacion: 'Secreto123' });
    component.registrar();
    component.registrar();
    TestBed.inject(HttpTestingController).expectOne(`${API_URL}/usuarios`)
      .flush({}, { status: 409, statusText: 'Conflict' });
    expect(component.error()).toContain('registrado');
    expect(component.cargando()).toBe(false);
  });
});
