-- Guardas del catálogo: lo que revisa el Asesor de Seguridad de Supabase, y un poco más, en cada `pnpm check`
-- y sin nube. Si alguien agrega una tabla o una función y olvida sus permisos, esto falla y dice cuál.
-- «Nuestros esquemas»: public (el que expone la API), privado (funciones, fuera de la API) y clinico (el
-- expediente, fuera de la API).
begin;
select plan(16);

select is_empty(
  $$select n.nspname || '.' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'clinico') and c.relkind in ('r', 'p') and not c.relrowsecurity$$,
  'toda tabla de public y de clinico tiene las reglas por fila encendidas'
);

select is_empty(
  $$select n.nspname || '.' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'clinico') and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
        or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))$$,
  'sin sesión no hay permiso sobre ninguna tabla ni vista'
);

-- El expediente: ningún rol de la API, ni la llave de servicio, entra al esquema ni toca sus tablas
select is_empty(
  $$select r.rol from (values ('anon'), ('authenticated'), ('service_role')) r (rol)
    where has_schema_privilege(r.rol, 'clinico', 'usage')$$,
  'ningún rol de la API entra al esquema clinico'
);
select is_empty(
  $$select r.rol || ' → ' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('anon'), ('authenticated'), ('service_role')) r (rol)
    where n.nspname = 'clinico' and c.relkind in ('r', 'p', 'v', 'm')
      and (has_table_privilege(r.rol, c.oid, 'select') or has_table_privilege(r.rol, c.oid, 'insert')
        or has_table_privilege(r.rol, c.oid, 'update') or has_table_privilege(r.rol, c.oid, 'delete'))$$,
  'ningún rol de la API tiene permiso sobre las tablas del expediente'
);

select is_empty(
  $$select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado', 'clinico') and has_function_privilege('anon', p.oid, 'execute')$$,
  'sin sesión no se puede ejecutar ninguna de nuestras funciones'
);

-- El aviso 0011 del Asesor revisa todas las funciones, no solo las SECURITY DEFINER
select is_empty(
  $$select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado', 'clinico')
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) ajuste where ajuste like 'search_path=%')$$,
  'toda función nuestra fija su search_path (aviso 0011 de Supabase)'
);

-- El aviso 0029 del Asesor de Supabase (7-oct-2026): una función SECURITY DEFINER en public se puede llamar
-- por la API (/rest/v1/rpc/...). Las que corren con privilegios de dueño viven en privado.
select is_empty(
  $$select p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
      and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))$$,
  'ninguna función SECURITY DEFINER queda llamable por la API (aviso 0029 de Supabase)'
);

