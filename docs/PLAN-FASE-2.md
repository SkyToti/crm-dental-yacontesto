# Plan del CRM dental de YaContesto: fase 2

> Aprobado por Diego el 15-oct-2026 (encargo CRM-F2), con dos decisiones suyas: el aviso va arriba en el teléfono (D1) y los recordatorios van antes que los cobros (D2). Es el encargo de cada sesión: la sesión de una subfase lee su sección y la hace. Al cerrar cada subfase se actualiza la tabla «Estado» y se deja el encargo de la siguiente en `../ESTADO.md`. La fase 1, con la evidencia de cada subfase y lo que encontró, está en `docs/PLAN-FASE-1.md`.

## Estado

| | Subfase | Estado | Evidencia |
|---|---|---|---|
| F2.0 | Producción y puesta en marcha | **Hecha** (16-oct; decisión 0013 y `docs/PRODUCCION.md`). En producción no se creó ni se pagó nada: D3, D4 y D8 siguen abiertas | `check` 166 + 50 + 111 y el build, con las pruebas nuevas vistas fallar antes: pgTAP `020` (20), `021` (16) y `022` (12); la plantilla (11) y el libro de varias hojas (2); el alta (4), el esquema (3), las firmas (3) y a qué proyecto apunta cada script (4). La «Clínica Piloto Ficticia» se dio de alta en desarrollo con `alta.ts --si`, sin SQL: el ensayo y la nube cuadran en sus 10 cuentas (1 empresa, 2 sucursales, 3 sillones, 6 servicios, 3 doctores, 16 horarios, 4 cuentas, 4 miembros, 2 sucursales asignadas y 2 fichas ligadas), y repetirlo se niega. `e2e:piloto` 24 de 24: sus dos dueños entran con su temporal y su factor, recepción da de alta a un paciente con el aviso a la vista y le agenda, la doctora ve la cita, y nada del expediente. `esquema.ts`, igual: 677 de 677 con las 17 migraciones; por la versión, las 137 NOT NULL de PostgreSQL 18 se comparan por columna, y se arreglaron dos diferencias que no eran de versión (la zona de la sesión y el `\r` de git). `firmas.ts`: 38 de 38 en número y en huella (`353fbc22…`), la misma que da la base con SQL. Las 3 migraciones en la nube con su md5, las guardas vacías, el Asesor sin avisos del esquema y los tipos. La cadena `e2e` 297 de 297 (61 + 57 + 62 + 43 + 50 + 24): los conteos de las otras, los del 13-oct. ~1.4 h activas (de 08:09 a 09:35, con la espera del OK del plan), contra las 4.5 a 6 que calculé |
| F2.1 | La clínica se configura sola | **Hecha** (16-oct; decisión 0014). Con las cuatro que propuse y Diego aprobó con el plan: la zona solo al dar de alta la sucursal, la sucursal no se archiva todavía, se puede cerrar un día con citas (dice cuántas) y el motivo de una cancelación es opcional. No se recortó nada | `check` 186 + 53 + 118 y el build (antes de F2.1: 166 + 50 + 111), con las pruebas nuevas vistas fallar antes: pgTAP `023_por_fecha` (54), `024_motivo_de_cancelacion` (21) y `025_sucursales` (13), y `020_aviso_de_privacidad` con el permiso del dueño (de 20 a 30); `009_doble_factor` cuenta 17 tablas. La comparación de `privado.en_horario` con `@crm/dominio/agenda`, en los mismos 17,280 casos con cierres y aperturas por fecha (el festivo con urgencias, las vacaciones de un doctor, una apertura en un día sin horario y otra que cierra a medianoche, y el cambio de hora de Tijuana): 194 diferencias antes de la regla del dominio y ninguna después. Del dominio, lo de por fecha en la agenda (4) y en el asistente (3) y los formularios de «Clínica» (13); de la puerta, el día cerrado, la apertura y el motivo (3); de la app, la bitácora en palabras y el lugar del consentimiento. La migración rota a propósito de 8 formas, y cada una puso algo en rojo. En la nube: `20261016173105_clinica_se_configura` idéntica a su archivo (md5 `fa544216…`), el Asesor sin avisos del esquema (solo el de Auth de siempre), las guardas de 002 vacías, los tipos regenerados y `esquema.ts` igual, 749 de 749. `e2e:clinica` 56 de 56: la dueña cierra Norte el viernes 20-nov y ni la agenda (Día, Semana y Mes), ni la cita nueva, ni la puerta del asistente lo ofrecen (`ocupados` vacío, `siguiente-dia` se lo salta, `crear` contesta `fuera_de_horario`); le abre ese viernes a una doctora y solo eso se ofrece; cambia el precio de un servicio y la cita nueva lo muestra; recepción y la doctora no ven «Clínica», y la API le niega a recepción cerrar un día (42501); recepción cancela con motivo, la ficha lo dice y «Reactivar» lo quita; en 390, con la hoja de la cita abierta, el aviso va arriba y `avisoSinTapar` no encuentra nada tapado. Su medida de la cita nueva en 390 se vio en rojo sin el arreglo del `<select>` (la hoja a 396 de 390 px; lo único en rojo de las 56). El recorrido, 108 de 108 (27 pantallas × 4 tamaños, 0 errores de consola); sus capturas encontraron los días partidos de Horarios en el iPad vertical y dos textos, arreglados y vueltos a recorrer (24 de 24). El contraste, dentro de la meta en los 4 tamaños: 7,214 textos, el más bajo 5.29:1 (el iPhone) y 16.30:1 en lo grande. Lighthouse en los 4 tamaños: 108 de 108 con 100 de accesibilidad; el único aviso, experimental y sin peso en la nota, es el de los bloques de las citas y las celdas de la Semana y el Mes, que se nombran con su `aria-label` desde 1.4. La cadena `e2e`, 353 de 353 (61 + 57 + 62 + 43 + 50 + 56 + 24; las otras, con los mismos conteos de F2.0). La primera corrida se detuvo en `e2e:agenda`: `irAlDia` contaba celdas y se pasaba de mes en el instante en que la agenda dice «Cargando»; se arregló en las pruebas (`alMesDe`, sin adivinar, `0f7c934`) y la cadena salió entera. Después, el doctor con su artículo en los días cerrados y abiertos, con `e2e:clinica` otra vez en 56 de 56. ~3 h activas (de 10:58 a ~13:55, con la espera del OK del plan), contra las 3 a 4.5 que calculé |
| F2.2 | El bot lee al CRM | **Hecha** (16-oct; decisión 0015). Con la copia de 24 h que decidió Diego al aprobar el plan. Sin migración: la frontera de la llave no cambió. No se recortó nada | `check` 196 + 53 + 127 y el build (antes de F2.2: 186 + 53 + 118), con las pruebas nuevas vistas fallar antes: del dominio, la semana de la sucursal, los días distintos y el contrato estricto (10); de la puerta, `clinica` y el doctor en `crear`, `mover` y `buscar` (13; 38 en total); `013_asistente` fija el precio, la duración y el nombre del doctor que lee el asistente (de 48 a 50). Rota a propósito: la puerta y el dominio de 15 formas (la única que no se puso roja, `clinica` con los servicios archivados, era el Supabase falso, que los filtraba siempre: ahora filtra solo si se le pide, como la base) y los dos permisos de la base: cada una puso algo en rojo. El bot: `npm run check` 469 de 469 (24 nuevas, vistas fallar), roto de 21 formas, todas en rojo; sin el CRM, el prompt del demo (11,996 caracteres) y el de Clínica A, y los textos de `buscar_mis_citas` y `reagendar_cita`, salen idénticos carácter por carácter. `e2e:asistente` 53 de 53 (antes 43): `clinica` cumple su contrato y es lo que dice la base (los 10 servicios con su precio exacto, la semana de Norte, y un cierre y una apertura de prueba que se quitan enseguida), sin nombres ni motivos; `crear`, `buscar` y `mover` dicen el doctor de la base. `e2e:whatsapp` 11 de 11 (antes 7), con el bot real y 6 vueltas del modelo: su config dice la limpieza a $555 y el bot dice $600 (el CRM); la dueña la cambia en «Clínica» a $683 y, sin reiniciar el bot, otro paciente oye $683; la confirmación nombra al «Dr. Andrés Solís Mora». «Clínica» decía que la recepcionista todavía decía los precios de su config: ahora dice que, si la clínica tiene la recepcionista, ella dice el precio nuevo desde el siguiente mensaje (`e2e:clinica` lo revisa: en rojo con el texto de antes, 57 de 57 con el nuevo). La cadena `e2e`, 363 de 363 (61 + 57 + 62 + 53 + 50 + 56 + 24; las otras, con los conteos de F2.1), y después `e2e:clinica` otra vez, 57 de 57, con el aviso corregido. No toca la base: sin md5, Asesor, guardas ni tipos. Antes de empezar: la revisión automática del push de F2.1 salió roja por un tiempo de espera (el `beforeAll` de `pacientes.test.ts` pasó de los 10 s de vitest en la máquina de GitHub); `hookTimeout` de 60 s, por confirmar con el siguiente push. ~1.3 h activas (de 13:49 a ~15:05, con la espera del OK del plan y los ~18 min de la cadena), contra las 2 a 3 que calculé |
| F2.3 | Recordatorios y confirmación | **Hecha** (16-oct; decisión 0016). Con lo que aprobó Diego con el plan: el primer nombre del paciente, botones en la plantilla, no reenviar si Meta no contesta y los corridos a las 10:00 y a las 13:00. Además, recepción anota lo que el paciente dice por teléfono. **La prueba con Meta de verdad espera D7**: hasta entonces, los recordatorios no se mencionan en ventas. No se recortó nada | `check` 202 + 54 + 138 y el build (antes de F2.3: 196 + 53 + 127), con las pruebas nuevas vistas fallar antes: pgTAP `013_asistente` (de 50 a 62: la frontera de mañana, el teléfono y el primer nombre, y nada de `pacientes`) y `026_confirmacion_y_recordatorio` (41), y `002_guardas` con las 7 funciones en sus listas; del dominio, el contrato estricto de `por-recordar`, `recordatorio`, `confirmar` y `CITA_BUSCADA` (6); de la puerta, 8 (46 en total); de la agenda, la confirmación en palabras y la copia sin internet (3). Rotas a propósito: la migración de 14 formas y la puerta de 6. Todo en rojo, salvo una de la puerta: la versión fija en 1 no la vio nadie (todas las citas del Supabase falso nacían en versión 1); la prueba usa ahora otra y se pone roja. En la nube: `20261016215309_confirmacion_y_recordatorio` idéntica a su archivo (md5 `7ca2b6bc…`), el Asesor sin avisos del esquema (solo el de Auth de siempre), las guardas de 002 vacías, los tipos regenerados y `esquema.ts` igual, 770 de 770. El bot: `npm run check` 523 de 523 (antes 469). Los dos defectos de AUDITORIA, con su prueba vista fallar contra la lógica de antes: el rechazo de Meta contaba como enviado, salía a un chat en modo humano, daba la hora de CDMX en Cancún, dos corridos mandaban dos y el canal se elegía con solo el SID. Las del envío contra un Meta falso: sale una vez, reintenta sin duplicar, si Meta no contesta no reenvía, no sale a modo humano ni a una cancelada, y con el modo humano vencido sale y el «SÍ» se contesta. Roto de 11 formas, todas en rojo. Sin el CRM, las herramientas son el mismo objeto de siempre y el prompt no cambió. `e2e:asistente` en verde, con 14 revisiones nuevas: `por-recordar` trae justo las 12 citas de mañana en Norte que dice la base, con el teléfono y el primer nombre; el recordatorio se aparta una vez; la confirmación queda por WhatsApp sin subir la versión; la bitácora lo anota con la cuenta del asistente. `e2e:whatsapp` 25 de 25 (antes 11) con el bot real. El cron corrió contra un Meta falso local y mandó la plantilla una sola vez a cada uno de los 12 pacientes de mañana (a Rosa, con «Rosa», la clínica, «mañana sábado 17 de octubre» y «9:00 a.m.»); el segundo corrido no mandó nada. Rosa tocó «Sí, ahí estaré» y en un mensaje la cita quedó confirmada por WhatsApp; la agenda de recepción la marcó en vivo y su ficha dijo «Confirmó por WhatsApp · vie 16, 16:28». Recepción anotó por teléfono que no puede, y la ficha lo dijo. Lo visual: el recorrido de la agenda (Día, Semana y Mes) y de la ficha de una cita (con cambiar, cancelar y la cita nueva), 28 de 28 en los 4 tamaños, con 0 errores de consola; el contraste de esas pantallas, dentro de la meta en los 4 (2,363 textos, el más bajo 5.92:1). Los dos botones nuevos de la ficha se midieron en 1280, en `e2e:whatsapp`: en el recorrido, la cita de las 9:00 ya había empezado y no los muestra. «Personal» le dice al dueño lo que ve la llave desde F2.3, y `e2e:asistente` lo mide en 1280. La cadena `e2e`, 378 de 378 (61 + 57 + 62 + 67 + 50 + 57 + 24: la de asistente pasó de 53 a 67; las otras, con los conteos de F2.2). La plantilla, escrita y lista para mandarse a aprobar (`../recepcionista-ia-whatsapp/PLANTILLA-RECORDATORIO.md`), con las reglas de Meta revisadas en su documentación (dato) y lo que no se pudo confirmar (supuesto: que la acepte como utilidad, y su precio). ~2.1 h activas (de 14:53 a ~17:00, con la espera del OK del plan, ~30 min, y la cadena, ~22 min), contra las 3 a 5 que calculé |
| F2.4 | Presupuestos y cobros | **Hecha** (16-oct; decisión 0017). Con D6, la opción A de Diego. Contra el plan aprobado: la firma del presupuesto vive en la base y no en Storage, y la base pone el precio de cada partida, el folio, el corte y quién cobró. No se recortó nada; lo que queda abierto está en 0017 (devoluciones, fondo de caja, mensualidades, comisiones, la partida hecha y el CFDI) | `check` 214 + 60 + 146 y el build (antes de F2.4: 202 + 54 + 138), con las pruebas nuevas vistas fallar antes: pgTAP `027_presupuestos_y_cobros` (117: el saldo es la suma, un cobro no cambia ni se borra, un corte cerrado no cambia, el aislamiento entre empresas y los permisos de D6 para cada puesto); crecen `002_guardas` (de 15 a 16: las funciones nuevas en sus listas, y nadie de la API, ni la llave secreta, escribe en el dinero), `009_doble_factor` (22 tablas), `013_asistente` (de 62 a 65: el asistente no ve dinero) y `016_demostracion` (de 32 a 37: el reinicio se lleva el dinero de la demo y fuera de él nada lo borra). Del dominio, `dinero` (12); contra la base en PGlite (5): 2,011 montos vuelven iguales de `privado.dinero`, 500 montos sumados en centavos dan lo de `numeric`, las 52 piezas FDI y la referencia de tarjeta; de la app, la cuenta en palabras (7) y la bitácora del dinero (1). Rotas a propósito: la migración de 16 formas y el dominio de 3, todas en rojo; dos de la migración no se vieron a la primera y ganaron su prueba (recepción armando, que la función revisaba dos veces, y el precio de la partida con la llave maestra). La prueba de la demo encontró un defecto: su reinicio tronaba con las partidas, que ahora cuelgan directo de la empresa. En la nube: `20261017032920_presupuestos_y_cobros` idéntica a su archivo (md5 `20443562…`), el Asesor sin avisos del esquema (solo el de Auth de siempre), las guardas de 002 vacías, los tipos regenerados y `esquema.ts` igual, 994 de 994. `e2e:cobros` 48 de 48: la Dra. Ferrer arma en Norte una resina en el 16 con 10 % y una limpieza, y la base pone el precio; no ve «Caja» ni «Cobrar», y la API no la deja cobrar (42501); recepción recoge la firma con el ratón, cobra 500 en efectivo y 300 con tarjeta y cancela uno de 50 con su motivo; el recibo impreso sale solo; en «Caja», el corte es la suma de sus cobros vigentes, lo cierra contando el efectivo y cuadra; cerrado, un cobro suyo ya no se cancela (55000) y el siguiente abre otro corte; las medidas en 1280, 1194 y 390. `e2e:accesos` 66 de 66, con las cinco tablas del dinero (0 sin el segundo factor; con él, lo de D6 en cada puesto). El recorrido, 136 de 136 (34 pantallas × 4 tamaños, 0 errores de consola). Las capturas, del recorrido y de `e2e:cobros`, encontraron ocho cosas que ninguna medida ve porque nada se desborda, y se arreglaron: en el teléfono, la hoja que se abre quedaba abajo, fuera de la vista; el corte recién cerrado no decía desde cuándo; la pieza traía un «16» de ejemplo que parecía dato; «Cuenta» le quitaba a «Agendar cita» el lugar del botón principal de recepción; en el iPad vertical, armar aplastaba el servicio, y el presupuesto a abonar no cabía en su lista (ahora dice abajo lo abonado y lo que falta); la columna de la cuenta cortaba el anillo del botón principal; y dos presupuestos del mismo día con el mismo total se veían iguales, en la lista y al cobrar (ahora llevan su hora, con su prueba vista fallar, y el letrero dice «A qué presupuesto se abona»). Vueltas a recorrer: 32 de 32 y la cuenta otra vez, 20 de 20. El contraste, dentro de la meta en los 4 tamaños: 3,492 textos de las pantallas del dinero y de las que tocó (la ficha, la agenda, la bitácora y «Servicios»), el más bajo 5.95:1, y después de los arreglos, otra vez dentro (el más bajo, 5.29:1 en el iPhone, el mismo de F2.1). Lighthouse en los 4 tamaños: 44 de 44 con 100 de accesibilidad, y después de los arreglos, 32 de 32 y 20 de 20, también con 100; el único aviso, experimental, es el de siempre (los bloques de la agenda de fondo). La cadena `e2e`, 431 de 431 (48 + 66 + 57 + 62 + 67 + 50 + 57 + 24; las otras, con los conteos de F2.3), y después `e2e:cobros` otra vez con el letrero nuevo, 48 de 48. ~2.8 h activas (de 20:37 a ~23:00 del 16-oct, con la espera del OK del plan y la cadena, y el cierre en la mañana del 17), contra las 4 a 6 que calculé |
| F2.5 | El tablero del dueño | **Hecha** (29-oct; decisión 0018). En tres sesiones de Claude Code a la vez (decisión de Diego): una hizo la base y coordinó, otra la pantalla y otra revisó sin escribir código. Diego confirmó, antes de subir la migración, que el tablero es solo del dueño, que paciente nuevo es el de la primera cita no cancelada y que el por cobrar es de hoy y de toda la empresa. No se recortó nada; lo que queda abierto está en 0018 (los minutos fuera de horario exactos, el horario del sillón, un prefiltro por fecha y exportar) | `check` 214 + 77 + 172 y el build (antes de F2.5: 214 + 60 + 146), con las pruebas nuevas vistas fallar antes: pgTAP `028_tablero` (32) y `002` con las cinco funciones; la revisión independiente `pruebas/tablero.test.ts` (16), con SQL propio y sin ver la migración (encontró un tope de 400 días que no estaba en el contrato y 4 huecos de la 028); de la app, la lógica del tablero (26). Rota a propósito: la migración de 10 formas, todas en rojo en la 028. En la nube de desarrollo como `20261030025005`: md5 igual, guardas de 002 vacías, el Asesor sin avisos del esquema, tipos regenerados y `esquema.ts` 1004 de 1004. La revisión de la pantalla encontró 2 errores de lo que decía y un e2e que se comparaba contra la propia pantalla; arreglados con su prueba. `e2e:tablero` (67: las 3 funciones y sus 42501, la pantalla contra fórmulas propias en todas, Norte, la semana anterior y «Hoy», y los 4 tamaños) y la cadena `e2e` completa, 9 de 9 (498 en verde, salida real 0). El recorrido 140 de 140, 0 errores de consola; el contraste del tablero en los 4 tamaños, el mínimo 5.80:1; Lighthouse 100 en el tablero y la agenda en los 4 tamaños (el aviso experimental de axe es de los bloques de la agenda, de antes). La carga: el JS de `index.html` de 171.8 a 172.0 kB gzip (el botón y el ícono de la barra; en brotli, 148.4 igual), el iPhone en 1.53 s igual, y el tablero baja aparte (6.8 kB gzip). ~1.6 h de reloj (de 20:20 a ~21:55) con tres sesiones a la vez: no son horas activas de una sola, que es como el plan calculaba sus 3–4 h |
| F2.6 | El expediente completo de la NOM-013 | Opcional: solo si lo piden el abogado o la piloto | |
| H2 | Holgura | Pendiente | |

