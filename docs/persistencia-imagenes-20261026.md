# Recuperación y persistencia de imágenes — 26 de octubre de 2026

## Causa comprobada

La ejecución local guardaba en `./uploads`, mientras Docker montaba el volumen
`seatour_uploads_data` en `/app/uploads`. Ambos backends consultaban las mismas
referencias en PostgreSQL, pero no los mismos archivos. No había un bind mount
entre ambas carpetas. `.dockerignore` excluye correctamente `uploads` del build:
reconstruir una imagen no migra los archivos guardados por el backend local.

El volumen de Docker, creado el 5 de octubre, seguía existiendo y conservaba
46 archivos: 20 tours, 15 embarcaciones y 11 experiencias. La carpeta local
contenía esos mismos archivos, con SHA-256 idénticos, más ocho experiencias
creadas el 22 de octubre. El respaldo de la reparación del 19 de octubre
documentaba la misma separación y una copia manual de 44 archivos. Copiar una
vez no resolvía las siguientes subidas locales.

Existe además un defecto independiente: `FotografiaPublicacionService.eliminar`
borraba físicamente el original después del commit aunque una evaluación IA
conservara `archivo_imagen`. Se añadió una comprobación de referencias históricas
para conservar esos originales. La limpieza de subidas revertidas se mantiene.

## Cambios

- Compose monta `./uploads` en `/app/uploads`, compartiendo el almacenamiento
  con la ejecución local desde la raíz del repositorio. `create_host_path: false`
  impide crear silenciosamente una carpeta vacía si falta el almacén.
- Las tres rutas internas se declaran explícitamente, incluida experiencias.
- PostgreSQL utiliza el volumen externo `seatour_postgres_data`: Compose exige
  que exista y no lo crea vacío ni lo elimina con `down`.
- `seatour_uploads_data` se conserva intacto como fuente de recuperación;
  el montaje activo de archivos pasa a ser la carpeta local consolidada.

En otro equipo se deben restaurar explícitamente la base y `uploads` antes de
arrancar. Un clon Git no incluye estos datos. Mantener respaldos de ambos;
no usar `down -v`, limpieza de volúmenes ni sincronizaciones que borren archivos.
En Windows con Docker Desktop se comprobó el acceso del usuario del backend al
bind mount. En otro host deben comprobarse los permisos antes de desplegar.

## Recuperación

No se reemplazaron archivos existentes ni se ejecutaron UPDATE/DELETE sobre
PostgreSQL. Se recuperaron para Docker, desde sus originales locales:

```
3332a369-bcfd-4d20-b526-73f2ebb5547f.jpg
4d53bb91-8fc4-431b-b807-47ce9c7a0f40.jpg
5b6f5cb7-7ace-43c4-9220-8769dfdefd71.png
9a19e2bb-d48c-4742-b076-f78298254d1e.jpg
b5086e58-1845-493b-b5af-bb71610da29d.png
bb40c68e-5171-48bf-87f7-823e040d60a8.png
f5297aa6-1359-423b-8b93-09f645c881aa.jpg
ffcb59c9-d229-4d01-92e4-8bf6efc02a8d.jpg
```

Pendiente: `ec860a44-8b2e-48c3-86a3-08edc83fcb5d.jpg`, evaluación IA 26,
publicación 9, fotografía histórica 21, solicitada el 22 de octubre a las
21:04:45 de Lima. Su referencia existe en el historial IA y no en la tabla
actual de fotografías. No apareció por nombre ni por SHA-256 en los originales
del repositorio, Descargas o Imágenes, ni por nombre en los archivos tar de
respaldos anteriores. El volumen de auditoría también está vacío. El código
anterior permitía borrar esta evidencia al retirar una fotografía; no hay
prueba suficiente para atribuir este archivo concreto a esa operación.
No se sustituyó por otra imagen ni se alteró su referencia histórica.

## Respaldos y auditoría

Antes de modificar se crearon en `backups/persistencia-20261026/`:

- `postgres.dump`: pg_dump completo en formato custom; índice validado con pg_restore.
- `host-uploads.tar.gz`: originales locales previos.
- `volume-uploads.tar.gz`: archivos originales del volumen Docker.
- `backend-anterior.jar`: ejecutable del contenedor anterior, antes de retirarlo.

`preparacion.json` conserva los inventarios y SHA-256, las referencias, los
conflictos y conteos/huellas de todas las tablas públicas. El script
`tools/auditar_persistencia_imagenes.py` permite preparar una consolidación
aditiva desde respaldos existentes y verificar después. No usar `preparar` para
reemplazar el inventario previo de esta intervención.

Fotos de perfil y QR de comprobantes se guardan como `bytea` en PostgreSQL;
no dependen del filesystem del backend. Las imágenes estáticas del frontend
pertenecen al build y se incluyen al reconstruirlo.

## Resultados comprobados

- Reconstrucción real de backend y frontend: correcta.
- `docker compose down` sin `-v`, seguido de `up -d --no-build --wait`:
  correcto; los tres servicios saludables y el mismo volumen PostgreSQL.
- 54 archivos idénticos por SHA-256 antes y después: 20 tours,
  15 embarcaciones y 19 experiencias. Ningún conflicto ni original sobrescrito.
- 31 rutas actuales respondieron HTTP 200 con contenido de imagen: 7 tours,
  5 embarcaciones y 19 fotografías de experiencias, incluidas las vistas
  administrativas protegidas. No se utilizó el endpoint de revelar evidencia,
  que sí escribe auditoría. La credencial de verificación solo existió en memoria.
- Todas las imágenes IA disponibles coinciden con su SHA-256 registrado.
- Las 35 tablas públicas conservaron sus conteos y huellas completas de filas;
  esto incluye las 5 fotos de perfil y los 15 comprobantes de reserva.
- Pruebas de Java: 3 correctas, 0 fallos/errores (arranque del contexto en H2,
  conservación de evidencia histórica y limpieza de fotografía sin evidencia
  después del commit). Los tests no usan PostgreSQL de producción.
- La única referencia sin archivo sigue siendo la imagen histórica detallada
  arriba; no hay nuevas referencias faltantes después del despliegue.
- Segunda recreación del backend: marcadores creados por UID 999 en las tres
  carpetas fueron visibles en Windows y sobrevivieron a `--force-recreate`.
  Se eliminaron exclusivamente los tres marcadores y se recargó Nginx.

Evidencia detallada: `verificacion.json`, `tests.log`, `build.log`, `down.log`,
`up.log` y `respaldos.sha256` en el directorio de respaldo.
