# 0010 · El expediente: la historia por secciones, el odontograma, las notas con su cierre, las firmas y quién lo abrió

**Fecha:** 8-oct-2026 · **Estado:** vigente (Diego aprobó el plan de la subfase 1.6 y sus cuatro decisiones)

## Contexto

- **El plan pedía** la historia clínica odontológica por secciones (cotejada con la norma), el odontograma FDI permanente y temporal donde cada cambio es un evento y se ve cómo estaba en una fecha, las notas de evolución que el doctor cierra volviéndose a identificar, el consentimiento firmado con el dedo en Storage con las reglas del expediente, y que el dueño vea quién abrió cada expediente.
- **La base de 1.1 ya tenía** las cuatro tablas clínicas (en `clinico`, que la API no expone) y siete funciones `SECURITY DEFINER` en `privado` para leer y para las notas. En la nube no había ni una fila clínica, ni cubetas de Storage.
- **Las normas, abiertas en dof.gob.mx el 8-oct-2026:**
  - [NOM-004-SSA3-2012](https://dof.gob.mx/nota_detalle_popup.php?codigo=5272787), del expediente clínico (DOF 15-oct-2012; sigue vigente según el [aviso del DOF del 21-ago-2024](https://dof.gob.mx/nota_detalle_popup.php?codigo=5736794)). Su 5.15 manda el expediente odontológico de un establecimiento ambulatorio independiente a la NOM-013. Su 5.10 pide en cada nota fecha, hora, nombre completo y firma «autógrafa, electrónica o digital», y deja las dos últimas a las disposiciones jurídicas aplicables.
  - [NOM-013-SSA2-2015](https://dof.gob.mx/nota_detalle_popup.php?codigo=5462039), para la prevención y control de enfermedades bucales (DOF 23-nov-2016; «Vigente» en [PLATIICA](https://platiica.economia.gob.mx/normalizacion/nom-013-ssa2-2015/), consultada el 8-oct-2026). Su capítulo 9 es el que manda: 9.2, la historia clínica; 9.3, la nota de evolución; 9.6, el consentimiento.
  - **Por confirmar:** en 2023 se discutió en el Senado cancelar 35 normas de salud, y las listas de la búsqueda incluyen la NOM-013. No se encontró aviso de cancelación en el DOF.
- **Lo que la norma pide y el encargo no decía:**
  - 9.3.7: la nota de evolución lleva el nombre y la firma del estomatólogo y del paciente o su representante;
  - 9.2.2.8: el odontograma inicial va con un periodontograma; 9.2.2.9: el de seguimiento lo firma el paciente al alta; 9.2.2.14: la historia la firman el estomatólogo y el paciente;
  - 9.6.9.11: el consentimiento lo firman el estomatólogo, el paciente y un testigo (la NOM-004, 10.1.1.10, pide dos; el modelo informativo del Apéndice B de la NOM-013 trae dos renglones).
- **Volverse a identificar se puede revisar en la base:** el token de Supabase trae `amr`, cada forma de entrar con su hora, la más reciente primero ([documentación de MFA](https://supabase.com/docs/guides/auth/auth-mfa), «How do I check when a user went through MFA?»).
- **Storage, ensayado en la nube el 8-oct dentro de un `begin … rollback`:** una migración sí puede crear la cubeta, reglas por fila y un disparador en `storage.objects` (postgres tiene el permiso de disparadores ahí). Supabase ya trae un disparador que impide borrar renglones de Storage por SQL; el servidor de Storage sí borra.

## Decisión

**Las cuatro decisiones de Diego (8-oct):**
1. **La app llega a las funciones del expediente por envolturas en `public`**, como las de la recepcionista de WhatsApp (1.5): una función de una línea, `security invoker`, con el mismo nombre, que llama a la de `privado`. Lo que decide quién entra (el puesto, la sesión completa) y el renglón en `consultas` siguen en `privado`. Se descartó exponer un esquema propio en la API (un ajuste del panel, fuera de las migraciones y de PGlite), exponer `privado` (expondría sus ayudantes) y pasar por funciones de Vercel con conexión directa (da timeout desde la PC y sacaría al expediente del token de quien llama).
2. **El doctor se vuelve a identificar con el código de 6 dígitos de su app** (TOTP), verificado por Supabase Auth. La base pide que el código se haya tecleado hace menos de 2 minutos (`privado.identificado_hace_poco`, que lee el `amr` del token; acepta un reloj adelantado hasta 1 minuto) y guarda esa hora en la nota o el consentimiento. Si no, contesta 28000. **No se llama firma electrónica avanzada:** identifica a quien cierra.
3. **Además del consentimiento, la nota de evolución lleva la firma del paciente (9.3.7), opcional al cerrar:** a veces la nota se escribe cuando el paciente ya se fue, y entonces la nota cerrada dice «Sin firma del paciente». La firma de la historia (9.2.2.14) y la del alta del odontograma (9.2.2.9), después.
4. **El periodontograma (9.2.2.8), después.** Mientras, la exploración trae «Estado periodontal» en texto.

**La base (migración `20261009030340_expediente.sql`):**
- **Historia:** la restricción `historia_clinica_seccion_de_la_nom` deja solo los once apartados de 9.2 (`identificacion`, `motivo`, `factores_riesgo`, `heredofamiliares`, `patologicos`, `no_patologicos`, `aparatos_sistemas`, `exploracion`, `estudios`, `diagnostico`, `plan`), y cada sección pesa hasta 20,000 caracteres. `guardar_historia(paciente, sección, datos, versión vista)` agrega la versión siguiente; si otra pantalla guardó después, contesta 40001 («cambió»), con un candado por paciente y sección para que dos guardados a la vez vayan en fila. `leer_historia(paciente, hasta)` da la versión vigente de cada sección en una fecha.
- **Odontograma:** cada evento lleva su `orden` (identidad: los de un mismo instante no se revuelven) y su `accion` (`marca` o `quita`). `anotar_odontograma(paciente, sucursal, marcas)` anota de 1 a 64 de un jalón y las regresa en su orden. `leer_odontograma(paciente, hasta)` da los eventos hasta una fecha; el odontograma de esa fecha es, de cada zona (pieza y cara, o la pieza completa), su último evento, y si fue «quita», la zona queda limpia. «Deshacer» agrega el evento contrario.
- **Notas:** además del texto (la evolución, 9.3.2), `datos` con lo demás de 9.3. `cerrar_nota(nota, firma)` pide el código reciente y, si la hay, guarda la firma; `descartar_nota` borra el borrador propio (queda en la bitácora). La cerrada no cambia ni se borra, ni por SQL, como desde 1.1.
- **Las firmas:** `clinico.firmas` (quién: paciente, representante o testigo; su nombre; su parentesco; el archivo y su huella SHA-256), que solo crece. Una firma entra con su documento y nunca después: la de una nota, mientras es borrador (`cerrar_nota` la guarda y enseguida la cierra); la de un consentimiento, antes de que exista (su llave foránea se revisa al final de la transacción).
- **Storage:** la cubeta privada `expediente` (solo PNG, hasta 300 KB), con la imagen de cada firma en `<empresa>/<paciente>/<firma>.png`.
  - **Sube** un doctor con ficha de la empresa del paciente (`privado.puede_subir_al_expediente`).
  - **Baja** el dueño o un doctor de esa empresa que abrió ese expediente hace menos de 10 minutos, o quien lo subió hace menos de 5 (`privado.puede_ver_del_expediente`): así cada archivo que se ve cuelga de su renglón en `consultas`.
  - **Nadie cambia ni borra** un archivo del expediente, ni con la llave maestra: un disparador en `storage.objects` (`privado.archivo_del_expediente_no_cambia`) solo deja cambiar los datos de servicio (metadata y fechas de uso). No hay reglas de cambiar ni de borrar, y `002_guardas` lo vigila.
  - Antes de guardar una firma, la base revisa que su imagen exista y que la haya subido quien la guarda.
- **El consentimiento:** `firmar_consentimiento(paciente, sucursal, tratamiento, contenido, firmas)` pide el código reciente, lo que pide 9.6.9 (la descripción, los riesgos, los beneficios, las alternativas, el curso sin tratamiento, el lugar y las cláusulas tal como se leyeron) y las firmas: una del paciente o de su representante y uno o dos testigos.
- **Las envolturas:** once funciones en `public` (las cuatro de leer, `guardar_historia`, `anotar_odontograma`, `escribir_nota`, `editar_nota`, `descartar_nota`, `cerrar_nota` y `firmar_consentimiento`).

**La pantalla:**
- «Expediente» en la ficha del paciente, solo para el dueño y los doctores; crece desde ese botón y regresa a él. Pestañas: Notas, Historia clínica, Odontograma, Consentimientos y, para el dueño, «Quién lo abrió». Cada pestaña lee su parte la primera vez que se abre: así cada renglón de `consultas` es algo que alguien de verdad vio.
- El odontograma es el `Odontograma.tsx` del prototipo con los colores de `clinica.ts` (rojo `#c4412f` por tratar, azul `#2f5fb3` realizado), ahora con los temporales (por edad: temporal, mixta o permanente, y se cambia) y un anillo para lo de la pieza completa.
- La firma, con Signature Pad (MIT, 5.1.4): un PNG recortado a la tinta. Al verla, la pantalla compara su huella y dice si es la imagen que se firmó.
- «Quién lo abrió» junta las lecturas seguidas de una persona (a menos de 10 minutos entre sí) en una visita, con las partes que abrió.

## Consecuencias

- **Pruebas:** pgTAP `014_expediente` (59) y `015_firmas_y_archivos` (49), escritas antes que la migración y vistas fallar; `002_guardas` con las listas exactas y las reglas de Storage; `006` cambió a propósito (cerrar pide el código). PGlite imita las dos tablas de Storage y el `amr` del token (`pruebas.como(…, totp_hace)` y `pruebas.recien_identificado`). La migración se rompió de 16 maneras: cada vez se puso roja su prueba. Vitest: el dominio (`odontograma`, `historia`, `expediente`) y una comparación contra la base en PGlite (las secciones, las piezas del 0 al 99 y el odontograma de 41 fechas con 500 eventos al azar; con `estadoEn` roto, 39 de 41 fechas salieron distintas). Playwright: `e2e/expediente.e2e.ts`.
- **Los 15 avisos de llaves foráneas sin índice del expediente (y los 2 nuevos de `firmas`) no llevan índice.** Medido en la nube el 8-oct con tres años de expediente (10 mil notas, 30 mil eventos, 12 mil versiones, 2,100 consentimientos, 11 mil firmas y 50 mil consultas, metidos y deshechos en una transacción): cada lectura real va por el índice del paciente (de 0.03 a 1.3 ms; la historia, 14.6 ms en frío), y la única revisión de llaves que pasa en la práctica, al descartar un borrador, tarda menos de 0.4 ms. Las demás solo se revisan al borrar pacientes, doctores, sucursales o empresas, y nadie los borra (una empresa con expediente ni siquiera se puede borrar: lo impiden los disparadores de «solo crece»).
- **Lo que se escribe en el expediente de la nube no se borra.** La prueba de punta a punta usa un paciente propio («Paciente del expediente (ficticio)», sin autor, para que ninguna limpieza lo toque), que junta una nota, un consentimiento y unas marcas por corrida. Desde la primera nota, `semilla/cargar.ts` ya no puede borrar la empresa de ejemplo: es el reinicio de la demo, que 0005 dejó para 1.7.
- **Lo que queda abierto:**
  - si la firma con el dedo y el cierre con código valen como la firma electrónica de la NOM-004 (5.10): por confirmar con un abogado; no se dice «firma electrónica avanzada» ni «cumple la NOM»;
  - el periodontograma (9.2.2.8), la firma de la historia (9.2.2.14) y la del alta del odontograma (9.2.2.9);
  - el catálogo de la Clasificación Internacional de Enfermedades para el diagnóstico (9.2.2.11): hoy, la clave en texto;
  - revocar un consentimiento (9.6.1: «es revocable mientras no inicie el procedimiento»);
  - el domicilio de la sucursal para el lugar del consentimiento y la identificación del consultorio (9.1.1);
  - ligar una nota a su cita, y que la redacción de las cláusulas la revise un abogado.
