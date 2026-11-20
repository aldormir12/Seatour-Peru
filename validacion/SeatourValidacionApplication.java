package com.seatour.validacion;

import com.seatour.seatour.SeatourApplication;
import com.seatour.seatour.security.ApiAuthenticationEntryPoint;
import com.seatour.seatour.security.JwtAuthenticationFilter;
import com.seatour.seatour.security.JwtService;
import com.seatour.seatour.service.UsuarioDetailsService;
import org.springframework.beans.factory.config.BeanFactoryPostProcessor;
import org.springframework.boot.ApplicationRunner;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
import org.springframework.context.annotation.Import;
import org.springframework.core.annotation.Order;
import org.springframework.core.env.Environment;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.ScheduledAnnotationBeanPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/** Solo se incorpora a la imagen temporal. No forma parte de src/main ni del arranque original. */
@SpringBootConfiguration
@EnableAutoConfiguration
@Import(SimulacionMeteorologicaValidacion.class)
@EntityScan("com.seatour.seatour.model")
@EnableJpaRepositories("com.seatour.seatour.repository")
@ComponentScan(basePackages = "com.seatour.seatour", excludeFilters = {
        @ComponentScan.Filter(type = FilterType.ASSIGNABLE_TYPE, classes = {
                SeatourApplication.class, ApplicationRunner.class, CommandLineRunner.class }),
        @ComponentScan.Filter(type = FilterType.ANNOTATION, classes = EnableScheduling.class)
})
public class SeatourValidacionApplication {
    public static void main(String[] args) {
        SpringApplication.run(SeatourValidacionApplication.class, args);
    }

    @Bean
    static BeanFactoryPostProcessor protegerValidacion(Environment env) {
        return beans -> {
            exigir(env, "spring.datasource.url", "jdbc:postgresql://postgres:5432/seatour_validacion_db");
            exigir(env, "spring.datasource.username", "seatour_validacion_user");
            exigir(env, "spring.jpa.hibernate.ddl-auto", "validate");
            exigir(env, "seatour.jwt.issuer", "seatour-validacion");
            exigir(env, "seatour.imagenes.directorio", "/validacion/uploads/tours");
            exigir(env, "seatour.embarcaciones.imagenes.directorio", "/validacion/uploads/embarcaciones");
            exigir(env, "seatour.experiencias.imagenes.directorio", "/validacion/uploads/experiencias");
            for (String propiedad : new String[] { "seatour.correo.habilitado",
                    "seatour.experiencias.moderacion-ia.evaluacion-habilitada",
                    "seatour.experiencias.moderacion-ia.acciones-automaticas-habilitadas",
                    "seatour.contextual-groq.habilitado" }) exigir(env, propiedad, "false");
            for (String propiedad : new String[] { "seatour.livekit.url", "seatour.livekit.api-key",
                    "seatour.livekit.api-secret", "spring.mail.username", "spring.mail.password" }) {
                exigir(env, propiedad, "");
            }
            for (String nombre : new String[] { "OPENAI_API_KEY", "GROQ_API_KEY",
                    "SEATOUR_ADMIN_EMAIL", "SEATOUR_ADMIN_PASSWORD" }) {
                if (!env.getProperty(nombre, "").isBlank()) throw new IllegalStateException("Credencial externa no admitida en validación: " + nombre);
            }
            // No se presupone la existencia de un procesador interno: si existe, se rechaza el arranque.
            if (beans.getBeanNamesForType(ScheduledAnnotationBeanPostProcessor.class, false, false).length != 0
                    || beans.getBeanNamesForType(ApplicationRunner.class, false, false).length != 0
                    || beans.getBeanNamesForType(CommandLineRunner.class, false, false).length != 0) {
                throw new IllegalStateException("Validación rechazada: se detectaron tareas automáticas o inicializadores.");
            }
        };
    }

    private static void exigir(Environment env, String propiedad, String esperado) {
        if (!esperado.equals(env.getProperty(propiedad))) {
            throw new IllegalStateException("Configuración de validación no admitida: " + propiedad);
        }
    }

    // El pago existente es simulado; se bloquea igualmente en este entorno desde el backend.
    @Bean
    @Order(0)
    SecurityFilterChain sinPagos(HttpSecurity http, JwtService jwtService,
            UsuarioDetailsService usuarios, ApiAuthenticationEntryPoint entryPoint) throws Exception {
        return http.securityMatcher("/api/reservas/*/pagos", "/api/live/**")
                .cors(org.springframework.security.config.Customizer.withDefaults())
                .csrf(csrf -> csrf.disable())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .requestCache(cache -> cache.disable())
                // Esta cadena tiene prioridad sobre la principal: también debe validar el JWT.
                .addFilterBefore(new JwtAuthenticationFilter(jwtService, usuarios, entryPoint),
                        UsernamePasswordAuthenticationFilter.class)
                .exceptionHandling(errors -> errors.authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler((request, response, exception) -> {
                            response.setContentType("application/json");
                            response.setCharacterEncoding("UTF-8");
                            if (request.getServletPath().startsWith("/api/live/")) {
                                response.setStatus(503);
                                response.getWriter().write("{\"codigo\":\"LIVE_DESHABILITADO_VALIDACION\",\"mensaje\":\"SeaTour Live no está habilitado en este entorno de validación\"}");
                            } else {
                                response.setStatus(403);
                                response.getWriter().write("{\"mensaje\":\"Acceso denegado\"}");
                            }
                        }))
                .authorizeHttpRequests(auth -> auth.anyRequest().denyAll()).build();
    }
}
