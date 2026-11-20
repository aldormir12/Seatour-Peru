package com.seatour.seatour.service;

import com.seatour.seatour.dto.MejorOpcionRespuesta.Condiciones;

/** Bandas orientativas existentes. No constituyen límites de seguridad o autorización marítima. */
public final class CriteriosMarinos {
    public static final Bandas GENERALES = new Bandas(
            new Limites(1.0, 20.0, 8000.0), new Limites(1.5, 28.0, 5000.0));
    public static final String FUNDAMENTO_GENERAL =
            "Bandas orientativas generales existentes en Intelligence; sin validación específica por actividad.";

    private CriteriosMarinos() {}

    public record Limites(Double oleajeMaximoMetros, Double vientoMaximoKmh, Double visibilidadMinimaMetros) {
        public Limites {
            if (!valido(oleajeMaximoMetros) || !valido(vientoMaximoKmh) || !valido(visibilidadMinimaMetros)) {
                throw new IllegalArgumentException("Las referencias meteorológicas deben ser finitas y no negativas");
            }
        }

        private boolean cumple(Condiciones c) {
            return c.oleajeMaximoMetros() <= oleajeMaximoMetros
                    && c.vientoMaximoKmh() <= vientoMaximoKmh
                    && c.visibilidadMinimaMetros() >= visibilidadMinimaMetros;
        }
    }

    public record Bandas(Limites ideales, Limites favorables) {
        public Bandas {
            if (ideales == null || favorables == null
                    || ideales.oleajeMaximoMetros() > favorables.oleajeMaximoMetros()
                    || ideales.vientoMaximoKmh() > favorables.vientoMaximoKmh()
                    || ideales.visibilidadMinimaMetros() < favorables.visibilidadMinimaMetros()) {
                throw new IllegalArgumentException("Las bandas meteorológicas deben estar completas y ordenadas");
            }
        }

        /** Mismo nivel 0/1/2 utilizado por Intelligence; requiere las tres mediciones. */
        public int nivel(Condiciones c) {
            if (ideales.cumple(c)) return 0;
            if (favorables.cumple(c)) return 1;
            return 2;
        }
    }

    private static boolean valido(Double valor) { return valor != null && Double.isFinite(valor) && valor >= 0; }
}
