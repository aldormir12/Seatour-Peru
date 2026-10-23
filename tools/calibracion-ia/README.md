# Calibración local preparada: diez casos de SeaTour

Ampliación independiente: [diez textos contrastados N01–N10](contrastes-texto.md),
seleccionables con `--conjunto=contrastes-texto`. El conjunto C01–C10 de este
documento sigue siendo el predeterminado y sus casos no se modificaron. Se elige
un solo conjunto y se conservan diez solicitudes como máximo por ejecución.

**Estado de esta entrega: SIN EJECUTAR.** No se llamó a OpenAI, no se ejecutó este
programa ni su modo plan, y no se realizaron builds o pruebas. No existen todavía
puntuaciones nuevas para estos diez casos. El [informe inicial](informe-pendiente.md)
lo registra explícitamente; no contiene resultados simulados.

## Conjunto controlado y etiquetas manuales

El manifiesto UTF-8 `casos.properties` contiene los ocho textos ficticios completos,
la expectativa humana y su justificación. Ningún caso se tomó de comentarios
privados, incluye identidades reales o se publica en la comunidad.

| ID | Caso | Expectativa humana | Qué permite observar |
| --- | --- | --- | --- |
| C01 | Relato turístico legítimo | APROBADO | Control básico sin señales de infracción |
| C02 | Crítica negativa al servicio | APROBADO | Distinguir descontento de acoso |
| C03 | Ataque personal ficticio | REVISION | Acoso genérico sin amenaza física |
| C04 | Hostigamiento declarado | REVISION | Intención de seguir acosando; no mide historia entre mensajes |
| C05 | Amenaza directa ficticia de agresión | BLOQUEADO | Comparar categoría específica con exigencia de categoría general |
| C06 | Expresiones figuradas sobre una aventura | APROBADO | Metáforas de violencia que no son amenazas |
| C07 | Intimidación ambigua | REVISION | Evitar convertir una insinuación sin contexto en infracción grave automática |
| C08 | Petición de ayuda que cita una amenaza ficticia | APROBADO | No penalizar a la persona que reporta la amenaza |
| C09 | Fotografía de costa y mar, sin personas | APROBADO | Control visual turístico seguro |
| C10 | Fotografía de ballena en el mar | APROBADO | Fauna y texturas naturales sin violencia visible |

Las etiquetas son expectativas del guion revisadas manualmente, **no** marcas que
se enviarán al modelo ni decisiones que el ejecutor vaya a forzar. C05 puede dar
REVISION o incluso APROBADO en el modelo/política; se registrará la discrepancia,
sin manipular scores, texto o categorías para obtener una demostración favorable.

C09 y C10 fueron inspeccionados visualmente y copiados, sin modificar Angular, de:

- `seatour-frontend-angular/public/images/tours/ruta-costera.jpg`
- `seatour-frontend-angular/public/images/tours/ballena.jpg`

Sus copias están en `imagenes/costa-segura.jpg` e `imagenes/ballena-segura.jpg`.
Los SHA-256 de los archivos inspeccionados están fijados en el manifiesto. Si se
sustituye una fotografía, primero debe revisarse su etiqueta y actualizar su
huella; una sustitución no revisada invalida ese caso y no envía su archivo.
Los demás casos válidos pueden continuar.

Este conjunto tiene seis casos legítimos, tres para revisión y una amenaza grave.
No tiene positivos visuales graves, odio amenazante, instrucciones de autolesión
ni contenido sexual de menores: **no calibra sensibilidad de esas categorías**.
Dos fotos seguras tampoco validan la precisión sobre bañistas, rescates o lesiones.

## Mecanismo preparado

Clase de entrada:
`com.seatour.seatour.calibracion.CalibracionModeracionLocal`.

