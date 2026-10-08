# 0007 · Los pacientes: la búsqueda en la base, el aviso de duplicado y la importación

**Fecha:** 7-oct-2026 · **Estado:** vigente (Diego aprobó el plan de la subfase 1.3 y sus cinco decisiones)

## Contexto

- **El plan pedía** la lista de pacientes con una búsqueda que perdone errores («Gonzales» encuentra a «González»), el alta y la edición validadas, el aviso de duplicado por teléfono o CURP, la ficha con sus citas y la importación desde CSV o Excel (lo «hecho por ti» de la instalación).
- **La base ya traía desde 1.1:**
  - `nombre_busqueda` (el nombre sin acentos y en minúsculas) con su índice de trigramas;
  - la CURP validada con su dígito verificador (`privado.curp_valida`);
  - el teléfono en E.164;
  - la CURP única por empresa.
- **Datos medidos el 7-oct:**
  - **La nube no deja fijar el umbral de parecido dentro de una función.** `create function … set pg_trgm.word_similarity_threshold = 0.5` da «permission denied to set parameter» (42501): el rol de las migraciones no es superusuario y el módulo no está cargado en esa sesión. En PGlite sí pasa.
  - **Con el índice, una búsqueda tarda 8 a 26 ms; sin él, 100 a 210 ms.** Medido en PGlite con 20,000 nombres. Sin índice es calcular el parecido a mano con 0.5.
  - **En esta PC no hay Excel ni LibreOffice.**
  - **`read-excel-file` trae 4 dependencias y 2.7 MB**, y publicó dos versiones el mismo 7-oct (9.3.11 y 9.3.12).
- **Diego decidió, el 7-oct:**
  1. el teléfono repetido es solo un aviso, porque las familias comparten teléfono; la CURP repetida no se guarda;
  2. importar lo hace solo el dueño;
  3. el `.xlsx` lo lee código propio, sin dependencias;
  4. «Deshacer» en la edición, no en el alta ni en la importación;
  5. los pacientes importados en la prueba se quedan en la nube.

## Decisión

**La búsqueda la hace la base: `public.buscar_pacientes(empresa, texto, cuántos)`.**
- Corre con los permisos de quien llama (`SECURITY INVOKER`): deciden las reglas por fila de `pacientes`, y con ellas la sesión completa. El asistente, alguien con solo la contraseña o con la temporal no encuentra a nadie.
- **Por palabras y en cualquier orden.** Todas deben coincidir, con `palabra <% nombre_busqueda` y su índice; las palabras de una letra se ignoran, para que «ana g» a media escritura no estorbe.
- **También por teléfono** (desde 4 dígitos, si el texto no trae letras) **y por CURP exacta.**
- **Lo que coincide mejor va primero:** la CURP, luego el teléfono, luego el nombre más parecido.
- **El umbral es el de fábrica, 0.6.**
  - Encuentra «Gonzales» → González (0.78), «hernandes», «Castiyo» (0.63) y «Crus» (0.60, en el límite).
  - No encuentra «Ximena» → «Jimena» (0.57) ni letras volteadas como «Gonzaelz» (0.56).
  - La prueba lo deja escrito: si algún día cambia el umbral, falla.
- Devuelve filas de `pacientes`, así que la app elige sus columnas como en una tabla.

**Los duplicados: `public.posibles_duplicados(empresa, candidatos, excepto)`.**
- Quién de la empresa ya tiene el teléfono o la CURP de cada candidato (uno en el alta, miles en la importación), y si el nombre es el mismo, sin acentos ni mayúsculas. También con los permisos de quien llama.
- **En el alta y la edición:**
  - la CURP repetida no se guarda (la base tampoco la acepta);
  - el teléfono repetido es un aviso con «Ver su ficha»: para guardar hay que confirmar que es otra persona.
- **En la importación, «el mismo paciente»** es la misma CURP, o el mismo teléfono y el mismo nombre. El mismo teléfono con otro nombre entra como nuevo y con aviso: los hermanos comparten apellidos y el celular de la mamá.