## Meta

Que una clínica piloto pueda operar con sus pacientes reales:
- se da de alta en producción sin SQL a mano;
- se configura sola;
- la recepcionista de WhatsApp dice lo mismo que el CRM;
- los pacientes confirman su cita;
- la clínica cobra y ve su semana.

Todo con la prueba primero y con las reglas que no pueden fallar en la base, como en la fase 1. Las invariantes de `CLAUDE.md` no cambian.

## De dónde parte (15-oct)

- **La fase 1 y su holgura están completas (13-oct).** La holgura son 7 commits sin push: `origin/main` = `88b594f` y `main` = `60dd3fd` (`git ls-remote`, 15-oct, 21:10). El push lo decide Diego.
- **No hay clínica piloto.** **Dato:** Clínica A no continuó (26-sep) y Prospecto B no cerró (3-oct). Por eso el orden va de lo que pide cualquier clínica a lo más específico.
- **Dato:** la app no escribe en sucursales, horarios, servicios ni sillones: solo en pacientes, miembros y llaves. La matriz 0005 ya le deja al dueño crearlos y cambiarlos; falta la pantalla. Hoy una clínica nueva solo se podría dar de alta con SQL o con la semilla.
- **Dato:** el bot saca de su config los servicios, los precios y el horario que le dice al paciente (lo abierto de 1.5).
- **Dato:** el prototipo trae los mosaicos del tablero, pero nada de presupuestos, abonos, saldos ni cobros (0 archivos con esas palabras en `../clientes/prospecto-b/crm-clinico/src`).

