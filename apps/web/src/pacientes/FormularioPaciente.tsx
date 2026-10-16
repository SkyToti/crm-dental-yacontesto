/**
 * El alta y la edición de un paciente (subfase 1.3), en la tarjeta de papel, como el alta de «Personal». Valida con
 * las reglas de @crm/dominio/pacientes antes de mandar nada, y al salir del teléfono o de la CURP le pregunta a la
 * base si ya existen (public.posibles_duplicados; docs/decisiones/0007):
 *   - la CURP repetida no se guarda (la base tampoco la acepta);
 *   - el teléfono repetido es solo un aviso, porque las familias comparten teléfono: se confirma que es otra persona.
 * En el alta, arriba, el aviso de privacidad de la clínica (F2.0; docs/decisiones/0013): se le ofrece al paciente antes de
 * pedirle sus datos, abierto en la pantalla o con su enlace copiado para mandárselo. Si la clínica no lo tiene, no sale.
 */
import { useMemo, useState, type FormEvent } from "react";
import { camposDe } from "@crm/dominio/accesos";
import { curpValida, esquemaPaciente, telefonoLegible, telefonoMx, type DatosPaciente } from "@crm/dominio/pacientes";
import type { Cliente } from "../supabase";
import { Campo } from "../sesion/Acceso";
import { marcarUso } from "../sesion/uso";
import { duplicados, guardar, type Coincidencia, type Paciente } from "./datos";

interface Props {
  supabase: Cliente;
  empresa: string;
  /** hoy en la sucursal («AAAA-MM-DD»): nadie nace mañana */
  hoy: string;
  /** null: un alta; si no, sus datos de ahora */
  inicial: Paciente | null;
  /** el enlace al aviso de privacidad de la clínica, si lo tiene: sale arriba del alta */
  aviso?: string | null | undefined;
  alGuardar: (paciente: Paciente, antes: Paciente | null) => void;
  alCancelar: () => void;
  alVerFicha: (id: string) => void;
}

