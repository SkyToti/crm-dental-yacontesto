/**
 * La ficha de un paciente (subfase 1.3): sus datos y sus citas, las próximas primero y luego las pasadas. Las
 * citas son de cada sucursal (docs/decisiones/0005): quien no es dueño ve las de sus sucursales, y la ficha lo dice.
 * Desde F2.4, a quien ve el dinero (D6) le dice su saldo, y «Cuenta» abre sus presupuestos y sus cobros.
 */
import { useEffect, useState } from "react";
import { m as motion } from "motion/react";
import { edad, telefonoLegible } from "@crm/dominio/pacientes";
import { horaLegible } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { EstadoCita } from "../clinica/datos";
import { saldoDe } from "../cobros/datos";
import { saldoEnPalabras } from "../cobros/logica";
import { citasDe, type Paciente } from "./datos";
import { dividirCitas, type CitaDePaciente } from "./logica";

const ESTADO: Record<EstadoCita, string> = {
  agendada: "Agendada",
  en_sillon: "En sillón",
  atendida: "Atendida",
  no_llego: "No llegó",
  cancelada: "Cancelada",
};

/** «lun 12 oct», con el año si no es este; en la zona de su sucursal */
function diaCorto(instante: Date, zona: string, ahora: Date): string {
  const anio = (d: Date) => d.toLocaleDateString("es-MX", { year: "numeric", timeZone: zona });
  return instante
    .toLocaleDateString("es-MX", {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(anio(instante) !== anio(ahora) && { year: "numeric" }),
      timeZone: zona,
    })
    .replaceAll(".", "")
    .replace(",", "");
}

/** «7 oct 2026»: el día de un timestamptz (cuándo se dio de alta), en la zona de la sucursal */
const fechaCorta = (iso: string, zona: string) =>
  new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: zona }).replaceAll(".", "");