## La velocidad medida

Las horas son activas: las de las 12 sesiones de Claude Code del CRM (sus registros, del 7 al 13-oct), sin contar los huecos de más de 20 min. Con huecos de hasta 60 min, el total sube de 23.9 a 25.4 h. Las líneas son de `git log --numstat` del repo, sin el lockfile, `tipos.ts` (es generado), las capturas ni los `.md`.

| Subfase | Horas activas | Líneas (código + pruebas + SQL) |
|---|---|---|
| Plan + 1.0 | 1.1 | 1,922 |
| 1.1 | 2.0 | 2,180 |
| 1.2 | 1.5 | 4,235 |
| 1.3 | 1.9 | 4,451 |
| 1.4 | 2.1 | 5,542 |
| 1.5 | 2.2 | 2,930 |
| 1.6 | 2.8 | 5,780 |
| 1.7 | 7.3 | 5,042 |
| H1 | 3.0 | 2,077 |
| **Total** | **23.9** | **34,209** |

- **Dato:** el plan de la fase 1 calculaba 11.5 días de trabajo, a 1,600 líneas por jornada (la velocidad del bot). Salió en ~24 h activas, repartidas en 4 jornadas: 7, 8, 9 y 13-oct, con 10.5, 3.1, 3.0 y 7.2 h. Promedio: **~6 h activas por jornada de CRM**.
- **Supuesto:** no se estima por líneas. Las 1,430 por hora activa están infladas por lo que se trajo del prototipo (el diseño, la agenda y el odontograma). Cada subfase se compara con la de la fase 1 que más se le parece, y se multiplica por 1.5 (o 2) donde no hay prototipo.
- **Lo que la IA no acelera va aparte y no está en las horas:** la aprobación de Meta, los clics y pagos de Diego, el abogado y la prueba con la piloto.