-- Cada función nuestra está en una de dos listas, a propósito: las que ejecuta authenticated y las internas.
-- Las dos comparaciones son exactas: una función nueva o una que sobra en la lista hacen fallar la prueba.
select set_eq(
  $$select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado', 'clinico') and has_function_privilege('authenticated', p.oid, 'execute')$$,
  $$values
    -- las reglas por fila, y la sesión completa (aal2 y sin la contraseña temporal) que todas exigen
    ('privado.mis_empresas'), ('privado.empresas_como'), ('privado.sucursales_como'), ('privado.sesion_completa'),
    -- el alta de personal: corre con los permisos de quien la llama, así que deciden las reglas por fila
    ('public.alta_de_personal'),
    -- las que usan las restricciones de pacientes (el nombre para buscar y la CURP)
    ('privado.normalizar'), ('privado.curp_valida'),
    -- buscar pacientes y sus posibles duplicados: con los permisos de quien llama, deciden las reglas por fila
    ('public.buscar_pacientes'), ('public.posibles_duplicados'),
    -- el expediente: leer (cada lectura queda en consultas) y las notas
    ('privado.leer_historia'), ('privado.leer_notas'), ('privado.leer_odontograma'), ('privado.leer_consentimientos'),
    ('privado.escribir_nota'), ('privado.editar_nota'), ('privado.cerrar_nota'),
    -- el expediente se escribe (1.6): la historia por secciones, el odontograma, descartar un borrador y el
    -- consentimiento. Las de privado corren con privilegios y revisan el puesto; las de public son su envoltura, la
    -- puerta de la app (la API no alcanza privado)
    ('privado.guardar_historia'), ('privado.anotar_odontograma'), ('privado.descartar_nota'),
    ('privado.firmar_consentimiento'),
    ('public.leer_historia'), ('public.leer_notas'), ('public.leer_odontograma'), ('public.leer_consentimientos'),
    ('public.guardar_historia'), ('public.anotar_odontograma'), ('public.escribir_nota'), ('public.editar_nota'),
    ('public.descartar_nota'), ('public.cerrar_nota'), ('public.firmar_consentimiento'),
    -- las reglas de Storage de los archivos del expediente (1.6): quién sube y quién baja una firma
    ('privado.puede_subir_al_expediente'), ('privado.puede_ver_del_expediente'),
    -- la agenda (1.4): agendar, mover y cambiar de estado, con los permisos de quien llama; lo abierto de cada doctor
    -- (lo usa también la regla por fila del asistente) y con qué cita chocó un cambio
    ('public.agendar_cita'), ('public.mover_cita'), ('public.cambiar_estado_cita'), ('privado.en_horario'),
    ('privado.con_que_choca'),
    -- la recepcionista de WhatsApp (1.5): el id del paciente para agendarle y las próximas citas de un teléfono. Las de
    -- privado corren con privilegios y revisan que quien llama sea el asistente; las de public son su envoltura
    ('privado.paciente_del_asistente'), ('privado.citas_del_telefono'), ('public.paciente_del_asistente'),
    ('public.citas_del_telefono'),
    -- la bitácora del dueño (1.7): de qué paciente es cada renglón del expediente, sin su contenido; solo el dueño
    ('privado.pacientes_de_la_bitacora'), ('public.pacientes_de_la_bitacora'),
    -- recuperar el acceso (la holgura, CRM-H1): a quién puede restablecerle el acceso un dueño. La usa la regla por fila
    -- de los restablecimientos
    ('privado.se_puede_restablecer'),
    -- los recordatorios y la confirmación (F2.3): anotar que el paciente va o no puede, apartar el recordatorio y las
    -- citas de mañana con el teléfono y el primer nombre (solo el asistente). Las de privado corren con privilegios y
    -- revisan el puesto; las de public son su envoltura
    ('privado.confirmar_cita'), ('privado.recordatorio_de_cita'), ('privado.citas_por_recordar'),
    ('public.confirmar_cita'), ('public.recordatorio_de_cita'), ('public.citas_por_recordar'),
    -- presupuestos y cobros (F2.4): armar, aceptar con la firma y cancelar un presupuesto; cobrar, cancelar un cobro y cerrar
    -- el corte. Las de privado corren con privilegios y revisan el puesto (D6); las de public son su envoltura. Y las que
    -- leen el saldo, los totales de cada presupuesto y los de un corte, con los permisos de quien llama (las sumas de un
    -- corte, también para el disparador que lo cierra)
    ('privado.guardar_presupuesto'), ('privado.aceptar_presupuesto'), ('privado.cancelar_presupuesto'),
    ('privado.registrar_pago'), ('privado.cancelar_pago'), ('privado.cerrar_corte'), ('privado.sumas_del_corte'),
    ('public.guardar_presupuesto'), ('public.aceptar_presupuesto'), ('public.cancelar_presupuesto'),
    ('public.registrar_pago'), ('public.cancelar_pago'), ('public.cerrar_corte'),
    ('public.saldo_del_paciente'), ('public.totales_de_presupuestos'), ('public.totales_del_corte'),
    -- el tablero del dueño (F2.5): las cifras por semana, la ocupación y el dinero, con los permisos de quien llama y
    -- solo para el dueño (lo revisa privado.revisar_tablero, también con los permisos de quien llama)
    ('privado.revisar_tablero'), ('privado.revisar_rango'),
    ('public.tablero_semanas'), ('public.tablero_ocupacion'), ('public.tablero_dinero')$$,
  'authenticated ejecuta justo las funciones de su lista'
);
select set_eq(
  $$select n.nspname || '.' || p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('public', 'privado', 'clinico') and not has_function_privilege('authenticated', p.oid, 'execute')$$,
  $$values
    -- ayudantes de las funciones del expediente y de los disparadores
    ('privado.puesto_en'), ('privado.doctor_en'), ('privado.abrir_expediente'),
    -- (1.6) la hora del código recién tecleado y guardar las firmas de un documento
    ('privado.identificado_hace_poco'), ('privado.guardar_firmas'),
    -- los disparadores
    ('privado.anotar_en_bitacora'), ('privado.no_se_cambia'), ('privado.cuidar_nota'), ('privado.sellar_cita'),
    ('privado.revocar_llave'), ('privado.cuidar_firma'), ('privado.archivo_del_expediente_no_cambia'),
    -- (1.7) la empresa de demostración: su sello, lo del expediente que solo crece salvo el reinicio de la demo, sus dos
    -- ayudantes (los ejecuta la llave secreta) y la puerta del reinicio, que solo ejecuta la llave secreta
    ('privado.sello_de_demostracion_no_cambia'), ('privado.solo_crece'), ('privado.se_borra_la_demostracion'),
    ('privado.es_de_demostracion'), ('public.reiniciar_la_demostracion'),
    -- (la holgura, CRM-H1) el disparador que anota de qué sucursal salió una cita: así la pantalla de esa sucursal la quita
    ('privado.anotar_cambio_de_sucursal'),
    -- (F2.0) el catálogo del esquema, para comparar la nube y producción con el código: solo la llave secreta
    ('public.catalogo_del_esquema'),
    -- (F2.0) la ruta y la huella de cada firma, para su copia fuera de Supabase: solo la llave secreta (la de privado lee
    -- el expediente; la de public es su envoltura)
    ('privado.huellas_de_las_firmas'), ('public.huellas_de_las_firmas'),
    -- (F2.3) el disparador que borra la confirmación y el recordatorio de una cita que se mueve o se cancela
    ('privado.olvidar_confirmacion'),
    -- (F2.4) el dinero: leer pesos escritos como texto, el nombre con que firma un recibo, el cerrojo de la caja de una
    -- sucursal y los disparadores que cuidan presupuestos, partidas, firmas, cobros y cortes
    ('privado.dinero'), ('privado.nombre_en'), ('privado.cerrojo_de_caja'), ('privado.cuidar_presupuesto'),
    ('privado.cuidar_partida'), ('privado.cuidar_firma_de_presupuesto'), ('privado.sellar_pago'), ('privado.cuidar_pago'),
    ('privado.cuidar_corte')$$,
  'las funciones internas son justo estas: nadie de la API las ejecuta'
);

