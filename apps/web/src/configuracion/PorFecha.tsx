/**
 * Los días cerrados y abiertos por fecha (F2.1; lo abierto de 1.4): un festivo de toda la clínica o de una sucursal, las
 * vacaciones de un doctor, el sábado de una campaña o la urgencia de un día cerrado, sin tocar el horario de la semana.
 * Lo cerrado le gana a la semana y lo abierto por fecha le gana a lo cerrado; lo decide la base (privado.en_horario), y la
 * agenda, la cita nueva y la recepcionista de WhatsApp dejan de ofrecer lo cerrado.
 *
 * Cerrar un día que ya tiene citas se vale (decisión del plan de F2.1): antes se dice cuántas hay, y no se cancelan solas,
 * porque avisarle al paciente es de recepción.
 */
import { useEffect, useState, type FormEvent } from "react";
import { revisarApertura, revisarCierre } from "@crm/dominio/clinica";
import { doctorCorto } from "../agenda/logica";
import { CampoElegir, conArticulo, fechas, hhmm, hora, horasDelDia, Motivo } from "./comun";
import type { Contexto } from "./Configuracion";
import { abrirDia, cerrarDias, citasVivasEntre, quitarApertura, quitarCierre, type AperturaDeLaClinica, type CierreDeLaClinica } from "./datos";
import { Campo } from "../sesion/Acceso";

const MOTIVOS_DE_CIERRE = ["Día festivo", "Vacaciones", "Capacitación"] as const;
const MOTIVOS_DE_APERTURA = ["Campaña", "Urgencias"] as const;

type Renglon = { tipo: "cierre"; c: CierreDeLaClinica; desde: string } | { tipo: "apertura"; a: AperturaDeLaClinica; desde: string };

