# DISENO.md: el sistema de diseño del CRM

Es el del prototipo de Prospecto B (`../clientes/prospecto-b/crm-clinico/DISENO.md`, 25 y 26-sep-2026): **se conserva tal cual** (decisión de Diego, 7-oct).

- **Este archivo dice qué ya vive en este repo y qué falta portar.** El detalle de cada componente (estados, medidas y por qué) está en el del prototipo, que es la referencia mientras se porta.
- Si algo de aquí deja de ser cierto, **manda el código** y este archivo se corrige.

## 1. Lo que ya vive aquí (subfase 1.0)

| Pieza | Dónde | Notas |
|---|---|---|
| **Tokens de color, tipo, espacio, forma y movimiento** | `apps/web/src/estilos/base.css` (`:root`) | Los valores del prototipo. Se suman como tokens el papel de tarjeta (`#fcfbf8`), el campo (`#f1f0ec`), el ámbar del choque (`#f2b544`) y el error (`#9a3412`), que allá vivían sueltos |
| **Urbanist, solo el subconjunto latino** | `base.css` (`@font-face`) | Cubre á, é, ñ, ¿ y ¡; `font-display: block` |
| **La cabeza de pantalla, cifras, nota de procedencia, «Regresar» y el aviso** | `apps/web/src/estilos/pantalla.css` | Conservan los nombres `agenda-*` del prototipo, para que la agenda (1.4) se porte sin renombrar |
| **La gramática de movimiento** | `apps/web/src/motor/movimiento.ts` (`crecerDesde`, `CURVA`) | Lo que se abre crece desde lo que tocaste y regresa a él |
| **Un solo bucle de animación, las transiciones de datos y la carga diferida de Motion** | `motor/bucle.ts`, `motor/suave.ts` (`useSuave`, `partirCifra`) y `motor/funciones.ts` (LazyMotion) | |
| **Componentes** | `apps/web/src/ui/` | `PantallaCompleta`, `Aviso` (con «Deshacer»; sin la línea «Es un demo» del prototipo), `Cifra` y los iconos propios, con trazo de 1.25 y sin familias de terceros |
| **Medidas** | `apps/web/src/ui/medida.ts`, `ui/pantalla.ts` | `useMedida` y el grano (`granoURL`); `useTelefono`: menos de 641 px = teléfono |
| **La agenda** (1.4; reemplazó a «Hoy») | `apps/web/src/agenda/`, `estilos/agenda.css` | La del prototipo, como página de adentro y no encima. **Día:** los sillones por hora sobre el degradado con grano; lo que no atiende nadie (o el doctor del filtro), apagado con trama; las citas translúcidas con letra blanca (la que está en el sillón, con contorno lima; la de WhatsApp, con un punto blanco); la línea de «ahora» en tramos. **Semana:** con rejilla de CSS (en el prototipo eran posiciones calculadas). **Mes:** una línea por sillón. La sombra al arrastrar, en ámbar si chocaría; «En vivo» con el punto lima; las fichas crecen desde su bloque; en el teléfono, la lista por hora y hojas desde abajo. El aviso, desde la holgura (CRM-H1), va abajo a la derecha, al lado de la nota al pie (antes, al centro y sobre ella, porque encima su sombra la oscurecía). **Desde 1.7, el bloque de menos de 30 min** (D3): es alto aunque sea angosto; lleva la hora (en dos renglones si no cabe, nunca en vertical) y las iniciales del paciente, y debajo de 26 px una sola inicial; debajo de 20 px (15 min en el iPad vertical) ni la hora cabe y el bloque va sin texto: lo dicen su etiqueta, el ratón encima y su ficha; el mediano pone el nombre corto en dos renglones, partido por sílabas y con guion («Gerar-» y «do V.»); el punto de WhatsApp tiene su lugar abajo; en la PC, el ratón encima dice la cita completa. La etiqueta de la hora que tapa la pastilla de «ahora» no se pinta |
| **El color de las unidades** (1.4) | `apps/web/src/ui/color.ts` | Solo el gris cálido (regla 3: las unidades nacen así), con las tres plantillas de carril del prototipo y su veladura. El color de cada sucursal llega con la marca |
| **Entrar** (1.2) | `apps/web/src/sesion/Acceso.tsx`, `estilos/acceso.css` | Una columna al centro de 440 px, igual en la PC, la tableta y el teléfono. Los campos en `--campo` con el error en texto y contorno; el botón de la acción del momento en lima con su anillo; la lista de quién ya entró en renglones; el QR en su tarjeta |
| **Pacientes** (1.3) | `apps/web/src/pacientes/`, `estilos/pacientes.css` | La lista en renglones a la izquierda (de 50 en 50, de la A a la Z sin acentos; la que está abierta, en tinta) y la ficha a la derecha, en `--papel-tarjeta`; en el teléfono, una columna y «‹ Todos». La búsqueda es la de `Buscar.tsx`: un combobox con flechas, Enter y Esc, y «/» la abre desde la agenda. El alta y la edición van en la tarjeta, como en «Personal». El aviso de duplicado va en blanco con su anillo, no en ámbar: el ámbar es del choque de citas. Las acciones de una ficha (`.agenda-ficha-acciones`, `.agenda-accion`) quedaron en `pantalla.css`, para la agenda de 1.4 |
| **Importar** (1.3) | `pacientes/Importar.tsx` | Un paso a la vez, en la tarjeta: el archivo (se elige o se suelta), las columnas en dos columnas con un ejemplo de cada una, las cifras del ensayo en `.agenda-cifra` y el detalle por renglón en `<details>` |
| **La página de adentro recorta lo que se sale a lo ancho** (1.3) | `estilos/inicio.css` (`overflow-x: clip`) | Los botones de la barra que crecen a pantalla completa (Pacientes, Personal) se quedan, invisibles, proyectados al tamaño de su pantalla. Al girar la tableta con ella abierta, esa proyección vieja estiraba la página: 813 px en 390, medido el 7-oct |
| **El expediente** (1.6) | `apps/web/src/expediente/`, `estilos/expediente.css` | Crece desde «Expediente» en la ficha; pestañas con el estilo de las vistas de la agenda (el punto lima debajo de la elegida). Las listas en renglones a la izquierda y el documento (la nota, la carta del consentimiento) en `--papel-tarjeta` a la derecha; en el teléfono, una columna. La historia, en renglones por apartado con su numeral de la NOM; el que se edita, en la tarjeta. El odontograma del prototipo en su tarjeta clara, con los temporales y un anillo para la pieza completa; las marcas de la pieza con su punto rojo (por tratar) o azul (realizado). La firma: un recuadro blanco con su línea, como en papel, y «Borrar» |
| **La bitácora del dueño** (1.7) | `apps/web/src/bitacora/`, `estilos/bitacora.css` | Crece desde «Bitácora» en la barra, solo para el dueño. La cabeza navega de día en día como la agenda; los filtros (persona y tema) con el campo de siempre. Los renglones del día sobre línea fina, lo más nuevo primero: la hora, qué pasó en palabras y quién; lo del sistema, en gris; lo del expediente, «sin su contenido»; «Qué cambió», campo por campo, en un `<details>` |
| **Sin internet y la versión nueva** (1.7) | `apps/web/src/sinRed/`, `estilos/agenda.css` y `acceso.css` | Sin internet, un aviso en tinta arriba de la agenda («Sin internet. Ves la agenda…»), como «agendando a», porque cambia lo que se puede hacer; la ficha dice que la cita se ve pero no se cambia. Una versión nueva lo dice abajo, en tinta, con «Actualizar» y «Luego»: no entra sola |
| **El ícono de la app** (1.7) | `apps/web/public/iconos/` (`scripts/iconos.ts`) | El logo aprobado de YaContesto, el globo con palomita, con el nombre «CRM YaContesto»; el fondo y el color del tema son el `#f6f6f6` del fondo |
| **La barra de adentro, elegir dónde y Personal** (1.2) | `apps/web/src/clinica/Clinica.tsx`, `Personal.tsx`, `estilos/clinica.css` | La clínica y la sucursal en una pastilla que se toca si hay varias; «Personal» crece desde su botón (`PantallaCompleta`): el equipo en renglones y el alta en `--papel-tarjeta`. Desde la holgura (CRM-H1), cada persona trae su «Acceso» (o «Reactivar», si está de baja) a la derecha de su detalle, como «Revocar» en las llaves: despliega «Olvidó su contraseña», «Perdió su celular» y «Dar de baja» en `--papel-tarjeta`, cada uno con su confirmación, y la contraseña temporal sale una vez en su renglón. El aviso de que la sesión se va a cerrar: tinta con anillo ámbar |
| **«Clínica»** (F2.1) | `apps/web/src/configuracion/`, `estilos/configuracion.css` | Crece desde «Clínica» en la barra, solo para el dueño, con el ícono de la fachada. Las pestañas debajo del título, como el expediente (el punto lima en la elegida); en cada una, los renglones sobre línea fina a la izquierda y el formulario en `--papel-tarjeta` a la derecha, como «Personal»; en el teléfono, uno abajo del otro, y en Horarios el día arriba de sus turnos. El nombre del día nunca se parte: va a su ancho, y sus turnos bajan a dos renglones si no caben (el iPad vertical). El que se está cambiando va sobre la pastilla, sin raya a un lado. Los doctores se eligen con el filtro de siempre (`.agenda-doctor`) y los motivos de un toque son pastillas del mismo estilo, con «Otro…». En la agenda, un día cerrado lo dice en la pastilla, a todo lo ancho del resumen (no en ámbar: el ámbar es un choque), y las citas que quedan en los días que se cierran, en blanco con su anillo. La cita nueva dice el precio de cada servicio. Cancelar una cita pregunta el motivo en la misma ficha |

