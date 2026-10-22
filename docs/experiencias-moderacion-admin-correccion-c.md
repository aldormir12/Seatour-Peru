# Corrección C: contenido y contexto de fotografías

Los incidentes de comentario y respuesta muestran primero texto afectado, autor y contexto breve del comentario raíz, si existe. La publicación asociada se conserva en un desplegable secundario con los datos reales del DTO.

La instancia de fotografías de `AdminModeracionInspeccion` solo se monta automáticamente para PUBLICACION. En comentarios y respuestas, el botón «Consultar fotografías del contexto» la monta tras una petición explícita. Cerrar ese acceso destruye la instancia y reutiliza la cancelación de descargas y revocación de URLs existentes. Cargar otro incidente o actualizar el detalle reinicia la apertura manual.

La instancia separada `seccion="ia"` sigue sin consultar fotografías. No cambian endpoints, paginación, permisos, decisiones ni acciones. Las fotografías de publicaciones mantienen su componente y visualización actual; no se implementa galería de miniaturas.

Se reúnen contenido, origen e Información técnica en una sola superficie, con separadores en lugar de tarjetas independientes. Las explicaciones largas sobre versiones, evidencia, alcance de auditoría y señales IA se conservan en Información técnica. La vista inicial mantiene estados cortos de origen incompleto y resolución administrativa. No se infiere origen IA desde una evaluación o una página vacía: sigue requiriendo eventos IA del ciclo actual.

Los registros de historiales, evaluaciones y categorías usan separadores sencillos en lugar de tarjetas anidadas, conservando datos y controles.

Limitaciones: las fotografías consultadas como contexto pertenecen a la publicación asociada, no constituyen evidencia específica del comentario. El contexto procede del contenido actual; no reemplaza la evidencia histórica. El origen puede quedar incompleto hasta consultar las páginas de auditoría correspondientes. No se ejecutaron builds ni pruebas; pendiente comprobación visual en navegador.
