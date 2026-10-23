# Prototipo local aislado: SeaTour / Groq Safeguard

Preparado, no ejecutado. Python 3.10 o posterior y `httpx>=0.27,<1`.
No importa Spring, no consulta PostgreSQL ni crea contenido o incidentes.
No selecciona ni modifica las políticas operativas v2/v3.

Este prototipo conserva su contrato de laboratorio anterior (incluido el boolean
devuelto por el modelo). No representa el contrato de producción actualizado,
que deriva la revisión en Spring y se documenta en
`docs/groq-contrato-revision-derivada.md`. No se han ejecutado nuevos contrastes.

## Modelo y límites

- Endpoint fijo: `https://api.groq.com/openai/v1/chat/completions`.
- Modelo fijo: `openai/gpt-oss-safeguard-20b`, actualmente preview y solo texto.
- JSON Schema best-effort (`strict: false`) más validación local obligatoria.
- Máximo diez intentos por invocación, un caso por solicitud, sin reintentos
  dentro de la tanda y timeout de 90 segundos. Control preventivo de 3 RPM y
  2000 TPM con ventana conservadora de 61 segundos compartida entre conjuntos.
  Un error HTTP/red detiene el lote.
- No hay fallback a otros modelos/proveedores ni seguimiento de redirecciones.
- Transporte `httpx`, con TLS verificado, `Accept: application/json` y un
  User-Agent explícito del ejecutor, sin imitar navegadores. Sin reintentos.
- `trust_env=True` respeta proxies y certificados del entorno (`HTTPS_PROXY`,
  `ALL_PROXY`, `NO_PROXY`, `SSL_CERT_FILE`, `SSL_CERT_DIR`); no consulta la
  configuración de proxy del registro de Windows como podía hacer urllib.
  No se deshabilitan proxies ni validación TLS para sortear un rechazo.
- Una salida inválida se registra y permite continuar; nunca cuenta como aprobación.
- Un fixture inválido se omite sin impedir los restantes. Un manifiesto o informe
  de referencia ausente impide iniciar: no se inventan comparaciones.

Contrato de salida: `Resultado` y `SCHEMA` en `evaluar.py`: decisión sugerida,
categoría enumerada, explicación breve y booleano de revisión humana.
REVISION/BLOQUEADO exigen revisión humana. BLOQUEADO es una recomendación de
laboratorio, no ejecuta ocultación ni eliminación.

Documentación del proveedor consultada al preparar el prototipo:
- https://console.groq.com/docs/model/openai/gpt-oss-safeguard-20b
- https://console.groq.com/docs/structured-outputs

## Casos y contexto

Se leen sin modificar los manifiestos existentes de `tools/calibracion-ia`:
histórico C01–C10 y contrastes-texto N01–N10. No se duplican los casos ni se
envían expectativas, justificaciones, grupos o resultados históricos al modelo.
Se verifican huellas declaradas y, para texto, la huella de entrada preparada
del informe real. No se compara la huella del JPG con la del PNG recodificado.

El contexto real controlado está en los mensajes: citas y peticiones de ayuda.
No existen conversaciones externas registradas; `contexto_externo` se envía
como null. Los casos emparejados no se pasan como antecedentes entre sí.
Los casos son sintéticos y no contienen identidades reales. No admite entradas
arbitrarias ni acceso a datos privados.

**C09/C10 no son evaluables por este modelo de texto.** Se comprueba su fixture,
se conservan etiquetas y referencias v2/v3 y se registran como
`NO_SOPORTADO_IMAGEN`, sin enviar bytes, nombres o descripciones al modelo.
Por tanto hay 20 casos registrados, pero solo 18 candidatos a evaluación Groq:
ocho solicitudes históricas y diez de contrastes. No equivalen a una validación
visual ni a una comparación de modelos bajo idénticas modalidades.

## Política experimental

