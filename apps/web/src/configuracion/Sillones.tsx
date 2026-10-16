/**
 * Los sillones de cada sucursal (F2.1): son los carriles del Día. Se dan de alta, se renombran y, si uno deja de usarse,
 * se archiva (nada se borra: sus citas de antes se quedan con él). El nombre no se repite en su sucursal: lo dice la base.
 */
import { useState, type FormEvent } from "react";
import { revisarSillon } from "@crm/dominio/clinica";
import { Campo } from "../sesion/Acceso";
import { CampoElegir } from "./comun";
import type { Contexto } from "./Configuracion";
import { archivarSillon, cambiarSillon, darDeAltaSillon, type SillonDeLaClinica } from "./datos";

export default function Sillones({ ctx }: { ctx: Contexto }) {
  const [editando, setEditando] = useState<string | null>(null);

  async function archivar(s: SillonDeLaClinica) {
    const problema = await archivarSillon(ctx.supabase, s.id, !s.activo);
    if (problema) return ctx.hecho(problema);
    ctx.hecho(s.activo ? `Listo: el ${s.nombre} quedó archivado; ya no sale en la agenda.` : `Listo: el ${s.nombre} sale otra vez en la agenda.`, () =>
      archivarSillon(ctx.supabase, s.id, s.activo),
    );
  }

  return (
    <div className="conf-dos">
      <section aria-label="Los sillones de cada sucursal">
        {ctx.clinica.sucursales.map((suc) => {
          const suyos = ctx.clinica.sillones.filter((s) => s.sucursal_id === suc.id).sort((a, b) => Number(b.activo) - Number(a.activo));
          return (
            <div key={suc.id} className="conf-grupo">
              <h2 className="conf-grupo-titulo">{suc.nombre}</h2>
              {suyos.length === 0 ? (
                <p className="conf-vacio">Sin sillones: sus citas van en «Sin sillón».</p>
              ) : (
                <ul className="conf-lista">
                  {suyos.map((s) => (
                    <li key={s.id} className="conf-renglon" data-archivado={!s.activo || undefined} data-elegido={s.id === editando || undefined}>
                      <span className="conf-nombre">
                        {s.nombre}
                        {!s.activo && <span className="conf-detalle"> · archivado</span>}
                      </span>
                      <span className="conf-botones">
                        {s.activo && (
                          <button type="button" className="boton conf-boton" onClick={() => setEditando(s.id)} aria-label={`Renombrar el ${s.nombre} de ${suc.nombre}`}>
                            Renombrar
                          </button>
                        )}
                        <button type="button" className="boton conf-boton" onClick={() => void archivar(s)} aria-label={`${s.activo ? "Archivar" : "Reactivar"} el ${s.nombre} de ${suc.nombre}`}>
                          {s.activo ? "Archivar" : "Reactivar"}
                        </button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>
      <FormSillon key={editando ?? "nuevo"} ctx={ctx} sillon={ctx.clinica.sillones.find((s) => s.id === editando) ?? null} alTerminar={() => setEditando(null)} />
    </div>
  );
}

function FormSillon({ ctx, sillon, alTerminar }: { ctx: Contexto; sillon: SillonDeLaClinica | null; alTerminar: () => void }) {
  const [sucursal, setSucursal] = useState(sillon?.sucursal_id ?? ctx.clinica.sucursales[0]?.id ?? "");
  const [nombre, setNombre] = useState(sillon?.nombre ?? "");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [enviando, setEnviando] = useState(false);
  const sucursalDe = (id: string) => ctx.clinica.sucursales.find((s) => s.id === id)?.nombre ?? "la sucursal";

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const r = revisarSillon({ nombre });
    if (!r.ok) return setErrores(r.errores);
    setErrores({});
    setEnviando(true);
    const problema = sillon ? await cambiarSillon(ctx.supabase, sillon.id, r.datos.nombre) : await darDeAltaSillon(ctx.supabase, ctx.empresa, sucursal, r.datos.nombre);
    setEnviando(false);
    if (problema) return setErrores({ general: problema });
    if (sillon) {
      const antes = sillon.nombre;
      ctx.hecho(`Listo: el ${antes} de ${sucursalDe(sillon.sucursal_id)} ahora se llama ${r.datos.nombre}.`, () => cambiarSillon(ctx.supabase, sillon.id, antes));
    } else {
      ctx.hecho(`Listo: ${sucursalDe(sucursal)} tiene un sillón más, el ${r.datos.nombre}.`);
      setNombre("");
    }
    alTerminar();
  }

  return (
    <form className="formulario conf-tarjeta" onSubmit={guardar} noValidate aria-labelledby="conf-sillon-titulo">
      <h2 className="alta-titulo" id="conf-sillon-titulo">
        {sillon ? `Renombrar el ${sillon.nombre}` : "Agregar un sillón"}
      </h2>
      {!sillon && (
        <CampoElegir etiqueta="Sucursal" name="sucursal" value={sucursal} onChange={(e) => setSucursal(e.target.value)}>
          {ctx.clinica.sucursales.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </CampoElegir>
      )}
      <Campo
        etiqueta="Nombre"
        error={errores.nombre}
        ayuda={sillon ? `En ${sucursalDe(sillon.sucursal_id)}.` : "Como lo dicen en la clínica: «Sillón 3», «Ortodoncia»."}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" maxLength={60} value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      />
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : sillon ? "Guardar" : "Agregar"}
        </button>
        {sillon && (
          <button type="button" className="boton" onClick={alTerminar}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
