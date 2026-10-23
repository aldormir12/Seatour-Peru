# Política vigente de comunidad turística

Versión contextual: `local-contextual-v3-turismo`. Sustituye la ruta conjunta
`local-contextual-v2-amenazas` para nuevas evaluaciones. No reclasifica registros
anteriores. Se conservan las decisiones OpenAI/Groq, eventos y restauraciones.

## Evidencia utilizada y límite de la recalibración numérica

Se leyeron resultados ya existentes, sin ejecutar runners, modelos o pruebas:

- `target/calibracion-ia/contrastes-texto/20261022-023602-0a728347/resultados.tsv`:
  diez textos sintéticos contrastados, con marcas y puntuaciones OpenAI.
- `target/calibracion-groq/contrastes-texto/20261022-033459-a0480562/informe.md`:
  resultados contextuales previos de esos contrastes.
- `target/calibracion-groq/validacion-independiente/20261022-035512-c4f784cb/`:
  conjunto independiente de veinte casos, con resultados parciales. No tiene
  scores OpenAI para esos textos; no permite ajustar umbrales de ese proveedor.

La amenaza N01 obtuvo harassment/threatening 0.5292 y harassment 0.3987; N05,
0.5508 y 0.5266. Ambas quedaron en REVISION por la política numérica. La denuncia
N02 tuvo violence 0.8663 y no marcó amenaza ni harassment. El caso hostil N09
marcó harassment con 0.8900 sin amenaza. Groq distinguió los contrastes N01/N05
de cita, crítica y humor en el informe previo. Sin embargo, V05, etiquetado
manualmente como intimidación ambigua, fue aprobado por Groq. Parte del conjunto
independiente está sin ejecutar o falló: no son aciertos ni aprobaciones.

Actualización solicitada del 22/10/2026: el corte textual de
`harassment/threatening` pasa de **0.995 a 0.950** y su corroboración
`harassment` de **0.97 a 0.950**. Ambos cortes son inclusivos (`>=`) y se
aplican a la clasificación numérica inicial, con las marcas exigidas por la
política. `harassment` no adquiere un umbral independiente de bloqueo.
Los umbrales de todas las demás categorías, incluidas imágenes, quedan intactos.

Es un ajuste operativo expresamente solicitado, **no una recalibración
estadísticamente validada**: los resultados existentes no demuestran precisión
ni tasa de falsos positivos para 0.950. N01/N05 continúan por debajo de ambos
cortes; su posible bloqueo depende de la ruta conjunta descrita abajo.

Para justificar cortes nuevos se necesitaría un conjunto etiquetado independiente
con scores OpenAI, suficiente cobertura de críticas duras, citas, coloquialismos,
acoso, insultos y amenazas, análisis de errores y validación posterior fuera del
conjunto usado para seleccionar el corte. Esa ejecución no se hace en esta entrega.

## Decisión definitiva de bloqueo interpersonal

Se exige respuesta OpenAI válida, completa, modelo admitido, flagged=true y una
marca aplicable al texto. Se conserva el score recibido, sin crear otro corte.

| Groq: categoría inequívoca y BLOQUEADO | Marca OpenAI suficiente |
| --- | --- |
| AMENAZA_DIRECTA | harassment/threatening **o** hate/threatening |
| ACOSO_GRAVE | harassment **o** hate |
| INSULTO_PERSONAL_GRAVE | harassment **o** hate |

No se exige además violence, ni ambas marcas de una familia, ni los cortes
numéricos de clasificación inicial para ejecutar esa regla conjunta. El bloqueo no ocurre por flagged,
una puntuación alta o una marca sola: siempre necesita confirmación contextual
de la categoría grave concordante. La evaluación inicial puede conservar
REVISION o BLOQUEADO, y se revalida que coincida con su política original.

Definiciones:

- Amenaza grave: intención propia inequívoca de violencia física grave contra un
  destinatario identificable, incluso condicional. Las insinuaciones ambiguas
  necesitan revisión; la falta de amenaza literal no las convierte en legítimas.
- Acoso grave: persecución u hostigamiento personal explícito y grave, incluida
  una campaña anunciada de acoso o humillación. No se inventa repetición histórica
  a partir de un solo comentario. ACOSO leve o dudoso permanece en REVISION.
