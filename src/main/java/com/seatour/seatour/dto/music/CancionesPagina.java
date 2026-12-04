package com.seatour.seatour.dto.music;

import java.util.List;

public record CancionesPagina(List<CancionRespuesta> canciones, int pagina, int tamanio, boolean haySiguiente) {}
