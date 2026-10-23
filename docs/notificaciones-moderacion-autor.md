# Notificaciones de moderación al autor

Se reutiliza `NotificacionService.generar` y la tabla de notificaciones existente.
Solo una transición efectiva de no oculto a oculto, registrada por la auditoría
de moderación, genera `MODERACION_OCULTADO`. El destinatario es el autor de la
publicación, comentario o respuesta sancionados. Una imagen grave que oculta la
publicación notifica al autor de esa publicación, identificando el motivo como
relativo a la imagen.

El aviso distingue bloqueo automático mediante ocultación de ocultación por
decisión administrativa. Identifica el contenido por ID y comunica el motivo:

- IA: únicamente categorías que satisfacen la política vigente de gravedad,
  modalidad, umbral y corroboración, traducidas a texto legible. La selección
  reutiliza el mismo predicado de clasificación; no cambia umbrales ni reglas.
- ADMIN: motivo explícito de la decisión, también guardado en el evento de
  ocultación. El formulario avisa de que se comunicará al autor y exige motivo
  al ocultar; cerrar ya exigía nota. La gestión de incidentes pasa esa nota al
  servicio de moderación. Los endpoints directos de moderación aceptan `motivo`
  (máximo 1000 caracteres) y lo requieren para una nueva ocultación.

La clave `MODERACION_OCULTADO:<eventoId>` es única por destinatario mediante la
infraestructura existente. El bloqueo raíz serializa los cambios del contenido;
repetir una ocultación sobre contenido ya oculto no genera evento ni aviso.
Restaurar y ocultar después corresponde a una sanción nueva y sí genera aviso.
Sanción, auditoría y notificación comparten transacción: si falla una parte,
se revierte todo. No hay una entrega posterior que pueda duplicarse.

No se avisa por APROBADO, REVISION, BLOQUEADO sin acción aplicada, sugerencias
Groq, fallos IA, retención preventiva, cierre sin nueva ocultación, restauración
o liberación preventiva. No se reevalúa contenido ni se reenvían sanciones
históricas. Se mantienen las comprobaciones de versión, vigencia y prioridad
ADMIN de la ruta automática existente.

El panel de notificaciones CLIENTE ya muestra título y mensaje completos mediante
interpolación. Se adapta la apertura de este tipo para marcarlo como leído sin
intentar navegar a un contenido oculto. El aviso no participa en agrupaciones
sociales, por lo que no se elimina ni fusiona con avisos de likes o comentarios.

## Limitaciones y verificación

- Entrega dentro de la aplicación con el refresco actual, sin correo ni nuevas
  integraciones. No hay enlace al contenido sancionado ni nuevo flujo de apelación.
- El motivo manual se comunica literalmente: ADMIN debe evitar datos privados o
  notas internas, tal como indica el formulario. Los clientes externos de los
  endpoints directos deben enviar `motivo` para ocultar.
- El aviso conserva el hecho histórico de la sanción; una restauración posterior
  no lo borra ni lo reescribe. No se avisa a autores de comentarios solo porque
  su publicación padre haya sido ocultada: se avisa al autor del objetivo sancionado.
- La persistencia del aviso es obligatoria en la transacción de la sanción; un
  fallo al guardarlo también impide confirmar esa ocultación.
- Revisión estática de flujos, llamadas, contratos y diff. Sin builds, pruebas,
  consultas a PostgreSQL, llamadas IA, migraciones ni modificación de datos
  existentes. Renderizado y ejecución no verificados en esta entrega.
