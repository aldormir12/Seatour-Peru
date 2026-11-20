package com.seatour.seatour.service;

import com.seatour.seatour.dto.ActividadMaritimaRespuesta;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta.Clasificacion;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta.Medicion;
import com.seatour.seatour.dto.EvaluacionMeteorologicaRespuesta.PerfilAplicado;
import com.seatour.seatour.dto.LoginRespuesta;
import com.seatour.seatour.dto.MejorOpcionRespuesta.Condiciones;
import com.seatour.seatour.dto.MejorOpcionRespuesta.Ventana;
import com.seatour.seatour.model.Tour;
import com.seatour.seatour.repository.TourRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;

/** Lectura de una salida; no llama a reservas, transiciones, bloqueos ni notificaciones. */
@Service
@Transactional(readOnly = true)
public class EvaluacionMeteorologicaService {
    private final SalidaProgramadaService salidas;
    private final PronosticoMarinoService pronostico;
    private final ConfiguracionPerfilesMeteorologicos perfiles;
    private final TourRepository tours;
    private final EscenarioMeteorologicoDemo escenario;
    private final ModoDemoService demo;

    public EvaluacionMeteorologicaService(SalidaProgramadaService salidas, PronosticoMarinoService pronostico,
            ConfiguracionPerfilesMeteorologicos perfiles, TourRepository tours,
            EscenarioMeteorologicoDemo escenario, ModoDemoService demo) {
        this.salidas = salidas;
        this.pronostico = pronostico;
        this.perfiles = perfiles;
        this.tours = tours;
        this.escenario = escenario;
        this.demo = demo;
    }