/** «15 mar 1985»: una fecha sin hora (la de nacimiento), tal cual, sin pasarla por ninguna zona */
function fechaSinHora(ymd: string): string {
  const [a, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${d} ${MES[m - 1]} ${a}`;
}

interface Props {
  supabase: Cliente;
  paciente: Paciente;
  /** la sucursal activa: su zona y su «hoy» */
  zona: string;
  hoy: string;
  /** el dueño ve las citas de todas las sucursales; los demás, las suyas */
  todasLasSucursales: boolean;
  alEditar: () => void;
  /** «Agendar cita»: la agenda lo agenda en el hueco que se toque (1.4) */
  alAgendar?: (() => void) | undefined;
  /** «Expediente» (1.6): solo para el dueño y los doctores; recepción y el asistente no lo ven (docs/decisiones/0005) */
  alExpediente?: (() => void) | undefined;
  /** «Cuenta» (F2.4): sus presupuestos, sus cobros y su saldo; para el dueño, los doctores y recepción (D6) */
  alCuenta?: (() => void) | undefined;
  alVolver?: (() => void) | undefined;
}

export default function Ficha({ supabase, paciente: p, zona, hoy, todasLasSucursales, alEditar, alAgendar, alExpediente, alCuenta, alVolver }: Props) {
  const [citas, setCitas] = useState<CitaDePaciente[] | null>(null);
  const [saldo, setSaldo] = useState<number | null>(null);
  const veDinero = !!alCuenta;
  const [error, setError] = useState<string | null>(null);
  const [ahora] = useState(() => new Date());

  useEffect(() => {
    let vigente = true;
    setCitas(null);
    setError(null);
    citasDe(supabase, p.id)
      .then((c) => vigente && setCitas(c))
      .catch((e: Error) => vigente && setError(e.message));
    setSaldo(null);
    if (veDinero)
      saldoDe(supabase, p.id)
        .then((s) => vigente && setSaldo(s.saldo))
        .catch(() => undefined);
    return () => {
      vigente = false;
    };
  }, [supabase, p.id, veDinero]);

  const d = citas ? dividirCitas(citas, ahora) : null;
  const meta = [
    p.telefono ? telefonoLegible(p.telefono) : "sin teléfono",
    p.fecha_nacimiento && `${edad(p.fecha_nacimiento, hoy)} años`,
    `paciente desde el ${fechaCorta(p.creado_en, zona)}`,
  ].filter(Boolean);

  return (
    <section className="pac-ficha" aria-label={`Ficha de ${p.nombre}`} aria-busy={citas === null && !error}>
      {alVolver && (
        <button type="button" className="boton-texto pac-volver" onClick={alVolver}>
          ‹ Todos
        </button>
      )}
      <header className="pac-ficha-cabeza">
        <h2 className="pac-nombre">{p.nombre}</h2>
        <p className="pac-meta">{meta.join(" · ")}</p>
        {p.pre_registro && (
          <p className="pac-pre">Pre-registro de WhatsApp: solo trae su nombre y su teléfono. Complétalo con «Editar sus datos».</p>
        )}
        {d && (
          <div className="agenda-resumen pac-resumen">
            <p className="agenda-cifra">
              <span className="agenda-cifra-valor">{d.visitas}</span>
              <span className="agenda-cifra-etiqueta">{d.visitas === 1 ? "visita atendida" : "visitas atendidas"}</span>
            </p>
            {d.siguiente && (
              <p className="agenda-cifra">
                <span className="agenda-cifra-valor">{diaCorto(d.siguiente.inicio, d.siguiente.zona, ahora)}</span>
                <span className="agenda-cifra-etiqueta">su próxima cita, {horaLegible(d.siguiente.inicio, d.siguiente.zona)}</span>
              </p>
            )}
            {saldo !== null && (
              <p className="agenda-cifra cuenta-saldo" data-tono={saldoEnPalabras(saldo).tono}>
                <span className="agenda-cifra-valor">{saldoEnPalabras(saldo).texto}</span>
                <span className="agenda-cifra-etiqueta">su saldo</span>
              </p>
            )}
          </div>
        )}
      </header>

      <dl className="pac-datos">
        <div>
          <dt>Correo</dt>
          <dd>{p.correo ?? "Sin correo"}</dd>
        </div>
        <div>
          <dt>Nacimiento</dt>
          <dd>{p.fecha_nacimiento ? fechaSinHora(p.fecha_nacimiento) : "Sin fecha"}</dd>
        </div>
        <div>
          <dt>CURP</dt>
          <dd>{p.curp ?? "Sin CURP"}</dd>
        </div>
      </dl>

      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      {d && (
        <>
          <ListaDeCitas titulo="Próximas citas" citas={d.proximas} vacio="No tiene citas próximas." ahora={ahora} />
          <ListaDeCitas titulo="Citas pasadas" citas={d.pasadas} vacio="Todavía no tiene citas pasadas." ahora={ahora} />
          {!todasLasSucursales && <p className="pac-aviso-sucursales">Ves las citas de tus sucursales.</p>}
        </>
      )}

      <div className="agenda-ficha-acciones">
        {alExpediente && (
          <motion.button layoutId="expediente" type="button" className="agenda-accion" onClick={alExpediente}>
            Expediente
          </motion.button>
        )}
        {alAgendar && (
          <button type="button" className="agenda-accion" data-secundaria={alExpediente ? true : undefined} onClick={alAgendar}>
            Agendar cita
          </button>
        )}
        {/* la cuenta (F2.4) va después: el doctor conserva «Expediente» como principal y recepción, «Agendar cita» */}
        {alCuenta && (
          <motion.button layoutId="cuenta" type="button" className="agenda-accion" data-secundaria={alExpediente || alAgendar ? true : undefined} onClick={alCuenta}>
            Cuenta
          </motion.button>
        )}
        <button type="button" className="agenda-accion" data-secundaria={alAgendar || alExpediente || alCuenta ? true : undefined} onClick={alEditar}>
          Editar sus datos
        </button>
      </div>
    </section>
  );
}

function ListaDeCitas({ titulo, citas, vacio, ahora }: { titulo: string; citas: CitaDePaciente[]; vacio: string; ahora: Date }) {
  return (
    <section className="pac-citas-bloque" aria-label={titulo}>
      <h3 className="pac-seccion">{titulo}</h3>
      {citas.length === 0 ? (
        <p className="pac-vacio">{vacio}</p>
      ) : (
        <ol className="pac-citas">
          {citas.map((c) => (
            <li key={c.id} className="pac-cita" data-estado={c.estado}>
              <span className="pac-cita-cuando">
                {diaCorto(c.inicio, c.zona, ahora)} · {horaLegible(c.inicio, c.zona)}
              </span>
              <span className="pac-cita-que">{[c.servicio, c.doctor, c.sucursal].filter(Boolean).join(" · ")}</span>
              <span className="pac-cita-estado">{ESTADO[c.estado]}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