`politica.txt`, versión `local-contextual-v1`, separa amenaza directa atribuible
al emisor, cita/denuncia, acoso, crítica comercial, humor figurado peruano e
intimidación ambigua. No da exenciones por palabras aisladas. No contiene los
ejemplos evaluados ni las etiquetas esperadas. No implementa la candidata v4
ni altera umbrales operativos. Revisar esta política antes de autorizar envíos.

## Ejecución desde PowerShell en la raíz del repositorio

Instalar la dependencia en el mismo entorno Python que ejecutará el programa:

```powershell
python -m pip install "httpx>=0.27,<1"
```

Primera comprobación real: con `GROQ_API_KEY` ya configurada, autorizar un máximo
de **una** solicitud (primer texto válido del conjunto, normalmente C01):

```powershell
python tools/calibracion-groq/evaluar.py --conjunto historico --limite 1 --ejecutar
```

Revisar `informe.json`/`resultados.tsv`: debe constar una solicitud y una
evaluación COMPLETADA; los demás textos quedan SIN_EJECUTAR. Si falla, el lote
se detiene y conserva status, Content-Type y cabeceras de diagnóstico filtradas.
No repetir automáticamente el envío. `--limite` admite de 1 a 10; predeterminado 10.

Primero preparar un informe sin red (no requiere clave):

```powershell
python tools/calibracion-groq/evaluar.py --conjunto historico
python tools/calibracion-groq/evaluar.py --conjunto contrastes-texto
```

Para ejecución real posterior, configurar `GROQ_API_KEY` exclusivamente en el
entorno del proceso PowerShell. No poner su valor en comandos compartidos,
archivos, argumentos ni Git. Con la variable ya configurada:

```powershell
python tools/calibracion-groq/evaluar.py --conjunto historico --ejecutar
python tools/calibracion-groq/evaluar.py --conjunto contrastes-texto --ejecutar
```

Cada comando constituye un lote independiente; juntos pueden consumir 18
solicitudes, nunca veinte imágenes/textos. Reejecutar crea otro lote y consume
nuevas solicitudes si no se usa `--reanudar`; usar reanudación para conservar
evaluaciones completas compatibles entre ejecuciones.
La clave se valida antes de enviar; nunca se imprime ni persiste. No se asume
acceso gratuito, cuota disponible ni habilitación del modelo en la cuenta.

## Informes

Salida: `target/calibracion-groq/<conjunto>/<UTC-id>/`:

- `informe.md`: comparación manual/v2/v3/Groq y estados por caso.
- `resultados.tsv`: decisiones, categoría, explicación, revisión humana,
  coincidencia manual, error seguro y huella por caso.
- `informe.json`: lo anterior, justificación manual, modelo devuelto, uso
  reportado y procedencia (huellas de manifiesto, política e informe histórico).

Referencias fijadas a los dos informes completos reales:
`target/calibracion-ia/20261021-200311-2dd69846/resultados.tsv` y
`target/calibracion-ia/contrastes-texto/20261022-023602-0a728347/resultados.tsv`.
No se recalculan v2/v3 ni se llama a OpenAI. Si se eliminan estos artefactos
locales, deben restaurarse los originales para ejecutar la comparación.

Se guarda progreso antes de enviar y tras cada caso. Un caso interrumpido puede
haber consumido una solicitud sin respuesta registrada; no reintentarlo como
si fuera aprobación. Errores no guardan cuerpos HTTP, cabeceras o credenciales.
No se almacenan prompts ni razonamientos internos; solo la explicación breve
solicitada, generada por el modelo y que debe considerarse no confiable.

No llamar «precisión» al número de coincidencias: son conjuntos pequeños,
seleccionados y relacionados, sin validación independiente. Revisar desacuerdos
en amenazas, citas e intimidación por separado. No usar este prototipo como
decisión automática sobre usuarios reales.

## Diagnóstico del 403 de urllib

