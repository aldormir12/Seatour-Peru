# Fiabilidad del pronóstico meteorológico y marítimo

Implementación en `feature/salidas-multiples`. Reutiliza `PronosticoMarinoService`,
`MejorOpcionRespuesta`, `OceanService` y los componentes existentes. No añade proveedores,
evaluaciones por actividad, alertas ni notificaciones.

## Zonas

Las cinco zonas de Angular tienen un código equivalente en Spring Boot, incluido
`EL_NURO` (`el-nuro`, -4.213, -81.173). Las otras coordenadas y códigos se conservan.
Los selectores de tours y plan del día reutilizan el catálogo de Angular.

El esquema versionado en `pruebas-rendimiento/estructura.sql` tiene la restricción
`tours_zona_maritima_check`, limitada a las cuatro zonas anteriores. Se prepara
`sql/20261117_zona_maritima_el_nuro.sql` para ampliarla, sin ejecutarlo. Antes de
aplicarlo se debe contrastar esa restricción con el esquema del entorno de destino.
Hasta aplicarlo, esa base todavía rechazará guardar tours en El Ñuro.
El SQL de clasificación `sql/20261116_actividades_maritimas_tours.sql` sigue pendiente e intacto.

## Recorrido y cobertura

Intelligence solicita datos desde la fecha de inicio hasta la última fecha ocupada
por el recorrido, en `America/Lima`. El fin es exclusivo: 23:30–01:30 incluye las
horas 23:00, 00:00 y 01:00; 23:00–00:00 requiere solo la hora 23:00.
Las consultas se hacen por día y proveedor: un día fuera de cobertura o un fallo
de Marine no elimina los datos válidos de otro día o de Weather.

Se comprueban los valores finitos, no negativos y sus unidades. Unidades ausentes
o diferentes a las esperadas se tratan como datos no disponibles, sin conversiones
implícitas. La temperatura puede ser negativa. Las series se alinean por fecha y
hora, no por posición; se admiten horas con segundos en cero.

- `COMPLETO`: todas las horas y mediciones requeridas están presentes.
- `PARCIAL`: hay datos útiles, pero faltan horas o mediciones.
- `NO_DISPONIBLE`: no hay mediciones utilizables en la ventana.
- `DESACTUALIZADO`: los datos recibidos han superado su vigencia local.

El backend mantiene los extremos recibidos (máximo oleaje/viento y mínima visibilidad),
pero solo marca completo si están las tres mediciones en todas las horas del recorrido.
El panel diario de Angular comprueba sus 24 horas y las seis variables que solicita:
oleaje, viento, visibilidad, temperatura marina, código meteorológico e indicador día/noche.
Las etiquetas de cada tour comprueban sus tres mediciones en la hora indicada;
no representan la cobertura de todo un recorrido.

## Fuente, fechas y vigencia

Los contratos incluyen fuentes consultadas (`Open-Meteo` y `Open-Meteo Marine`),
`consultadoEn`, `vigenteHasta`, cobertura y unidades. Las fuentes identifican los
proveedores consultados; no aseguran que ambos hayan respondido correctamente.
`consultadoEn` es la fecha de consulta, no la fecha de emisión o actualización del
modelo: los endpoints utilizados no suministran esa fecha de emisión.

Se usa una vigencia local de una hora desde la consulta para identificar información
retenida demasiado tiempo en pantalla. No es un criterio de seguridad marítima.
En las condiciones actuales (`current`), además se exige que la hora válida del dato
no tenga más de 90 minutos; una hora ausente o inválida impide presentarlo como vigente.
Las fechas se muestran en Lima y las mediciones con sus unidades. La visibilidad
se recibe en metros y se muestra en kilómetros donde ya existía esa presentación.

Un único reloj de Angular revisa la vigencia cada minuto, sin peticiones de red
adicionales. La caché de etiquetas sigue siendo de cinco minutos. El panel diario
permite actualizar manualmente; no se presenta un fallo como condiciones seguras.

No se modifican los pesos, umbrales ni desempates de Intelligence: el clima sigue
interviniendo solo cuando todas las opciones finalistas tienen cobertura completa.
Las etiquetas favorables se muestran únicamente con datos completos y vigentes.

## Archivos de este bloque

Backend (`src/main/java/com/seatour/seatour/`):

- `model/ZonaMaritima.java`
- `service/PronosticoMarinoService.java`
- `service/IntelligenceService.java` (ventana de consulta y texto de zonas)
- `dto/MejorOpcionRespuesta.java`
- `service/experiencias/PublicacionRespuestaService.java` (nombre de la nueva zona)

Angular (`seatour-frontend-angular/src/app/`):

- `services/ocean.service.ts`, `services/intelligence.service.ts`, `services/tours.ts`
- `components/admin-tours/admin-tours.ts` (lista de zonas)
- `components/ubicacion-tour/ubicacion-tour.ts`, `components/ubicacion-tour/clima-tour.ts`
- `components/dashboard-cliente/zonas-maritimas.ts`
- `components/dashboard-cliente/dashboard-cliente.ts` y `.html`
- `components/dashboard-cliente/pronostico-marino/pronostico-marino.ts` y `.html`
- `components/dashboard-cliente/mejor-opcion-hoy/mejor-opcion-hoy.ts` y `.html`
- `components/dashboard-cliente/recomendaciones/recomendaciones.ts` (lista de zonas)
- `components/dashboard-cliente/live-resumen/live-resumen.ts` (nombre de zona)

También este documento y el SQL pendiente de El Ñuro. No se ejecutaron pruebas,
builds, migraciones ni servicios. No se modificaron Docker, infraestructura,
reservas, estados de salidas ni programación múltiple.