## Decisiones

**De Diego (15-oct):**
- **D1 · El aviso en el teléfono va arriba.**
  - Conserva el «Deshacer» de lo anterior, y los botones de una hoja abierta van abajo.
  - `avisoSinTapar` revisa en 390 que no tape la cabeza de la hoja ni su botón de cerrar.
  - Se descartó que se cerrara al abrir una hoja: se perdía el «Deshacer».
  - Se hace en F2.1.
- **D2 · Los recordatorios (F2.3) van antes que los cobros (F2.4).**
  - Son más chicos.
  - También le sirven al bot sin el CRM, y hoy no se pueden mencionar (regla 2 de `../CLAUDE.md`).
  - El caso G1 del informe de casos de uso (`../producto/informe-casos-de-uso.html`) dice que es lo que más reduce las inasistencias.

**De Diego (16-oct):**
- **D6 · Quién ve el dinero, quién cobra y quién ve la caja: la opción A** («como la recomiendas»; `docs/decisiones/0017` y la matriz 0005).
  - Ven los presupuestos, lo pagado y el saldo el dueño, el doctor y recepción, de toda la empresa; el asistente, nada.
  - Arman el presupuesto y dan descuento el dueño y el doctor; registran que el paciente lo acepta, con su firma, los tres.
  - Cobran, cancelan un cobro (mientras su corte siga abierto) y cierran el corte el dueño y recepción; la caja la ven ellos dos, recepción la de sus sucursales.
  - Un presupuesto aceptado solo lo cancela el dueño, con su motivo.
  - Se descartaron que el doctor cobre (la variante B, para clínicas sin recepción) y el corte ciego (la C).

