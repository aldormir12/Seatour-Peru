# Consulta pública del QR de reserva

## Estado previo

El comprobante generado al confirmar la reserva guardaba un PNG ZXing con texto
`SEATOUR:RESERVA:v1:ST-<32 hexadecimales>`. No contenía un enlace web. El código
aleatorio del comprobante ya era único y persistente. No se encontró un flujo de
lectura de ese código para consulta pública ni registro de asistencia por QR.
Confirmar, modificar y cancelar reservas siguen usando los servicios autorizados.

## Flujo implementado

Los nuevos comprobantes conservan código, tabla y ZXing existentes. El QR contiene
`<SEATOUR_PUBLIC_URL>/reserva/consulta#ST-...`. El correo también incluye ese enlace
para poder abrirlo desde el mismo teléfono donde se recibe. La cámara o lector QR
del teléfono debe reconocer URLs y permitir abrirlas en un navegador; SeaTour no
solicita acceso a cámara ni requiere instalar una aplicación.

Angular ofrece la ruta pública `/reserva/consulta`, adaptable a celular, sin login.
Consulta al abrir el enlace y ofrece actualización manual, fecha de consulta,
errores, reintento e introducción de código. Admite también el texto completo del
QR antiguo. Cambiar de código cancela la petición anterior y elimina el resultado
previo; un fallo al actualizar no deja visible un estado antiguo como si fuera nuevo.

`GET /api/publico/reservas/consulta` recibe `X-Reserva-Codigo` y ejecuta una consulta
proyectada en una transacción de solo lectura. Lee los valores actuales de reserva,
salida, tour y embarcación; no usa la instantánea del correo ni serializa entidades.
Devuelve únicamente tour, fecha, hora de salida de Perú, embarcación, cantidad de
pasajeros, estado de reserva, estado de salida y fecha de consulta. No carga ni
expone nombres de clientes, correos, documentos, pagos, desglose de edades, HTML
del comprobante ni identificadores de cliente/reserva.

La consulta no confirma reserva, pago, asistencia o embarque. El estado de salida
se muestra separado: una reserva confirmada no garantiza que la salida siga
programada. Los métodos públicos se limitan a GET/HEAD en esa ruta exacta; los
demás métodos de esa familia se deniegan. Los permisos existentes de reservas no
cambian. El código aleatorio proporciona acceso a lectura básica, no autorización
para operar sobre la reserva.

El fragmento no se envía al servidor de Angular y la API recibe el código en una
cabecera, sin incluirlo en URLs de petición o logs de acceso estándar. No se
registran códigos desde el código añadido. Respuestas correctas de API y ruta
Nginx usan no-store, no-referrer y noindex/nofollow. Spring Security conserva sus
cabeceras de caché en errores. El interceptor no adjunta JWT a esta consulta, por
lo que una sesión caducada no obliga a iniciar sesión para leer el QR.

## Túnel HTTPS de Cloudflare

Para configuración manual, definir `SEATOUR_PUBLIC_URL` con la URL HTTPS real del
túnel en el entorno del backend antes del arranque habitual. El flujo local automático
se describe a continuación. Debe ser el origen público del **frontend**, sin ruta,
parámetros ni fragmento. Se valida HTTPS; HTTP solo se admite en loopback para
desarrollo. No se deriva la URL del Host o de cabeceras enviadas por clientes.

Compose pasa la variable al backend. Sin ella, el valor local de Compose es
`http://localhost:<SEATOUR_PORT, 8088 por defecto>`; Java fuera de Compose usa
`http://localhost:4200`. Estos valores locales no sirven para abrir QR en otro
celular. Configurar el túnel para el puerto del frontend, que ya sirve Angular y
redirige `/api` al backend con las cabeceras de proxy existentes. La API Angular
es relativa al mismo origen HTTPS, sin contenido mixto ni hostname local en ella.
No hace falta un segundo túnel ni ampliar CORS para esta consulta del mismo origen.

### Integración automática local: Quick Tunnel y DevTools

1. Iniciar Angular con `npm.cmd run start:tunnel` desde `seatour-frontend-angular`.
2. Ejecutar `iniciar-seatour-dev.bat` y mantener la ventana abierta. El script
   `tools/iniciar-quick-tunnel.ps1` obtiene la URL real de los logs del proceso de
   Cloudflare que acaba de iniciar, la muestra para el iPhone y trata de copiarla
   al portapapeles. No requiere que Spring esté iniciado para obtener el dominio.
3. Después del mensaje de configuración publicada, iniciar **SeaTour local -
   DevTools** en VS Code. Las credenciales siguen en el `.env` existente; no hay
   que añadir ni actualizar `SEATOUR_PUBLIC_URL` manualmente.
4. Esperar el arranque completo de Spring. Comprobar en su consola el mensaje
   `Origen público configurado para nuevos QR y enlaces de reserva: ...`, que debe
   coincidir con la dirección mostrada en el BAT.

