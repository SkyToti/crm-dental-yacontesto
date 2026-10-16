/**
 * Los horarios de cada doctor (F2.1): su semana en cada sucursal, día por día, con turnos partidos. Se agrega un turno
 * para uno o más días, se cambian sus horas y se quita. Un doctor no está en dos lugares a la vez: si un turno se empalma
 * con otro suyo el mismo día (en esta u otra sucursal), lo detiene la base (horarios_doctor_sin_empalme) y aquí se dice.
 * Lo de una sola fecha (vacaciones, un sábado de campaña) va en «Días cerrados y abiertos».
 */
import { useState, type FormEvent } from "react";
import { DIAS_DE_LA_SEMANA, revisarTurno } from "@crm/dominio/clinica";
import { doctorCorto } from "../agenda/logica";
import { aQuien, CampoElegir, hhmm, hora, horasDelDia } from "./comun";
import type { Contexto } from "./Configuracion";
import { agregarTurnos, cambiarTurno, quitarTurno, type TurnoDeLaClinica } from "./datos";

export default function Horarios({ ctx }: { ctx: Contexto }) {
  const doctores = ctx.clinica.doctores.filter((d) => d.activo);
  const [doctor, setDoctor] = useState<string | null>(doctores[0]?.id ?? null);
  const [editando, setEditando] = useState<string | null>(null);
  const sucursalDe = (id: string) => ctx.clinica.sucursales.find((s) => s.id === id)?.nombre ?? "otra sucursal";
  const turnos = ctx.clinica.horarios.filter((h) => h.doctor_id === doctor);
  const nombre = (id: string) => doctorCorto(ctx.clinica.doctores.find((d) => d.id === id)?.nombre ?? "Doctor");

  if (doctores.length === 0) {
    return <p className="conf-vacio">Todavía no hay doctores. Da de alta su ficha en «Personal» y aquí pones sus horarios.</p>;
  }

  async function quitar(t: TurnoDeLaClinica) {
    const problema = await quitarTurno(ctx.supabase, t.id);
    if (problema) return ctx.hecho(problema);
    ctx.hecho(`Listo: ${nombre(t.doctor_id)} ya no atiende los ${DIAS_DE_LA_SEMANA[t.dia - 1]!.toLowerCase()} de ${hora(t.abre)} a ${hora(t.cierra)} en ${sucursalDe(t.sucursal_id)}.`, () =>
      agregarTurnos(ctx.supabase, ctx.empresa, t.doctor_id, { sucursal: t.sucursal_id, dias: [t.dia], abre: hhmm(t.abre), cierra: hhmm(t.cierra) }),
    );
  }

  return (
    <div className="conf-dos">
      <section aria-label="La semana de cada doctor">
        <div className="agenda-doctores conf-doctores" role="group" aria-label="Elige al doctor">
          {doctores.map((d) => (
            <button
              key={d.id}
              type="button"
              className="agenda-doctor"
              aria-pressed={doctor === d.id}
              onClick={() => {
                setDoctor(d.id);
                setEditando(null);
              }}
            >
              {doctorCorto(d.nombre)}
            </button>
          ))}
        </div>
        <ul className="conf-lista conf-semana" aria-label={`La semana de ${doctor ? nombre(doctor) : "el doctor"}`}>
          {DIAS_DE_LA_SEMANA.map((dia, i) => {
            const delDia = turnos.filter((t) => t.dia === i + 1);
            return (
              <li key={dia} className="conf-renglon conf-dia">
                <span className="conf-nombre">{dia}</span>
                {delDia.length === 0 ? (
                  <span className="conf-detalle">No atiende</span>
                ) : (
                  <ul className="conf-turnos">
                    {delDia.map((t) => (
                      <li key={t.id} className="conf-turno" data-elegido={t.id === editando || undefined}>
                        <span>
                          {sucursalDe(t.sucursal_id)} · {hora(t.abre)} a {hora(t.cierra)}
                        </span>
                        <span className="conf-turno-botones">
                          <button type="button" className="boton-texto" onClick={() => setEditando(t.id)} aria-label={`Cambiar el turno del ${dia.toLowerCase()} en ${sucursalDe(t.sucursal_id)}`}>
                            Cambiar
                          </button>
                          <button type="button" className="boton-texto" onClick={() => void quitar(t)} aria-label={`Quitar el turno del ${dia.toLowerCase()} en ${sucursalDe(t.sucursal_id)}`}>
                            Quitar
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      {doctor && (
        <FormTurno
          key={`${doctor}-${editando ?? "nuevo"}`}
          ctx={ctx}
          doctor={doctor}
          nombre={nombre(doctor)}
          turno={turnos.find((t) => t.id === editando) ?? null}
          sucursalDe={sucursalDe}
          alTerminar={() => setEditando(null)}
        />
      )}
    </div>
  );
}

function FormTurno({ ctx, doctor, nombre, turno, sucursalDe, alTerminar }: {
  ctx: Contexto;
  doctor: string;
  nombre: string;
  turno: TurnoDeLaClinica | null;
  sucursalDe: (id: string) => string;
  alTerminar: () => void;
}) {
  const [sucursal, setSucursal] = useState(turno?.sucursal_id ?? ctx.clinica.sucursales[0]?.id ?? "");
  const [dias, setDias] = useState<number[]>(turno ? [turno.dia] : []);
  const [abre, setAbre] = useState(turno ? hhmm(turno.abre) : "09:00");
  const [cierra, setCierra] = useState(turno ? hhmm(turno.cierra) : "14:00");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = revisarTurno({ sucursal, dias, abre, cierra });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = turno ? await cambiarTurno(ctx.supabase, turno.id, { abre, cierra }) : await agregarTurnos(ctx.supabase, ctx.empresa, doctor, r.datos);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    const cuando = r.datos.dias.map((d) => DIAS_DE_LA_SEMANA[d - 1]!.toLowerCase()).join(", ");
    if (turno) {
      const antes = { abre: hhmm(turno.abre), cierra: hhmm(turno.cierra) };
      ctx.hecho(`Listo: ${nombre} atiende los ${cuando} de ${hora(abre)} a ${hora(cierra)} en ${sucursalDe(turno.sucursal_id)}.`, () => cambiarTurno(ctx.supabase, turno.id, antes));
    } else {
      ctx.hecho(`Listo: ${nombre} atiende los ${cuando} de ${hora(abre)} a ${hora(cierra)} en ${sucursalDe(sucursal)}.`);
      setDias([]);
    }
    alTerminar();
  }

  const alternar = (d: number) => setDias((x) => (x.includes(d) ? x.filter((y) => y !== d) : [...x, d]));
  return (
    <form className="formulario conf-tarjeta" onSubmit={guardar} noValidate aria-labelledby="conf-turno-titulo">
      <h2 className="alta-titulo" id="conf-turno-titulo">
        {turno ? `Cambiar el turno del ${DIAS_DE_LA_SEMANA[turno.dia - 1]!.toLowerCase()}` : `Agregar un turno ${aQuien(nombre)}`}
      </h2>
      {turno ? (
        <p className="campo-ayuda">En {sucursalDe(turno.sucursal_id)}. Para otro día u otra sucursal, quítalo y agrega uno nuevo.</p>
      ) : (
        <>
          <CampoElegir etiqueta="Sucursal" name="sucursal" value={sucursal} error={errores.sucursal} onChange={(e) => setSucursal(e.target.value)}>
            {ctx.clinica.sucursales.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </CampoElegir>
          <fieldset className="opciones" aria-describedby={errores.dias ? "conf-dias-error" : undefined}>
            <legend className="campo-etiqueta">Días</legend>
            {DIAS_DE_LA_SEMANA.map((d, i) => (
              <label key={d} className="opcion">
                <input type="checkbox" checked={dias.includes(i + 1)} onChange={() => alternar(i + 1)} />
                <span>{d}</span>
              </label>
            ))}
            {errores.dias && (
              <span className="campo-error" id="conf-dias-error" role="alert">
                {errores.dias}
              </span>
            )}
          </fieldset>
        </>
      )}
      <div className="conf-par">
        <CampoElegir etiqueta="Abre" name="abre" value={abre} error={errores.abre} onChange={(e) => setAbre(e.target.value)}>
          {horasDelDia(false).map((h) => (
            <option key={h} value={h}>
              {hora(h)}
            </option>
          ))}
        </CampoElegir>
        <CampoElegir etiqueta="Cierra" name="cierra" value={cierra} error={errores.cierra} onChange={(e) => setCierra(e.target.value)}>
          {horasDelDia(true).map((h) => (
            <option key={h} value={h}>
              {hora(h)}
            </option>
          ))}
        </CampoElegir>
      </div>
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : turno ? "Guardar" : "Agregar"}
        </button>
        {turno && (
          <button type="button" className="boton" onClick={alTerminar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
