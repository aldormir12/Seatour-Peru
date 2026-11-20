# Vistas de Moderación ADMIN

El listado protegido `GET /api/admin/experiencias/incidentes` incorpora el parámetro opcional `pendientes=true` (por defecto `false`). Aplica `estado IN (ABIERTO, EN_REVISION)` en la consulta JPA ejecutada en PostgreSQL, antes del conteo y la paginación. Combinar `pendientes=true` con `estado` devuelve 400. Los contratos previos siguen funcionando. No requiere migración.

Las vistas Pendientes, Todos y Resueltos cambian únicamente el criterio de estado y vuelven a página 0. Conservan y aplican los valores de tipo, origen y fechas del formulario, con su validación habitual. Todos significa todos los estados dentro de esos filtros. El selector manual incluye Pendientes; elegir un estado individual sustituye ese criterio. El indicador activo representa los filtros aplicados, no los cambios pendientes del formulario.

Los filtros se conservan en los parámetros de la URL y en los enlaces existentes al detalle. No se filtra ni combina contenido descargado en Angular.

Estadísticas abre un diálogo modal nativo con los estilos del modal SeaTour y consulta de nuevo `GET /api/admin/experiencias/incidentes/indicadores` bajo demanda. Sus cuatro indicadores son globales. El mismo endpoint continúa alimentando el contador de pendientes de la cabecera. Incluye carga, error y reintento sin modificar filtros ni paginación.

El popover admite selección con teclado, flechas, Inicio/Fin, Escape, salida de foco y clic fuera. El diálogo conserva el foco dentro y devuelve el foco al botón Vistas al cerrarse. No se agregan rutas ni se modifican permisos, resoluciones o políticas IA.

Verificación limitada a revisión estática; no se ejecutaron builds, pruebas ni operaciones en la base de datos. Para usar Pendientes debe desplegarse también el ajuste backend del listado.
