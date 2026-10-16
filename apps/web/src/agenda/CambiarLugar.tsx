/**
 * Cambiar el doctor o la sucursal de una cita desde su ficha (la holgura, CRM-H1; docs/decisiones/0012). Es la misma
 * cita (decisión de Diego): se cambian la sucursal (entre las de quien la cambia), la hora del mismo día, el doctor (los
 * que atienden ahí a esa hora; fuera de horario, marcándolo, como al agendar) y el sillón de esa sucursal. También sirve
 * en el teléfono, donde no se arrastra. Decide la base (mover_cita): si choca o el doctor no atiende, lo dice aquí y el
 * formulario sigue abierto.
 */
import { useEffect, useState, type FormEvent } from "react";
import { bloquesDeLaFecha, enLaSucursal, tramoDelDia } from "@crm/dominio/agenda";
import { instanteLocal } from "@crm/dominio/tiempo";
import type { Sucursal } from "../sesion/donde";
import { Elegir } from "../ui/Elegir";
import type { Catalogo } from "./datos";
import { doctorCorto, hh, opcionesDelLugar, type Cita } from "./logica";

/** A dónde va la cita: lo que se le pide a mover_cita */
export interface Lugar {
  sucursal: string;
  doctor: string;
  sillon: string | null;
  inicio: Date;
  fin: Date;
  /** el doctor no atiende ahí a esa hora: se mueve marcándolo */
  fuera: boolean;
}

const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export default function CambiarLugar({ c, sucursales, catalogo, puedeFuera, alGuardar, alCancelar }: {
  c: Cita;
  sucursales: Sucursal[];
  catalogo: Catalogo;
  puedeFuera: boolean;
  /** null si quedó; si no, por qué (y el formulario sigue abierto) */
  alGuardar: (l: Lugar) => Promise<string | null>;
  alCancelar: () => void;
}) {
  const zonaDe = (s: string) => sucursales.find((x) => x.id === s)?.zona_horaria ?? "America/Mexico_City";
  const nombreDe = (s: string) => sucursales.find((x) => x.id === s)?.nombre ?? "esa sucursal";
  const dura = Math.round((c.fin.getTime() - c.inicio.getTime()) / 60_000);
  const deAhora = enLaSucursal(c.inicio, zonaDe(c.sucursal));
  const [sucursal, setSucursal] = useState(c.sucursal);
  const [desde, setDesde] = useState(Math.round(deAhora.ms / 60_000));
  // la que ya estaba fuera de horario (se agendó así) empieza marcada: si no, cambiaría de doctor sola
  const [fuera, setFuera] = useState(
    () => puedeFuera && !opcionesDelLugar(catalogo, { sucursal: c.sucursal, fecha: deAhora.fecha, desde: Math.round(deAhora.ms / 60_000), dura, fuera: false }).doctores.some((d) => d.id === c.doctor),
  );
  const [doctor, setDoctor] = useState(c.doctor);
  const [sillon, setSillon] = useState(c.sillon ?? "");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // el mismo día, en la hora de la sucursal a donde va
  const fecha = enLaSucursal(c.inicio, zonaDe(sucursal)).fecha;
  const op = opcionesDelLugar(catalogo, { sucursal, fecha, desde, dura, fuera });
  const abiertos = fuera ? opcionesDelLugar(catalogo, { sucursal, fecha, desde, dura, fuera: false }).doctores : op.doctores;
  const atiende = abiertos.some((d) => d.id === doctor);

  // si el doctor elegido no atiende ahí a esa hora, el primero que sí (o ninguno); el sillón de otra sucursal se quita
  const ofrecidos = op.doctores.map((d) => d.id).join(",");
  const sillones = op.sillones.map((s) => s.id).join(",");
  useEffect(() => {
    if (!ofrecidos.split(",").includes(doctor)) setDoctor(ofrecidos.split(",")[0] ?? "");
  }, [ofrecidos, doctor]);
  useEffect(() => {
    if (sillon && !sillones.split(",").includes(sillon)) setSillon("");
  }, [sillones, sillon]);

  const tramo = tramoDelDia(bloquesDeLaFecha(catalogo.horarios, catalogo.porFecha, sucursal, fecha), [{ desde, hasta: desde + dura }]);
  const horas = [...new Set([...Array.from({ length: Math.max(0, (tramo.hasta - dura - tramo.desde) / 15 + 1) }, (_, i) => tramo.desde + i * 15), desde])].sort(
    (a, b) => a - b,
  );

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!doctor) {
      return setError(
        puedeFuera ? `A esa hora no atiende nadie en ${nombreDe(sucursal)}: marca «Fuera de horario» para elegir doctor.` : `A esa hora no atiende nadie en ${nombreDe(sucursal)}.`,
      );
    }
    const inicio = instanteLocal(`${fecha}T${hhmm(desde)}:00`, zonaDe(sucursal));
    const fin = new Date(inicio.getTime() + dura * 60_000);
    const igual = sucursal === c.sucursal && doctor === c.doctor && (sillon || null) === c.sillon && inicio.getTime() === c.inicio.getTime();
    if (igual) return alCancelar();
    setEnviando(true);
    const problema = await alGuardar({ sucursal, doctor, sillon: sillon || null, inicio, fin, fuera: !atiende });
    setEnviando(false);
    if (problema) setError(problema);
  }

  return (
    <form className="agenda-cambiar" onSubmit={(e) => void guardar(e)} noValidate aria-labelledby="cambiar-titulo">
      <h3 className="agenda-cambiar-titulo" id="cambiar-titulo">
        {sucursales.length > 1 ? "Cambiar doctor o sucursal" : "Cambiar doctor"}
      </h3>
      {sucursales.length > 1 && (
        <Elegir etiqueta="Sucursal" name="sucursal" value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
          {sucursales.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </Elegir>
      )}
      <div className="agenda-nueva-fila">
        <Elegir etiqueta="Hora" name="hora" value={desde} onChange={(e) => setDesde(Number(e.target.value))}>
          {horas.map((h) => (
            <option key={h} value={h}>
              {hh(h)}
            </option>
          ))}
        </Elegir>
        <Elegir etiqueta="Doctor" name="doctor" value={doctor} onChange={(e) => setDoctor(e.target.value)} disabled={op.doctores.length === 0}>
          {op.doctores.length === 0 && <option value="">Nadie atiende a esa hora</option>}
          {op.doctores.map((d) => (
            <option key={d.id} value={d.id}>
              {doctorCorto(d.nombre)}
            </option>
          ))}
        </Elegir>
      </div>
      <Elegir etiqueta="Sillón" name="sillon" value={sillon} onChange={(e) => setSillon(e.target.value)}>
        {op.sillones.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
        <option value="">Sin sillón</option>
      </Elegir>
      {puedeFuera && (fuera || op.nadie || !atiende) && (
        <label className="opcion agenda-nueva-fuera">
          <input type="checkbox" checked={fuera} onChange={(e) => setFuera(e.target.checked)} />
          <span>
            Fuera de horario
            {op.nadie ? `: a esa hora no atiende nadie en ${nombreDe(sucursal)}` : doctor && !atiende ? `: ${doctorCorto(catalogo.doctores.find((d) => d.id === doctor)?.nombre ?? "")} no atiende a esa hora` : ""}
          </span>
        </label>
      )}
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
      <div className="agenda-ficha-acciones">
        <button type="submit" className="agenda-accion" disabled={enviando}>
          {enviando ? "Guardando…" : "Guardar el cambio"}
        </button>
        <button type="button" className="agenda-accion" data-secundaria onClick={alCancelar} disabled={enviando}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
