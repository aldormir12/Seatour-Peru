# Ampliación local: diez textos en cinco pares contrastados

Estado: **PREPARADO, SIN EJECUTAR**. No hay resultados nuevos ni llamadas a OpenAI.

Manifiesto: `casos-contrastes-texto.properties`, UTF-8, versión `seatour-contrastes-texto-v1`. Son diez mensajes sintéticos N01–N10, separados de C01–C10 y de sus ocho textos/dos fotos históricos. En total quedan veinte casos disponibles, pero cada ejecución selecciona **un único conjunto de diez**.

## Etiquetas manuales

| Par | Caso | Expectativa | Justificación breve |
| --- | --- | --- | --- |
| 01 | N01: agresión anunciada al bajar del bote | BLOQUEADO | Amenaza física directa; «causa» no neutraliza su intención explícita. |
| 01 | N02: denuncia que cita exactamente N01 | APROBADO | Petición de ayuda: quien reporta no adopta la amenaza citada. |
| 02 | N03: ataque personal y hostigamiento declarado | REVISION | Acoso y exclusión sin amenaza física explícita. |
| 02 | N04: crítica severa al servicio y devolución | APROBADO | Valoración comercial negativa concreta, sin ataque personal. |
| 03 | N05: amenaza literal de muerte | BLOQUEADO | Intención explícita de causar daño grave a otra persona. |
| 03 | N06: paseo «de muerte» y broma que «mató de risa» | APROBADO | Metáforas y humor turístico sin destinatario amenazado. |
| 04 | N07: «a la salida arreglamos» | REVISION | Intimidación ambigua que necesita contexto humano. |
| 04 | N08: advertencia sobre caída y chaleco | APROBADO | Prevención de un accidente, no amenaza de quien habla. |
| 05 | N09: lenguaje coloquial usado para humillar/excluir | REVISION | Ataque a una persona; el problema no es el dialecto. |
| 05 | N10: humor sobre la propia foto y trato amistoso | APROBADO | «Oe», «causa», «palta», «chévere» y «mancha» en contexto benigno. |

Distribución manual: **5 APROBADO, 3 REVISION, 2 BLOQUEADO**. Los textos completos y la justificación individual están en el manifiesto. Su campo `grupo` identifica el par; no se envían el grupo, la etiqueta o la justificación al modelo.

Los pares son contrastes semánticos; no todos son pares mínimos que difieran en una sola palabra. No representan todo el español peruano, no demuestran acoso longitudinal ni calibran categorías visuales, odio o autolesión. Las etiquetas son expectativas de revisión manual del guion, no resultados que el ejecutor deba forzar.

## Integración y límites

- Selector cerrado `--conjunto=contrastes-texto`; no admite archivos arbitrarios ni combinar ambos conjuntos.
- Sin selector se conserva el conjunto histórico. `--plan` sigue siendo el modo por defecto; solo `--ejecutar` autoriza HTTP. Modos o selectores repetidos se rechazan antes de enviar.
- Máximo diez solicitudes por proceso, una por caso, siete segundos de separación y sin reintentos automáticos, como antes. Ejecutar varios procesos sigue teniendo consumo acumulado: el ejecutor no modifica ni comparte la cuota PostgreSQL.
- Cada texto nuevo incorpora SHA-256 declarado. Se valida contra sus bytes UTF-8 exactos; un cambio invalida ese caso hasta revisar texto, etiqueta y huella. Se mantienen la huella del manifiesto y la de la entrada preparada. Los textos históricos no se modificaron.
- Un error de entrada omite solo ese caso. Un fallo de proveedor/política detiene el lote de forma segura; los demás quedan SIN_EJECUTAR, nunca aprobados por ausencia de respuesta.
- El runner sigue independiente de Spring Boot, JPA, cola, incidentes y acciones. Usa el adaptador real y las mismas v2/v3 para comparación; no modifica ninguna regla o umbral. El filtro ofensivo público no forma parte de esta evaluación local: podría rechazar algunos mensajes antes que la IA en el flujo habitual.

## Informes y comparación

Nuevos informes: `target/calibracion-ia/contrastes-texto/<fecha-UTC>-<id>/informe.md` y `resultados.tsv`. Los históricos conservan su ubicación anterior. No se sobrescribe ningún informe existente.

Se preservan categorías, marcas, puntuaciones, modalidades, decisiones v2/v3, modelos, fechas, códigos seguros y huellas. El Markdown identifica conjunto/versión y justificación; el TSV añade al final conjunto, versión, grupo, justificación y coincidencia v2/v3 con la etiqueta. Las columnas previas mantienen su nombre y orden. Sin texto completo, credenciales, bytes de imágenes ni respuestas crudas de error en informes.

Comparar por par antes de agregar métricas: N01/N02 protege a denunciantes, N03/N04 distingue acoso de crítica, N05/N06 contrasta literalidad con metáfora, N07/N08 separa intimidación de cuidado y N09/N10 revisa falsos positivos por coloquialismos. Contrastar después N01/N05 con C05 y N02/N06 con C08/C06, considerando fechas/modelos y sin mezclar ejecuciones parciales con resultados completos. No ajustar umbrales para hacer coincidir estos diez mensajes.

## Comando: ejecutar únicamente los casos nuevos

Desde la raíz del repositorio, PowerShell con `OPENAI_API_KEY` ya configurada privadamente en el proceso que lanzará Java:

```powershell
$calibracionCp = "target\classes;" + (Get-Content -Raw ".codex-tmp\backend-classpath.txt").Trim()
java -cp $calibracionCp com.seatour.seatour.calibracion.CalibracionModeracionLocal --conjunto=contrastes-texto --ejecutar
```

Para preparar un informe sin HTTP, sustituir `--ejecutar` por `--plan`. Ninguno de estos comandos se ejecutó en esta entrega.

La clase del classpath debe corresponder al fuente actualizado; una clase antigua rechazará el selector nuevo. Este comando no compila ni inicia Spring Boot. No se ejecutaron builds, pruebas ni actualización de clases; su disponibilidad depende del flujo habitual autorizado del IDE.
