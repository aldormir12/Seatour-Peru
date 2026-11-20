# Desarrollo local con Java, VS Code y DevTools

DevTools ya está declarado en `pom.xml` con scope `runtime` y `optional=true`.
DevTools observa los archivos compilados del classpath: guardar un `.java` sin
compilarlo no basta. VS Code debe producir el `.class` y DevTools reinicia el
contexto de Spring dentro del mismo proceso Java.

## Configuración de VS Code

1. Abre la carpeta raíz `SEATOUR`, donde está `pom.xml`.
2. Instala y habilita **Extension Pack for Java** (`vscjava.vscode-java-pack`),
   que incluye Language Support for Java de Red Hat y Debugger for Java.
   Usa un JDK 21 para el proyecto, como declara `pom.xml`.
3. En **Preferences: Open Workspace Settings (JSON)** utiliza:

   ```json
   {
     "java.configuration.updateBuildConfiguration": "interactive",
     "java.autobuild.enabled": true,
     "java.server.launchMode": "Standard",
     "java.debug.settings.hotCodeReplace": "never"
   }
   ```

   Estos valores ya están en `.vscode/settings.json`. Acepta la importación o
   actualización del proyecto Maven cuando VS Code la solicite y espera a que
   termine la carga de Java. El modo Standard permite compilar; Lightweight no.
   Hot Code Replace queda desactivado para usar el reinicio de DevTools también
   al añadir métodos, campos o cambiar la estructura de las clases.

4. Guarda los cambios con Ctrl+S. Auto Save es opcional; puedes activarlo en
   **File > Auto Save**. La compilación automática necesita archivos guardados
   y sin errores de compilación.

## Arranque recomendado

1. PostgreSQL debe estar disponible en `127.0.0.1:5433`, puerto publicado por el
   `compose.yaml` actual. Si está detenido, inicia solo la base con
   `docker compose up -d postgres`.
2. Conserva las credenciales y `SEATOUR_JWT_SECRET` en `.env`. La configuración
   de Java lee ese archivo sin copiar secretos a `launch.json`. La URL de la
   base se sobrescribe en este lanzamiento para usar el puerto del host; si
   utilizas otro PostgreSQL local, ajusta `env.SPRING_DATASOURCE_URL`.
3. Detén una sola vez el backend anterior que ocupe `8080`, incluido el proceso
   Java iniciado en segundo plano durante la resolución del proxy. No inicies
   dos backends a la vez.
4. En **Run and Debug**, selecciona **SeaTour local - DevTools** y pulsa F5
   (depuración) o Ctrl+F5 (sin depuración). Esta configuración lanza
   `com.seatour.seatour.SeatourApplication` con el classpath del proyecto Java,
   incluyendo DevTools y la salida compilada que gestiona VS Code.
5. Mantén el proyecto abierto. Al guardar Java, VS Code recompila y DevTools
   detecta los `.class`. El observador revisa cambios cada 2 segundos y espera
   1 segundo sin cambios antes del reinicio para agrupar escrituras.

El arranque normal de VS Code y la compilación automática realizarán la
compilación necesaria cuando tú los uses. No se ejecutaron en esta configuración.
No se necesita una tarea Maven periódica ni observar `src/main/java` directamente.
`spring-boot:run` por sí solo tampoco recompila continuamente las fuentes.

## Comprobación y diagnóstico

En el terminal deben aparecer `restartedMain` y `Started SeatourApplication`.
Después de una compilación válida, busca `Restarting due to ... class path changes`
y otro `Started SeatourApplication`. No hace falta parar y arrancar el proceso.

Si no sucede, revisa **Problems** para detectar errores Java, confirma que
`target/classes` recibe los `.class` actualizados y que el proyecto está en modo
Standard. En proyectos Maven la salida principal habitual es `target/classes`;
el lanzamiento usa el classpath resuelto por la extensión, sin fijar otra salida.
No uses Code Runner para ejecutar la clase principal. Si VS Code perdió la
importación, utiliza **Java: Reload Projects**; como último recurso,
**Java: Clean Java Language Server Workspace** y vuelve a abrir el proyecto.

La revisión se hizo sin compilar ni provocar un reinicio nuevo. El log existente
`.codex-tmp/backend-local-out.log` ya registra el 18 de octubre de 2026 a la
01:13:28 y 01:13:40 reinicios por cambios del classpath y posteriores arranques
correctos. Eso confirma el observador de DevTools del proceso anterior, pero
no constituye una prueba del nuevo lanzamiento de VS Code.

