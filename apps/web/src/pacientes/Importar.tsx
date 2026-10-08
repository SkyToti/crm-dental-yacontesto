/**
 * Importar pacientes desde la hoja de la clínica (subfase 1.3; docs/decisiones/0007): lo «hecho por ti» de la
 * instalación, y solo el dueño lo ve. Crece desde su botón en «Pacientes». Cuatro pasos y nada se guarda hasta el
 * último: el archivo (CSV o .xlsx), las columnas, el ensayo con sus conteos y, al importar, el reporte que cuadra
 * contra la base. El ensayo es @crm/dominio/importar; el lector de CSV y .xlsx (@crm/dominio/hojas) baja aparte, al
 * elegir el archivo.
 */
import { useMemo, useState } from "react";
import type { Hoja } from "@crm/dominio/hojas";
import {
  adivinarMapeo,
  bloques,
  CAMPOS,
  cuadra,
  ensayar,
  faltaEnMapeo,
  fechaDeCelda,
  NOMBRE_DEL_ORDEN,
  ordenDeLasFechas,
  type Campo,
  type LecturaDeFechas,
  type Mapeo,
  type OrdenDeFechas,
  type Plan,
} from "@crm/dominio/importar";
import { fechaLocalYMD } from "@crm/dominio/tiempo";
import type { Cliente } from "../supabase";
import type { Opcion, Sucursal } from "../sesion/donde";
import { marcarUso } from "../sesion/uso";
import { Campo as CampoDeFormulario } from "../sesion/Acceso";
import Pantalla from "../ui/PantallaCompleta";
import { contar, duplicadosDe, insertar } from "./datos";

