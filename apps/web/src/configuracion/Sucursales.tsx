/**
 * Las sucursales (F2.1): su nombre, su domicilio y su zona horaria, y dar de alta una nueva. La zona se elige al darla de
 * alta y después solo se ve (decisión del plan de F2.1, aprobada por Diego): cambiarla movería a la vista las citas ya
 * agendadas y los horarios, que son de la hora de la sucursal. Una sucursal no se archiva todavía. Al equipo se le asigna
 * en «Personal».
 */
import { useState, type FormEvent } from "react";
import { nombreDeLaZona, revisarSucursal, ZONAS } from "@crm/dominio/clinica";
import { Campo } from "../sesion/Acceso";
import { CampoElegir } from "./comun";
import type { Contexto } from "./Configuracion";
import { cambiarSucursal, darDeAltaSucursal, type SucursalDeLaClinica } from "./datos";

export default function Sucursales({ ctx }: { ctx: Contexto }) {
  const [editando, setEditando] = useState<string | null>(null);
  const actual = ctx.clinica.sucursales.find((s) => s.id === editando) ?? null;
  return (
    <div className="conf-dos">
      <section aria-label="Tus sucursales">
        <ul className="conf-lista">
          {ctx.clinica.sucursales.map((s) => (
            <li key={s.id} className="conf-renglon" data-elegido={s.id === editando || undefined}>
              <span className="conf-nombre">{s.nombre}</span>
              <button type="button" className="boton conf-boton" onClick={() => setEditando(s.id)} aria-label={`Cambiar ${s.nombre}`}>
                Cambiar
              </button>
              <span className="conf-detalle">{s.domicilio ?? "Sin domicilio: si lo pones, el consentimiento lo propone como lugar"}</span>
              <span className="conf-detalle">Zona: {nombreDeLaZona(s.zona_horaria)}</span>
            </li>
          ))}
        </ul>
      </section>
      <FormSucursal key={editando ?? "nueva"} ctx={ctx} sucursal={actual} alTerminar={() => setEditando(null)} />
    </div>
  );
}

function FormSucursal({ ctx, sucursal, alTerminar }: { ctx: Contexto; sucursal: SucursalDeLaClinica | null; alTerminar: () => void }) {
  const [nombre, setNombre] = useState(sucursal?.nombre ?? "");
  const [domicilio, setDomicilio] = useState(sucursal?.domicilio ?? "");
  const [zona, setZona] = useState(sucursal?.zona_horaria ?? ZONAS[0]!.zona);
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = revisarSucursal({ nombre, domicilio, zona });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = sucursal
      ? await cambiarSucursal(ctx.supabase, sucursal.id, { nombre: r.datos.nombre, domicilio: r.datos.domicilio })
      : await darDeAltaSucursal(ctx.supabase, ctx.empresa, r.datos);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    if (sucursal) {
      const antes = { nombre: sucursal.nombre, domicilio: sucursal.domicilio };
      ctx.hecho(`Listo: ${r.datos.nombre} quedó con sus datos nuevos.`, () => cambiarSucursal(ctx.supabase, sucursal.id, antes));
    } else {
      ctx.hecho(`Listo: ${r.datos.nombre} ya es una sucursal. Asígnale su equipo en «Personal» y sus horarios aquí.`);
      setNombre("");
      setDomicilio("");
    }
    alTerminar();
  }

  return (
    <form className="formulario conf-tarjeta" onSubmit={guardar} noValidate aria-labelledby="conf-sucursal-titulo">
      <h2 className="alta-titulo" id="conf-sucursal-titulo">
        {sucursal ? `Cambiar ${sucursal.nombre}` : "Dar de alta una sucursal"}
      </h2>
      <Campo
        etiqueta="Nombre"
        error={errores.nombre}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" maxLength={80} value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      />
      <Campo
        etiqueta="Domicilio"
        error={errores.domicilio}
        ayuda="Calle, número, colonia, ciudad y estado. Es el lugar que propone el consentimiento."
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" maxLength={200} value={domicilio} onChange={(e) => setDomicilio(e.target.value)} />}
      />
      <CampoElegir
        etiqueta="Zona horaria"
        name="zona"
        value={zona}
        disabled={!!sucursal}
        error={errores.zona}
        ayuda={sucursal ? "La zona se elige al dar de alta la sucursal. Si está mal, pídele a YaContesto que la cambie: las citas ya agendadas se verían a otra hora." : "La de la ciudad de la sucursal: sus horarios y sus citas van en esa hora."}
        onChange={(e) => setZona(e.target.value)}
      >
        {ZONAS.map((z) => (
          <option key={z.zona} value={z.zona}>
            {z.nombre}
          </option>
        ))}
      </CampoElegir>
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : sucursal ? "Guardar" : "Dar de alta"}
        </button>
        {sucursal && (
          <button type="button" className="boton" onClick={alTerminar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
