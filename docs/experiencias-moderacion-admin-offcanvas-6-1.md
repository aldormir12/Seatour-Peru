# Off-canvas de moderación: bloque 6.1

La cabecera del contenedor reúne tipo de contenido, estado del incidente, Actualizar y la X existente. El detalle deja de presentar encabezado de página, enlace Volver y títulos duplicados. Primero muestra el texto actual, autor, fecha disponible y contexto; después explica el origen y ofrece información técnica plegada.

El origen usa `denunciasCiclo` y eventos de auditoría de origen IA cuyo ciclo coincide con el actual. Conserva los orígenes IA observados al paginar, reiniciándolos al cargar otro incidente o actualizarlo. No realiza solicitudes adicionales ni infiere ausencia de IA a partir de una página. Si faltan páginas o falla la auditoría, lo advierte. Sin evidencia suficiente muestra «Origen por confirmar». Las señales IA y denuncias se diferencian de la resolución administrativa: solo se muestra una infracción confirmada cuando así consta en la resolución del caso cerrado.

Limitaciones: la fecha disponible es la del registro del incidente, no la de creación del contenido; se etiqueta expresamente. El contexto usa extractos actuales y el comentario padre es la raíz del hilo. Los orígenes de páginas no consultadas no se reconstruyen. IDs, versiones y ciclos se conservan en Información técnica; las secciones existentes de IA, fotos, acciones, denuncias y auditoría mantienen su contenido, orden y paginaciones, incluidos sus datos técnicos propios.

Sin cambios en backend, contratos, permisos, rutas ni reglas de moderación. No se ejecutaron builds ni pruebas; queda pendiente validación visual en navegador.
