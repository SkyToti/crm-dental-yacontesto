# 0012 · La holgura de la fase 1: recuperar el acceso, el aviso que no tapa y la cita a otra sucursal

**Fecha:** 13-oct-2026 · **Estado:** vigente (Diego eligió las cuatro el 13-oct, todas las recomendadas; encargo CRM-H1)

## Contexto

- **Lo que pedía una clínica piloto y la fase 1 dejó abierto** (`docs/PLAN-FASE-1.md`, «Lo que queda abierto» de 1.2, 1.4 y 1.7):
  - recuperar el acceso sin llamar a YaContesto: la contraseña olvidada, el código de la app perdido y dar de baja a alguien desde «Personal» (0006 lo dejó para después);
  - el aviso flotante tapaba a medias el botón que sigue en 1280 × 800: «Agendar cita» después del alta y «Cerrar la nota…» después de guardar el borrador;
  - dos detalles de la bitácora: «de las 13:20 a las 13:20» y la fecha partida en el iPad vertical;
  - mover una cita a otra sucursal y cambiarle el doctor desde su ficha (hoy, arrastrar solo cambia hora y sillón).
- **Lo que no hay:** correo. Las cuentas no reciben ninguno (0006) y sin un proveedor propio Supabase no manda enlaces de recuperación a clínicas.
- **Medido en la nube el 13-oct:** al pasar una cita de Norte a Centro, la pantalla de recepción de Norte no recibió nada por Realtime (revisa cada cambio contra la cita como quedó y con las reglas por fila de quien escucha); al regresarla, sí. La cita se le habría quedado pintada hasta recargar.

## Decisión

**D1 · El aviso va abajo a la derecha, en la franja de la nota al pie.** La nota al pie y las acciones de la app van a la izquierda, así que ahí no tapa ninguna. Primero se probó abajo a la derecha a 60 px, como antes: ya no tapaba «Agendar cita», pero en el expediente tapaba «Descartar el borrador», el tercer botón de la fila, que llega hasta x ≈ 915. En el teléfono sigue abajo a todo lo ancho. En la agenda de la PC baja de 64 a 16 px, al lado de su nota y no encima. `avisoSinTapar` (`e2e/comun.ts`) revisa que no tape ningún botón ni campo.

**D2 · En «Personal», el dueño restablece a todos y da de baja a doctores y recepción.**
- **Restablecer** la contraseña o el código de la app de doctores, recepción y otros dueños de su empresa, activos; nunca a sí mismo ni al asistente (su contraseña y su código viajan en su llave), ni a quien trabaja en otra clínica (la cuenta es una sola y ese dueño no manda en la otra).
- **Dar de baja y reactivar** a doctores y recepción, como el alta; a un dueño lo da de baja YaContesto y al asistente se le revoca su llave.
- **Cómo:** la baja es `miembros.activo` (una regla por fila nueva y el permiso de esa columna). Las funciones de permisos ya lo revisaban, así que desde ese instante la persona no ve nada, aunque su sesión siga abierta. Restablecer pasa por `POST /api/acceso`: primero el renglón en `public.restablecimientos` con el token del dueño (la regla por fila decide, con `privado.se_puede_restablecer`, y la bitácora lo anota con su nombre), y luego, con la llave secreta y solo en Auth, una contraseña temporal marcada o borrar sus factores. Si la base dice que no, Auth no se toca; si Auth falla, el intento ya quedó anotado.

**D3 · Si la clínica tiene un solo dueño: dos dueños al instalar, y un script.** Al instalar, YaContesto da de alta al dueño y a alguien de su confianza como dueño. Si aun así queda uno solo, YaContesto lo restablece con `packages/db/semilla/restablecer.ts` (sin `--si` solo dice a quién), y el renglón queda a nombre de «YaContesto (el sistema)». Se descartó el correo de recuperación: pide un proveedor de correo y correos reales.

**D4 · Una cita a otra sucursal es la misma cita.** Conserva su id, su origen y quién la agendó.
- **`mover_cita`** recibe la sucursal, opcional: sin ella, como en 1.4, así que el bot no cambia.
- **Quién y con qué:** la mueve quien agenda en las dos sucursales. El doctor tiene que atender ahí (o se marca fuera de horario) y el sillón tiene que ser de esa sucursal.
- **La sucursal de antes se entera** por `public.cambios_de_sucursal`. El disparador de las citas deja ahí un renglón que ve solo la sucursal de antes y viaja en vivo; con él, esa pantalla quita la cita, si ahí sigue diciendo esa sucursal (en la Semana, que junta sucursales, el cambio de la cita pudo llegar antes).
- **La pantalla:** la ficha de la cita trae «Cambiar doctor o sucursal» («Cambiar doctor» para quien agenda en una sola), con sucursal, hora del mismo día, doctor y sillón. También sirve en el teléfono.
- **Se descartó cancelar y agendar otra:** cambia el id, el bot ya no la encuentra, se pierde el punto de WhatsApp y en la ficha del paciente queda como cancelada.

## Consecuencias

- **Pruebas:**
  - pgTAP `018_accesos_del_dueno` (35) y `019_cita_a_otra_sucursal` (25), escritas antes que sus migraciones y vistas fallar; las migraciones se rompieron de 14 y 8 maneras, y cada vez algo se puso en rojo (salvo el `with check` de la baja, que no se puede observar mientras el puesto y la empresa no se puedan cambiar);
  - la función con el Supabase falso (7);
  - el dominio, la bitácora, la agenda y la sesión;
  - en la nube, `e2e:accesos` (restablecer, la baja con la sesión abierta, la bitácora) y `e2e:agenda` (la cita sale en vivo de la sucursal de antes, «Deshacer», el doctor nuevo).
- **Un defecto de 1.7, encontrado aquí y arreglado:** si una pantalla diferida (Personal, Pacientes, el expediente, la cita nueva…) se abría antes de terminar de bajar, al volver a la pestaña se reiniciaba con lo que tuviera a medias. supabase-js avisa `SIGNED_IN` al volver, la app entera se vuelve a dibujar y `perezosa()` cambiaba de árbol. En el iPad pasa cada vez que se cambia de app. Ahora cada pantalla se queda con el árbol con que se montó.
- **Lo que se acepta:**
  - un dueño que restablece la contraseña y el código de un doctor podría entrar como él y cerrar notas con «su código». La bitácora lo deja a la vista y el doctor se queda fuera, así que se nota. Va a la lista del abogado (NOM-004);
  - con el plan gratis, a quien le restablecen el acceso le sigue sirviendo su sesión hasta que vence (1 h); la baja, en cambio, corta al instante;
  - el bot de cada sucursal solo ve las citas de su sucursal: una cita de WhatsApp que pasa a otra ya no la encuentra ese bot (ya pasaba con las que agenda recepción en otra sucursal).
- **Lo que queda abierto:**
  - en el teléfono el aviso, abajo a todo lo ancho, tapa los botones de una hoja abierta mientras dura (lo encontró la captura del formulario nuevo en 390). **Diego decidió el 15-oct que en el teléfono va arriba:** conserva el «Deshacer», y los botones de la hoja van abajo (D1 de `docs/PLAN-FASE-2.md`; se hace en F2.1);
  - cambiar de sucursal en la hora de una sucursal con otra zona horaria: la hora se elige en la de la sucursal nueva, el mismo día; no hay clínicas así todavía.
