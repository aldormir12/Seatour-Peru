package com.seatour.seatour.model.experiencias;

import jakarta.persistence.*;

@Embeddable
public class CategoriaModeracionIA {
    @Column(nullable = false) private boolean marcada;
    @Column(nullable = false) private double puntuacion;
    @Column(nullable = false) private boolean aplicaTexto;
    @Column(nullable = false) private boolean aplicaImagen;
    protected CategoriaModeracionIA() {}
    public CategoriaModeracionIA(boolean marcada, double puntuacion, boolean texto, boolean imagen) {
        this.marcada = marcada; this.puntuacion = puntuacion; aplicaTexto = texto; aplicaImagen = imagen;
    }
    public boolean isMarcada() { return marcada; }
    public double getPuntuacion() { return puntuacion; }
    public boolean isAplicaTexto() { return aplicaTexto; }
    public boolean isAplicaImagen() { return aplicaImagen; }
}