**Pendientes, y cuándo hacen falta:**

| | Qué decide Diego | Antes de |
|---|---|---|
| D3 | Quién es la clínica piloto y cuándo arranca | Cerrar F2.0 en producción. Mientras, se ensaya con una clínica ficticia |
| D4 | Cuándo se paga producción. Supabase Pro con cómputo Small y PITR de 7 días: ≈ 130 USD al mes solo la base (25 + 15 − 10 de crédito + 100); ≈ 167 con Vercel Pro, Railway y la copia de los archivos (`../clientes/prospecto-b/estudio-hermano/notas/REVISION-STACK.md` §11, 3-oct). El plan gratis ya tiene sus 2 proyectos activos: el CRM de desarrollo y el demo del bot. **Recomendación: hasta que la piloto firme** | Crear el proyecto de producción |
| D5 | El abogado: el aviso de privacidad, el contrato de encargado, la firma con el dedo y el cierre con código (NOM-004, 5.10) y el dueño que restablece el acceso de un doctor (0012) | El primer paciente real |
| D7 | Con el portafolio de quién se prueba la plantilla de Meta: el de Uzi o el de la piloto. El de Diego no puede crear uno (`../CLAUDE.md` §4) | La prueba real de F2.3 |
| D8 | El dominio de la app de producción (por ejemplo, un subdominio de yacontesto.com) | Publicar producción |

## Qué entra y qué no

**Entra:**
- **De «Después de la fase 1»:** los pacientes reales, en su parte técnica (F2.0); los recordatorios por WhatsApp (F2.3); los presupuestos, cobros y caja por sucursal (F2.4); y el tablero del dueño (F2.5).
- **De lo que quedó abierto en la fase 1:**
  - configurar la clínica desde la app, con el domicilio de la sucursal (0010), y abrir o cerrar un horario por fecha (1.4): F2.1;
  - el motivo de una cancelación (1.4) y el aviso en el teléfono (H1): F2.1;
  - que el bot lea del CRM los servicios, los precios y el horario, y que le diga al paciente con qué doctor quedó (1.5): F2.2;
  - archivar pacientes (1.3) y que `e2e:accesos` cuente las 15 tablas (H1): H2;
  - el periodontograma, las otras firmas del paciente, revocar un consentimiento y ligar la nota a su cita (0010): F2.6, opcional.

**No entra, y por qué:**
- **Laboratorio, centro de imagen y la importación por la API de Dentis:** son del caso Prospecto B, que no cerró (3-oct). Entran si entra él.
- **La factura CFDI:** pide un PAC y decisiones fiscales. **Dato:** Dentis y Nimbo ya la publican (la matriz del 3-oct, `../clientes/prospecto-b/estudio-hermano/notas/B.md`). Una piloto que factura seguirá facturando en su sistema mientras tanto.
- **La e.firma, la NOM-024 y la IA de apoyo al diagnóstico:** son trámites largos (la DGIS, COFEPRIS), no código.
- **Lo que una piloto no pediría en sus primeras semanas (supuesto):**
  - la búsqueda fonética («Jimena» no encuentra a «Ximena»);
  - el teléfono de otro país;
  - Broadcast en vez de Postgres Changes;
  - más pantallas sin internet que el Día de hoy;
  - la vista previa por rama;
  - las rutas dibujadas de la Semana;
  - otra zona horaria al cambiar de sucursal;
  - emitir la llave desde la app y el límite de peticiones por llave;
  - sumar a una empresa a quien ya tiene cuenta en otra (el 409).

## Las subfases

| | Subfase | Horas (supuesto) | Se parece a |
|---|---|---|---|
| F2.0 | Producción y puesta en marcha | 3–4 | 1.2 (1.5 h), más su revisión |
| F2.1 | La clínica se configura sola | 3–4.5 | 1.4 (2.1 h) × 1.5 |
| F2.2 | El bot lee al CRM | 2–3 | 1.5 (2.2 h) |
| F2.3 | Recordatorios y confirmación | 3–5, sin la espera de Meta | 1.5 más parte de 1.6 |
| F2.4 | Presupuestos y cobros | 4–6 | 1.6 (2.8 h) × 1.5 a 2 |
| F2.5 | El tablero del dueño | 3–4 | la bitácora de 1.7, con prototipo |
| F2.6 | El expediente completo de la NOM-013 (opcional) | 3–4 | 1.6 (2.8 h) |
| H2 | Holgura | 2–3 | |

**Suma:** de F2.0 a F2.3, 11–16.5 h; con F2.4, 15–22.5 h; con F2.5, 18–26.5 h; todo, 23–33.5 h.

### F2.0 Producción y puesta en marcha (3–4 h)

Sin esto no hay piloto. No pide pantallas grandes, y no se crea ni se paga nada en producción sin el OK de Diego (D4).

**Hecha el 16-oct** (decisión 0013; el paso a paso, en `docs/PRODUCCION.md`). Lo que cambió contra lo de abajo, con el OK de Diego: la plantilla es una hoja de Excel, y el esquema se compara con una función del catálogo que solo ejecuta la llave secreta, no con `execute_sql`.

- **El alta de una clínica real, con un comando** (en `packages/db/semilla/`, junto a `usuarios.ts`):
  - lee una plantilla que llena la clínica: la empresa; sus sucursales con su zona horaria; los doctores con su cédula, su correo y sus sucursales; los horarios; los servicios con duración y precio; los sillones; y **dos dueños** (0012, D3);
  - la plantilla es una hoja `.xlsx` (con el lector de `@crm/dominio/hojas`) o JSON: se decide en la sesión;
  - se valida con Zod en `@crm/dominio` antes de tocar la base, y dice todos los errores de un jalón, como el config del bot;
  - sin `--si`, es un ensayo que solo da los conteos; con `--si`, crea todo por la API con la llave secreta, como `cargar.ts`, y las cuentas con contraseña temporal, como `usuarios.ts`. Las contraseñas se ven una sola vez;
  - los pacientes entran después por «Importar» (1.3), con la cuenta del dueño.
