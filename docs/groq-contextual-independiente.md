# Servicio contextual Groq independiente

Estado: implementado y desconectado de los flujos públicos. No se ejecutaron
builds, pruebas ni solicitudes para esta entrega. No se agregan endpoints,
schedulers, repositorios, tablas ni migraciones. Tampoco sustituye el proveedor
OpenAI: es un bean separado sin implementar ProveedorModeracionIA.

## Configuración

- `GROQ_API_KEY`: exclusivamente entorno del proceso Spring Boot, no propiedad
  Spring, DTO, archivo .env del repositorio ni argumento de línea de comandos.
- `SEATOUR_GROQ_CONTEXTUAL_HABILITADO`: `false` por defecto.
- `SEATOUR_GROQ_CONTEXTUAL_MODELO`: `openai/gpt-oss-safeguard-20b` por defecto.
  Cambiarlo exige revisar soporte de JSON Schema best-effort y recalibración;
  nunca se elige otro modelo por fallback.
- `SEATOUR_GROQ_CONEXION_SEGUNDOS`: 5, rango efectivo 1–15.
- `SEATOUR_GROQ_LECTURA_SEGUNDOS`: 60, rango efectivo 1–90.

Con la clave configurada de forma privada en el entorno PowerShell, antes de
iniciar Spring Boot por el procedimiento habitual:

```powershell
$env:SEATOUR_GROQ_CONTEXTUAL_HABILITADO = 'true'
$env:SEATOUR_GROQ_CONTEXTUAL_MODELO = 'openai/gpt-oss-safeguard-20b'
```

Habilitar no origina llamadas: no hay llamadores conectados. Para desactivar,
establecer la primera variable en `false` y reiniciar. No hay interruptor de
acciones porque este servicio no tiene acciones ni acceso a ellas.

## Contrato interno

`ServicioContextualGroq.evaluar(ContextualDtos.Solicitud)` recibe texto y contexto
externo opcional explícito. No consulta BD ni añade antecedentes. No pasar
identidades, correos, claves u otros datos personales. No acepta fotografías.

`ContextualDtos.Resultado` incluye decisión sugerida, categoría enumerada,
explicación breve, revisión humana, modelo, versión/huella de política, fecha y
uso de tokens disponible. BLOQUEADO sigue siendo una sugerencia, no ocultación.
Se exige revisión humana para REVISION/BLOQUEADO. La explicación es texto no
confiable del modelo: no interpretarlo como HTML ni registrarlo automáticamente.

Se empaqueta una copia byte a byte de `tools/calibracion-groq/politica.txt` en
`src/main/resources/contextual-groq/politica.txt`, versión local-contextual-v1,
sin cambiar reglas. La huella SHA-256 del recurso se devuelve para trazabilidad.
La coincidencia de recursos se revisó mediante hashes; no implica validación
estadística de la política o sus resultados. Una revisión futura debe actualizar
ambas copias deliberadamente y recalibrar.

## HTTP y validación

RestClient y HttpClient JDK, endpoint HTTPS fijo de Groq, TLS normal, sin
redirecciones, sin clientes disfrazados de navegador, sin logs de cuerpo o
credenciales. User-Agent SeaTour-Contextual/1.0 y Accept application/json.
No se permite configurar una URL arbitraria que reciba la clave.

JSON Schema best-effort, más validación local estricta de campos, tipos,
enumeraciones, longitud y consistencia de revisión humana. Solo una elección,
finish_reason=stop, MIME JSON, modelo exacto solicitado y respuesta hasta 64 KiB.
Una respuesta truncada, negativa o inválida nunca devuelve aprobación por defecto.

Errores `FalloContextualGroq` con código seguro y `noAntesDe` opcional: apagado,
sin credencial, configuración/entrada inválida, presupuesto insuficiente, cuota,
429, autenticación/permisos, HTTP, red/timeout o respuesta inválida. No contienen
el error bruto del proveedor ni la excepción original. El futuro llamador debe
tratarlos como evaluación no disponible, nunca como aprobación.

## Cuotas y limitaciones

3 RPM y 2000 TPM fijos por instancia, reserva sincronizada antes de enviar y
ventana conservadora de 61 segundos después de finalizar. Las llamadas en vuelo
conservan reserva. El arranque comienza con 61 segundos de enfriamiento.
No hay esperas activas, cola, reintentos ni llamadas en segundo plano: se devuelve
CUOTA_LOCAL con la fecha más temprana para volver a intentar una nueva operación.
Esa fecha exige comprobar otra vez cuota, no garantiza disponibilidad.

Estimación UTF-8/3 + margen de 160 incluyendo mensajes/esquema, más salida máxima
adaptada entre 256 y 768 tokens. Rechazo previo si no cabe. No es un tokenizador
exacto ni garantía del cómputo de Groq. Se conserva la mayor carga entre reserva y
tokens reales; sin usage o ante error se mantiene la reserva completa. Una
salida corta puede truncar razonamiento: es error, no aprobación.

429 extiende bloqueo según Retry-After (segundos o fecha HTTP; 61 segundos si
falta/no es interpretable). No se reintenta ni duerme; el llamador recibe el
instante permitido. 401/403 se informan sin cambiar credenciales o transporte.
El backend no intenta eludir restricciones de Cloudflare. Este transporte Java
no ha sido verificado contra el proveedor en esta entrega.

La cuota es **en memoria/JVM**, sin modificar PostgreSQL. No coordina otros
procesos, instancias, el ejecutor Python ni PowerShell. Usar una sola instancia
y reservarle la cuota de la cuenta; no ejecutar calibraciones simultáneamente.
Los bloqueos largos de Retry-After no sobreviven a reinicio. Antes de conectar
flujos reales o varias instancias será necesario coordinar cuota y persistencia
de enfriamiento. No existe deduplicación persistente ni auditoría de resultados
en este bloque, y no se han alterado las existentes.
