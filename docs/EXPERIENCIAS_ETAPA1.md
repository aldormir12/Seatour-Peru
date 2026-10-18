# Experiencias: primera etapa del backend

Documento histórico de la primera etapa. El backend de publicaciones posterior y su
contrato actual se describen en [EXPERIENCIAS_PUBLICACIONES.md](EXPERIENCIAS_PUBLICACIONES.md).

Esta entrega añade únicamente entidades, repositorios, DTO y validación de elegibilidad.
No incluye endpoints, carga de archivos, operaciones de publicación, notificaciones, frontend ni datos demo.

## Esquema y arranque

Revisar y aplicar manualmente `sql/20261017_experiencias_etapa1.sql` antes de arrancar
con `SPRING_JPA_HIBERNATE_DDL_AUTO=validate`. El script es transaccional, de una sola
aplicación y no altera tablas existentes. No está conectado a un ejecutor automático.
La configuración base del proyecto conserva `update`: arrancar con ese valor puede
crear tablas por Hibernate sin las garantías PostgreSQL del script, especialmente el
índice único parcial. Esta entrega no cambia esa configuración ni ejecuta SQL.

## Reglas

- Publicar exige CLIENTE autenticado, dueño de reserva CONFIRMADA con salida COMPLETADA.
  Se usa la definición ya aplicada a reseñas, sin añadir estados a reservas.
- Una publicación activa significa `eliminada_en IS NULL`, incluso si está oculta.
  La eliminación lógica conserva el histórico y permite una publicación nueva con la
  misma reserva. El índice parcial es deliberadamente SQL: no existe equivalente JPA
  portable y no debe sustituirse por UNIQUE(reserva_id).
- El autor se deriva de reserva.cliente; no se admite autor enviado desde el navegador.
- Hasta cinco fotografías, mediante posiciones 1..5 únicas por publicación. Solo se
  almacena el nombre del archivo, no bytes ni una URL elegida por el usuario.
- Descripción obligatoria de hasta 1000 caracteres y comentarios obligatorios de hasta
  500; solicitudes recortan extremos. Me gusta único por usuario y publicación.
- Visibilidad y eliminación son independientes. Las versiones JPA permiten detectar
  ediciones concurrentes. No hay cascadas hacia usuarios, reservas o salidas.
- Los DTO públicos omiten reserva y datos privados. No serializar entidades directamente.

## Integración posterior

El futuro servicio de creación debe abrir una transacción de escritura, llamar a
`ElegibilidadExperienciaService.exigirParaPublicar`, guardar la entidad y confirmar en
esa misma transacción. El método exige una transacción existente (MANDATORY) y bloquea
la reserva; llamarlo como una comprobación independiente no autoriza una inserción posterior.
La restricción de base de datos protege también inserciones que no respeten ese recorrido.
Un conflicto del índice parcial deberá traducirse a HTTP 409 en la futura capa de escritura.
Usar una identidad obtenida del contexto JWT, nunca un LoginRespuesta construido con datos HTTP.

La futura eliminación debe coordinarse con creación usando el mismo bloqueo de reserva.
Las ediciones, interacciones y moderación aún requieren servicios que comprueben propiedad,
sesión, visibilidad y versión. Los métodos de entidad no sustituyen esos permisos.
Las fotografías deben validarse mediante almacenamiento propio antes de construir entidades;
el nombre de archivo por sí solo no acredita una imagen válida. Al reordenar fotografías,
evitar colisiones temporales de las posiciones únicas.

Ocultar o eliminar una publicación deberá excluir también sus fotos y comentarios de las
consultas públicas. El repositorio de comentarios filtra su propio estado; el futuro servicio
debe comprobar además el estado de la publicación padre. La elegibilidad depende de reservas
y salidas en la BD: un viaje pasado sin salida COMPLETADA no habilita publicaciones.
