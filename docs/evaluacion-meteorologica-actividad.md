# Evaluación meteorológica informativa por actividad

## Consulta y autorización

`GET /api/salidas/{salidaId}/evaluacion-meteorologica`

Requiere JWT vigente de ADMIN u OPERADOR. ADMIN puede consultar cualquier salida
visible; OPERADOR únicamente las salidas asignadas a su cuenta. Se reutilizan
`SalidaProgramadaService.buscarPorId` y `buscarPropia`, incluida la visibilidad de
salidas demo. Una salida ajena al operador devuelve 404, como el flujo existente.
HEAD conserva estos mismos permisos y otros métodos no están autorizados en esta ruta.
El filtro de seguridad verifica la cuenta y rol actuales; el servicio también verifica
el rol antes de consultar datos o proveedores.

La ruta se protege antes de la regla pública `/api/salidas/**`. La respuesta lleva
`Cache-Control: no-store`, y la transacción es de solo lectura. No guarda evaluaciones,
reserva cupos, toma bloqueos de escritura, modifica estados ni emite notificaciones.

### Previsualización y presentación (bloque 4)

`GET /api/admin/salidas/evaluacion-meteorologica/previsualizacion?tourId=ID&fecha=AAAA-MM-DD&horaSalida=HH:mm:ss`

La previsualización requiere ADMIN, el rol que programa salidas. Comprueba el tour,
la fecha y la hora, consulta sus datos actuales y llama al mismo método privado de
evaluación que la consulta registrada. No crea entidades ni persiste datos. Devuelve
el mismo contrato, con `salidaId: null`. Las salidas ya guardadas siguen consultándose
por su identificador; el acceso del operador mantiene su comprobación de propiedad.

Angular incorpora un bloque compacto reutilizable `EvaluacionMeteorologica`:

- Cada fila del formulario múltiple consulta automáticamente al completar tour,
  fecha y hora. La vista conserva las tarjetas, colores y controles del formulario.
- En el detalle de salida asignada del operador, el botón «Consultar evaluación»
  consulta bajo demanda. Actualizar el listado en segundo plano o iniciar/completar
  una salida no genera otra petición meteorológica si no cambia su horario.
- Se muestran clasificación, motivo principal, viento máximo, oleaje máximo,
  visibilidad mínima, cobertura, fuentes y fecha de consulta. Los demás motivos y
  referencias están disponibles en un desplegable.
- Los estados de presentación son sin consultar/datos pendientes, carga, error,
  información insuficiente y evaluación disponible. La vigencia se revisa con el
  reloj compartido de `OceanService`; un resultado vencido deja de mostrar una
  clasificación favorable hasta actualizarlo.

Se esperan 450 ms después de cambiar los datos para evitar solicitudes por cada
edición. Las consultas anteriores se cancelan al cambiar los datos o desmontar el
bloque, y las respuestas fuera de contexto se descartan. El identificador de la fila
conserva el componente en la lista; cambiar recursos no afecta sus entradas.
`SalidasService` comparte únicamente solicitudes simultáneas idénticas de la misma
cuenta/rol. Al terminar, fallar o cancelarse se elimina esa entrada; no hay caché de
respuestas o errores terminados. El usuario puede actualizar o reintentar manualmente.

Este bloque no emite resultados al formulario ni participa en su validez, guardado,
disponibilidad, conflictos o cambios de estado. Todos sus botones son `type="button"`.
Los errores, la carga, los datos insuficientes o las condiciones menos favorables
son informativos y nunca bloquean guardar, iniciar o completar salidas. Las reglas
operativas existentes siguen aplicándose de forma independiente.

## Datos y clasificación

Se utilizan la actividad actual del tour (código del catálogo, sin analizar nombre o
descripción), su zona y duración, y la fecha/hora programadas de la salida guardada
o introducidas para la previsualización.
No se trata de una evaluación retrospectiva del recorrido real. Al cambiar la
clasificación del tour, las siguientes consultas usarán la nueva actividad; no se
crea un historial de evaluaciones en este bloque.

`PronosticoMarinoService` obtiene y combina Open-Meteo y Open-Meteo Marine para todos
los días del intervalo, en America/Lima y con final exclusivo, incluida la medianoche.
Se reutilizan sus comprobaciones de unidades, valores, cobertura y vigencia.
No se añade otra integración ni se utilizan servicios de reservas.

Las referencias generales son exactamente las que ya utilizaba Intelligence:

| Banda orientativa | Oleaje máximo | Viento máximo | Visibilidad mínima |
| --- | --- | --- | --- |
| Ideal | <= 1 m | <= 20 km/h | >= 8.000 m |
| Favorable | <= 1,5 m | <= 28 km/h | >= 5.000 m |