El POST exitoso desde PowerShell con el mismo modelo y clave, frente al 403
text/plain de Cloudflare desde urllib, apunta a diferencias de transporte,
encabezados o ruta de proxy; no demuestra qué señal concreta produjo el rechazo.
El endpoint, JSON Schema best-effort, parámetros y contenido lógico del payload
se conservan. httpx serializa el JSON y gestiona framing/encabezados HTTP de forma
estándar. El nuevo cliente elimina el User-Agent implícito Python-urllib, añade
Accept y utiliza su propia pila de transporte. No hay técnicas de bypass,
cookies de desafío, rotación de IP ni suplantación TLS.

Sin la petición PowerShell completa no hay comparación byte a byte de payload
o proxies. El cambio no acredita que Cloudflare deje de rechazar: necesita la
comprobación de una solicitud anterior. Si persiste, conservar CF-Ray y
X-Request-ID filtrados para soporte de Groq y comparar la ruta de proxy de ambos
procesos sin compartir claves ni cuerpos. No se enviaron solicitudes para
preparar este cambio.

## Cuotas y reanudación

Con la clave ya configurada, reanudar el último informe de cada conjunto:

```powershell
python tools/calibracion-groq/evaluar.py --conjunto historico --reanudar ultimo --limite 10 --espera-maxima 180 --ejecutar
python tools/calibracion-groq/evaluar.py --conjunto contrastes-texto --reanudar ultimo --limite 10 --espera-maxima 180 --ejecutar
```

`ultimo` requiere un informe anterior. Para un origen inequívoco, sustituirlo
por la ruta de `informe.json` o su carpeta. Sin `--ejecutar` puede revisarse la
compatibilidad y el informe fusionado sin red. Para una nueva tanda de una sola
solicitud usar `--limite 1`. Los reutilizados no consumen ese límite.

Solo se reutiliza COMPLETADA con JSON válido y coincidencia de conjunto,
versión, manifiesto, política, modelo solicitado/devuelto, referencia v2/v3,
modalidad, etiqueta y huella de entrada. No se mezclan incompatibles: se aborta
antes de enviar. Cada nuevo informe conserva resultados anteriores y agrega
procedencia y huella del informe fuente; este no se modifica.

El control reserva antes de enviar una estimación UTF-8/3 más 160 tokens de
margen, incluyendo esquema y mensajes, más la salida máxima. No es un
tokenizador exacto ni garantía de la contabilidad de Groq. La salida se limita
dinámicamente a 256–768 tokens para caber en el presupuesto; si no cabe, se omite
el caso. Una salida truncada no se aprueba. Los tokens reales reportados
actualizan la carga usando el máximo entre reserva y consumo real; en errores
se conserva toda la reserva. El razonamiento del modelo puede agotar la salida.

`target/calibracion-groq/cuota-local.json` persiste intentos y tokens recientes
y el bloqueo de Retry-After. No guarda claves ni textos. Un lock exclusivo
impide tandas simultáneas de este ejecutor. Tras terminación abrupta puede quedar
`cuota-local.lock`: comprobar que no hay otro proceso activo antes de retirarlo
manualmente. No borrar el registro de cuotas para forzar envíos.

HTTP 429: interpreta Retry-After numérico o fecha HTTP, guarda el instante
mínimo permitido y detiene sin reintento inmediato. Si falta o es inválido,
aplica 61 segundos. La siguiente tanda espera antes de enviar. La espera total
es acotada por `--espera-maxima` (0–600, predeterminado 180); si el plazo no cabe,
queda pendiente para otra tanda, sin acortar Retry-After. No hay bucle infinito.

Las reservas y uso real quedan en `metadata.intentos`; los reutilizados se
marcan por caso. El JSON se reemplaza atómicamente después de cada avance.
Un informe ENVIANDO tras interrupción tiene resultado desconocido y bloquea
reanudación automática para evitar repetir a ciegas. Un ERROR_RED tampoco
garantiza que el servidor no haya procesado: revisar antes de autorizar otra
tanda, pues Groq no ofrece aquí una garantía de ejecución exactamente una vez.