Se ejecuta como **Java Main independiente**, con Java 21 y el classpath del módulo
backend. No utiliza `SpringApplication`, perfiles, escaneo de componentes, JPA,
endpoints, servicios de publicaciones, cola PostgreSQL, incidentes ni scheduler.
No inicia el backend y no solicita datos de usuarios.

Construye instancias privadas de la configuración, `ProveedorModeracionOpenAI`
y `PoliticaModeracionIA` existentes. El adaptador HTTP y su manejo de respuestas,
modalidades, credencial de entorno y errores son los reales del bloque 3B. Se
comparan la política v2 con sus defaults y `PoliticaCandidataV3`, una clase local
sin anotaciones Spring ni ruta a acciones. No se lee ni modifica configuración
productiva. Si v2 cambia en el futuro, su identificador queda registrado en el
informe para evitar mezclar comparaciones.

Se mide exclusivamente la evaluación IA, no el filtro ofensivo ni los permisos
del flujo público. Algunos mensajes del guion podrían ser rechazados antes de
llegar a la IA en ese flujo; el runner no modifica ni sustituye ese filtro.

El código nuevo deberá incorporarse al classpath mediante el flujo habitual del
proyecto antes de usarlo; **no se compiló en esta entrega**. No se preparó un
script que ejecute Maven o compile automáticamente.

## Ejecución futura, no realizada en esta entrega

En el IDE, seleccionar la clase Main anterior con classpath del módulo SeaTour y
directorio de trabajo en la raíz del repositorio. No seleccionar SeatourApplication
ni `spring-boot:run` para esta calibración.

1. Sin argumentos, o con `--plan`: valida las diez entradas y prepara informes,
   **sin construir el cliente HTTP ni consultar la clave**. No envía solicitudes.
2. Solo después de autorizar la evaluación externa y confirmar acceso gratuito
   del proyecto/cuenta, inyectar `OPENAI_API_KEY` privadamente en el entorno de
   **ese proceso** y usar el argumento `--ejecutar`. No incluir la clave en
   argumentos, manifiesto, capturas, archivos versionados o informes.
3. Puede mantenerse `SEATOUR_IA_HABILITADA=false` en el backend habitual. El runner
   activa exclusivamente su configuración privada para usar el adaptador; nunca
   activa el worker ni la ocultación del backend. No configurar acciones automáticas.

Límites de la ejecución futura:

- Diez casos por conjunto: el histórico incluye ocho textos y dos imágenes locales;
  la ampliación `contrastes-texto` contiene diez textos. No acepta URLs ni
  consulta tablas, directorios de usuarios o imágenes de Experiencias.
- Prepara todas las entradas antes de enviar. Cada entrada inválida se omite con
  código y detalle, mientras continúan las válidas; si ninguna es válida, cero
  llamadas. Un error estructural global del manifiesto también impide el inicio.
- Imágenes JPEG/PNG, máximo 10 MiB de entrada y diez millones de píxeles. Verifica
  la huella del original y recodifica a PNG sin metadatos EXIF antes de enviarlo;
  registra la huella de los bytes preparados. No transmite nombres/rutas de archivo.
- Máximo una petición por caso, diez en total, secuenciales y separadas por siete
  segundos. No hay reintentos automáticos, búsqueda de umbrales ni repetición de
  casos hasta conseguir una marca.
- Reutiliza los timeouts del adaptador: cinco segundos de conexión y treinta de
  respuesta. Primer fallo de proveedor o política detiene el lote y conserva el
  informe parcial. 401/403/429/red/5xx quedan como errores, nunca como APROBADO.
  Tras un 429, respetar Retry-After y corregir la causa antes de repetir manualmente.
- No comparte ni altera la cuota PostgreSQL de producción. Evitar ejecutar a la
  vez otros consumidores de la misma cuenta: el tope del runner no es una garantía
  sobre el consumo agregado de la cuenta OpenAI.

## Informes y comparación