## 2. Lo que falta portar, y cuándo

| Pieza del prototipo | Subfase |
|---|---|
| La lista de pacientes en renglones y la búsqueda (`pacientes/Pacientes.tsx`, `buscar/Buscar.tsx`) | **Hecha en 1.3** |
| El estilo único de filtro (`.agenda-doctor`) | **Hecho en 1.4:** el filtro por doctor, con sus horas de ese día |
| La agenda Día/Semana/Mes, con arrastrar, la sombra, el choque en ámbar y Deshacer (`agenda/*`) | **Hecha en 1.4** (las rutas dibujadas de la Semana quedaron fuera) |
| El odontograma FDI y los colores clínicos (`expedientes/Odontograma.tsx`, `expedientes/clinica.ts`) | **Hecho en 1.6**, con los temporales; sin la trama de «sugerido por la IA» (no hay IA en la fase 1) |
| Los scripts de verificación: recorrido, contraste, letra mínima y fluidez | **Portados en 1.7** (`apps/web/scripts/`), con la sesión de cada puesto, más Lighthouse de accesibilidad, la carga y sin internet |
| Los mosaicos, la muela en WebGL2, el equipo y el modo presentación | Fase 2 o después: son del tablero del dueño y de las demos |

## 3. Las reglas (del prototipo, vigentes)

