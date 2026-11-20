# Ocultación IA y revisión administrativa

El resumen ADMIN, compartido por listado y detalle, incorpora
`ocultadoAutomaticamenteIa`. Se calcula en lectura desde la ocultación efectiva
y el último evento OCULTADO/RESTAURADO del propio objetivo (comentario o
publicación), ordenado por fecha e ID. Solo es true si el contenido sigue oculto,
no está eliminado y la última acción es OCULTADO por IA con ocultoNuevo=true.
Un evento posterior EN_REVISION no borra la procedencia de la ocultación;
una restauración o una ocultación manual posterior sí impiden atribuirla a IA.
Sin auditoría suficiente no se supone el origen.

Listado (su plantilla compartida) y detalle muestran una insignia roja
«Ocultado automáticamente por IA» independiente de la indicación
«Pendiente de revisión ADMIN» para EN_REVISION. Se mantienen los estilos de
insignias existentes. La segunda etiqueta es presentación, no un nuevo estado.

Para el incidente #8/comentario #25, los hechos previamente comprobados
(oculto=true, evento OCULTADO de origen IA seguido de EN_REVISION) permiten
mostrar ambas indicaciones. No se usa la decisión OpenAI REVISION ni un resultado
Groq BLOQUEADO aislado como prueba de que se ejecutó una ocultación.

No se cambian gestión, cierre, restauración, sanciones, notificaciones ni datos.
El nuevo campo es aditivo y el cliente lo trata como opcional durante el despliegue:
con un backend anterior se conserva «Oculto» sin inventar procedencia. La lectura
añade una consulta del último evento de visibilidad por objetivo oculto de la página.
No se hicieron builds, pruebas ni verificación visual en navegador; revisión
estática del contrato, sus consumidores y la selección de auditoría.
