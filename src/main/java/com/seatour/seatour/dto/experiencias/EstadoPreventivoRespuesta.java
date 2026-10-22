package com.seatour.seatour.dto.experiencias;

import com.seatour.seatour.model.experiencias.EstadoPublicacionIA;

/** Solo autor/ADMIN: estado propio sin texto, fotografías ni resultados internos de proveedores. */
public record EstadoPreventivoRespuesta(Long publicacionId, Long comentarioId, long version,
        EstadoPublicacionIA estado, boolean retenido, boolean oculto, boolean visiblePublicamente,
        boolean contextoRetenido) {}
