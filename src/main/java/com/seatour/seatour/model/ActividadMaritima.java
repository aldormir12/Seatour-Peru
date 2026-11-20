package com.seatour.seatour.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Catálogo extensible: el código identifica la actividad independientemente de su etiqueta. */
@Entity
@Table(name = "actividades_maritimas")
public class ActividadMaritima {
    @Id
    @Column(length = 64, nullable = false, updatable = false)
    private String codigo;

    @Column(length = 120, nullable = false)
    private String nombre;

    @Column(nullable = false)
    private boolean activo;

    protected ActividadMaritima() {}

    public String getCodigo() { return codigo; }
    public String getNombre() { return nombre; }
    public boolean isActivo() { return activo; }
}