- **El esquema desde cero es el de la nube.** Un script compara el catálogo que sale de aplicar las 14 migraciones en PGlite, desde cero, contra el del proyecto de desarrollo (`execute_sql`): las reglas por fila, las funciones con su `search_path` y quién las ejecuta, los permisos, los disparadores y la publicación de Realtime, en lo que exista en los dos. Es lo que asegura que producción quede igual.
  - PGlite corre PostgreSQL 18.3 y la nube 17.11: lo que difiera solo por la versión se dice y se explica, no se esconde.
- **`docs/PRODUCCION.md`, el paso a paso:**
  - **lo que crea y paga Diego:** el proyecto Pro con cómputo Small y PITR, en la región de desarrollo (us-east-1; Supabase no tiene región en México, REVISION-STACK §9); el registro abierto apagado; el largo mínimo de contraseña en 10; lo de la sección 5 de REVISION-STACK; el proyecto de Vercel con su dominio (D8);
  - **lo que corre YaContesto:** las migraciones por el MCP en orden, con su md5, el Asesor, las guardas de 002 y los tipos; el alta de la clínica; `llave-en-vercel.ts` lo corre Diego;
  - **en producción nunca se crea la empresa de demostración.**
- **La copia de las firmas fuera de Supabase.** Los respaldos de la base no incluyen Storage (REVISION-STACK, fuente 16).
  - Un script baja cada firma de la cubeta `expediente` con la llave secreta y comprueba su SHA-256 contra `clinico.firmas`.
  - El destino de producción (R2 u otro proveedor) lo abre Diego. En desarrollo, una carpeta que git ignora: son firmas ficticias.
- **El aviso de privacidad de cada clínica, a la mano del personal:** dónde se guarda su enlace y dónde lo ve recepción. El texto es de la clínica y lo revisa el abogado (D5). Si pide una columna nueva, va con su prueba pgTAP primero.
- **Hecho cuando:**
  - `corepack pnpm check` está verde, con las pruebas nuevas vistas fallar antes (la plantilla con sus errores y el ensayo que cuadra);
  - en el proyecto de desarrollo, una «Clínica Piloto Ficticia» (marcada como ficticia) se da de alta con un comando, sin una línea de SQL a mano: el ensayo y lo creado cuadran tabla por tabla, entran sus dos dueños con su factor, recepción agenda y el doctor ve su cita (una prueba de punta a punta corta, con sus cuentas);
  - la comparación del esquema desde cero contra la nube de desarrollo sale igual;
  - la copia de las firmas de desarrollo cuadra en número y en huella con `clinico.firmas`;
  - `docs/PRODUCCION.md` separa lo de Diego de lo de YaContesto;
  - la cadena `e2e` sigue en verde: la clínica ficticia no cambia los conteos de las otras pruebas.
- **Ojo:** la clínica ficticia se queda en la nube de desarrollo, porque solo la empresa de demostración se borra (4g). Su prueba corta no escribe en el expediente.
- **Si falta tiempo, se recorta en este orden:** la copia de las firmas (pasa a H2) y el aviso de privacidad.

### F2.1 La clínica se configura sola (3–4.5 h)

**Hecha el 16-oct** (decisión 0014). Lo que cambió contra lo de abajo, con el OK de Diego al plan: los turnos y lo de por fecha se quitan (la bitácora guarda lo que había), una sucursal no se archiva todavía y su zona solo se elige al darla de alta; además, el nombre de una sucursal no se repite en su empresa, la bitácora lo dice todo en palabras y el consentimiento nuevo propone la sucursal con su domicilio.

- **«Clínica», solo para el dueño** (la matriz 0005: el dueño crea y cambia; los demás leen):
  - las sucursales, con su domicilio (lo pide el consentimiento: lo abierto de 0010) y su zona horaria;
  - los horarios de cada doctor por sucursal y día;
  - **días cerrados y abiertos por fecha** (las vacaciones, un festivo, el sábado de una campaña), sin cambiar el horario de la semana (lo abierto de 1.4);
  - los servicios, con duración y precio en `numeric`;
  - los sillones;
  - nada se borra: se archiva con `activo` (0005).
- **El motivo de una cancelación** (lo abierto de 1.4).
- **El aviso de privacidad de la clínica** (lo abierto de F2.0, decisión 0013): el dueño cambia su enlace en «Clínica». Es cambio de permiso (la matriz 0005: hoy nadie de la app cambia `empresas`), así que su prueba pgTAP va primero.
- **D1:** el aviso, arriba en el teléfono.
- **En la base:** una migración para lo de por fecha y el domicilio.
  - `privado.en_horario` toma en cuenta lo de por fecha, y `@crm/dominio/agenda` también: la prueba que compara las dos (los 17,280 casos de 1.4, con el cambio de hora de Tijuana) crece con fechas cerradas y abiertas.
  - La puerta del asistente deja de ofrecer un día cerrado sin cambiar el bot.
- **Hecho cuando:**
  - la prueba de la base (pgTAP) de lo de por fecha y del motivo se escribe antes y se ve fallar, y la migración rota a propósito pone algo en rojo;
  - en la nube: la migración idéntica a su archivo (md5), el Asesor sin avisos del esquema, las guardas de 002 vacías y los tipos regenerados;
  - en Playwright, el dueño cierra un viernes y ni la agenda, ni la cita nueva, ni la puerta del asistente lo ofrecen; cambia el precio de un servicio y se ve en la cita nueva; recepción y el doctor no ven «Clínica»;
  - `avisoSinTapar` en 390, con una hoja abierta;
  - el recorrido, el contraste y Lighthouse, en los 4 tamaños y con las pantallas nuevas.

### F2.2 El bot lee al CRM (2–3 h)

**Hecha el 16-oct** (decisión 0015). Lo que cambió contra lo de abajo, con el OK de Diego al plan: el horario va como la semana de la sucursal más sus días distintos de los próximos 30, sin los motivos de los cierres; si el CRM no contesta, el bot usa su copia de hasta 24 h y, sin copia, no da cifras (nunca las del config); el doctor se nombra en el resultado de la herramienta, no en el prompt. No hubo migración: la frontera de la llave no cambió, y `013_asistente` fija el precio, la duración y el nombre del doctor. De paso, la revisión automática del push de F2.1 había salido roja por un tiempo de espera de las pruebas de la base, y se arregló primero.