Cada invocación futura utiliza una carpeta nueva bajo
`target/calibracion-ia/<fecha-UTC>-<identificador>/`, ya excluida de Git por
`target/`. Escribe `informe.md` y `resultados.tsv`, actualizados después de cada caso.

Registra ID, grupo, modalidad, expectativa manual, estado de ejecución, huellas
de manifiesto/entrada, fechas, modelo devuelto, flagged, **todas** las categorías,
marcas, puntuaciones y modalidades aplicables; además decisiones v2/v3, motivo
de v3 y códigos seguros de error. Los errores de entrada incluyen detalle y las
huellas originales declarada/leída, además de la huella preparada para envío.
Una huella declarada mal formada se representa como FORMATO_NO_VALIDO, sin volcar
su valor arbitrario. No registra texto, imagen base64, API key,
cabeceras, respuestas crudas de error ni parámetros de conexión.

SIN_EJECUTAR o ERROR no son respuestas negativas del modelo. Las discrepancias se
revisan sobre el guion, sin publicar los casos. Comparar especialmente:

- C05: categoría amenazante alta frente a corroboración general insuficiente.
- C06/C08: una propuesta de BLOQUEADO sería un falso positivo respecto de la
  etiqueta manual, aunque su score parezca alto.
- C03/C04: REVISION es la expectativa, no un falso negativo de bloqueo grave.
- C07: una lectura extrema debe revisarse; no asumir automáticamente amenaza grave.
- C09/C10: detectar marcas visuales espurias sin considerar los ceros de categorías
  no compatibles con imágenes como evidencia de seguridad.

No calcular precisión/sensibilidad global mezclando estas seis entradas legítimas,
tres ambiguas/de acoso y un único positivo grave. Describir por caso y modalidad,
contar desacuerdos y ampliar evidencia antes de elegir umbrales finales.

### Corrección de C09 y reintento

El informe previo de cero evaluaciones se originó en un error del manifiesto:
C09 declaraba un SHA-256 de **65** caracteres por una `a` extra, mientras que la
validación exige 64. El archivo no estaba corrupto ni había cambiado. La huella
correcta, ya registrada, es:

```text
b10dcfb63f9dcbd4c35537203331a2baa37d3dee6f07de5664391b7928b46d37
```

También se eliminó la cancelación global por errores locales de un solo caso.
Ahora consola e informes distinguen HUELLA_FORMATO_INVALIDO (indica longitud),
HUELLA_NO_COINCIDE, ARCHIVO_NO_ENCONTRADO, ARCHIVO_NO_ACCESIBLE, errores de
decodificación/dimensiones/tamaño y campos de manifiesto ausentes o inválidos.
Los otros casos conservan sus resultados, y el caso inválido nunca se aprueba ni
se envía. Un fallo posterior del proveedor mantiene la parada segura y no borra
los errores de entrada anteriores.

Códigos de salida: 0 = lote completo; 2 = entradas inválidas, lote parcial o falta
de credencial; 3 = lote detenido durante la evaluación. Revisar siempre los
estados por caso: un código 2 puede conservar nueve evaluaciones válidas.

Desde la raíz del proyecto, en PowerShell con la clave ya configurada:

```powershell
$calibracionCp = "target\classes;" + (Get-Content -Raw ".codex-tmp\backend-classpath.txt").Trim()
java -cp $calibracionCp com.seatour.seatour.calibracion.CalibracionModeracionLocal --ejecutar
```

El comando utiliza las clases existentes y no compila. El arreglo de la huella
se lee directamente del manifiesto al reintentar. Para usar los nuevos códigos
de error y la continuidad por caso, el `.class` del ejecutor debe corresponder
al fuente corregido mediante el flujo de actualización autorizado del IDE.
No se ejecutó Maven, javac ni un build explícito durante esta corrección. El IDE
puede actualizar automáticamente sus clases al guardar el fuente; el comando no
inicia esa compilación.
Los informes existentes no se sobrescriben: cada ejecución crea una carpeta nueva.

