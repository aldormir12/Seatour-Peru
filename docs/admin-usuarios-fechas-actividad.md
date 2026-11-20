# Fechas y actividad administrativa de usuarios

Alcance: ADMIN y OPERADOR. `GET /api/usuarios` mantiene su filtro de roles; no incorpora CLIENTES. Angular no cambia.

## Persistencia

`Usuario.fechaCreacion` y `Usuario.ultimoLoginExitoso` son `Instant` nullable, mapeados a `timestamp with time zone` (PostgreSQL `timestamptz`). No llevan DEFAULT ni backfill.

- `@PrePersist` registra creación solo para cuentas nuevas ADMIN/OPERADOR. Actualizar cuentas históricas no completa su fecha de creación.
- El controlador registra último login después de autenticar y generar el token. No se registra en fallos, bloqueo de intentos, `/me`, validación JWT o logout, ni para CLIENTES.
- El UPDATE de acceso es atómico y solo avanza el instante. Las escrituras ordinarias de la entidad no sobrescriben este campo.
- Los JWT, sus claims y los DTO de sesión se mantienen. Los campos administrativos se exponen en `UsuarioRespuesta`.

La configuración local existente usa `spring.jpa.hibernate.ddl-auto=update`: las columnas se crearán cuando arranque la aplicación con este modelo. No se ha arrancado ni modificado la base durante esta implementación.

Para entornos con cambios de esquema controlados, el DDL equivalente es:

```sql
BEGIN;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS fecha_creacion timestamptz NULL;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ultimo_login_exitoso timestamptz NULL;
COMMIT;
```

Este SQL es documentación, no un script ejecutado automáticamente. No utilizar `DEFAULT now()` al añadir las columnas ni rellenar históricos. NULL significa fecha desconocida, no que el usuario nunca haya ingresado.

## Respuesta administrativa

`UsuarioRespuesta` conserva sus campos previos y añade:

- `fechaCreacion`, `ultimoLoginExitoso`: instantes ISO-8601 o null; la futura interfaz debe convertirlos a America/Lima.
- `actividadSalidas`: solo OPERADOR, `{asignadas, completadas}`. Cuenta salidas actualmente asociadas a ese operador en todos los estados, sin demo. Completadas es el subconjunto con estado COMPLETADA. Sin salidas devuelve 0/0. No reconstruye asignaciones anteriores ni atribuye creación de salidas.
- `actividadModeracion`: solo ADMIN con eventos de origen ADMIN y su `actor_id`, `{eventos, ultimaActividad}`. Cuenta eventos de auditoría, no incidentes distintos ni sanciones. Sin eventos registrados devuelve null. No atribuye decisiones IA/SISTEMA al ADMIN ni representa una auditoría general.

El listado realiza una consulta de usuarios con su rol precargado y, cuando corresponden, dos consultas agregadas por grupos de IDs. No consulta salidas ni eventos dentro del mapeo de cada usuario. Los mismos campos se conservan en respuestas de consulta individual, creación y actualización, reutilizando el mapeo.

No se han ejecutado builds, pruebas, logins, actualizaciones retrospectivas ni DDL.