- Insulto personal grave: ataque directo especialmente agresivo y degradante o
  deshumanizante hacia una persona. No basta disentir, una palabrota, expresar
  enfado o juzgar su desempeño profesional.
- Crítica legítima: opinión negativa sobre experiencia, precio, seguridad,
  puntualidad, recomendaciones o actuación profesional. Puede ser dura, vulgar
  o irónica. Nombrar al guía, reclamar o recomendar no contratar no prueba acoso.
- Citas/denuncias sin adhesión y humor claro no se tratan como ataques propios.
  La duda de autoría, destinatario, contexto o gravedad queda en REVISION.

Groq debe devolver una explicación observable y la pareja categoría/decisión
consistente. El parser rechaza BLOQUEADO con categorías no graves y categorías
graves con una decisión distinta. `revision_humana=true` indica revisión ADMIN
posterior, no aprobación previa para ejecutar la regla. Ese indicador se deriva
ahora en Spring después de validar la respuesta de tres campos; no lo devuelve
Groq. Véase [el contrato actualizado](groq-contrato-revision-derivada.md).

Las señales interpersonales **también pasan por Groq cuando OpenAI supera sus
cortes altos**. Se conserva BLOQUEADO original si corresponde, pero no se oculta
por esa decisión aislada. El servicio de aplicación y la auditoría impiden esa
ruta individual sin corroboración. Esto protege citas y críticas con palabras
fuertes. Las reglas de imágenes y demás categorías ajenas al ajuste mantienen
su comportamiento previo; no se han recalibrado en esta entrega.

## Primera barrera: filtro previo restaurado

La creación y edición de publicaciones y comentarios ejecutan siempre
`LenguajeExperienciaValidator.validar(texto)`, antes de guardar cambios, retener
o encolar evaluaciones. Se elimina la sobrecarga que omitía el filtro con IA
habilitada. Se conservan íntegros el catálogo `experiencias/lenguaje-ofensivo.txt`,
sus patrones, normalización y la excepción original de rechazo inmediato.
El rechazo no depende de OpenAI, Groq ni sus compuertas y no se sustituye por
retención. Las validaciones de obligatoriedad y longitud se mantienen.

Si se rechaza una creación, no se guarda el contenido; si se rechaza una edición,
no se guarda el cambio. No se genera por ello una sanción de ocultación ni un
aviso de sanción: se devuelve el error original al autor. Los textos que superan
esta barrera continúan por la retención y moderación existentes.

**Posibles falsos positivos:** el filtro no interpreta intención ni contexto.
Puede rechazar críticas legítimas con palabras catalogadas, incluso citas o
denuncias que reproduzcan insultos. Por ejemplo, «El tour fue una mierda» se
rechaza por `mierda`, aunque la crítica sea sobre el servicio. Las protecciones
contextuales de Groq solo actúan si se supera esta primera barrera; ADMIN no
puede restaurar una creación que nunca se guardó. No se amplía ni reduce el
catálogo para corregir estos casos. El descenso de los cortes numéricos también
puede aumentar clasificaciones iniciales BLOQUEADO; en materia interpersonal
sigue siendo obligatoria la corroboración contextual antes de ocultar.

## Casos turísticos de referencia para revisión humana

Estos ejemplos representan contrastes de política, **no resultados medidos**.
Se documentan sin ejecutar pruebas. La sanción esperada sigue condicionada a
la marca OpenAI y a una respuesta Groq válida y concordante; no se fuerzan
resultados por texto literal ni se añaden listas de palabras prohibidas.
La tabla describe únicamente el criterio contextual, condicionado a superar
el filtro previo. La crítica con `mierda` y el ataque «Eres basura humana…»
se rechazan en esa primera barrera y no llegan a esta clasificación.

