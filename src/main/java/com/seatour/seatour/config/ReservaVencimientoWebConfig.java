package com.seatour.seatour.config;

import com.seatour.seatour.service.ReservaVencimientoService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
public class ReservaVencimientoWebConfig implements WebMvcConfigurer {
    private final ReservaVencimientoService vencimientos;
    public ReservaVencimientoWebConfig(ReservaVencimientoService vencimientos) { this.vencimientos = vencimientos; }
    @Override public void addInterceptors(InterceptorRegistry registro) {
        registro.addInterceptor(new HandlerInterceptor() {
            @Override public boolean preHandle(HttpServletRequest peticion, HttpServletResponse respuesta, Object handler) {
                var ruta = peticion.getRequestURI().substring(peticion.getContextPath().length());
                boolean consulta = "GET".equals(peticion.getMethod()) && (ruta.startsWith("/api/salidas")
                        || ruta.startsWith("/api/reservas") || ruta.equals("/api/tours")
                        || ruta.startsWith("/api/intelligence"));
                boolean creacion = "POST".equals(peticion.getMethod()) && (ruta.equals("/api/reservas")
                        || ruta.startsWith("/api/intelligence/plan-dia/reserva"));
                if (consulta || creacion) vencimientos.depurar();
                return true;
            }
        }).addPathPatterns("/api/**");
    }
}
