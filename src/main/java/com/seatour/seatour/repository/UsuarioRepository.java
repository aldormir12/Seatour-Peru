package com.seatour.seatour.repository;

import com.seatour.seatour.model.Usuario;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface UsuarioRepository extends JpaRepository<Usuario, Long> {
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select u from Usuario u where u.id = :id")
    Optional<Usuario> bloquearPorId(@org.springframework.data.repository.query.Param("id") Long id);

    @org.springframework.data.jpa.repository.EntityGraph(attributePaths = "rol")
    List<Usuario> findByRol_NombreIn(List<String> nombres);

    @org.springframework.data.jpa.repository.Modifying
    @org.springframework.data.jpa.repository.Query("""
            update Usuario u set u.ultimoLoginExitoso = :instante
            where u.id = :id and u.rol.id in (select r.id from Rol r where r.nombre in ('ADMIN', 'OPERADOR'))
              and (u.ultimoLoginExitoso is null or u.ultimoLoginExitoso < :instante)
            """)
    int registrarLoginExitoso(@org.springframework.data.repository.query.Param("id") Long id,
            @org.springframework.data.repository.query.Param("instante") java.time.Instant instante);
    Optional<Usuario> findByCorreo(String correo);
    boolean existsByCorreo(String correo);
    boolean existsByRol_Nombre(String nombre);
}
