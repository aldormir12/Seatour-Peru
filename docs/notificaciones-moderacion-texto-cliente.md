# Texto de avisos de moderación CLIENTE

Solo cambia la presentación de nuevos avisos MODERACION_OCULTADO. El título
distingue bloqueo automático de ocultación ADMIN. El mensaje identifica el tipo
de contenido (publicación, comentario o respuesta), el tour asociado si existe,
el motivo, sin invitación a solicitar revisión. No incluye IDs técnicos,
personas, datos de reserva ni enlaces. El nombre del tour se compacta y limita a
70 puntos de código; no se incluye la descripción de la publicación como contexto.

La sanción automática grave no reproduce el texto afectado: identifica el
contenido mediante su tipo y tour, con el motivo interno concreto de la política.
No se copia la explicación libre del modelo ni los IDs de respaldo al aviso.

Para decisiones ADMIN se admite únicamente un fragmento inicial de formulación
neutral conocida, hasta la frase segura y con puntos suspensivos cuando continúa.
Nunca se copia el resto de la frase ni una ventana arbitraria de caracteres de
una amenaza. Sin un fragmento fiable se usa tipo + tour, sin reproducir el texto.
Esta selección de presentación no evalúa ni cambia la decisión de moderación.

Las notas libres ADMIN pueden contener citas ofensivas, amenazas o datos
privados. El aviso emplea motivos canónicos seguros para spam, publicidad, fuera
de tema, lenguaje ofensivo, amenazas, acoso, insultos personales y datos personales,
además de la formulación administrativa de amenazas explícitas ya utilizada.
Los motivos libres fuera de esos formatos no se inventan ni se resumen con IA:
se indica que el detalle está conservado para revisión administrativa. Es una
limitación deliberada: no se garantiza un fragmento ni un motivo libre literal
cuando no es seguro mostrarlo. La nota original íntegra permanece en auditoría.

Ejemplos de mensajes nuevos:

- «La moderación automática ha bloqueado y ocultado tu comentario sobre el tour
  “Sunset del Pacífico”. Motivo: Amenaza directa de violencia física grave.»
- «El equipo ADMIN ha decidido ocultar tu comentario sobre el tour “Sunset del
  Pacífico”: “El tour empezó tarde…”. No mostramos el resto del contenido.
  Motivo: Contenido ajeno a la experiencia o al tema de la conversación.»

Se conservan tipo, destinatario y clave MODERACION_OCULTADO:eventoId; el ID solo
se usa internamente para deduplicación, no en el título o mensaje. No cambia
la transacción de auditoría/cierre/ocultación/notificación, ni hay otro aviso por
el cierre. El cliente ya evita enlaces para MODERACION_OCULTADO; no se añade
ninguno. No se actualizan notificaciones históricas.

Archivos: AuditoriaModeracionExperienciaService y el formateador interno
TextoNotificacionModeracion. No cambian DTO, componentes CLIENTE ni esquema.
Verificación estática únicamente, sin builds, pruebas, inferencias o cambios de
datos. No se verificó la carga del nuevo formateador en la JVM activa.
