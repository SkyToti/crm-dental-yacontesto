# CRM dental · YaContesto

El sistema donde una clínica dental lleva su agenda, sus pacientes, sus presupuestos y su caja.
La recepcionista con IA de WhatsApp de YaContesto lee de aquí precios, horarios y huecos de la agenda.

**Demo con datos ficticios:** https://skytoti.github.io/demo/crm/ · **Caso completo:** https://skytoti.github.io/

## Qué hace

- **Agenda** por doctor y por sillón, con doctores que rotan entre clínicas.
- **Pacientes**: búsqueda, detección de duplicados e importación.
- **Expediente** con notas firmadas y cerradas.
- **Presupuestos y cobros**, con corte de caja.
- **Tablero del dueño**: citas de la semana, pacientes nuevos y lo cobrado.
- **Multiempresa desde el primer día**: cada clínica ve solo lo suyo, con permisos por rol y doble factor.

## Cómo está hecho

| | |
|---|---|
| Interfaz | React 19, Vite, TypeScript, PWA (funciona en iPad) |
| Datos | Supabase (PostgreSQL) con seguridad por filas; nada expuesto por defecto |
| Pruebas | Vitest, base de datos de prueba en PGlite, Playwright de punta a punta |
| Estructura | monorepo pnpm: `apps/web`, `packages/db`, `packages/dominio` |

Cada decisión importante está escrita en [`docs/decisiones/`](docs/decisiones/) (18 decisiones: stack, permisos, agenda, expediente, cobros…).

**Medido en este repositorio (dic 2026):** 115 commits entre el 7 y el 29 de octubre de 2026, ~36,800 líneas de TypeScript y 50 archivos de prueba.

## Cómo se construyó

Lo dirigí yo con agentes de IA (Claude Code): definí qué debía hacer la clínica, la arquitectura y los permisos, y no se aceptaba ningún cambio sin sus pruebas en verde (`pnpm check`: tipos, pruebas y compilación). [`CLAUDE.md`](CLAUDE.md) son las reglas que siguieron los agentes.

Los nombres de clínicas reales se reemplazaron por «Clínica A» y «Prospecto B». Todos los pacientes, doctores y teléfonos del código son de prueba.

## Licencia

Código **público para leer y evaluar, no software libre**. Todos los derechos reservados: ver [LICENSE](LICENSE).

Diego Javier Benítez Castellanos · [skytoti.github.io](https://skytoti.github.io)