1. **Un solo acento, el lima.** Significa «ahora» o «lo que elegiste», y marca la acción del momento. No decora.
   - Sobre el papel lleva un anillo de `#a8ba0e`: solo, casi no se ve.
2. **El rojo y el azul clínicos, solo con significado clínico.** La sugerencia de la IA va siempre con trama o punteado. El choque de dos citas es ámbar, no rojo.
3. **Un degradado por unidad**, con grano. Las unidades nuevas nacen en gris cálido.
4. **Línea fina (1 px) para separar.**
   - Las tarjetas solo van donde algo se arrastra, se elige o habla, y nunca una dentro de otra.
   - Nada de rayas de color a un lado.
5. **Cifras grandes y ligeras** (peso 300). La etiqueta va chica al lado, nunca en mayúsculas.
6. **Urbanist**, una sola familia.
7. **Todo lo que no es dato va marcado:** «ejemplo», «ficticia», «por construir». Los datos reales llevan su fuente.
8. **Todo se abre desde algo y regresa a ese algo.** Lo que no tiene origen a la vista entra con un fundido.
9. **Contraste medido, no supuesto:** al menos 4.5:1 en texto chico y 3:1 en grande.
10. **Nada bajo 11 px ni en vertical.** La pantalla de inicio mide 12.5 px como mínimo (7-oct).
11. **Un solo estilo de filtro.**

**Prohibido** (sigue vigente del prototipo):
- la misma cápsula para todo;
- ventanas de clave–valor con insignias;
- Lucide;
- la paleta ⌘K;
- las mayúsculas de adorno;
- la monoespaciada;
- el brillo de fondo.

## 4. Cómo nace una pantalla nueva

1. Crece desde el botón que la abre (`PantallaCompleta` con su `layoutId`). En el teléfono es una hoja desde abajo.
2. La cabeza lleva, en este orden: «Regresar», el título en `--t-titulo`, una línea de qué es (`.agenda-que`) y, a la derecha, sus filtros o su navegación.
3. Si tiene cifras, van en `.agenda-cifra`.
4. El contenido va en renglones sobre línea fina. Lo que se lee como documento va en `--papel-tarjeta`.
5. Cada cambio responde con el `Aviso` y su «Deshacer». **Va abajo a la derecha, en la franja de la nota al pie** (la holgura, CRM-H1, decisión de Diego del 13-oct): la nota y las acciones van a la izquierda, así que ahí no tapa ninguna. Al centro y 60 px arriba tapaba la mitad del botón que sigue («Agendar cita» después del alta, «Cerrar la nota…» después del borrador). **En el teléfono va arriba** (D1 de la fase 2, decisión de Diego del 15-oct; se hizo en F2.1): en la agenda, arriba de la hoja abierta, que empieza en el 12 % del alto; en una pantalla completa, en el renglón de «Regresar», a su derecha. Abajo tapaba los botones de la hoja. `avisoSinTapar` (`e2e/comun.ts`) revisa que no tape ningún botón ni campo, también en 390 con una hoja abierta.
6. El estado vacío dice qué hacer, no cómo se siente.
7. Al pie, una nota con la procedencia (`.agenda-nota`).
8. Antes de darla por hecha se comprueba en 1280, 1194 y 390 px: sin desborde, letra mínima, sin textos encimados y contraste. Desde 1.7, con los scripts portados: se agrega a `apps/web/scripts/pantallas.ts` y entra al recorrido, al contraste y a Lighthouse.
