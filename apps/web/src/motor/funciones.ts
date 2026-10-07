// Las funciones de animación de motion (maquetación compartida y arrastre): bajan en paralelo al arrancar,
// fuera del JS inicial (LazyMotion; DISENO.md §4). Los componentes usan m.* en vez de motion.*.
import { domMax } from "motion/react";
export default domMax;
