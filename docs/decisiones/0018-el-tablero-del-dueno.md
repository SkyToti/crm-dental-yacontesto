# 0018 · El tablero del dueño: las cifras de la semana, las cuenta la base

**Fecha:** 29-oct-2026 · **Estado:** vigente. Diego confirmó el 29-oct, antes de subir la migración, quién lo ve, los pacientes nuevos y el por cobrar («Lo que decidió Diego», abajo). Encargo CRM-F2.5, hecho en tres sesiones de Claude Code a la vez (decisión de Diego del 29-oct): una hizo la base y coordinó, otra la pantalla y otra la revisión.

## Contexto

- **El plan de la fase 2 (F2.5):** los mosaicos del prototipo con datos reales: las citas y las inasistencias por semana, la ocupación por doctor y por sillón, las citas por origen (WhatsApp contra recepción: lo que vale la recepcionista), los pacientes nuevos y, con F2.4, lo cobrado y lo que falta por cobrar. Las cifras las calcula la base, con funciones que corren con los permisos de quien llama.
- **Hecho cuando:** cada cifra cuadra contra una consulta SQL sobre la semilla, en una prueba; el tablero baja aparte y el JS inicial no crece; el recorrido, el contraste y Lighthouse en los 4 tamaños.
- **Datos que pesaron:**
  - el origen de cada cita ya lo pone la base según el puesto de quien la crea (`privado.sellar_cita`, 1.4): nadie lo elige, así que «por WhatsApp» es confiable;
  - los pacientes no tienen sucursal, y se importan por lote (1.3): su fecha de registro dice cuándo se capturaron, no cuándo llegaron;
  - el saldo de un paciente es de la empresa, no de una sucursal (D5 de 0017), y puede ser negativo (saldo a favor).

## Decisión

**D1 · Tres funciones que solo leen** (`public.tablero_semanas`, `public.tablero_ocupacion` y `public.tablero_dinero`), `stable security invoker` con `search_path` vacío: cuentan con las reglas por fila que ya ve el dueño. Sin escribir nada, sin bitácora (leer el tablero no es un acceso al expediente).

**D2 · Solo el dueño, con su sesión completa** (`privado.revisar_tablero`): cualquier otro puesto, la dueña con un solo factor, el dueño de otra empresa o una sucursal ajena reciben `42501`. Recepción y los doctores ven el dinero de cada paciente (D6 de 0017), pero las cifras de la clínica completa son del dueño.

**D3 · Las semanas van de lunes a domingo en la zona de la sucursal de cada cita:** la cita del domingo a las 23:30 en Cuernavaca es de ese domingo aunque en UTC ya sea lunes. `p_lunes` tiene que ser lunes y se piden de 1 a 53 semanas (si no, `22023`); la semana sin citas viene en ceros.

**D4 · Lo que cuenta cada cifra:**
- **citas:** las que no se cancelaron (incluye las inasistencias); **atendidas**, **inasistencias** (`no_llego`) y **canceladas**, por su estado;
- **por origen:** de las que no se cancelaron, cuántas entraron por WhatsApp, por recepción y por el doctor;
- **pacientes nuevos:** los que tienen en esa semana su **primera cita no cancelada de toda la empresa** (si empatan, la de menor id); con una sucursal, que esa primera cita sea ahí. No `pacientes.creado_en`: una importación de 500 pacientes no es una semana de 500 nuevos;
- **ocupación:** los minutos completos de las citas vivas (agendada, en el sillón, atendida) cuyo inicio cae en el rango. El doctor, contra los minutos que abre día por día con la regla de `privado.en_horario` (su horario de la semana si ni él ni su sucursal cerraron ese día, más sus días abiertos, sin contar dos veces lo que se empalma). Un doctor sale si abre o atiende en el rango; un sillón, si se ocupó. **El sillón no tiene horario propio:** sus minutos disponibles van nulos;
- **cobrado:** los cobros no cancelados cuya fecha, en la zona de su sucursal, cae en el rango;
- **por cobrar:** **hoy y de toda la empresa** (no cambia con el rango ni con la sucursal): la suma de los saldos de los pacientes que deben. El saldo a favor de uno no resta lo que debe otro.

**D5 · El dinero sale como `numeric`**, y PostgREST lo manda como número de JSON, no como texto (comprobado en la nube: `json_typeof` da `number`). La pantalla lo pasa a centavos con `centavosDeLaBase` de `@crm/dominio/dinero`, que acepta número o texto y redondea a centavos, como en F2.4; nunca con `parseFloat` ni sumando pesos con decimales. Lo encontró la revisión de la pantalla (fe).

