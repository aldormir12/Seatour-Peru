package com.seatour.seatour.model.experiencias;

/** Retención preventiva, distinta de ocultación/sanción. PUBLICADO no elimina una ocultación ADMIN. */
public enum EstadoPublicacionIA { PUBLICADO, PENDIENTE_OPENAI, PENDIENTE_GROQ, REVISION_ADMIN }
