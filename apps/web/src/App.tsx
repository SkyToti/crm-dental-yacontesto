import { useEffect } from "react";
import { LazyMotion, MotionConfig } from "motion/react";
import type { Session } from "@supabase/supabase-js";
import { MINUTOS_SIN_USO } from "@crm/dominio/accesos";
import Clinica from "./clinica/Clinica";
import { precargar } from "./perezosas";
import Acceso, { Columna } from "./sesion/Acceso";
import { almacenLocal } from "./sesion/recientes";
import { leerCopia } from "./sinRed/copia";
import VersionNueva from "./sinRed/VersionNueva";
import { useSesion } from "./sesion/useSesion";
import { useSinUso } from "./sesion/useSinUso";
import { supabase, type Cliente } from "./supabase";

/** Las funciones de animación bajan aparte, en paralelo al arrancar (LazyMotion; DISENO.md §4) */
const cargarFunciones = () => import("./motor/funciones").then((r) => r.default);

export default function App() {
  // Lo que baja aparte (perezosas.tsx), en cuanto hay un rato libre: así ya está cuando alguien lo abre
  useEffect(() => precargar(), []);
  return (
    <LazyMotion features={cargarFunciones} strict>
      <MotionConfig reducedMotion="user">
        {supabase ? <ConSesion supabase={supabase} /> : <SinConfigurar />}
        <VersionNueva />
      </MotionConfig>
    </LazyMotion>
  );
}

/**
 * La puerta de toda la app (subfase 1.2): hasta que la sesión está completa (el segundo factor y, si la había,
 * la contraseña temporal ya cambiada) se ve el paso que falta; después, la clínica. La sesión se cierra sola
 * tras unos minutos sin uso, y «Cambiar de usuario» la cierra en el acto: en los dos casos solo la de esta
 * pantalla, no la del celular de esa persona.
 */
function ConSesion({ supabase }: { supabase: Cliente }) {
  const s = useSesion(supabase);
  const aviso = useSinUso(s.sesion !== null, () => {
    void s.salir(`La sesión se cerró sola tras ${MINUTOS_SIN_USO} minutos sin uso. Vuelve a entrar.`);
  });

  // Sin internet desde el arranque: cuando vuelva, se empieza de nuevo y la sesión se revisa como siempre (1.7)
  const sinRed = s.etapa.tipo === "sin_red";
  useEffect(() => {
    if (!sinRed) return;
    const volver = () => window.location.reload();
    window.addEventListener("online", volver);
    return () => window.removeEventListener("online", volver);
  }, [sinRed]);

  if (s.cargando) return <main className="acceso" aria-busy="true" />;
  return (
    <>
      {s.etapa.tipo === "lista" && s.sesion ? (
        <Clinica key={s.sesion.user.id} supabase={supabase} sesion={s.sesion} alCambiarUsuario={() => void s.salir(null)} />
      ) : s.etapa.tipo === "sin_red" && s.sesion ? (
        <SinRed supabase={supabase} sesion={s.sesion} alCambiarUsuario={() => void s.salir(null)} />
      ) : (
        s.etapa.tipo !== "lista" &&
        s.etapa.tipo !== "sin_red" && (
          <Acceso
            key={s.etapa.tipo}
            supabase={supabase}
            etapa={s.etapa}
            motivo={s.motivo}
            alSalir={() => void s.salir(null)}
            alEntrarConLaNueva={s.entrarConLaNueva}
          />
        )
      )}
      {aviso !== null && (
        <div className="aviso-sin-uso" role="status">
          <span className="sr-only">Por falta de uso, la sesión está por cerrarse. Mueve el ratón o toca la pantalla para seguir.</span>
          <span aria-hidden="true">
            Por falta de uso, la sesión se cierra en {aviso} s. Mueve el ratón o toca la pantalla para seguir.
          </span>
        </div>
      )}
    </>
  );
}

/**
 * Sin internet, con la sesión todavía viva (1.7; decisión D4 de Diego): la agenda de hoy guardada en este aparato, solo
 * para ver. Si no hay copia (nadie la abrió hoy aquí, o ya es otro día), lo dice y espera a que vuelva la conexión.
 */
function SinRed({ supabase, sesion, alCambiarUsuario }: { supabase: Cliente; sesion: Session; alCambiarUsuario: () => void }) {
  const copia = leerCopia(almacenLocal(), sesion.user.id);
  if (copia) return <Clinica supabase={supabase} sesion={sesion} alCambiarUsuario={alCambiarUsuario} copia={copia} />;
  return (
    <Columna titulo="Sin internet" que="En este aparato no hay una agenda de hoy guardada. Cuando vuelva la conexión, la app sigue sola.">
      <p className="acceso-que">Mientras tanto no se puede ver ni cambiar nada: los datos viven en la nube de la clínica.</p>
    </Columna>
  );
}

function SinConfigurar() {
  return (
    <Columna titulo="Falta configurar" que="La app no sabe a qué base conectarse.">
      <p className="acceso-que">
        Faltan <strong>VITE_SUPABASE_URL</strong> y <strong>VITE_SUPABASE_PUBLISHABLE_KEY</strong> en <strong>CRM-DENTAL/.env.local</strong>{" "}
        (en Vercel, en las variables del proyecto). Las dos son públicas; la llave secreta nunca va aquí.
      </p>
    </Columna>
  );
}