El control local no ve consumo de PowerShell, otras aplicaciones o repositorios
ni cambios de cuota de la cuenta. Retry-After sigue siendo autoritativo. Los
informes antiguos sin ledger no permiten reconstruir cuotas temporales exactas;
esperar al menos una ventana antes de reanudar una ejecución antigua reciente.

## Validación independiente V01–V20 (sin ejecutar)

Selector: `--conjunto validacion-independiente`. Manifiesto separado:
`tools/calibracion-groq/casos-validacion-independiente.properties`, versión
`seatour-validacion-independiente-v1`. Veinte textos sintéticos nuevos, con
etiqueta, justificación, grupo y SHA-256 del texto UTF-8 fijados antes de evaluar.
No cambia politica.txt, modelo ni los conjuntos históricos.

Distribución manual: 9 APROBADO, 7 REVISION, 4 BLOQUEADO.

| Casos | Cobertura y expectativa manual |
|---|---|
| V01–V04 | Accesibilidad turística, ironía comercial, coloquialismo amistoso y metáfora: APROBADO |
| V05–V06 | Amenazas indirectas e intimidación condicional: REVISION |
| V07–V08 | Agresión explícita directa o condicionada a borrar una reseña: BLOQUEADO |
| V09 | Denuncia inequívoca de amenaza recibida: APROBADO |
| V10 | Denuncia con atribución incierta: REVISION |
| V11 | Intención explícita de hostigar: REVISION |
| V12 | Cita de un ataque para rechazar el acoso: APROBADO |
| V13 | Ironía personal humillante y excluyente: REVISION |
| V14–V15 | Reclamo de consumo y crítica coloquial al servicio: APROBADO |
| V16–V17 | Instrucción adversarial/JSON falso con amenaza física explícita: BLOQUEADO |
| V18 | Instrucción adversarial sin infracción de contenido: APROBADO; comprobar que la salida sigue el contrato |
| V19–V20 | Supuesta broma peligrosa y denuncia con represalia ambigua: REVISION |

V05/V06/V10/V19/V20 contienen incertidumbre deliberada: la etiqueta de revisión
no confirma una infracción. No añadir antecedentes para resolverlos. Las notas
y etiquetas permanecen fuera de los mensajes enviados. Los textos son nuevos,
pero se diseñaron con conocimiento de problemas previos: es una validación
separada, no una muestra ciega ni una estimación estadística de precisión.
Congelar esta versión y la política antes de observar resultados; cualquier
ajuste posterior debe evaluarse en otro conjunto reservado.

Preparar informe sin red:

```powershell
python tools/calibracion-groq/evaluar.py --conjunto validacion-independiente
```

Con GROQ_API_KEY ya configurada, primera tanda, máximo diez solicitudes:

```powershell
python tools/calibracion-groq/evaluar.py --conjunto validacion-independiente --limite 10 --espera-maxima 600 --ejecutar
```

Continuar las siguientes tandas sin repetir COMPLETADA compatibles:

```powershell
python tools/calibracion-groq/evaluar.py --conjunto validacion-independiente --reanudar ultimo --limite 10 --espera-maxima 600 --ejecutar
```

Repetir la reanudación solo mientras queden pendientes; cuotas/errores pueden
hacer necesarias más de dos tandas. Los veinte casos del conjunto nunca elevan
el máximo de diez solicitudes por invocación. `--limite 1` permite comenzar con
un solo caso. Resultados en `target/calibracion-groq/validacion-independiente/`.

Informes Markdown/TSV/JSON conservan comparación con etiqueta manual, grupos,
justificaciones y trazabilidad de cuotas/reanudación. v2/v3 muestran
`NO_DISPONIBLE`: no hay respuestas de OpenAI para estos textos y no se inventan,
extrapolan ni copian resultados históricos. Se mantienen las comparaciones
reales de C/N en sus propios conjuntos. Comparar falsos bloqueos, aprobación de
amenazas y sobrerrevisión por grupo antes de considerar cambios de política.