`CriteriosMarinos.GENERALES` contiene la comparación compartida. Intelligence mantiene
estas referencias fijas y todos sus pesos, filtros y desempates. La configuración de
la nueva evaluación no se inyecta en Intelligence.

Clasificaciones del nuevo contrato:

- `ORIENTATIVA_IDEAL`: todas las mediciones cumplen la primera banda.
- `ORIENTATIVA_FAVORABLE`: no cumplen la primera, pero sí la segunda.
- `MENOS_FAVORABLE`: alguna medición queda fuera de la segunda banda.
- `INDETERMINADA`: información parcial, desactualizada, ausente o insuficiente.

Las tres primeras requieren cobertura COMPLETO, todas las horas del recorrido
completas, los tres extremos válidos y una consulta vigente. Una medición parcial
favorable nunca basta para clasificar el recorrido como favorable. Los valores
recibidos se conservan, pero sus comparaciones se marcan `NO_EVALUABLE` si falta
información. `INDETERMINADA` tampoco significa que el recorrido sea desfavorable:
expresa que no hay base suficiente para concluir.

El DTO `EvaluacionMeteorologicaRespuesta` incluye:

- Identificadores de salida/tour, actividad (nullable), zona, fecha, hora, duración y ventana.
- Perfil aplicado, fundamento y referencias efectivas, para poder auditar la comparación.
- Clasificación y motivos concretos por medición, cobertura o datos de ubicación ausentes.
- Mediciones: extremos observados, unidad, operador de comparación, dos referencias y resultado.
- `datos`: el DTO `MejorOpcionRespuesta.Condiciones` existente, con estado, cobertura,
  horas esperadas/completas, fuentes, fecha de consulta, vigencia, zona horaria y unidades.
- `evaluadoEn` y alcance informativo. La fecha de consulta no es una supuesta fecha
  de emisión del modelo. DESACTUALIZADO conserva la vigencia local del bloque anterior.

Estas bandas son orientativas existentes, no límites de seguridad marítima ni una
autorización de navegación. La evaluación no modifica la operatividad de la salida.

## Perfiles y compatibilidad

Existen entradas iniciales para `AVISTAMIENTO_FAUNA_MARINA`, `PASEO_EMBARCACION` y
`PESCA_RECREATIVA`. Todas heredan las bandas generales: no se encontraron fundamentos
específicos en el repositorio que justifiquen inventar diferencias numéricas.

Los tours sin clasificación, con `OTRA_ACTIVIDAD` o un código de catálogo sin perfil
utilizan GENERAL. Una clasificación asignada que posteriormente quede inactiva se
conserva como dato del tour; no se reemplaza por inferencias. Los tours nuevos usan
su actividad seleccionada, con las mismas reglas de información suficiente. Los
tours antiguos sin zona o sin duración válida obtienen INDETERMINADA y el motivo,
sin inventar coordenadas ni una duración. No se modifica ningún tour al consultar.

Los perfiles se preparan mediante `ConfiguracionPerfilesMeteorologicos`, con el
prefijo `seatour.evaluacion-meteorologica.perfiles`. No se modifica ningún archivo
de configuración ni se habilitan diferencias específicas en este cambio.

Para una futura configuración fundamentada, las propiedades de cada entrada son:

```text
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].fundamento
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.ideales.oleaje-maximo-metros
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.ideales.viento-maximo-kmh
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.ideales.visibilidad-minima-metros
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.favorables.oleaje-maximo-metros
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.favorables.viento-maximo-kmh
seatour.evaluacion-meteorologica.perfiles[CODIGO_ACTIVIDAD].criterios.favorables.visibilidad-minima-metros
```

Debe mantenerse el código de catálogo en mayúsculas, usando la sintaxis de mapa
entre corchetes. Sin `criterios` se utiliza GENERAL. Un perfil con criterios requiere
un fundamento no vacío y ambas bandas; los valores deben ser finitos, no negativos
y ordenados (la banda ideal no puede ser más permisiva). La referencia documental
debe revisarse antes de introducir diferencias: una cadena de fundamento no equivale
a una validación técnica automática. La configuración solo afecta a esta nueva consulta.

No se ejecutaron pruebas, builds, migraciones ni servicios. Los SQL pendientes de
clasificación y El Ñuro permanecen intactos y sin ejecutar; el catálogo debe existir
en el esquema antes de utilizar esta versión, como ya exigía el bloque de clasificación.
El bloque 4 solo añade presentación en Angular y la consulta de previsualización;
no modifica Docker, infraestructura ni la lógica de programación múltiple.