    public EvaluacionMeteorologicaRespuesta consultar(Long salidaId, LoginRespuesta actor) {
        if (actor == null || !("ADMIN".equals(actor.rol()) || "OPERADOR".equals(actor.rol()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Acceso denegado");
        }
        // Reutiliza identidad, propiedad y visibilidad de modo demo; estos métodos son de solo lectura.
        var salida = "OPERADOR".equals(actor.rol())
                ? salidas.buscarPropia(salidaId, actor) : salidas.buscarPorId(salidaId);
        return evaluar(salida.getId(), salida.getTour(), salida.getFecha(), salida.getHoraSalida(),
                demo.activo() && escenario.aplica(salida));
    }

    public EvaluacionMeteorologicaRespuesta previsualizar(Long tourId, LocalDate fecha, LocalTime horaSalida,
            LoginRespuesta actor) {
        if (actor == null || !"ADMIN".equals(actor.rol())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Acceso denegado");
        }
        if (tourId == null || tourId <= 0 || fecha == null || horaSalida == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Indica un tour, fecha y hora válidos");
        }
        var tour = tours.findById(tourId).orElseThrow(() ->
                new ResponseStatusException(HttpStatus.NOT_FOUND, "Tour no encontrado"));
        // En modo demo el servidor crea las nuevas salidas como esDemo=true, también en el lote.
        return evaluar(null, tour, fecha, horaSalida, demo.activo() && escenario.aplicaFecha(fecha));
    }

    private EvaluacionMeteorologicaRespuesta evaluar(Long salidaId, Tour tour, LocalDate fecha, LocalTime horaSalida,
            boolean simulada) {
        var actividad = ActividadMaritimaRespuesta.desde(tour.getActividadMaritima());
        var perfil = seleccionarPerfil(actividad);
        List<String> motivos = new ArrayList<>();
        if (actividad == null) {
            motivos.add("Tour sin actividad clasificada: se aplica la evaluación general, sin inferir actividad por su nombre.");
        } else if (!perfiles.getPerfiles().containsKey(actividad.codigo())) {
            motivos.add("La actividad " + actividad.codigo() + " no tiene un perfil específico: se aplica la evaluación general.");
        }
        motivos.add(perfil.criteriosEspecificos() ? "Perfil configurable aplicado: " + perfil.fundamento()
                : "Se aplican las bandas generales de Intelligence; no hay diferencias fundamentadas para esta actividad.");

        Ventana ventana = null;
        if (fecha == null || horaSalida == null) {
            motivos.add("La salida no tiene fecha y hora completas para consultar el pronóstico.");
        } else if (tour.getDuracionMinutos() == null || tour.getDuracionMinutos() <= 0) {
            motivos.add("El tour no tiene una duración válida para evaluar todo el recorrido.");
        } else {
            var inicio = fecha.atTime(horaSalida);
            ventana = new Ventana(inicio, inicio.plusMinutes(tour.getDuracionMinutos()));
        }

        Condiciones datos;
        if ((!simulada && tour.getZonaMaritima() == null) || ventana == null) {
            if (tour.getZonaMaritima() == null) motivos.add("Tour sin zona marítima: no se asumen coordenadas.");
            datos = new Condiciones("NO_DISPONIBLE", null, null, null);
        } else {
            datos = simulada ? escenario.condiciones(ventana, perfil) : obtenerCondiciones(tour, ventana, perfil);
        }
        motivos.addAll(motivosFuente(datos));

        Instant evaluadoEn = Instant.now();
        boolean suficiente = suficiente(datos, evaluadoEn);
        if (!suficiente) {
            motivos.add(switch (datos.estado()) {
                case "PARCIAL" -> "Cobertura parcial: " + datos.horasCompletas() + "/" + datos.horasEsperadas()
                        + " horas completas; los extremos recibidos no describen todo el recorrido.";
                case "DESACTUALIZADO" -> "La consulta está desactualizada y no permite establecer condiciones favorables.";
                case "NO_DISPONIBLE" -> "No hay pronóstico utilizable para evaluar el recorrido completo.";
                default -> "La cobertura o vigencia no permite una evaluación completa.";
            });
            motivos.add("Clasificación indeterminada: los datos insuficientes no se interpretan como condiciones favorables.");
        }
        var bandas = perfil.criterios();
        var mediciones = List.of(
                medicion("OLEAJE_MAXIMO", datos.oleajeMaximoMetros(), "m", false,
                        bandas.ideales().oleajeMaximoMetros(), bandas.favorables().oleajeMaximoMetros(), suficiente),
                medicion("VIENTO_MAXIMO", datos.vientoMaximoKmh(), "km/h", false,
                        bandas.ideales().vientoMaximoKmh(), bandas.favorables().vientoMaximoKmh(), suficiente),
                medicion("VISIBILIDAD_MINIMA", datos.visibilidadMinimaMetros(), "m", true,
                        bandas.ideales().visibilidadMinimaMetros(), bandas.favorables().visibilidadMinimaMetros(), suficiente));
        mediciones.forEach(m -> motivos.add(motivoMedicion(m)));
        Clasificacion clasificacion = !suficiente ? Clasificacion.INDETERMINADA : switch (bandas.nivel(datos)) {
            case 0 -> Clasificacion.ORIENTATIVA_IDEAL;
            case 1 -> Clasificacion.ORIENTATIVA_FAVORABLE;
            default -> Clasificacion.MENOS_FAVORABLE;
        };
        return new EvaluacionMeteorologicaRespuesta(salidaId, tour.getId(), actividad, tour.getZonaMaritima(),
                fecha, horaSalida, tour.getDuracionMinutos(), ventana, perfil,
                clasificacion, List.copyOf(motivos), mediciones, datos, evaluadoEn,
                "Evaluación informativa del recorrido previsto; no autoriza navegación ni sustituye la evaluación operativa."
                        + " Las referencias no son límites de seguridad marítima.");
    }

    /** El proveedor real permanece independiente de los datos ficticios del modo demo. */
    protected Condiciones obtenerCondiciones(Tour tour, Ventana ventana, PerfilAplicado perfil) {
        var crudos = pronostico.consultar(tour.getZonaMaritima(), ventana.inicio().toLocalDate(),
                ventana.fin().minusNanos(1).toLocalDate());
        return pronostico.condiciones(crudos, ventana.inicio(), ventana.fin());
    }

    protected List<String> motivosFuente(Condiciones datos) {
        return datos.fuentes().contains(EscenarioMeteorologicoDemo.FUENTE)
                ? List.of("SIMULACIÓN: escenario adverso ficticio del modo demo. No es un pronóstico real.") : List.of();
    }

    private PerfilAplicado seleccionarPerfil(ActividadMaritimaRespuesta actividad) {
        var configurado = actividad == null ? null : perfiles.getPerfiles().get(actividad.codigo());
        boolean especifico = configurado != null && configurado.getCriterios() != null;
        return new PerfilAplicado(configurado == null ? "GENERAL" : actividad.codigo(), especifico,
                especifico ? configurado.getFundamento() : CriteriosMarinos.FUNDAMENTO_GENERAL,
                especifico ? configurado.getCriterios() : CriteriosMarinos.GENERALES);
    }

    private boolean suficiente(Condiciones c, Instant ahora) {
        return "COMPLETO".equals(c.estado()) && "COMPLETO".equals(c.cobertura())
                && c.horasEsperadas() > 0 && c.horasCompletas() == c.horasEsperadas()
                && c.consultadoEn() != null && c.vigenteHasta() != null && ahora.isBefore(c.vigenteHasta())
                && valido(c.oleajeMaximoMetros()) && valido(c.vientoMaximoKmh()) && valido(c.visibilidadMinimaMetros());
    }

    private boolean valido(Double valor) { return valor != null && Double.isFinite(valor) && valor >= 0; }

    private Medicion medicion(String variable, Double valor, String unidad, boolean minimo,
            double ideal, double favorable, boolean suficiente) {
        String resultado = !suficiente ? "NO_EVALUABLE"
                : (minimo ? valor >= ideal : valor <= ideal) ? "DENTRO_REFERENCIA_IDEAL"
                : (minimo ? valor >= favorable : valor <= favorable) ? "DENTRO_REFERENCIA_FAVORABLE"
                : "FUERA_REFERENCIA_FAVORABLE";
        return new Medicion(variable, valor, unidad, minimo ? ">=" : "<=", ideal, favorable, resultado);
    }

    private String motivoMedicion(Medicion m) {
        String observado = m.variable() + ": " + (m.valor() == null ? "dato no disponible" : m.valor() + " " + m.unidad());
        if ("NO_EVALUABLE".equals(m.resultado())) return observado + "; sin comparación concluyente por información insuficiente.";
        return observado + "; referencias orientativas ideal " + m.comparacion() + " " + m.referenciaIdeal()
                + " " + m.unidad() + " y favorable " + m.comparacion() + " " + m.referenciaFavorable()
                + " " + m.unidad() + ": " + m.resultado() + ".";
    }
}
