package com.seatour.seatour.model;

import jakarta.persistence.*;

@Entity
@Table(name = "fotos_perfil")
public class FotoPerfil {
    @Id private Long usuarioId;
    @MapsId @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;
    @Column(nullable = false, length = 32) private String tipo;
    @Column(nullable = false, columnDefinition = "bytea") private byte[] contenido;
    protected FotoPerfil() {}
    public FotoPerfil(Usuario usuario) { this.usuario = usuario; }
    public void cambiar(String tipo, byte[] contenido) { this.tipo = tipo; this.contenido = contenido.clone(); }
    public String getTipo() { return tipo; }
    public byte[] getContenido() { return contenido.clone(); }
}
