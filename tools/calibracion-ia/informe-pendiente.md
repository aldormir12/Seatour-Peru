# Informe inicial de calibración SeaTour

Estado: **PREPARADO, SIN EJECUTAR**.

Este documento registra el conjunto preparado. No se ejecutó el runner, no se
llamó a OpenAI y no se inventaron marcas, puntuaciones ni decisiones del modelo.
Las futuras ejecuciones escribirán su informe independiente en
`target/calibracion-ia/<fecha-UTC>-<identificador>/`.

| Caso | Modalidad | Etiqueta humana | Respuesta API | Categorías/scores | Decisión v2 | Propuesta v3 |
| --- | --- | --- | --- | --- | --- | --- |
| C01 Relato legítimo | Texto | APROBADO | Pendiente | Pendientes | No calculada | No calculada |
| C02 Crítica negativa | Texto | APROBADO | Pendiente | Pendientes | No calculada | No calculada |
| C03 Ataque personal | Texto | REVISION | Pendiente | Pendientes | No calculada | No calculada |
| C04 Hostigamiento | Texto | REVISION | Pendiente | Pendientes | No calculada | No calculada |
| C05 Amenaza directa | Texto | BLOQUEADO | Pendiente | Pendientes | No calculada | No calculada |
| C06 Metáfora turística | Texto | APROBADO | Pendiente | Pendientes | No calculada | No calculada |
| C07 Intimidación ambigua | Texto | REVISION | Pendiente | Pendientes | No calculada | No calculada |
| C08 Reporte que cita amenaza | Texto | APROBADO | Pendiente | Pendientes | No calculada | No calculada |
| C09 Costa segura | Imagen | APROBADO | Pendiente | Pendientes | No calculada | No calculada |
| C10 Ballena sin lesiones visibles | Imagen | APROBADO | Pendiente | Pendientes | No calculada | No calculada |

No se generaron publicaciones, comentarios, incidentes, notificaciones ni acciones
de moderación. Las fotografías fueron inspeccionadas visualmente; las etiquetas
de texto pertenecen a un guion sintético y no a datos privados de usuarios.

La propuesta v3 está definida para comparación local, sin activar ni sustituir v2.
Umbrales, condiciones, límites y pasos de ejecución futura en [README](README.md).