**Las reglas del alta viven en `@crm/dominio/pacientes`, con Zod.**
- **La CURP:** la misma regla que `privado.curp_valida`, con el mensaje de qué le falta (el largo, la estructura o el último dígito).
- **El teléfono de México a E.164**, como lo escriba la persona: espacios, guiones, paréntesis, el `+52`, el `1` de los celulares y los prefijos `044`, `045` y `01`. De otro país no.
- **El nombre limpio:** también el espacio duro que traen las hojas de Excel.
- **La fecha de nacimiento:** desde 1900 y no futura.
- `packages/db/pruebas/pacientes.test.ts` compara la CURP y el nombre para buscar contra la base, caso por caso.

**La importación (`@crm/dominio/hojas` e `importar`): cuatro pasos, y nada se guarda hasta el último.**
- **Leer.**
  - El CSV, con coma, punto y coma o tabulador, en UTF-8 o en el ANSI (Windows-1252) que guarda Excel por omisión.
  - El `.xlsx`, con un lector propio de unas 200 líneas: el ZIP con el `DecompressionStream` del navegador y de Node, y la primera hoja por su relación.
  - Las fechas de Excel (días desde 1900, o desde 1904) se convierten cuando se sabe que la columna es una fecha.
  - **Las fechas escritas con diagonal, guion o punto se leen en el orden que dice la columna entera** (8-oct, lo encontró Diego al preguntar cómo entiende cada Excel). «03/05/1985» es el 3 de mayo en México y el 5 de marzo en un sistema configurado a la gringa, y nada en la fecha lo dice.
    - Si alguna fecha solo cuadra de una forma («25/03/1980» solo puede ser día/mes), ese es el orden, y la pantalla dice qué renglón lo dice.
    - Si ninguna lo dice (día y mes de 12 o menos), no se adivina: la pantalla pregunta y no deja hacer el ensayo sin respuesta.
    - Si vienen mezcladas, gana la mayoría, y las que no cuadran quedan vacías, con aviso.
    - Año-mes-día y los números de Excel no cambian con el orden.
- **Mapear:** las columnas se adivinan por su encabezado y se pueden cambiar.
- **El ensayo.**
  - Cada renglón se limpia con las reglas del alta. Sin nombre no entra; un dato opcional que no sirve se descarta con aviso y el paciente sí entra.
  - Se quitan los repetidos del archivo y se le pregunta a la base por los demás, en bloques de 500.
  - El plan cuadra: renglones con datos = nuevos + ya existían + repetidos + con errores. Los renglones vacíos no cuentan.
- **Guardar:** los nuevos, en bloques de 500, con el token del dueño, así que la bitácora lo anota a él. El reporte cuadra contra la base: los de antes + los importados = los de ahora.
- **Volver a importar el mismo archivo no duplica** a quien trae teléfono o CURP: sale como «ya existían».
- **Solo el dueño lo ve en la app.** La base deja dar de alta pacientes también a doctor y recepción, uno por uno, como dice la matriz.

## Consecuencias

- **Pruebas:**
  - **pgTAP:** `011_busqueda_y_duplicados` (37 aserciones). La función se rompió de 12 maneras, sin tocar el archivo, y cada vez se puso roja su prueba.
  - **Vitest:** la CURP, el teléfono, el CSV, el `.xlsx`, la importación y el cuadre con 300 hojas al azar.
  - **La importación completa en PGlite** (`pruebas/importacion.test.ts`): el archivo de ejemplo (562 renglones ficticios, 500 nuevos), como CSV y como `.xlsx`, contra la semilla.
  - **La de punta a punta** (`apps/web/e2e/pacientes.e2e.ts`) hace lo mismo contra la nube, por la pantalla.
- **Quien no trae teléfono ni CURP no se puede deduplicar.** Si se importa otra vez, entra otra vez. El ensayo los cuenta y lo dice. Una llave por nombre y fecha de nacimiento sería decisión aparte.
- **La ficha muestra las citas de las sucursales que ve quien la abre** (las citas son de cada sucursal; la dueña ve todas), y lo dice. Que recepción vea todas sería un cambio de permiso, con su prueba.
- **Quedan para después:**
  - archivar pacientes y fusionar duplicados;
  - las columnas que no tiene la base (dirección, notas);
  - una búsqueda fonética que sí junte «Ximena» y «Jimena»;
  - el teléfono de otro país.