- **Por qué:** con F2.1, la clínica cambia un precio o un horario en el CRM, y el bot seguiría diciendo el de su config. Cambiar el config del bot es commit, push y el redespliegue de todas las instancias (`../CLAUDE.md` §4).
- **En el CRM:** la puerta `/api/asistente/v1/` da el catálogo (los servicios con duración y precio) y el horario de la sucursal, con su contrato en Zod.
  - Para decirle al paciente con qué doctor quedó, la puerta da también el nombre del doctor (nunca el de pacientes).
  - Lo que ve el asistente es la frontera de la llave (4f): cambiarlo es cambiar `013_asistente` primero.
- **En el bot:** con `CRM_URL` y `CRM_LLAVE`, toma de ahí los servicios, los precios y el horario que le dice al paciente, y nombra al doctor al confirmar. Sin ellas, nada cambia: es la regla del campo opcional.
- **Hecho cuando:**
  - `corepack pnpm check` y el `npm run check` del bot, verdes, con las pruebas de la puerta contra su Supabase falso;
  - `e2e:asistente` en verde;
  - `e2e:whatsapp` (con el bot real: cuesta centavos), con un precio cambiado en el CRM: el bot dice el nuevo, y la confirmación nombra al doctor;
  - el push del bot lo decide Diego (despliega el demo).

### F2.3 Recordatorios y confirmación (3–5 h, sin la espera de Meta)

**Hecha el 16-oct** (decisión 0016; la plantilla, en `../recepcionista-ia-whatsapp/PLANTILLA-RECORDATORIO.md`). Lo que cambió contra lo de abajo, con el OK de Diego al plan:
- la frontera da también el **primer nombre** (las familias comparten teléfono);
- la plantilla lleva dos botones («Sí, ahí estaré» y «No puedo ir»), y el bot lee el toque como texto;
- si Meta no contesta, no se reenvía;
- el cron corre a las 10:00 y a las 13:00 de la clínica;
- además, recepción anota lo que el paciente dijo por teléfono («Confirmó por teléfono» y «Avisó que no puede»), y «no puede» queda en la agenda.

La prueba con Meta de verdad espera D7.

- **Antes, los defectos de `../AUDITORIA.md` que lo bloquean, con la prueba primero:**
  - el 🔴 de `src/reminders.ts:45`: no hay cron, y marca como enviado lo que falló;
  - el 🟢 de `src/messaging.ts:9`: elige Twilio con solo ver el SID.
- **En el CRM:**
  - la cita «confirmada», con quién y cuándo (el paciente por WhatsApp o recepción por teléfono), visible en la agenda;
  - la puerta da las citas de mañana por confirmar y marca la confirmación.
  - **La frontera del asistente crece:** para mandar el recordatorio necesita el teléfono de quien tiene cita mañana en su sucursal. Es cambio de permiso: `013_asistente` primero, y la decisión se escribe en `docs/decisiones/`.
- **En el bot:**
  - el envío del día anterior con una plantilla de Meta: fuera de la ventana de 24 h, un mensaje libre se rechaza (el caso G1);
  - un cron en Railway por instancia;
  - el «SÍ» o el «no puedo» del paciente como herramienta, no como charla;
  - nunca a un chat en modo humano ni a una cita cancelada, y sin duplicar si se reintenta.
- **Hecho cuando:**
  - las pruebas del envío con un Meta falso: sale una vez, reintenta sin duplicar y no sale a un chat en modo humano ni a una cita cancelada;
  - `e2e:whatsapp`: el «SÍ» simulado marca la cita confirmada y la agenda lo ve en vivo;
  - la plantilla, escrita y lista para mandarse a aprobar;
  - **la prueba con Meta de verdad espera D7.** Hasta que pase con un número real, los recordatorios no se mencionan en ventas (regla 2).

### F2.4 Presupuestos y cobros (4–6 h)

**Hecha el 16-oct** (decisión 0017, con D6). Lo que cambió contra lo de abajo y contra el plan que aprobó Diego:
- **La firma del paciente vive en la base** (un PNG con su huella SHA-256 que calcula la base), no en una carpeta de Storage: entra en la misma transacción que la aceptación y va en los respaldos de la base, así que `firmas.ts` no tiene que copiarla;
- **la base pone más de lo que decía el plan**, aun contra la llave maestra: el precio de cada partida, el folio, el corte y quién cobró (con su nombre) y los totales de un corte al cerrarse;
- el descuento se escribe en pesos o en porcentaje;
- `e2e:cobros` va primero en la cadena: lo del dinero no se borra y `e2e:accesos` necesita que la demo lo traiga.

- **Antes de empezar, D6:** quién ve los precios, quién cobra y quién ve la caja.
- **El plan de tratamiento del paciente:** los servicios por pieza (FDI), con precio y descuento. El paciente lo acepta con su firma (`src/ui/Firma.tsx`).
- **Los cobros:** los abonos en efectivo, tarjeta o transferencia; el saldo del paciente; el corte de caja por sucursal; un recibo simple, sin CFDI.
- **En la base, como el expediente:**
  - el dinero, en `numeric`;
  - un pago no se cambia ni se borra: se cancela con su motivo, y se queda;
  - un corte cerrado no cambia;
  - todo pasa por la bitácora, y la empresa A no ve el dinero de la B.
- **Hecho cuando:**
  - la prueba de la base (pgTAP) del dinero se escribe antes y se ve fallar: el saldo es la suma, un pago no cambia, un corte cerrado no cambia, el aislamiento entre empresas y los permisos de D6;
  - la migración rota a propósito pone algo en rojo;
  - en la nube, como siempre: md5, el Asesor, las guardas y los tipos; las tablas nuevas, en `009_doble_factor` y en los conteos de `e2e:accesos`;
  - en Playwright, recepción cobra un abono y el corte del día cuadra;
  - el recorrido, el contraste y Lighthouse, en los 4 tamaños.

### F2.5 El tablero del dueño (3–4 h)

- **Los mosaicos del prototipo** (`../clientes/prospecto-b/crm-clinico/`) con datos reales:
  - las citas y las inasistencias por semana;
  - la ocupación por doctor y por sillón;
  - las citas por origen, WhatsApp contra recepción: lo que vale la recepcionista;
  - los pacientes nuevos;
  - con F2.4, lo cobrado y lo que falta por cobrar.