const TAMANO_DE_BLOQUE = 500;
const n = (x: number) => x.toLocaleString("es-MX");
const columnaDe = (i: number) => (i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`);

type Paso =
  | { tipo: "archivo"; error?: string }
  | { tipo: "columnas"; nombre: string; hoja: Hoja; mapeo: Mapeo; orden: OrdenDeFechas | null; error?: string | undefined }
  | { tipo: "ensayo"; nombre: string; hoja: Hoja; mapeo: Mapeo; orden: OrdenDeFechas | null; plan: Plan; fechasEscritas: number }
  | { tipo: "guardando"; hechos: number; de: number }
  | { tipo: "reporte"; plan: Plan; antes: number; despues: number; importados: number; error: string | null };

interface Props {
  supabase: Cliente;
  opcion: Opcion;
  sucursal: Sucursal;
  alCerrar: () => void;
  /** ya entraron pacientes: la lista de atrás se vuelve a pedir */
  alImportar: () => void;
}

export default function Importar({ supabase, opcion, sucursal, alCerrar, alImportar }: Props) {
  const empresa = opcion.empresa_id;
  const [paso, setPaso] = useState<Paso>({ tipo: "archivo" });
  const [ocupado, setOcupado] = useState(false);

  async function elegirArchivo(archivo: File | undefined) {
    if (!archivo) return;
    marcarUso();
    setOcupado(true);
    try {
      const { leerHoja } = await import("@crm/dominio/hojas");
      const hoja = await leerHoja(new Uint8Array(await archivo.arrayBuffer()), archivo.name);
      if (hoja.filas.length === 0) throw new Error("El archivo no trae renglones debajo de los encabezados.");
      const mapeo = adivinarMapeo(hoja.encabezados);
      // El orden de las fechas, si el archivo lo dice; si no, null: se pregunta en el paso de columnas
      setPaso({ tipo: "columnas", nombre: archivo.name, hoja, mapeo, orden: ordenDeLasFechas(hoja, mapeo.fecha_nacimiento).orden });
    } catch (e) {
      setPaso({ tipo: "archivo", error: (e as Error).message });
    } finally {
      setOcupado(false);
    }
  }

  async function hacerEnsayo(p: Extract<Paso, { tipo: "columnas" }>) {
    const falta = faltaEnMapeo(p.mapeo);
    if (falta) return setPaso({ ...p, error: falta });
    const lectura = ordenDeLasFechas(p.hoja, p.mapeo.fecha_nacimiento);
    if (p.orden === null && lectura.ambiguas > 0) {
      return setPaso({ ...p, error: "Elige cómo vienen las fechas de nacimiento: día/mes/año o mes/día/año." });
    }
    marcarUso();
    setOcupado(true);
    try {
      const plan = await ensayar(p.hoja, p.mapeo, fechaLocalYMD(new Date(), sucursal.zona_horaria), duplicadosDe(supabase, empresa), {
        tamano: TAMANO_DE_BLOQUE,
        ordenFechas: p.orden ?? "dia-mes",
      });
      setPaso({ tipo: "ensayo", nombre: p.nombre, hoja: p.hoja, mapeo: p.mapeo, orden: p.orden, plan, fechasEscritas: lectura.escritas });
    } catch (e) {
      setPaso({ ...p, error: (e as Error).message });
    } finally {
      setOcupado(false);
    }
  }

  async function importar(plan: Plan) {
    marcarUso();
    let antes: number;
    try {
      antes = await contar(supabase, empresa);
    } catch (e) {
      return setPaso({ tipo: "reporte", plan, antes: Number.NaN, despues: Number.NaN, importados: 0, error: (e as Error).message });
    }
    let importados = 0;
    let error: string | null = null;
    setPaso({ tipo: "guardando", hechos: 0, de: plan.nuevas.length });
    for (const bloque of bloques(plan.nuevas, TAMANO_DE_BLOQUE)) {
      error = await insertar(supabase, empresa, bloque.map((f) => f.datos!));
      if (error) break;
      importados += bloque.length;
      marcarUso(); // importar miles tarda: que no se cierre la sesión a media carga
      setPaso({ tipo: "guardando", hechos: importados, de: plan.nuevas.length });
    }
    const despues = await contar(supabase, empresa).catch(() => Number.NaN);
    setPaso({ tipo: "reporte", plan, antes, despues, importados, error });
    if (importados > 0) alImportar();
  }

  return (
    <Pantalla
      layoutId="importar"
      titulo="Importar pacientes"
      sub="Desde la hoja de su sistema anterior: CSV o Excel (.xlsx). Nada se guarda hasta el final."
      clase="importar"
      alCerrar={alCerrar}
    >
      <div className="imp-cuerpo" aria-busy={ocupado}>
        {paso.tipo === "archivo" && <ElegirArchivo error={paso.error} ocupado={ocupado} alElegir={(a) => void elegirArchivo(a)} />}
        {paso.tipo === "columnas" && (
          <Columnas
            paso={paso}
            ocupado={ocupado}
            alCambiar={(mapeo) =>
              setPaso({
                ...paso,
                mapeo,
                // otra columna de fechas: su orden se vuelve a leer
                orden: mapeo.fecha_nacimiento === paso.mapeo.fecha_nacimiento ? paso.orden : ordenDeLasFechas(paso.hoja, mapeo.fecha_nacimiento).orden,
                error: undefined,
              })
            }
            alOrden={(orden) => setPaso({ ...paso, orden, error: undefined })}
            alEnsayar={() => void hacerEnsayo(paso)}
            alOtroArchivo={() => setPaso({ tipo: "archivo" })}
          />
        )}
        {paso.tipo === "ensayo" && (
          <Ensayo
            nombre={paso.nombre}
            plan={paso.plan}
            fechas={paso.fechasEscritas > 0 ? (paso.orden ?? "dia-mes") : null}
            alImportar={() => void importar(paso.plan)}
            alColumnas={() => setPaso({ tipo: "columnas", nombre: paso.nombre, hoja: paso.hoja, mapeo: paso.mapeo, orden: paso.orden })}
          />
        )}
        {paso.tipo === "guardando" && (
          <p className="imp-guardando" role="status">
            Guardando: {n(paso.hechos)} de {n(paso.de)}…
          </p>
        )}
        {paso.tipo === "reporte" && <Reporte {...paso} alOtro={() => setPaso({ tipo: "archivo" })} alCerrar={alCerrar} />}
      </div>
      <p className="agenda-nota">
        Cada paciente que entra queda en la bitácora con tu nombre · Es el mismo paciente si tiene la misma CURP, o el mismo teléfono y el mismo nombre
      </p>
    </Pantalla>
  );
}

function ElegirArchivo({ error, ocupado, alElegir }: { error?: string | undefined; ocupado: boolean; alElegir: (a: File | undefined) => void }) {
  const [encima, setEncima] = useState(false);
  return (
    <section className="imp-paso" aria-labelledby="imp-archivo-titulo">
      <h2 className="alta-titulo" id="imp-archivo-titulo">
        1. El archivo
      </h2>
      <label
        className="imp-soltar"
        data-encima={encima || undefined}
        onDragOver={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault();
          setEncima(false);
          alElegir(e.dataTransfer.files[0]);
        }}
      >
        <span className="imp-soltar-titulo">{ocupado ? "Leyendo el archivo…" : "Elige el archivo, o suéltalo aquí"}</span>
        <span className="imp-soltar-que">CSV o Excel (.xlsx). La primera fila son los encabezados de las columnas.</span>
        <input
          className="imp-archivo"
          type="file"
          accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          disabled={ocupado}
          aria-label="Elegir el archivo de pacientes"
          onChange={(e) => alElegir(e.target.files?.[0])}
        />
      </label>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** Por qué ese orden: el renglón que lo dice, que vienen mezcladas, o que ninguna lo dice y hay que elegir */
function explicacionDelOrden(l: LecturaDeFechas): string {
  if (l.orden === null) {
    return `Ninguna fecha lo dice: en las ${n(l.ambiguas)} que cambian según el orden, el día y el mes son de 12 o menos. Revisa en su sistema una que conozcas y elige.`;
  }
  const otro: OrdenDeFechas = l.orden === "dia-mes" ? "mes-dia" : "dia-mes";
  if (l.mezcladas && l.contraria) {
    return `Vienen mezcladas: el renglón ${l.prueba!.n} («${l.prueba!.texto}») solo cuadra como ${NOMBRE_DEL_ORDEN[l.orden]}, y el ${l.contraria.n} («${l.contraria.texto}»), solo como ${NOMBRE_DEL_ORDEN[otro]}. Las que no cuadren con el orden que elijas quedarán vacías, con aviso.`;
  }
  return `Lo dice el renglón ${l.prueba!.n}: «${l.prueba!.texto}» solo puede ser ${NOMBRE_DEL_ORDEN[l.orden]}.`;
}

/** «1985-03-05» → «5 mar 1985»: con el nombre del mes, que no se presta a leerse al revés */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const sinAmbiguedad = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;

function Columnas({ paso, ocupado, alCambiar, alOrden, alEnsayar, alOtroArchivo }: {
  paso: Extract<Paso, { tipo: "columnas" }>;
  ocupado: boolean;
  alCambiar: (m: Mapeo) => void;
  alOrden: (o: OrdenDeFechas) => void;
  alEnsayar: () => void;
  alOtroArchivo: () => void;
}) {
  const lectura = useMemo(() => ordenDeLasFechas(paso.hoja, paso.mapeo.fecha_nacimiento), [paso.hoja, paso.mapeo.fecha_nacimiento]);
  const ancho = Math.max(paso.hoja.encabezados.length, ...paso.hoja.filas.slice(0, 50).map((f) => f.length));
  const nombreDeColumna = (i: number) => (paso.hoja.encabezados[i] ? `${paso.hoja.encabezados[i]} (columna ${columnaDe(i)})` : `Columna ${columnaDe(i)}`);
  const ejemplo = (campo: Campo) => {
    const i = paso.mapeo[campo];
    if (i === undefined) return null;
    const valores = paso.hoja.filas.map((f) => f[i]).filter((v) => v !== null && v !== undefined && String(v).trim() !== "");
    if (campo !== "fecha_nacimiento") return valores[0] === undefined ? null : String(valores[0]);
    // La fecha, como se va a leer: de ejemplo, una que cambie según el orden, para que se vea qué decide la elección
    const leer = (v: (typeof valores)[number], o: OrdenDeFechas) => fechaDeCelda(v, paso.hoja.fechas1904, o);
    const valor = valores.find((v) => leer(v, "dia-mes") && leer(v, "mes-dia") && leer(v, "dia-mes") !== leer(v, "mes-dia")) ?? valores[0];
    if (valor === undefined || valor === null) return null;
    if (paso.orden === null && lectura.ambiguas > 0) return `${valor}, según cómo vengan las fechas (elígelo abajo)`;
    const iso = leer(valor, paso.orden ?? "dia-mes");
    return typeof valor === "number" ? (iso ? sinAmbiguedad(iso) : String(valor)) : `${valor} → ${iso ? sinAmbiguedad(iso) : "no es una fecha"}`;
  };
  const usadas = new Set(Object.values(paso.mapeo));
  const ignoradas = Array.from({ length: ancho }, (_, i) => i).filter((i) => !usadas.has(i));

  return (
    <section className="imp-paso" aria-labelledby="imp-columnas-titulo">
      <h2 className="alta-titulo" id="imp-columnas-titulo">
        2. Las columnas de «{paso.nombre}»
      </h2>
      <p className="acceso-que">
        {n(paso.hoja.filas.length)} renglones. Revisa de qué columna sale cada dato: las adiviné por su encabezado.
      </p>
      <div className="imp-mapeo">
        {(Object.keys(CAMPOS) as Campo[]).map((campo) => {
          const muestra = ejemplo(campo);
          return (
            <CampoDeFormulario
              key={campo}
              etiqueta={CAMPOS[campo]}
              {...(muestra && { ayuda: `Por ejemplo: ${muestra}` })}
              entrada={(p) => (
                <select
                  {...p}
                  className="campo-entrada"
                  value={paso.mapeo[campo] ?? ""}
                  onChange={(e) => {
                    const m = { ...paso.mapeo };
                    if (e.target.value === "") delete m[campo];
                    else m[campo] = Number(e.target.value);
                    alCambiar(m);
                  }}
                >
                  <option value="">No viene</option>
                  {Array.from({ length: ancho }, (_, i) => (
                    <option key={i} value={i}>
                      {nombreDeColumna(i)}
                    </option>
                  ))}
                </select>
              )}
            />
          );
        })}
      </div>
      {(lectura.orden !== null || lectura.ambiguas > 0) && (
        <fieldset className="opciones imp-orden">
          <legend className="campo-etiqueta">¿Cómo vienen las fechas de nacimiento?</legend>
          {(["dia-mes", "mes-dia"] as const).map((o) => (
            <label key={o} className="opcion">
              <input type="radio" name="orden-fechas" checked={paso.orden === o} onChange={() => alOrden(o)} />
              <span>{o === "dia-mes" ? "Día/mes/año (15/03/1985)" : "Mes/día/año (03/15/1985)"}</span>
            </label>
          ))}
          <span className="campo-ayuda">{explicacionDelOrden(lectura)}</span>
        </fieldset>
      )}
      {ignoradas.length > 0 && <p className="imp-ignoradas">No se importan: {ignoradas.map(nombreDeColumna).join(", ")}.</p>}
      {paso.error && (
        <p className="campo-error" role="alert">
          {paso.error}
        </p>
      )}
      <div className="formulario-acciones">
        <button type="button" className="boton boton-principal" onClick={alEnsayar} disabled={ocupado}>
          {ocupado ? "Revisando contra la base…" : "Hacer el ensayo, sin guardar"}
        </button>
        <button type="button" className="boton" onClick={alOtroArchivo} disabled={ocupado}>
          Elegir otro archivo
        </button>
      </div>
    </section>
  );
}

function Cifras({ plan }: { plan: Plan }) {
  return (
    <div className="imp-cifras">
      {(
        [
          [plan.nuevas.length, plan.nuevas.length === 1 ? "nuevo" : "nuevos", "nuevas"],
          [plan.existentes.length, "ya existían", "existentes"],
          [plan.repetidas.length, plan.repetidas.length === 1 ? "repetido en el archivo" : "repetidos en el archivo", "repetidas"],
          [plan.errores.length, "con errores", "errores"],
        ] as const
      ).map(([valor, etiqueta, clave]) => (
        <p key={clave} className="agenda-cifra" data-conteo={clave}>
          <span className="agenda-cifra-valor">{n(valor)}</span>
          <span className="agenda-cifra-etiqueta">{etiqueta}</span>
        </p>
      ))}
    </div>
  );
}

function Ensayo({ nombre, plan, fechas, alImportar, alColumnas }: {
  nombre: string;
  plan: Plan;
  /** el orden en que se leyeron las fechas escritas, si las hubo */
  fechas: OrdenDeFechas | null;
  alImportar: () => void;
  alColumnas: () => void;
}) {
  const suma = plan.nuevas.length + plan.existentes.length + plan.repetidas.length + plan.errores.length;
  return (
    <section className="imp-paso" aria-labelledby="imp-ensayo-titulo">
      <h2 className="alta-titulo" id="imp-ensayo-titulo">
        3. El ensayo de «{nombre}», sin guardar nada
      </h2>
      <Cifras plan={plan} />
      <p className="imp-cuadre" data-cuadra={cuadra(plan)}>
        {n(plan.nuevas.length)} + {n(plan.existentes.length)} + {n(plan.repetidas.length)} + {n(plan.errores.length)} = {n(suma)} de {n(plan.filas)}{" "}
        renglones con datos: {cuadra(plan) ? "cuadra." : "NO cuadra."}
        {plan.vacias > 0 && ` Los ${n(plan.vacias)} renglones vacíos no cuentan.`}
      </p>
      {fechas && <p className="imp-nota">Las fechas escritas se leyeron como {NOMBRE_DEL_ORDEN[fechas]}.</p>}
      {plan.sinLlave > 0 && (
        <p className="imp-nota">
          {n(plan.sinLlave)} de los nuevos no traen teléfono ni CURP: no hay con qué saber si ya estaban. Si vuelves a importar este archivo,
          entrarían otra vez.
        </p>
      )}
      <Detalle titulo={`Con errores: no entran (${n(plan.errores.length)})`} renglones={plan.errores.map((f) => [f.n, f.error ?? "No se pudo leer"])} />
      <Detalle titulo={`Avisos de los que sí entran (${n(plan.avisos.length)})`} renglones={plan.avisos.map((a) => [a.n, a.texto])} />
      <Detalle
        titulo={`Ya existían: no entran (${n(plan.existentes.length)})`}
        renglones={plan.existentes.map((e) => [e.fila.n, `${e.fila.datos!.nombre}: ya está como ${e.nombre} (por ${e.por === "curp" ? "la CURP" : "el teléfono y el nombre"}).`])}
      />
      <Detalle
        titulo={`Repetidos en el archivo: entra solo el primero (${n(plan.repetidas.length)})`}
        renglones={plan.repetidas.map((r) => [r.fila.n, `${r.fila.datos!.nombre}: repite el renglón ${r.de}.`])}
      />
      <div className="formulario-acciones">
        <button type="button" className="boton boton-principal" onClick={alImportar} disabled={plan.nuevas.length === 0 || !cuadra(plan)}>
          {plan.nuevas.length === 0 ? "No hay nadie nuevo que importar" : `Importar ${n(plan.nuevas.length)} ${plan.nuevas.length === 1 ? "paciente" : "pacientes"}`}
        </button>
        <button type="button" className="boton" onClick={alColumnas}>
          Cambiar las columnas
        </button>
      </div>
    </section>
  );
}

function Detalle({ titulo, renglones }: { titulo: string; renglones: [number, string][] }) {
  if (renglones.length === 0) return null;
  return (
    <details className="imp-detalle">
      <summary>{titulo}</summary>
      <ol className="imp-renglones">
        {renglones.slice(0, 300).map(([numero, texto], i) => (
          <li key={i}>
            <span className="imp-renglon">Renglón {numero}</span> {texto}
          </li>
        ))}
        {renglones.length > 300 && <li>… y {n(renglones.length - 300)} más.</li>}
      </ol>
    </details>
  );
}

function Reporte({ plan, antes, despues, importados, error, alOtro, alCerrar }: Extract<Paso, { tipo: "reporte" }> & { alOtro: () => void; alCerrar: () => void }) {
  const cuadraContraLaBase = antes + importados === despues;
  return (
    <section className="imp-paso" aria-labelledby="imp-reporte-titulo">
      <h2 className="alta-titulo" id="imp-reporte-titulo">
        4. {error ? "La importación se detuvo" : `Se importaron ${n(importados)} ${importados === 1 ? "paciente" : "pacientes"}`}
      </h2>
      {error && (
        <p className="campo-error" role="alert">
          {importados > 0 ? `Entraron ${n(importados)} de ${n(plan.nuevas.length)} y luego la base dijo: ${error}` : error} Vuelve a importar el
          mismo archivo: los que ya entraron saldrán como «ya existían».
        </p>
      )}
      <Cifras plan={{ ...plan, nuevas: plan.nuevas.slice(0, importados) }} />
      <p className="imp-cuadre" data-cuadra={cuadraContraLaBase} data-reporte="">
        Antes había {n(antes)} pacientes; ahora hay {n(despues)}. {n(antes)} + {n(importados)} = {n(antes + importados)}:{" "}
        {cuadraContraLaBase ? "cuadra con la base." : "NO cuadra: alguien más dio de alta pacientes mientras tanto, o algo falló. Revisa la lista."}
      </p>
      <div className="formulario-acciones">
        <button type="button" className="boton boton-principal" onClick={alCerrar}>
          Ver la lista de pacientes
        </button>
        <button type="button" className="boton" onClick={alOtro}>
          Importar otro archivo
        </button>
      </div>
    </section>
  );
}
