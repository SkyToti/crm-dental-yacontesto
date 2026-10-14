/**
 * Lo que validan con Zod el alta de personal y la contraseña nueva (subfases 1.2 y 1.7): la pantalla «Personal» y las
 * funciones de Vercel (servidor/alta.ts y servidor/contrasena.ts). Vivía en accesos.ts; en 1.7 se mudó aquí para que
 * Zod no baje con la primera pantalla, que usa accesos.ts (la pantalla de entrar y el cierre por falta de uso). Las
 * reglas de la contraseña son las de accesos.ts (problemaDeContrasena): la pantalla de entrar las usa sin Zod.
 */
import { z } from "zod";
import { PUESTOS_DE_ALTA, problemaDeContrasena, QUE_SE_RESTABLECE } from "./accesos";

// z.guid y no z.uuid: el formato basta, y el tipo uuid de la base valida lo demás
const id = (mensaje: string) => z.guid({ error: mensaje });

export const esquemaAlta = z
  .object({
    empresa: id("Falta la empresa."),
    correo: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.email({ error: "Escribe un correo válido." })),
    nombre: z
      .string()
      .trim()
      .min(1, { error: "Escribe su nombre." })
      .max(120, { error: "El nombre va en 120 caracteres o menos." }),
    puesto: z.enum(PUESTOS_DE_ALTA, { error: "El puesto es doctor o recepción." }),
    sucursales: z
      .array(id("Esa sucursal no es válida."))
      .min(1, { error: "Elige al menos una sucursal." })
      .max(50)
      .transform((s) => [...new Set(s)]),
    doctor: id("Esa ficha de doctor no es válida.").nullish(),
  })
  .refine((a) => !a.doctor || a.puesto === "doctor", {
    error: "La ficha de doctor solo va con el puesto de doctor.",
    path: ["doctor"],
  });
export type Alta = z.output<typeof esquemaAlta>;

export const esquemaContrasena = z.object({
  nueva: z.string().superRefine((nueva, ctx) => {
    const problema = problemaDeContrasena(nueva);
    if (problema) ctx.addIssue({ code: "custom", message: problema });
  }),
});

/** Lo que recibe POST /api/acceso (la holgura, CRM-H1): a quién de qué empresa y qué se le restablece */
export const esquemaRestablecer = z.object({
  empresa: id("Falta la empresa."),
  usuario: id("Esa persona no es válida."),
  que: z.enum(QUE_SE_RESTABLECE, { error: "Se restablece la contraseña o el código de la app." }),
});
export type Restablecer = z.output<typeof esquemaRestablecer>;
