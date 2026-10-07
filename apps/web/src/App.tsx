import { useEffect, useState } from "react";
import { LazyMotion, MotionConfig } from "motion/react";
import { diaLegible, horaLegible } from "@crm/dominio/tiempo";
import { Arcada, IconoHoy } from "./ui/iconos";

/** Las funciones de animación bajan aparte, en paralelo al arrancar (LazyMotion; DISENO.md §4) */
const cargarFunciones = () => import("./motor/funciones").then((r) => r.default);

/** La sucursal activa. Ficticia hasta que existan los accesos (subfase 1.2): entonces sale de la base. */
const SUCURSAL = { clinica: "Clínica Dental Ejemplo", nombre: "Centro", zona: "America/Mexico_City" };

/** La hora de la sucursal, al minuto (se revisa cada 15 s para no quedarse atrás al cambiar de minuto) */
function useAhora(): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAhora(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return ahora;
}

export default function App() {
  const ahora = useAhora();
  return (
    <LazyMotion features={cargarFunciones} strict>
      <MotionConfig reducedMotion="user">
        <main className="inicio">
          <header className="inicio-barra">
            <span className="inicio-marca">
              <Arcada tam={24} />
              CRM YaContesto
            </span>
            <span className="inicio-clinica">
              {SUCURSAL.clinica} · {SUCURSAL.nombre}
            </span>
          </header>

          <div className="agenda-cabeza">
            <div>
              <h1 className="agenda-titulo">Hoy</h1>
              <p className="agenda-que inicio-fecha">
                <span>{diaLegible(ahora, SUCURSAL.zona)}</span>
                <span className="inicio-ahora">
                  <span className="inicio-punto" aria-hidden="true" />
                  <span>
                    <span className="sr-only">Ahora: </span>
                    {horaLegible(ahora, SUCURSAL.zona)}
                  </span>
                </span>
              </p>
            </div>
          </div>

          <section className="inicio-vacio" aria-label="Las citas de hoy">
            <IconoHoy tam={28} />
            <p className="inicio-vacio-titulo">Aquí verás las citas del día.</p>
            <p className="inicio-vacio-texto">
              La agenda llega en la subfase 1.4. Antes van los datos, los accesos y los pacientes.
            </p>
          </section>

          <footer className="agenda-nota">Clínica ficticia y sin datos todavía · Cimientos del CRM (subfase 1.0)</footer>
        </main>
      </MotionConfig>
    </LazyMotion>
  );
}