export default function PorFecha({ ctx }: { ctx: Contexto }) {
  const [que, setQue] = useState<"cerrar" | "abrir">("cerrar");
  const sucursalDe = (id: string) => ctx.clinica.sucursales.find((s) => s.id === id)?.nombre ?? "otra sucursal";
  const doctorDe = (id: string) => doctorCorto(ctx.clinica.doctores.find((d) => d.id === id)?.nombre ?? "Doctor");

  const renglones: Renglon[] = [
    ...ctx.clinica.cerrados.map((c) => ({ tipo: "cierre" as const, c, desde: c.desde })),
    ...ctx.clinica.abiertos.map((a) => ({ tipo: "apertura" as const, a, desde: a.fecha })),
  ].sort((x, y) => (x.desde < y.desde ? -1 : x.desde > y.desde ? 1 : 0));
  const proximos = renglones.filter((r) => (r.tipo === "cierre" ? r.c.hasta : r.a.fecha) >= ctx.hoy);
  const pasados = renglones.filter((r) => !proximos.includes(r)).reverse();

  async function quitar(r: Renglon) {
    if (r.tipo === "cierre") {
      const c = r.c;
      const problema = await quitarCierre(ctx.supabase, c.id);
      if (problema) return ctx.hecho(problema);
      ctx.hecho(`Listo: ${sucursalDe(c.sucursal_id)} ya no cierra ${fechas(c.desde, c.hasta, ctx.hoy)}${c.doctor_id ? ` para ${conArticulo(doctorDe(c.doctor_id))}` : ""}.`, () =>
        cerrarDias(ctx.supabase, ctx.empresa, { sucursales: [c.sucursal_id], doctor: c.doctor_id, desde: c.desde, hasta: c.hasta, motivo: c.motivo }),
      );
    } else {
      const a = r.a;
      const problema = await quitarApertura(ctx.supabase, a.id);
      if (problema) return ctx.hecho(problema);
      ctx.hecho(`Listo: ${conArticulo(doctorDe(a.doctor_id), true)} ya no abre el ${fechas(a.fecha, a.fecha, ctx.hoy)} en ${sucursalDe(a.sucursal_id)}.`, () =>
        abrirDia(ctx.supabase, ctx.empresa, { sucursal: a.sucursal_id, doctor: a.doctor_id, fecha: a.fecha, abre: hhmm(a.abre), cierra: hhmm(a.cierra), motivo: a.motivo }),
      );
    }
  }

  const lista = (rs: Renglon[]) => (
    <ul className="conf-lista">
      {rs.map((r) => (
        <li key={r.tipo === "cierre" ? r.c.id : r.a.id} className="conf-renglon" data-tipo={r.tipo}>
          {r.tipo === "cierre" ? (
            <>
              <span className="conf-nombre">
                Cierra {sucursalDe(r.c.sucursal_id)}
                {r.c.doctor_id ? ` para ${conArticulo(doctorDe(r.c.doctor_id))}` : ""}
              </span>
              <button type="button" className="boton conf-boton" onClick={() => void quitar(r)} aria-label={`Quitar el cierre de ${sucursalDe(r.c.sucursal_id)} ${fechas(r.c.desde, r.c.hasta, ctx.hoy)}`}>
                Quitar
              </button>
              <span className="conf-detalle">
                {fechas(r.c.desde, r.c.hasta, ctx.hoy)}
                {r.c.motivo ? ` · ${r.c.motivo}` : ""}
              </span>
            </>
          ) : (
            <>
              <span className="conf-nombre">
                Abre {sucursalDe(r.a.sucursal_id)} para {conArticulo(doctorDe(r.a.doctor_id))}
              </span>
              <button type="button" className="boton conf-boton" onClick={() => void quitar(r)} aria-label={`Quitar la apertura de ${conArticulo(doctorDe(r.a.doctor_id))} el ${fechas(r.a.fecha, r.a.fecha, ctx.hoy)}`}>
                Quitar
              </button>
              <span className="conf-detalle">
                {fechas(r.a.fecha, r.a.fecha, ctx.hoy)}, de {hora(r.a.abre)} a {hora(r.a.cierra)}
                {r.a.motivo ? ` · ${r.a.motivo}` : ""}
              </span>
            </>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <div className="conf-dos">
      <section aria-label="Los próximos días cerrados y abiertos">
        {proximos.length === 0 ? (
          <p className="conf-vacio">No hay días cerrados ni abiertos por delante: vale el horario de la semana de cada doctor.</p>
        ) : (
          lista(proximos)
        )}
        {pasados.length > 0 && (
          <details className="conf-pasados">
            <summary>
              {pasados.length} {pasados.length === 1 ? "ya pasó" : "ya pasaron"}
            </summary>
            {lista(pasados)}
          </details>
        )}
      </section>
      <div className="conf-tarjeta conf-por-fecha">
        <div className="agenda-unidades conf-que" role="tablist" aria-label="Qué hacer">
          <button type="button" role="tab" className="agenda-unidad" aria-selected={que === "cerrar"} onClick={() => setQue("cerrar")}>
            Cerrar días
          </button>
          <button type="button" role="tab" className="agenda-unidad" aria-selected={que === "abrir"} onClick={() => setQue("abrir")}>
            Abrir un día
          </button>
        </div>
        {que === "cerrar" ? <FormCierre ctx={ctx} /> : <FormApertura ctx={ctx} />}
      </div>
    </div>
  );
}

function FormCierre({ ctx }: { ctx: Contexto }) {
  const [sucursal, setSucursal] = useState("todas");
  const [doctor, setDoctor] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [motivo, setMotivo] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const [citas, setCitas] = useState<number | null>(null);

  const sucursales = sucursal === "todas" ? ctx.clinica.sucursales : ctx.clinica.sucursales.filter((s) => s.id === sucursal);
  const fin = hasta || desde;

  // Cuántas citas vivas hay esos días, antes de cerrar: no se cancelan solas
  useEffect(() => {
    setCitas(null);
    if (!desde || !fin || fin < desde) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      void citasVivasEntre(ctx.supabase, sucursales, doctor || null, desde, fin).then((n) => vigente && setCitas(n));
    }, 250);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
    // sucursales sale de sucursal: con ella basta
  }, [ctx.supabase, sucursal, doctor, desde, fin]);

  async function cerrar(e: FormEvent) {
    e.preventDefault();
    const r = revisarCierre({ sucursales: sucursales.map((s) => s.id), doctor: doctor || null, desde, hasta: fin, motivo });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = await cerrarDias(ctx.supabase, ctx.empresa, r.datos);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    const donde = sucursal === "todas" ? (ctx.clinica.sucursales.length > 1 ? "Todas las sucursales cierran" : `${sucursales[0]?.nombre ?? "La sucursal"} cierra`) : `${sucursales[0]!.nombre} cierra`;
    const quien = doctor ? ` para ${conArticulo(doctorCorto(ctx.clinica.doctores.find((d) => d.id === doctor)?.nombre ?? "el doctor"))}` : "";
    const aviso = citas ? ` Esos días hay ${citas} ${citas === 1 ? "cita agendada: sigue" : "citas agendadas: siguen"} en la agenda; avísales y muévelas.` : "";
    ctx.hecho(`Listo: ${donde}${quien} ${fechas(r.datos.desde, r.datos.hasta, ctx.hoy)}.${aviso}`);
    setDesde("");
    setHasta("");
    setMotivo("");
  }

  // con todas las sucursales elegidas, lo de todos es la clínica entera
  const todos = sucursal === "todas" && ctx.clinica.sucursales.length > 1 ? "Toda la clínica" : "Toda la sucursal";

  return (
    <form className="formulario" onSubmit={cerrar} noValidate aria-label="Cerrar uno o varios días">
      <CampoElegir etiqueta="Sucursal" name="sucursal" value={sucursal} error={errores.sucursales} onChange={(e) => setSucursal(e.target.value)}>
        <option value="todas">{ctx.clinica.sucursales.length > 1 ? "Todas las sucursales" : (ctx.clinica.sucursales[0]?.nombre ?? "La sucursal")}</option>
        {ctx.clinica.sucursales.length > 1 &&
          ctx.clinica.sucursales.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
      </CampoElegir>
      <CampoElegir
        etiqueta="Quién"
        name="quien"
        value={doctor}
        ayuda={`${todos}: un festivo. Un doctor: sus vacaciones; los demás atienden como siempre.`}
        onChange={(e) => setDoctor(e.target.value)}
      >
        <option value="">{todos}</option>
        {ctx.clinica.doctores
          .filter((d) => d.activo)
          .map((d) => (
            <option key={d.id} value={d.id}>
              {doctorCorto(d.nombre)}
            </option>
          ))}
      </CampoElegir>
      <div className="conf-par">
        <Campo
          etiqueta="Desde"
          error={errores.desde}
          entrada={(p) => <input {...p} className="campo-entrada" type="date" name="desde" value={desde} onChange={(e) => setDesde(e.target.value)} />}
        />
        <Campo
          etiqueta="Hasta (incluido)"
          error={errores.hasta}
          entrada={(p) => <input {...p} className="campo-entrada" type="date" name="hasta" value={hasta} min={desde || undefined} placeholder={desde} onChange={(e) => setHasta(e.target.value)} />}
        />
      </div>
      <Motivo opciones={MOTIVOS_DE_CIERRE} valor={motivo} alCambiar={setMotivo} error={errores.motivo} />
      {citas !== null && citas > 0 && (
        <p className="conf-citas" role="status">
          Esos días hay {citas} {citas === 1 ? "cita agendada" : "citas agendadas"}{doctor ? " con ese doctor" : ""}. Al cerrar no se cancelan: {citas === 1 ? "sigue" : "siguen"} en la agenda para que recepción avise y mueva.
        </p>
      )}
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Cerrando…" : "Cerrar"}
        </button>
      </div>
    </form>
  );
}

function FormApertura({ ctx }: { ctx: Contexto }) {
  const doctores = ctx.clinica.doctores.filter((d) => d.activo);
  const [sucursal, setSucursal] = useState(ctx.clinica.sucursales[0]?.id ?? "");
  const [doctor, setDoctor] = useState(doctores[0]?.id ?? "");
  const [fecha, setFecha] = useState("");
  const [abre, setAbre] = useState("10:00");
  const [cierra, setCierra] = useState("13:00");
  const [motivo, setMotivo] = useState("");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function abrir(e: FormEvent) {
    e.preventDefault();
    const r = revisarApertura({ sucursal, doctor, fecha, abre, cierra, motivo });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = await abrirDia(ctx.supabase, ctx.empresa, r.datos);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    const quien = conArticulo(doctorCorto(doctores.find((d) => d.id === doctor)?.nombre ?? "El doctor"), true);
    const donde = ctx.clinica.sucursales.find((s) => s.id === sucursal)?.nombre ?? "la sucursal";
    ctx.hecho(`Listo: ${quien} abre el ${fechas(fecha, fecha, ctx.hoy)} en ${donde}, de ${hora(abre)} a ${hora(cierra)}.`);
    setFecha("");
    setMotivo("");
  }

  return (
    <form className="formulario" onSubmit={abrir} noValidate aria-label="Abrir un día">
      <p className="campo-ayuda">Un horario de un solo día para un doctor: el sábado de una campaña, o urgencias en un día cerrado.</p>
      <CampoElegir etiqueta="Sucursal" name="sucursal" value={sucursal} error={errores.sucursal} onChange={(e) => setSucursal(e.target.value)}>
        {ctx.clinica.sucursales.map((s) => (
          <option key={s.id} value={s.id}>
            {s.nombre}
          </option>
        ))}
      </CampoElegir>
      <CampoElegir etiqueta="Doctor" name="doctor" value={doctor} error={errores.doctor} onChange={(e) => setDoctor(e.target.value)}>
        {doctores.map((d) => (
          <option key={d.id} value={d.id}>
            {doctorCorto(d.nombre)}
          </option>
        ))}
      </CampoElegir>
      <Campo
        etiqueta="Fecha"
        error={errores.fecha}
        entrada={(p) => <input {...p} className="campo-entrada" type="date" name="fecha" value={fecha} onChange={(e) => setFecha(e.target.value)} />}
      />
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
      <Motivo opciones={MOTIVOS_DE_APERTURA} valor={motivo} alCambiar={setMotivo} error={errores.motivo} />
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Abriendo…" : "Abrir"}
        </button>
      </div>
    </form>
  );
}
