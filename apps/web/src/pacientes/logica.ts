/**
 * Lo que la pantalla de pacientes decide sin preguntarle a nadie (subfase 1.3): cómo se dividen las citas de la
 * ficha, cuándo vale la pena buscar y cómo se leen los errores de la base. Sin React, para probarlo solo.
 */
import type { EstadoCita } from "../clinica/datos";

export interface CitaDePaciente {
  id: string;
  inicio: Date;
  fin: Date;
  estado: EstadoCita;
  sucursal: string;
  /** la zona de su sucursal: la cita se lee con la hora de donde ocurre */
  zona: string;
  doctor: string | null;
  servicio: string | null;
}

/**
 * Las próximas, de la más cercana a la más lejana (la que está en curso cuenta como ahora), y las pasadas, de la
 * más reciente a la más vieja. Las visitas son las atendidas; la siguiente, la primera que sigue viva.
 */
export function dividirCitas(citas: CitaDePaciente[], ahora: Date) {
  const proximas = citas.filter((c) => c.fin > ahora).sort((a, b) => a.inicio.getTime() - b.inicio.getTime());
  const pasadas = citas.filter((c) => c.fin <= ahora).sort((a, b) => b.inicio.getTime() - a.inicio.getTime());
  const visitas = citas.filter((c) => c.estado === "atendida").length;
  const siguiente = proximas.find((c) => c.estado === "agendada" || c.estado === "en_sillon") ?? null;
  return { proximas, pasadas, visitas, siguiente };
}

/**
 * El texto con el que vale la pena buscar, o null: desde dos letras, o desde cuatro dígitos si es un teléfono.
 * Con menos, la base no encontraría a nadie (public.buscar_pacientes) y la lista se queda como estaba.
 */
export function consultaUtil(texto: string): string | null {
  const t = texto.trim();
  if (/^[\d\s().+-]*$/.test(t)) return t.replace(/\D/g, "").length >= 4 ? t : null;
  return t.length >= 2 ? t : null;
}

/** Lo que dijo la base al guardar, junto al campo que toca. Zod ya revisó antes: esto es por si acaso. */
export function erroresDeLaBase(error: { code?: string; message?: string } | null): Record<string, string> {
  const que = error?.message ?? "";
  if (error?.code === "23505" && que.includes("curp")) return { curp: "Esta CURP ya es de otro paciente de la clínica." };
  if (error?.code === "23514") {
    for (const [campo, mensaje] of [
      ["telefono", "La base no aceptó este teléfono."],
      ["curp", "La base no aceptó esta CURP."],
      ["correo", "La base no aceptó este correo."],
      ["fecha_nacimiento", "La base no aceptó esta fecha."],
      ["nombre", "La base no aceptó este nombre."],
    ] as const) {
      if (que.includes(`pacientes_${campo}_check`)) return { [campo]: mensaje };
    }
  }
  if (error?.code === "42501") return { general: "Tu puesto no tiene permiso para esto. Pídeselo al dueño de la clínica." };
  if (error) return { general: "La base no aceptó los datos. Revisa los campos e intenta de nuevo." };
  return { general: "No se pudo guardar. Revisa tu conexión e intenta de nuevo." };
}
