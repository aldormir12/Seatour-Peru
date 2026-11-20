# Validación final de infraestructura de rendimiento

Auditoría operativa: **26/10/2026, 21:57 UTC**. Recursos host: **21:59 UTC**.

**Resultado: integridad e infraestructura verificadas dentro del alcance sin HTTP; no comenzar carga con los recursos actuales.** No se ejecutó ningún escenario k6, ni siquiera 5 VUs. No se iniciaron, reconstruyeron, detuvieron ni restablecieron servicios/datos durante esta validación. Se conservaron los recorridos y la observabilidad; se añadieron herramientas de auditoría y control previo, sin cambiar lógica funcional.

| Componente | Evidencia |
|---|---|
| Servicios | 3/3 activos y saludables según Docker; sus healthchecks existentes siguen funcionando por su cuenta |
| PostgreSQL | `seatour_perf_db`, `seatour_perf_user`, esquema de referencia válido; volumen `seatour_perf_postgres_data` |
| Uploads | Volumen `seatour_perf_uploads_data`, 308 archivos con SHA-256 exacto y marcador correcto; 288 evidencias IA corresponden a archivos |
| Datos | 20/20 reglas de integridad válidas, 13025 registros actuales, tres roles ficticios |
| Credenciales | Configuración efectiva igual a Compose; credenciales propias comparadas en memoria contra el principal, sin imprimirlas |
| Redes | Backend/PostgreSQL solo en privada interna; miembros exactos de ambas redes, sin contenedores principales; ingreso solo loopback 18080/15432 |
| Proveedores | OpenAI/Groq/LiveKit/SMTP sin credenciales utilizables, moderación y acciones automáticas desactivadas; red privada interna; Nginx efectivo cotejado con archivo fijo |
| Protección de destinos | 18 configuraciones inseguras rechazadas en memoria; k6 rechaza URL principal; exportador y scripts SQL fijan base/contenedores/volúmenes perf |
| k6 | Binario local 2.2.0, seis planes `inspect` y archivo `archive` válidos; 12 recorridos instrumentados dentro de `integral`, sin ejecutarlos |
| Catálogo actual | 110 clientes, 8 operadores, 2 administradores y 37 salidas exclusivas: recursos de datos suficientes para el plan 200; no acredita capacidad de hardware |
| Observabilidad | Contadores Windows disponibles; 3 muestras Docker y una lectura real de la consulta PostgreSQL del monitor, todas de solo lectura |
| Reportes | HTML/JSON por ejecución, regeneración y comparación probadas con muestras ficticias y etiquetadas; sin resultados de rendimiento reales |
| Tests offline | 4 generador/protecciones + 5 catálogo + 10 observabilidad = 19; sintaxis PowerShell comprobada |
| Principal | Identidad, inicio y montajes de sus contenedores iguales antes/después; no se consultaron registros de negocio ni se alteraron sus datos |

## Requisitos pendientes

1. **Recursos insuficientes:** RAM libre **1,03 GiB** de 11,33 GiB visibles; disco workspace libre **1,67 GiB**; CPU basal breve 31,3%. El control exige al menos 3 GiB de RAM libre, 10 GiB de disco y CPU <75%. Son mínimos orientativos: repetir antes de iniciar, sembrar y probar. Docker informa 5,45 GiB de RAM y 16 CPU lógicas; comprobar además espacio de su VHD, paginación y presión de memoria. No se limpiaron archivos ni se cambiaron límites automáticamente.
2. **El snapshot inicial ya avanzó:** notificaciones 2178 → 2298, coherente con el vencimiento de 120 reservas pendientes; hay 3 intentos de login operativos previos. La integridad actual permanece válida. Antes de comparar, renovar el lote aislado con semilla fija e instante actual, como indica la guía. Restaurar un instante antiguo no reinicia el reloj: pendientes con TTL de 15 minutos pueden vencer inmediatamente. No se modificaron datos para ocultar esta deriva.
3. **Integración HTTP pendiente por restricción expresa:** no se demostraron login, transacciones, subida/lectura HTTP ni el ciclo completo `k6 run` + recolector + resumen bajo carga. Se validaron las lecturas del monitor y el procesamiento de reportes por separado. La integración completa corresponde a la ejecución manual del equipo.
4. **Bloqueo externo sin sonda activa:** comprobado por configuración efectiva, claves, redes y proxy fijo. No se intentó conectar a proveedores ni se ejecutó `verificar.ps1`, que incluye HTTP y una sonda externa. No se atribuye a esta auditoría una prueba activa de egress.
5. **Live y moderación IA:** listado HTTP sin emisiones y consulta de historial sintético; no inferencia, tokens/medios LiveKit ni latencias de proveedores. Se mantienen las demás exclusiones de `K6.md`.
6. **Límites de observabilidad:** los reportes priorizan percentiles nativos de k6; fuentes aproximadas y muestras faltantes se marcan. CPU/RAM Windows son de toda la laptop; las estadísticas PostgreSQL incluyen scheduler y monitor. Los ejemplos sintéticos no son benchmarks.

## Repetición y guía

Ver [GUIA-MANUAL.md](GUIA-MANUAL.md) para inicio, siembra/restablecimiento, los cinco niveles individuales, informes y parada.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\pruebas-rendimiento\validar-final.ps1 -SoloOffline
# Con perf activo y un lote existente, añade la auditoría Docker/SQL de solo lectura:
powershell -NoProfile -ExecutionPolicy Bypass -File .\pruebas-rendimiento\validar-final.ps1
```

Ninguna variante lanza carga ni solicitudes HTTP. La auditoría informa recursos insuficientes sin confundirlos con fallos de integridad; la puerta previa a la ejecución manual es `comprobar-recursos.ps1 -Exigir`.

Evidencia local: `.local/k6/validacion-final/auditar.json`, `recursos.json`, `contratos.json`; pruebas de exportación en `.local/k6/observabilidad-validacion/`. Solo se escribieron archivos locales de validación/reportes y archivos temporales de tests offline. Las consultas SQL fueron de lectura dentro de `seatour-perf`; no se ejecutaron siembras, pruebas SQL de mutación ni llamadas a endpoints.
