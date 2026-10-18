package com.seatour.seatour.dto.experiencias;

import java.util.List;

public record PublicacionesPagina(List<PublicacionRespuesta> publicaciones, int pagina,
        int tamanio, boolean haySiguiente) {}