**La pantalla · «Tablero»** (en la barra, solo para el dueño; baja aparte, como «Caja»):
- **La semana** de lunes a domingo, con «‹», «›» y «Hoy», y el filtro de sucursal. Con «Todas», «hoy» es el lunes más nuevo de las zonas de sus sucursales; al elegir una sucursal cuya semana todavía no empieza, regresa a la suya.
- **Los mosaicos del prototipo,** cada uno con su línea de 8 semanas: las citas (y cuántas no llegaron, de las ya cerradas: atendidas o «no llegó»; con ninguna cerrada no dice nada), las agendadas por WhatsApp contra recepción y los doctores, los pacientes nuevos, lo cobrado en la semana con lo que falta por cobrar hoy (de todas las sucursales, y así lo dice) y la ocupación de cada doctor y sillón.
- **La ocupación total** cuenta de cada doctor lo ocupado hasta lo que tuvo disponible; lo que se pasa se dice aparte, «fuera de horario». Con «Todas», cada sillón dice de qué sucursal es.
- **Los errores, en palabras:** un 42501 dice que el tablero es del dueño; una lectura que tarda más de 15 s da error con «Intentar otra vez»; al cambiar de sucursal no se quedan a la vista las cifras de la otra.
- **El dinero,** en centavos con `centavosDeLaBase`. La lógica de lo que se dice vive en `tablero/logica.ts`, con sus pruebas, y `tablero/datos.ts` es lo único que habla con la base.

## Lo que decidió Diego

Claude las propuso para no detener la subfase y Diego eligió la recomendada en las tres (29-oct, antes de subir la migración):
1. **El tablero es solo del dueño** (D2), no también de recepción.
2. **Paciente nuevo = primera cita no cancelada**, aunque no haya llegado (D4). La otra opción, «primera cita atendida», no contaba a los que no llegaron, pero dejaba en cero la semana en curso hasta que se atendieran.
3. **Por cobrar = de hoy y de toda la empresa** (D4), no por la sucursal donde se armó el presupuesto.

Sigue siendo supuesto de Claude, sin preguntarle: **la ocupación del sillón va sin porcentaje** (D4), solo con los minutos ocupados, porque el sillón no tiene horario.

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:** pgTAP `028_tablero` (32) y `002` (las cinco funciones en la lista de `authenticated`); y la revisión independiente `packages/db/pruebas/tablero.test.ts` (16), escrita por otra sesión con su propio SQL y sin ver la migración. Contra la migración, 12 de 14 a la primera: las dos del dinero encontraron un tope de 400 días al rango que no estaba en el contrato, y se quitó.
- **Rotas a propósito:** la migración de 10 formas, todas en rojo en la 028: las semanas en UTC, la inasistencia que ocupa, el saldo a favor que resta, recepción que entra, los días cerrados que no cierran, la cancelada como primera cita, la cita en el sillón que no ocupa, la cita sin sillón que no cuenta, el doctor de baja que desaparece y `dow` en vez de `isodow` (el domingo). Las cuatro últimas pasaban por las dos pruebas hasta que la revisión independiente las encontró; ahora las dos las atrapan. Un control sin cambio, en verde.
- **En la nube de desarrollo** como `20261030025005`: el md5 igual al del archivo, las guardas de `002` vacías, el Asesor sin avisos del esquema (el único, el de las contraseñas filtradas, es de Pro), los tipos regenerados y `esquema.ts` igual, 1004 de 1004.
- **Rendimiento** (la revisión, en PGlite, con 25,343 citas): las semanas, ~60 ms; la ocupación de una semana, 22 ms, y de un año, 61 ms; el dinero, 4 ms. `tablero_semanas` lee todas las citas de la empresa en cada llamada (la primera cita de cada paciente pide toda la historia): crece en línea recta con los años. No hay tope de rango: la ocupación de un siglo tardó 1.6 s, contra los 8 s del `statement_timeout` de la API, y solo la pide el dueño.
- **La revisión de la pantalla** (la misma sesión fe, solo leyendo): 2 errores de lo que se decía («Todos llegaron» con ninguna cita cerrada; el % total que mezclaba lo atendido fuera de horario y podía pasar de 100), un e2e que comparaba la pantalla contra su propia lógica (no podía ver esos dos) y 3 bajos (la zona con «Todas», la lectura colgada y las cifras de otra sucursal). Más uno de las capturas con datos reales: con «Todas», dos sillones «Sillón 1» sin decir de qué sucursal. Se arreglaron en 6 commits: los de la pantalla, con su prueba escrita antes y vista fallar; el del e2e, con lo esperado calculado en el e2e con fórmulas propias, corrido contra la nube (la primera corrida tronó por un selector que también encontraba la agenda de atrás).
- **Lo que se acepta:**
  - la base da los minutos por semana, no por día: lo atendido en un día cerrado cuenta dentro del horario de la semana si cabe, y «fuera de horario» es lo que se pasa de él (como mínimo). Pasa solo cuando quedan citas en un día que se cerró, o se atiende fuera de horario, y el error tiene tope; la nota del mosaico lo dice;
  - «Todos llegaron» habla de las citas ya marcadas: las pasadas que nadie marcó no cuentan;
  - en la demo, que solo trae dos semanas, casi todos los pacientes salen «nuevos» y la semana anterior viene en ceros (la idea de la demo con historia, en `../ideas.md`).
- **Lo que queda abierto:** los minutos fuera de horario exactos (una columna `minutos_en_horario` que cruce cada cita con los tramos de su día: migración nueva, ~1–1.5 h; si la piloto ve «fuera de horario» seguido); la ocupación del sillón con su horario (si la clínica lo pide); un prefiltro por fecha en la ocupación y en las semanas, si una clínica junta muchos años de citas; y exportar las cifras.
