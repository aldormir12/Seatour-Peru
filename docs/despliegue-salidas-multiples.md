# Integración y preparación del despliegue original

Este documento no ejecuta operaciones. La integración Git no actualiza imágenes,
contenedores ni bases de datos. No utilizar `validacion/restaurar.sh` contra la
instalación original: ese script solo admite una base temporal vacía.

## SQL pendientes en la base original

Aplicar antes de iniciar el backend nuevo, en este orden:

1. `sql/20261116_actividades_maritimas_tours.sql`: crea el catálogo extensible y
   sus cuatro opciones iniciales; añade una columna opcional, clave foránea e
   índice en `tours`. Los tours existentes quedan sin clasificar (`NULL`).
2. `sql/20261117_zona_maritima_el_nuro.sql`: sustituye la restricción
   `tours_zona_maritima_check` para admitir `EL_NURO`, conservando las cuatro
   zonas anteriores. No cambia las zonas ya asignadas ni sus coordenadas.

Ambos archivos delimitan su propia transacción con `BEGIN` y `COMMIT`. No
ejecutarlos con una transacción externa que se presuponga atómica para ambos.
El segundo requiere que exista la restricción original con ese nombre. Si el
esquema difiere, detenerse antes de aplicar; no eliminar restricciones a ciegas.
El primero no corrige estructuras preexistentes incompatibles por usar
`IF NOT EXISTS`: comprobar sus columnas, tipos y claves antes de repetirlo.

## Procedimiento seguro pendiente de autorización de ejecución

1. Identificar explícitamente contenedor `seatour-postgres-1`, base `seatour_db`,
   volumen original y usuario vigente, sin cambiar conexiones ni credenciales.
2. Crear un dump lógico nuevo y fechado con `pg_dump` compatible con PostgreSQL 17,
   en formato custom. Copiarlo fuera del contenedor, comprobar su código de salida,
   tamaño, listado con `pg_restore --list` y SHA-256. No reutilizar nombres de respaldo.
   Conservar también configuración privada y una copia inventariada de uploads fuera
   de Git. Para acreditar restaurabilidad, restaurar ese dump nuevo en una copia
   independiente en una etapa autorizada; listar el dump por sí solo no la garantiza.
3. Revisar en solo lectura `current_database()`, versión, definición de `tours`,
   restricción de zonas, catálogo de actividades si existe, y valores distintos de
   `zona_maritima`. Comparar con los SQL. Registrar conteos de usuarios, tours,
   salidas y reservas. Comprobar espacio y permisos DDL del usuario de despliegue.
4. En una ventana de mantenimiento autorizada, impedir escrituras concurrentes del
   backend original. Los `ALTER TABLE`, el índice y la validación de restricciones
   pueden bloquear `tours`; establecer límites de espera y detenerse ante bloqueos.
5. Ejecutar cada archivo de forma separada con `psql -X -v ON_ERROR_STOP=1`,
   indicando explícitamente el destino original ya verificado. Detenerse ante
   cualquier error; no continuar con el siguiente SQL ni desplegar el backend nuevo.
   Si falla el segundo, el primero puede haber confirmado: inspeccionar el estado
   antes de reintentar, sin restauraciones destructivas ni borrado automático.
6. Comprobar las cuatro actividades, columna opcional, índice, clave foránea y
   restricción de las cinco zonas; comparar los conteos previos. Ningún archivo
   actualiza usuarios, reservas, salidas, contraseñas o imágenes.
7. Solo después actualizar las imágenes y servicios originales en otra etapa
   autorizada. Conservar respaldos y el entorno de validación. La configuración
   original mantiene `ddl-auto=update`; no confiar en Hibernate para sustituir
   estos SQL ni para insertar las opciones del catálogo.

## Separación de validación y aplicación original

El Dockerfile original compila `src/` y usa el lanzador principal. El lanzador
`validacion/SeatourValidacionApplication.java` se copia únicamente desde el
Dockerfile de validación. Su cadena prioritaria que bloquea Live y pagos no se
incluye en el artefacto original. La autenticación y permisos de Live del código
principal permanecen en `SecurityConfig`; la instalación original usa sus propias
credenciales existentes. No copiar variables o lanzadores de validación al despliegue.

La integración no equivale a validar las últimas modificaciones: en esta etapa no
se ejecutan builds, pruebas, migraciones ni servicios. La validación funcional final
y la aplicación controlada de ambos SQL siguen siendo requisitos del despliegue.
