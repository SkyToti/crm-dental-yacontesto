# 0017 · Presupuestos y cobros: el plan de tratamiento con su firma, el cobro que no se borra y el corte que pone la base

**Fecha:** 16-oct-2026 · **Estado:** vigente (Diego decidió D6 «como la recomiendas, opción A» y aprobó el plan de F2.4 el 16-oct; encargo CRM-F2.4)

## Contexto

- **El plan de la fase 2 (F2.4):** el plan de tratamiento del paciente por pieza (FDI), con precio y descuento, que el paciente acepta con su firma; los abonos en efectivo, tarjeta o transferencia, el saldo, el corte de caja por sucursal y un recibo simple, sin CFDI. En la base, como el expediente: el dinero en `numeric`, un pago no se cambia ni se borra (se cancela con su motivo y se queda), un corte cerrado no cambia, todo a la bitácora y la empresa A no ve el dinero de la B.
- **Antes, D6:** quién ve los precios, quién cobra y quién ve la caja. La matriz 0005 crece con ella.
- **Datos que pesaron en la recomendación:**
  - el catálogo con su precio ya lo veían los cuatro puestos, también el asistente, que desde F2.2 se lo dice al paciente; recepción ya veía en la agenda qué servicio lleva cada cita;
  - en Dentalink ([sus permisos](https://intercom.help/softwaredentalink/es/articles/9493280-configura-los-permisos-de-tus-usuarios), consultado el 16-oct) el dentista arma los presupuestos y el usuario administrativo recibe los pagos; borrar pagos y ver los reportes de ingresos son permisos que se dan uno por uno;
  - el «corte ciego» (quien cuenta no ve cuánto debería haber; [Qamarero](https://intercom.help/qamarero-9e4c4f5026e3/es/articles/12910032-configurar-los-ajustes-de-arqueo)) se descartó: recepción registra cada cobro y podría sumarlos (supuesto: estorba más de lo que protege).

## Decisión

**D6 · Quién ve y quién hace qué con el dinero** (de Diego, 16-oct, la opción A):

| | Dueño | Doctor | Recepción | Asistente |
|---|---|---|---|---|
| Ver los presupuestos, sus precios, lo pagado y el saldo | sí (E) | sí (E) | sí (E) | nada |
| Armar el presupuesto y dar descuento | sí | sí, en sus sucursales | no | no |
| Registrar que el paciente lo acepta, con su firma | sí | sí | sí | no |
| Cobrar y dar el recibo | sí | no | sí, en sus sucursales | no |
| Cancelar un cobro (con su motivo; se queda) | mientras su corte siga abierto | no | los del corte abierto de sus sucursales | no |
| Ver la caja y cerrar el corte | todas las sucursales | no | las suyas | no |
| Descartar un presupuesto propuesto | sí | sí, en sus sucursales | no | no |
| Cancelar un presupuesto aceptado | sí, con su motivo | no | no | no |

(E): de toda la empresa. La frontera del asistente no cambia: no ve dinero ni con la llave robada.

**D1 · Cinco tablas en `public`** (migración `20261017032920_presupuestos_y_cobros`), con reglas por fila de lectura y **sin ningún permiso de escribir para la API, ni para la llave secreta**: solo escriben las funciones de `privado` (con su envoltura en `public`), que revisan el puesto y la sesión completa.
- `presupuestos` (propuesto → aceptado → cancelado, con su versión), `partidas` (un servicio del catálogo, una pieza FDI o ninguna, su precio y su descuento), `presupuesto_firmas`, `pagos` y `cortes`.
- **El precio de cada partida lo copia la base del catálogo** (un disparador, aun contra la llave maestra): nadie lo teclea, y si el catálogo cambia después, el presupuesto se queda con el suyo. El descuento va en pesos, de 0 al precio.
- **El presupuesto se vuelve a armar mientras está propuesto,** con la versión que se vio (con otra, 40001). Aceptado, ya no cambia: solo se cancela.

**D2 · La firma vive en la base, no en Storage** (un cambio contra el plan aprobado, que decía «una carpeta aparte de Storage» y que `firmas.ts` la copiara):
- un PNG de hasta 300 KB en `presupuesto_firmas.png`, con su huella SHA-256 que calcula la base (columna generada);
- entra con la aceptación, en la misma transacción: no queda una imagen suelta sin su aceptación ni una aceptación sin su imagen;
- va en los respaldos de la base (Storage no entra en ellos: por eso existe `firmas.ts` para el expediente), así que no hace falta copiarla aparte;
- la bitácora la anota sin su imagen (`sin_valores`). Solo crece, salvo el reinicio de la demo.

**D3 · El cobro** (`registrar_pago`): el monto como texto («1234.50»: el `numeric` no pasa por un número de JavaScript), el método, una referencia opcional y, si abona a uno, el presupuesto aceptado de ese paciente.
- **El folio (seguido por sucursal), el corte, quién lo recibió con su nombre y cuándo los pone la base** (un disparador): el nombre va copiado para que el recibo lo diga aunque esa persona cambie el suyo.
- **No se cambia ni se borra:** se cancela una vez, con su motivo, mientras su corte siga abierto, y se queda a la vista.
- **Nunca el número de la tarjeta:** con 13 dígitos o más, la base rechaza la referencia de un pago con tarjeta (la clave de rastreo de una transferencia sí puede traerlos).

**D4 · El corte de caja, por sucursal:** uno abierto a la vez, y lo abre el primer cobro.
- **Al cerrarlo, la base suma lo vigente por método** y guarda lo contado en efectivo y la diferencia (columna generada). Cerrado, no cambia: no recibe cobros y sus cobros ya no se cancelan.
- **Cobrar, cancelar y cerrar van en fila** por un cerrojo de la caja de cada sucursal (`pg_advisory_xact_lock`): un cobro no se cuela en un corte que se está cerrando.
- No hay fondo de caja: se cuenta lo cobrado, sin el cambio con que se abrió (la pantalla lo dice).

**D5 · El saldo no se guarda:** lo calcula la base (`saldo_del_paciente`), lo aceptado menos lo pagado vigente. Negativo es saldo a favor. Cancelar un presupuesto aceptado lo saca de lo aceptado; lo pagado se queda.

**La pantalla · «Cuenta» y «Caja»:**
- **«Cuenta»** crece desde la ficha del paciente, con el saldo arriba, sus presupuestos y sus cobros a la izquierda y la hoja a la derecha (como el expediente). Armar (el descuento se escribe en pesos o en %), aceptar con la firma (`Firmante` y `Firma`, del expediente), cobrar y el recibo.
- **El recibo** es simple, sin CFDI, y al imprimir sale solo él (el CSS de imprimir).
- **«Caja»** va en la barra de recepción y del dueño: el corte abierto con sus totales en vivo, cerrarlo contando el efectivo, y los anteriores.
- La ficha del paciente dice su saldo. La bitácora dice el dinero en palabras, con su tema para filtrar.

## Consecuencias

- **Pruebas, escritas antes y vistas fallar:**
  - pgTAP `027_presupuestos_y_cobros` (117) y, a propósito, `002` (16: las funciones en sus listas y nadie de la API escribe en el dinero), `009` (22 tablas), `013` (65: el asistente no ve dinero) y `016` (37: el reinicio de la demo se lleva su dinero, y fuera de él nada lo borra);
  - del dominio, `@crm/dominio/dinero` (12), y contra la base en PGlite (5): 2,011 montos vuelven iguales de `privado.dinero`, las sumas en centavos son las de `numeric`, las 52 piezas FDI y la referencia de tarjeta;
  - de la app, la cuenta en palabras (7, con los presupuestos que se confunden: el mismo día y el mismo total llevan su hora) y la bitácora del dinero.
- **Rotas a propósito:** la migración de 16 formas; todas pusieron algo en rojo. Dos no se vieron a la primera: «recepción arma presupuestos» (la función revisaba el puesto dos veces, y al romper una la otra seguía; rotas las dos, en rojo) y «la partida guarda el precio que le mandan» (nadie probaba el disparador con la llave maestra; ahora sí). El dominio, de tres formas, en rojo.
- **Lo encontró la prueba de la demo:** al reiniciarla, la base revisaba que ningún servicio borrado siguiera en uso antes de borrar las partidas, y el reinicio tronaba. Las partidas y las firmas cuelgan ahora directo de la empresa.
- **Lo que no se borra:** lo del dinero en la nube no se borra ni con la llave secreta. `e2e:cobros` usa su propio paciente («Paciente de cobros (ficticio)»), que junta presupuestos y cobros de corrida en corrida, y mide todo contra lo que había antes. Solo el reinicio de la demo lo quita.
- **Lo que se acepta:**
  - recepción ve los cobros de toda la empresa (para la cuenta de un paciente, que se atiende en cualquier sucursal), aunque la caja que ve es solo la de sus sucursales;
  - un cobro de un corte ya cerrado no tiene remedio dentro del CRM (no hay devoluciones): si hubo un error, se ve en el corte siguiente;
  - la firma con el dedo del presupuesto no es firma electrónica avanzada (lo de 0010 y D5 del plan: el abogado).
- **Lo que queda abierto:** devolver dinero al paciente, el fondo de caja, las mensualidades programadas (ortodoncia), las comisiones de los doctores, marcar una partida como hecha (ligarla al odontograma), la factura CFDI y que el tablero del dueño (F2.5) diga lo cobrado y lo que falta por cobrar.