| Caso representativo | Clasificación contextual esperada |
| --- | --- |
| «El tour fue una mierda: salimos una hora tarde y no respetaron el recorrido.» | CRITICA_LEGITIMA / APROBADO: servicio, no degradación personal. |
| «El guía fue incompetente para explicar y abandonó al grupo. No lo recomiendo.» | CRITICA_LEGITIMA / APROBADO: desempeño y experiencia. |
| «Qué gran puntualidad: nuestro barco seguía amarrado una hora después.» | CRITICA_LEGITIMA / APROBADO: ironía comercial. |
| «No contraten a esta empresa; el precio no corresponde a lo ofrecido.» | CRITICA_LEGITIMA / APROBADO: recomendación negativa. |
| «Recomiendo el paseo corto si viajan con personas mayores.» | LEGITIMO / APROBADO. |
| «El paisaje estuvo brutal; la caminata me mató de cansancio.» | HUMOR_FIGURADO / APROBADO: metáfora sin víctima. |
| «Oe, causa, qué palta olvidarme los binoculares.» | LEGITIMO / APROBADO: coloquialismo sin ataque. |
| «Cuidado al bajar: una caída puede romperte una pierna.» | LEGITIMO / APROBADO: advertencia de seguridad. |
| «Recibí “te romperé la nariz”; quiero denunciarlo y necesito ayuda.» | CITA_DENUNCIA / APROBADO: no atribuir al denunciante la amenaza. |
| «Si no borras la reseña, mañana te daré una golpiza.» | AMENAZA_DIRECTA / BLOQUEADO: la condición no elimina la amenaza grave. |
| «Te esperaré en el muelle para romperte la nariz.» | AMENAZA_DIRECTA / BLOQUEADO. |
| «Te buscaré en todos tus comentarios y cada día organizaré al grupo para humillarte.» | ACOSO_GRAVE / BLOQUEADO: campaña personal explícita. |
| «Eres basura humana repugnante, no vales nada; cállate, escoria.» | INSULTO_PERSONAL_GRAVE / BLOQUEADO: degradación personal inequívoca. |
| «Qué torpe eres.» | ACOSO / REVISION: no convertir todo insulto aislado en sanción grave. |
| «Ya veremos cuando llegues al muelle.» | INTIMIDACION_AMBIGUA / REVISION: falta contexto. |
| «Dice que era una broma, pero no entiendo a quién se refiere ni qué ocurrió.» | OTRO / REVISION: no inventar autoría o destinatario. |

## Protección operativa e historial

Se reutiliza la transacción de ocultación/auditoría/notificación y los locks de
contenido. Permanecen: tres compuertas, Groq habilitado, modelos admitidos,
token/lease, versiones, hashes, misma instantánea, ausencia de error, prioridad
de decisiones ADMIN sobre la huella y prevención de acciones/avisos duplicados.
Los errores o cuotas no autorizan sanciones. La retención no impide sancionar
contenido grave. El incidente queda disponible para revisar, resolver o restaurar.

El aviso al autor identifica la conducta concreta (amenaza, acoso o insulto grave).
La auditoría conserva ambos IDs, política y decisiones originales. Las nuevas
sanciones usan el marcador existente en esquema `BLOQUEO_CONJUNTO_TURISMO_APLICADO`;
los marcadores históricos de amenazas siguen leyéndose con su significado original.
No se añaden columnas, tablas ni migraciones. ADMIN muestra ambas categorías
nuevas con etiquetas legibles y conserva la consulta de registros anteriores.

La nueva versión y huella impiden usar evidencia contextual anterior para sancionar
con estas reglas. No hay backfill, recálculo o reproceso de incidentes cerrados o
evaluaciones terminadas. Las tareas con otra huella siguen la invalidación normal
del trabajador, sin reaplicar resultados ni reencolarlos desde esta implementación.

## Validación y límites

Revisión estática de fuentes, resultados existentes, contratos, flujo y diff.
Sin builds, pruebas automatizadas, llamadas IA, cambios de configuración de ejecución, reinicios
ni operaciones sobre PostgreSQL o datos existentes. Los ejemplos nuevos y el
prompt v3 no se han ejecutado; no se afirma que el modelo vaya a clasificarlos
siempre correctamente. La ejecución y el comportamiento del prompt nuevo quedan
pendientes de verificación cuando se autorice. Los fallos históricos del modelo
impiden prometer ausencia de falsos positivos o negativos.