**Transferencia real entre procesos:** el helper publica atómicamente
`.seatour-local/config/tunnel.properties` con `SEATOUR_PUBLIC_URL` y la propiedad
`seatour.reservas.url-publica` apuntando al mismo origen HTTPS. El lanzamiento de
VS Code define `SPRING_CONFIG_IMPORT=optional:file:./.seatour-local/config/tunnel.properties`
y `SPRING_DEVTOOLS_RESTART_ADDITIONAL_PATHS=.seatour-local/config`. Spring importa
el archivo; DevTools observa esa carpeta y reinicia el contexto cuando cambia.
No se modifica la variable de entorno del VS Code abierto. `SEATOUR_PUBLIC_URL`
está disponible como propiedad de Spring importada; la propiedad directa de
reservas evita que un valor antiguo de esa variable en `.env` sustituya al túnel
vigente para los QR. Una sobreescritura explícita de `seatour.reservas.url-publica`
por argumentos/JVM/entorno sigue teniendo la precedencia normal de Spring.

La carpeta observada existe mediante `.gitkeep`; logs, bloqueo y temporales se
escriben fuera de ella para no causar reinicios por cada línea de Cloudflare.
La publicación reemplaza el archivo completo, sin que Spring lea una URL parcial.
Solo un lanzador puede usar la misma carpeta a la vez. Al terminar el proceso o
cerrarlo con Ctrl+C, el helper detiene su propio túnel y retira su configuración.
Sin el archivo, Spring vuelve a la configuración manual/local existente; no se
promete acceso público con el túnel cerrado. Si la ventana se mata abruptamente,
puede quedar el archivo anterior: el siguiente inicio del BAT lo invalida antes
de publicar un nuevo dominio. No generar comprobantes hasta ver la URL vigente
cargada en Spring.

**Cambio de URL:** cerrar el túnel y volver a ejecutar el BAT. Con el lanzamiento
actualizado ya activo, DevTools recarga el contexto al retirarse/publicarse el
archivo; esperar de nuevo el arranque completo y verificar el origen en el log.
Una JVM que arrancó antes de incorporar estas opciones de VS Code requiere un
nuevo arranque inicial con F5. No se recargan variables de entorno del sistema.

**Comprobación funcional posterior, a realizar por el usuario:** abrir la URL
mostrada en el iPhone. Después de una nueva confirmación de reserva mediante el
flujo habitual, comprobar que el enlace del correo y el QR apuntan al mismo origen
HTTPS seguido de `/reserva/consulta#ST-...`. Abrirlo debe mostrar únicamente los
campos públicos existentes. No reutilizar una reserva con comprobante antiguo
para verificar una URL nueva: esos comprobantes se conservan sin regenerarlos.

**Docker:** el mismo helper acepta `-Docker` y utiliza la carpeta independiente
`.seatour-docker`. El lanzador `iniciar-seatour.bat` carga su `public-url.env`,
recrea solo el backend con la URL y recarga Nginx. No utiliza DevTools ni requiere
Angular/Java locales. El flujo local anterior conserva `.seatour-local` y no
ejecuta Docker. Ver [despliegue Docker y comandos de verificación](despliegue-docker-url-publica.md).

No se inició un túnel, se cambió el `.env` real, se reinició ningún proceso ni se
realizaron pruebas o builds durante esta implementación. La captura, escritura
y recarga quedan pendientes de una comprobación funcional con el arranque descrito.

## Compatibilidad y limitaciones

- Los PNG/correos ya emitidos no se reescriben ni se reenvían. Un QR antiguo de
  texto no puede abrir automáticamente una URL desde una cámara; se puede pegar
  su texto o código en la nueva página de consulta.
- Un túnel temporal cambia de dominio al recrearse. Los QR ya emitidos con ese
  dominio dejarán de abrir si deja de estar disponible. Para QR duraderos se
  necesita un dominio/túnel estable. Publicar la URL vigente afecta a comprobantes
  nuevos, sin reparar automáticamente enlaces impresos ni modificar datos previos.
- Cualquiera que tenga el código/enlace puede consultar esos datos básicos.
  Se reutiliza la aleatoriedad del código existente; no se añaden caducidad,
  revocación ni una tabla de tokens. No se debe compartir el comprobante.
- La vista consulta al abrir y al actualizar, sin suscripción en tiempo real.
  La marca de tiempo permite identificar cuándo se obtuvo el estado.
- No se agregaron dependencias ni se modificaron tablas o datos existentes.
  Revisión estática de contratos, permisos, URLs, consultas y diff. No se
  ejecutaron builds, pruebas, lecturas QR físicas ni verificaciones contra el
  túnel o PostgreSQL; el comportamiento en ejecución queda pendiente de validar.