- Las cifras las calcula la base, con funciones que corren con los permisos de quien llama.
- **Hecho cuando:**
  - cada cifra cuadra contra una consulta SQL sobre la semilla, en una prueba;
  - el tablero baja aparte y el JS inicial no crece (`scripts/carga.ts`);
  - el recorrido, el contraste y Lighthouse, en los 4 tamaños.

### F2.6 El expediente completo de la NOM-013 (opcional, 3–4 h)

- El periodontograma (9.2.2.8), la firma del paciente en la historia (9.2.2.14) y en el alta del odontograma (9.2.2.9), revocar un consentimiento y ligar la nota a su cita: lo abierto de 0010.
- Entra solo si lo piden el abogado (D5) o la piloto. Si el abogado lo exige, pasa antes del primer paciente real.

### H2 Holgura (2–3 h)

- Archivar pacientes, y fusionar duplicados si la importación de la piloto los trae.
- `e2e:accesos` con las 22 tablas de `public`: cuenta 19 (las cinco del dinero entraron con F2.4); le faltan `llaves_asistente` desde 1.5 y `dias_cerrados` y `dias_abiertos` desde F2.1 (`009_doble_factor` sí las revisa todas, en PGlite). Para que el 0 de aal1 diga algo, esas tablas necesitan filas cuando corre: en la demo, lo de por fecha está vacío.
- Una medida de palabras partidas en `medidas()` (`e2e/comun.ts`): en F2.1, «Miércoles» se partió a media palabra en 390 y en el iPad vertical, y ninguna medida lo vio porque no se sale de nada (lo vieron las capturas). Los bloques angostos de la agenda parten la hora («10» arriba de «:30») a propósito: van exceptuados.
- Otra medida, la de lo que recorta un contenedor que se desplaza: en F2.4, la columna de la cuenta cortaba el anillo de 1 px del botón principal (y el del foco) en su borde, y ninguna medida lo vio porque nada se desborda (lo vio la captura del iPhone).
- Lo que se recorte de F2.0 y lo que salga de la piloto.

## Calendario (supuesto)

- **La ventana:** Diego dijo el 7-oct «me queda poco tiempo de esta suscripcion 2 semanas». Eso da ~21-oct. La fecha exacta está en claude.ai → Configuración → Facturación (sin confirmar). Tampoco se ven los topes de uso del plan.
- **Supuesto:** del 16 al 20 o 21-oct hay 3 o 4 jornadas de CRM (V-5 y Uzi también piden tiempo), a ~6 h activas cada una: de 18 a 24 h.

| Jornada | Subfase | Acumulado (h) |
|---|---|---|
| 1 | F2.0 | 3–4 |
| 2 | F2.1 | 6–8.5 |
| 3 | F2.2 y F2.3 | 11–16.5 |
| 4 | F2.4 | 15–22.5 |
| Después de la suscripción | F2.5, F2.6 y H2 | 23–33.5 |

- **Cabe seguro:** de F2.0 a F2.3. **Probable:** F2.4. F2.5 solo si todo sale en lo bajo; F2.6, no.
- **Si nos atrasamos, se recorta en este orden:** F2.6, F2.5 y F2.4, que pasan a después con su sección ya escrita; dentro de F2.0, la copia de las firmas.
- **Lo que no se recorta nunca:** F2.0 (sin ella no hay piloto) y las reglas que no pueden fallar en la base.

## Riesgos

1. **Se construye sin piloto.** **Dato:** hoy no hay clínica (Clínica A no continuó el 26-sep; Prospecto B no cerró el 3-oct). Por eso el orden va de lo que pide cualquier clínica a lo específico, y nada se paga en producción antes de D3.
2. **El tiempo.** La fase 1 usó 4 de 6 días de calendario, y esta semana compite con V-5 y Uzi.
3. **Meta.** Sin un portafolio con número (D7), F2.3 se cierra solo con un Meta de prueba: el demo va por Twilio. La aprobación de una plantilla no se acelera.
4. **El dinero.** Un error de dinero cuesta caro. Por eso sus reglas van en la base, con la prueba primero, y por eso F2.4 lleva ×1.5 a 2.
5. **Lo legal.** La NOM-013 pide el periodontograma y más firmas del paciente (0010). Si el abogado lo exige, F2.6 pasa antes de los pacientes reales.
6. **CFDI.** Una piloto que factura seguirá con su sistema para facturar: la competencia directa es contra eso.
7. **Los cambios al bot (F2.2 y F2.3).** Un push despliega todas las instancias; hoy solo vive el demo. `npm run check` verde antes de cada push.
8. **Los 7 commits sin push de la holgura.** Desde el 13-oct solo viven en esta PC, y la revisión de GitHub (`pnpm check` y gitleaks) no los ha visto.
9. **Las estimaciones.** La fase 1 se sobreestimó unas 4 veces (11.5 días contra ~24 h). En la fase 2 hay menos prototipo, así que ahora pueden fallar al revés.

## Verificación de la fase

- **Cada commit:** `corepack pnpm check` verde, con la salida pegada.
- **La seguridad:**
  - la matriz de permisos (0005), con lo de D6, en PGlite;
  - el Asesor de Seguridad sin avisos del esquema en el proyecto real, y en producción cuando exista;
  - sin el segundo factor, 0 filas, también en las tablas nuevas (`009_doble_factor` y `e2e:accesos`).
- **El bot:** su `npm run check` verde y `e2e:whatsapp` de punta a punta.
- **Lo visual:** el recorrido, el contraste y Lighthouse en los 4 tamaños de `perfiles.ts`; se miran todas las capturas.
- **El cierre:** la piloto da de alta su clínica en producción con el comando de F2.0 y opera un día con el guion del día; Diego lo prueba en sus aparatos.

## Cómo se trabaja cada subfase

1. **Sesión nueva** con el encargo de `../ESTADO.md`, que apunta a la sección de su subfase aquí.
2. **Plan antes del código.** Si la subfase toca varias capas, se dice el plan antes de escribir.
3. **Prueba primero:** pgTAP para la base, Vitest para la lógica y Playwright para los flujos.
4. **`corepack pnpm check` verde y pegado.** Commit local de un solo tema, con el porqué en el mensaje.
5. **Al cerrar:**
   - la tabla «Estado» de arriba, con su evidencia;
   - `../ESTADO.md`, con el encargo de la siguiente subfase;
   - la memoria;
   - `CLAUDE.md`, si cambió una invariante, y `docs/decisiones/`, si se decidió algo.