select ok(not has_schema_privilege('anon', 'privado', 'usage'), 'sin sesión no se entra al esquema privado');

-- Storage (1.6): las reglas de storage.objects son justo las de los archivos del expediente, subir y bajar. Ninguna deja
-- cambiar ni borrar; una nueva hace fallar esto hasta que alguien la agregue aquí, a propósito.
select set_eq(
  $$select p.polname::text || ' (' || p.polcmd::text || ')' from pg_policy p where p.polrelid = 'storage.objects'::regclass$$,
  $$values ('el doctor sube firmas al expediente de sus pacientes (a)'), ('quien abrió el expediente ve sus firmas (r)')$$,
  'en Storage, las reglas son justo subir (a) y bajar (r) los archivos del expediente: nadie los cambia ni los borra');

-- Realtime (1.4): solo viajan en vivo las tablas de esta lista, y cada pantalla recibe lo que sus reglas por fila le
-- dejan ver. Una tabla nueva en la publicación hace fallar esto hasta que alguien la agregue aquí, a propósito.
select set_eq(
  $$select schemaname || '.' || tablename from pg_publication_tables where pubname = 'supabase_realtime'$$,
  $$values ('public.citas'), ('public.cambios_de_sucursal')$$,
  'en Realtime viajan justo estas tablas: las citas y de qué sucursal salió cada una (la holgura, CRM-H1)'
);

select is_empty(
  $$select r.rol || ' ' || p.permiso || ' ' || t.tabla
    from (values ('anon'), ('authenticated'), ('service_role')) r (rol)
    cross join (values ('public.bitacora'), ('public.consultas')) t (tabla)
    cross join (values ('insert'), ('update'), ('delete'), ('truncate')) p (permiso)
    where has_table_privilege(r.rol, t.tabla, p.permiso)$$,
  'en la bitácora y en las consultas nadie escribe, cambia, borra ni vacía: solo los disparadores y las funciones'
);

-- El dinero (F2.4): nadie de la API escribe directo, ni la llave secreta. Solo las funciones, que revisan el puesto (D6)
select is_empty(
  $$select r.rol || ' ' || p.permiso || ' ' || t.tabla
    from (values ('anon'), ('authenticated'), ('service_role')) r (rol)
    cross join (values ('public.presupuestos'), ('public.partidas'), ('public.presupuesto_firmas'), ('public.pagos'),
                       ('public.cortes')) t (tabla)
    cross join (values ('insert'), ('update'), ('delete'), ('truncate')) p (permiso)
    where has_table_privilege(r.rol, t.tabla, p.permiso)$$,
  'en presupuestos, partidas, firmas, cobros y cortes nadie de la API escribe, cambia, borra ni vacía: solo las funciones'
);

-- Multiempresa (CLAUDE.md, invariante 1)
select is_empty(
  $$select n.nspname || '.' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'clinico') and c.relkind in ('r', 'p')
      and (n.nspname, c.relname) <> ('public', 'empresas')
      and not exists (select 1 from pg_attribute a
                      where a.attrelid = c.oid and a.attname = 'empresa_id' and a.attnotnull and not a.attisdropped)$$,
  'toda tabla lleva su empresa_id, obligatoria'
);

select is_empty(
  $$select n.nspname || '.' || c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'clinico') and c.relkind in ('r', 'p')
      and (n.nspname, c.relname) not in (('public', 'bitacora'), ('public', 'consultas'))
      and not exists (select 1 from pg_trigger t
                      where t.tgrelid = c.oid and t.tgfoid = 'privado.anotar_en_bitacora()'::regprocedure)$$,
  'toda tabla tiene su disparador de bitácora: cada alta, cambio y baja queda anotada'
);

select * from finish();
rollback;
