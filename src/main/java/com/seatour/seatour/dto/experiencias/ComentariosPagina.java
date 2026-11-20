package com.seatour.seatour.dto.experiencias;
import java.util.List;
public record ComentariosPagina(List<ComentarioRespuesta> comentarios, int pagina, int tamanio, boolean haySiguiente) {}
