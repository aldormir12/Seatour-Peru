# Bloque 4.3: compilación e integración técnica

22/10/2026. No se ejecutaron suites de pruebas, migraciones ni llamadas a proveedores.
No se arrancó SpringApplication ni se activaron IA o acciones automáticas.

## Resultados reales

| Verificación | Resultado |
| --- | --- |
| Java 21 / Maven local 3.9.16, `-o -Dmaven.test.skip=true compile` | BUILD SUCCESS. El primer intento de package compiló 262 fuentes Java sin errores; compile posterior confirmó clases actualizadas. |
| Angular `npm.cmd run build -- --configuration docker`, analytics desactivado | Correcto, salida 0. Es la configuración usada por el Dockerfile del frontend. |
| Hibernate 7.4.5.Final / PostgreSQL 17.11 | validate correcto para las 26 entidades, sobre localhost:5433/seatour_db, esquema public. |
| Conservación | Conteos de las 34 tablas previas iguales al inventario posterior a 4.2B; tabla contextual vacía. Siguen 4 publicaciones y 17 comentarios PUBLICADO; aviso_pendiente=false. |

No se compiló el objetivo Angular SSR/production con prerender: no es el objetivo
del Dockerfile y su prerender podría ejecutar lecturas HTTP. No se hizo SSR ni
prerender de datos públicos o privados en esta verificación.

## Corrección de integración

`seatour-frontend-angular/src/app/components/experiencias/comentarios-experiencia.ts`:
publicadas se tipaba como Record<number, ComentarioExperiencia> aunque empieza
vacío y sus entradas se eliminan. Se corrige a Partial<Record<...>> para representar
las claves ausentes. Desaparece NG8102 del acceso con fallback a null en la plantilla.
Sin cambio de lógica, plantilla, diseño ni contrato HTTP.

No se encontraron errores Java de compilación/imports en la integración. Los
DTO ADMIN coordinados, servicios, repositorios y componentes Angular compilaron.
Permanecen avisos fuera del alcance: imports no usados en cliente-live, optional
chains en operador-hoy y APIs Java deprecadas en imágenes/controlador de errores.
No se modificaron esos módulos.

## Validación del esquema sin efectos de arranque

Herramienta puntual creada en `.codex-tmp/ValidarEsquemaBloque43.java`, ejecutada
con target/classes y el classpath local de `.codex-tmp/backend-classpath.txt`.
Inicializa únicamente LocalContainerEntityManagerFactoryBean con paquetes model,
las estrategias de nombres de Boot instaladas y `hibernate.hbm2ddl.auto=validate`.
No carga SpringApplication, runners, schedulers, servicios IA ni el servidor HTTP.

La conexión JDBC añade `options=-c default_transaction_read_only=on`; se comprueba
SHOW transaction_read_only antes de validar. La contraseña se toma del entorno
(o se carga en el entorno del proceso desde su entrada local existente, sin
imprimirla). No se utiliza update/create/create-drop. Resultado:

```
HIBERNATE_VALIDATE_OK; ENTIDADES=26; BD=localhost:5433/seatour_db; ESQUEMA=public; SOLO_LECTURA=true
```

Esto acredita nombres y tipos de tablas/columnas esperados por Hibernate para
las entidades actuales, incluidas Groq y retención. No sustituye la auditoría de
CHECK/índices JDBC del 4.2B ni demuestra el wiring completo del contexto Spring.

## Incidencias del entorno y bloqueo de empaquetado

- El wrapper inicial falló antes de arrancar Maven. Se usó la distribución local
  cacheada, sin modificar mvnw ni descargar otra distribución.
- El primer build Angular encontró Access denied dentro del sandbox. Repetido
  fuera de ese límite, compiló correctamente; no se alteraron rutas ni estilos.
- `package` offline falla DESPUÉS de compilar, al resolver dependencias del
  maven-jar-plugin: file-management:3.2.0, maven-archiver:3.6.6,
  plexus-archiver:4.12.0 y commons-io:2.22.0 no están disponibles en la caché.
  No se descargaron, no se cambió pom.xml y no se certifica un JAR ejecutable nuevo.
  La compilación Java sí se completó mediante el objetivo compile.
- No se certifica inyección de todos los beans ni validación Spring Data de todas
  las consultas en un contexto completo: no se inició la aplicación. El arranque
  real incluye RolesIniciales, AdminInicial, AdicionalesIniciales y jobs ajenos a
  moderación que pueden escribir datos; ejecutarlos contravendría la restricción
  de conservar datos de este bloque. No se desactivaron ni rediseñaron esos módulos.

## Arranque preparado, NO ejecutado

Desde la raíz del proyecto, en una ventana posterior de arranque funcional,
configurar únicamente la sesión PowerShell. SPRING_DATASOURCE_PASSWORD y
SEATOUR_JWT_SECRET deben estar disponibles en ese proceso, sin imprimirlas ni
escribirlas en Git; el arranque desde java no carga .env automáticamente.

```powershell
$env:SPRING_DATASOURCE_URL='jdbc:postgresql://localhost:5433/seatour_db?currentSchema=public'
$env:SPRING_DATASOURCE_USERNAME='seatour_user'
$env:SPRING_JPA_HIBERNATE_DDL_AUTO='validate'
$env:SEATOUR_IA_HABILITADA='false'
$env:SEATOUR_GROQ_CONTEXTUAL_HABILITADO='false'
$env:SEATOUR_IA_ACCIONES_AUTOMATICAS='false'
$env:SEATOUR_IA_POLITICA_REVISADA='false'

# Alternativa local sin empaquetar: usa las clases compiladas y el classpath
# existente verificado en este equipo. No es un artefacto de despliegue portable.
$seatourRuntimeCp = (Get-Content -LiteralPath .codex-tmp/backend-classpath.txt -Raw).Trim()
java --class-path "target/classes;$seatourRuntimeCp" com.seatour.seatour.SeatourApplication `
  --spring.datasource.url=jdbc:postgresql://localhost:5433/seatour_db?currentSchema=public `
  --spring.jpa.hibernate.ddl-auto=validate `
  --seatour.experiencias.moderacion-ia.evaluacion-habilitada=false `
  --seatour.contextual-groq.habilitado=false `
  --seatour.experiencias.moderacion-ia.acciones-automaticas-habilitadas=false `
  --seatour.experiencias.moderacion-ia.politica-calibrada=false
```

Los argumentos explícitos impiden usar el update de la configuración base en ese
comando. application.properties permanece sin cambios. No se ejecutó el comando
de arranque; los inicializadores y trabajos deberán revisarse en la ventana
funcional autorizada. Para despliegue mediante JAR sigue pendiente completar el
empaquetado con sus dependencias disponibles, sin cambiar versiones del proyecto.

Archivos de fuente corregidos: únicamente comentarios-experiencia.ts.
Artefactos generados: target/classes y dist/seatour-frontend-angular; herramienta
puntual de validación y este documento. No cambian políticas, estados, SQL o datos.