export default function FormularioPaciente({ supabase, empresa, hoy, inicial, aviso, alGuardar, alCancelar, alVerFicha }: Props) {
  const esquema = useMemo(() => esquemaPaciente(hoy), [hoy]);
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [telefono, setTelefono] = useState(inicial?.telefono ? telefonoLegible(inicial.telefono) : "");
  const [correo, setCorreo] = useState(inicial?.correo ?? "");
  const [nacimiento, setNacimiento] = useState(inicial?.fecha_nacimiento ?? "");
  const [curp, setCurp] = useState(inicial?.curp ?? "");
  const [errores, setErrores] = useState<Record<string, string>>({});
  const [coincidencias, setCoincidencias] = useState<Coincidencia[]>([]);
  const [otraPersona, setOtraPersona] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [copiado, setCopiado] = useState<boolean | null>(null);

  /** El enlace del aviso, para mandárselo al paciente por WhatsApp o por correo */
  async function copiarAviso() {
    try {
      await navigator.clipboard.writeText(aviso ?? "");
      setCopiado(true);
    } catch {
      setCopiado(false); // sin permiso para el portapapeles: el enlace se queda a la vista para copiarlo a mano
    }
  }

  const porCurp = coincidencias.filter((c) => c.por === "curp");
  const porTelefono = coincidencias.filter((c) => c.por === "telefono");

  /** Pregunta a la base quién ya tiene ese teléfono o esa CURP; si no contesta, se queda lo que ya sabía */
  async function revisar(candidato: { nombre: string; telefono: string | null; curp: string | null }): Promise<Coincidencia[]> {
    try {
      const c = await duplicados(supabase, empresa, candidato, inicial?.id ?? null);
      setCoincidencias(c);
      if (!c.some((x) => x.por === "telefono")) setOtraPersona(false);
      return c;
    } catch {
      return coincidencias;
    }
  }

  /** Al salir del teléfono o de la CURP, si ya se ven bien escritos */
  const alSalir = () => {
    const c = curp.trim().toUpperCase();
    void revisar({ nombre, telefono: telefonoMx(telefono), curp: curpValida(c) ? c : null });
  };

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const r = esquema.safeParse({ nombre, telefono, correo, fecha_nacimiento: nacimiento, curp });
    if (!r.success) return setErrores(camposDe(r.error));
    setErrores({});
    setEnviando(true);
    marcarUso();
    const c = await revisar({ nombre: r.data.nombre, telefono: r.data.telefono, curp: r.data.curp });
    if (c.some((x) => x.por === "curp")) {
      setEnviando(false);
      return;
    }
    if (c.some((x) => x.por === "telefono") && !otraPersona) {
      setEnviando(false);
      return setErrores({ otra: "Confirma que es otra persona, o abre la ficha de quien ya lo tiene." });
    }
    const g = await guardar(supabase, empresa, r.data satisfies DatosPaciente, inicial?.id ?? null);
    setEnviando(false);
    if ("errores" in g) return setErrores(g.errores);
    alGuardar(g.paciente, inicial);
  }

  const titulo = inicial ? `Editar a ${inicial.nombre}` : "Nuevo paciente";
  return (
    <form className="formulario alta pac-formulario" onSubmit={enviar} noValidate aria-labelledby="pac-formulario-titulo">
      <h2 className="alta-titulo" id="pac-formulario-titulo">
        {titulo}
      </h2>
      {!inicial && aviso && (
        <div className="pac-aviso">
          <p className="pac-aviso-texto">Antes de pedirle sus datos, ofrécele al paciente el aviso de privacidad de la clínica.</p>
          <p className="pac-aviso-acciones">
            <a className="pac-ver" href={aviso} target="_blank" rel="noopener noreferrer">
              Abrir el aviso
            </a>
            <button type="button" className="boton-texto pac-ver" onClick={() => void copiarAviso()}>
              {copiado ? "Enlace copiado" : "Copiar el enlace"}
            </button>
          </p>
          {copiado === false && <p className="pac-aviso-enlace">{aviso}</p>}
        </div>
      )}
      <Campo
        etiqueta="Nombre completo"
        error={errores.nombre}
        entrada={(p) => <input {...p} className="campo-entrada" autoComplete="off" value={nombre} onChange={(e) => setNombre(e.target.value)} />}
      />
      <Campo
        etiqueta="Teléfono (celular)"
        error={errores.telefono}
        ayuda="A 10 dígitos: lada y número."
        entrada={(p) => (
          <input
            {...p}
            className="campo-entrada"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={telefono}
            onChange={(e) => setTelefono(e.target.value)}
            onBlur={alSalir}
          />
        )}
      />
      {porTelefono.length > 0 && (
        <div className="pac-coincidencias" role="status">
          {porTelefono.map((c) => (
            <p key={c.paciente_id} className="pac-coincidencia">
              <span>{c.mismo_nombre ? `Ya hay un paciente con este nombre y este teléfono: ${c.nombre}.` : `${c.nombre} ya tiene este teléfono.`}</span>
              <button type="button" className="boton-texto pac-ver" onClick={() => alVerFicha(c.paciente_id)}>
                Ver su ficha
              </button>
            </p>
          ))}
          <label className="opcion pac-otra">
            <input type="checkbox" checked={otraPersona} onChange={(e) => setOtraPersona(e.target.checked)} />
            <span>Es otra persona con el mismo teléfono (de la misma familia, por ejemplo)</span>
          </label>
          {errores.otra && (
            <p className="campo-error" role="alert">
              {errores.otra}
            </p>
          )}
        </div>
      )}
      <Campo
        etiqueta="Fecha de nacimiento"
        error={errores.fecha_nacimiento}
        entrada={(p) => (
          <input
            {...p}
            className="campo-entrada"
            type="date"
            min="1900-01-01"
            max={hoy}
            value={nacimiento}
            onChange={(e) => setNacimiento(e.target.value)}
          />
        )}
      />
      <Campo
        etiqueta="CURP"
        error={errores.curp ?? (porCurp[0] && `Esta CURP ya es de ${porCurp[0].nombre}.`)}
        entrada={(p) => (
          <input
            {...p}
            className="campo-entrada pac-curp"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={18}
            value={curp}
            onChange={(e) => setCurp(e.target.value.toUpperCase())}
            onBlur={alSalir}
          />
        )}
      />
      {porCurp[0] && (
        <button type="button" className="boton-texto pac-ver" onClick={() => alVerFicha(porCurp[0]!.paciente_id)}>
          Ver la ficha de {porCurp[0].nombre}
        </button>
      )}
      <Campo
        etiqueta="Correo"
        error={errores.correo}
        entrada={(p) => (
          <input {...p} className="campo-entrada" type="email" autoComplete="off" value={correo} onChange={(e) => setCorreo(e.target.value)} />
        )}
      />
      {errores.general && (
        <p className="campo-error" role="alert">
          {errores.general}
        </p>
      )}
      <div className="formulario-acciones">
        <button className="boton boton-principal" type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : inicial ? "Guardar los cambios" : "Dar de alta"}
        </button>
        <button className="boton" type="button" onClick={alCancelar}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