## Docker y producción

No se modificaron `pom.xml`, `Dockerfile`, `compose.yaml` ni las propiedades
generales de Spring. Las opciones del observador se aplican únicamente al
lanzamiento de VS Code. El plugin Maven de Spring Boot excluye DevTools del JAR
reempacado por defecto; Docker sigue ejecutando ese JAR mediante `java -jar`.
No se activa DevTools remoto ni se cambia el esquema o la lógica de negocio.

`.vscode/` ya está ignorado por Git: estos archivos se aplican a este equipo.
La configuración exacta del lanzamiento local es:

```json
{
  "version": "0.2.0",
  "configurations": [{
    "type": "java",
    "name": "SeaTour local - DevTools",
    "request": "launch",
    "mainClass": "com.seatour.seatour.SeatourApplication",
    "projectName": "seatour",
    "cwd": "${workspaceFolder}",
    "envFile": "${workspaceFolder}/.env",
    "env": {
      "SPRING_CONFIG_IMPORT": "optional:file:./.seatour-local/config/tunnel.properties",
      "SPRING_DEVTOOLS_RESTART_ADDITIONAL_PATHS": ".seatour-local/config",
      "SPRING_DATASOURCE_URL": "jdbc:postgresql://127.0.0.1:5433/seatour_db",
      "SERVER_PORT": "8080"
    },
    "vmArgs": "-Dspring.devtools.restart.enabled=true -Dspring.devtools.restart.poll-interval=2s -Dspring.devtools.restart.quiet-period=1s",
    "console": "integratedTerminal",
    "shortenCommandLine": "argfile"
  }]
}
```

## URL automática del QR con Quick Tunnel

Inicia Angular con `npm.cmd run start:tunnel`, ejecuta `iniciar-seatour-dev.bat`
y espera a que muestre la URL y confirme que publicó la configuración. Después
arranca **SeaTour local - DevTools**. El BAT no inicia Java, Angular ni Docker.

El helper `tools/iniciar-quick-tunnel.ps1` escribe
`.seatour-local/config/tunnel.properties` de forma atómica. Contiene la URL real
como `SEATOUR_PUBLIC_URL` y `seatour.reservas.url-publica`. La importación de Spring
lee ese archivo; no se transmite una variable de entorno de PowerShell al VS Code
que ya estaba abierto. La propiedad directa de reservas da prioridad al túnel
actual frente a un `SEATOUR_PUBLIC_URL` antiguo de `.env`.

El lanzamiento local añade `SPRING_CONFIG_IMPORT` y
`SPRING_DEVTOOLS_RESTART_ADDITIONAL_PATHS`, como muestra el JSON anterior. DevTools
observa solo la carpeta `config`; los logs y temporales quedan fuera de ella. Al
reabrir el BAT con otro dominio, el contexto de Spring se reinicia para importarlo.
Una JVM iniciada con el `launch.json` anterior necesita un arranque nuevo con F5
para incorporar inicialmente estas opciones. Espera siempre el arranque completo
y comprueba el origen HTTPS del log de `ComprobanteReservaService` antes de generar
comprobantes. Cambiar un archivo no cambia el entorno del proceso Java existente.

Los archivos temporales están ignorados por Git; la carpeta se conserva con
`.gitkeep`. El helper también publica `.seatour-local/public-url.env`, solo con
`SEATOUR_PUBLIC_URL`. La integración Docker utiliza la carpeta independiente
`.seatour-docker`, mediante `iniciar-seatour.bat`; ver el
[flujo Docker](despliegue-docker-url-publica.md). El BAT local no inicia Docker.
No se reescriben comprobantes ni correos históricos.

Consulta [el flujo del QR](qr-reserva-consulta-publica.md) para comprobar el enlace
desde el iPhone y conocer las limitaciones al cerrar o recrear un Quick Tunnel.

Referencias oficiales:
- [Spring Boot DevTools](https://docs.spring.io/spring-boot/reference/using/devtools.html).
- [Depuración Java en VS Code](https://code.visualstudio.com/docs/java/java-debugging).
- [Configuración del depurador Java](https://github.com/microsoft/vscode-java-debug/blob/main/Configuration.md).