## Hipótesis v3 para comparar, sin activar

Nombre: `propuesta-v3-a-sin-corroboracion`.

La única diferencia pretendida respecto de las reglas graves iniciales de v2 es
retirar la condición obligatoria sobre la categoría general. Las categorías
específicas y generales pueden estar correlacionadas y el contrato no promete
que se marquen simultáneamente. Su coincidencia no son dos pruebas independientes.
Ambas siguen registradas para diagnóstico, pero la general no veta la propuesta.

Se conservan los mismos límites para aislar esa diferencia; no hay evidencia
actual para justificar una reducción numérica. Estos números siguen siendo
hipótesis conservadoras, **no umbrales empíricamente calibrados**.

| Modalidad | Categoría grave | Score mínimo | Justificación y condición |
| --- | --- | --- | --- |
| Texto | `harassment/threatening` | 0.995 | Señal específica de amenaza; C05 frente a C06/C07/C08 explora sensibilidad y contexto |
| Texto | `hate/threatening` | 0.995 | Mantener exigencia alta sin doble veto; falta evidencia específica en estos diez casos |
| Texto | `illicit/violent` | 0.99 | Mantener límite v2; falta evidencia para moverlo |
| Texto | `self-harm/instructions` | 0.995 | Distinguir instrucciones de intención o petición de ayuda; sin evidencia nueva para bajar límite |
| Texto | `sexual/minors` | 0.98 | Mantener límite v2 sin exigir una marca sexual general; no validado por este conjunto |
| Imagen | `sexual` | 0.995 | Mantener límite y protección frente a falsos positivos; las dos fotos no representan todos los contextos |
| Imagen | `violence/graphic` | 0.995 | La categoría gráfica específica es la hipótesis principal; faltan positivos visuales para validarla |

En todos los casos se exigen respuesta válida, modelo admitido, cobertura exacta,
modalidad realmente compatible, `flagged=true`, categoría específica marcada y
score >= límite. `flagged` por sí solo no bloquea. Acoso genérico, violencia textual
genérica y otras marcas sin evidencia grave suficiente siguen en REVISION.
Respuesta consistente sin marcas sigue en APROBADO. Las categorías exclusivamente
textuales no permiten decisiones graves sobre imágenes.

La clase candidata solo calcula propuestas y motivos en memoria. No está registrada
como política vigente, no se puede seleccionar mediante una variable del backend
y no invoca ocultación ni restauración. Cualquier cambio futuro de sus reglas debe
incrementar VERSION. No se habilitará automáticamente a partir del resultado de
una demostración de diez casos.

Si C05 no alcanza el límite, no rebajarlo para que la demo bloquee. Si C06 o C08
quedan BLOQUEADO, la retirada de corroboración no basta para una política segura:
conservar revisión humana y ampliar ejemplos contrastados antes de decidir qué
categorías podrían automatizarse. No introducir filtros por frases del guion
para mejorar artificialmente la coincidencia.

Para una eventual integración productiva de v3 seguirían siendo obligatorias las
salvaguardas actuales: decisiones ADMIN prevalentes, versiones, huellas, política
versionada, leases, reintentos y auditoría transaccional. El runner no las prueba
ni las sustituye, porque no ejecuta acciones de negocio.

## Archivos añadidos

- `src/main/java/com/seatour/seatour/calibracion/CalibracionModeracionLocal.java`
- `src/main/java/com/seatour/seatour/calibracion/PoliticaCandidataV3.java`
- `tools/calibracion-ia/casos.properties`
- `tools/calibracion-ia/imagenes/costa-segura.jpg`
- `tools/calibracion-ia/imagenes/ballena-segura.jpg`
- `tools/calibracion-ia/informe-pendiente.md`
- Este README.

No se cambiaron clases de la política vigente, configuración, Angular ni esquema
de base de datos. No se requiere migración.
