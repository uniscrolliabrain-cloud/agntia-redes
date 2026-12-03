# Mini auditoría y campaña de instalación — agntia-redes
Fecha: 2026-12-03. Auditoría estática, sin tests ejecutados. No modifica agente.

## Evidencia de código
exports dist/index.js y dist/index.d.ts, scripts verify:install e install:parent; private:true impide publicación npm. Fuente: README y package.json de main (si existe). No se ha certificado ejecución.

## Diagnóstico
El objetivo inmediato es que el módulo sea instalable/registrable, no completar toda la vertical. Mantener capacidades no verificadas deshabilitadas. Revisar SHAs y contratos del host antes de modificar archivos.

## Campaña propia por oleadas y patchsets
- P0 AUDIT: inventariar main, ramas exclusivas, manifests, exports, dependencias, scripts, endpoints, CI y compatibilidad del padre solo lectura. Entregar matriz con archivos y hunks concretos.
- PS1 ejecutar verify:install y revisar efectos de install:parent SIN ejecutarlo sobre padre
- PS2 empaquetar artefacto
- PS3 validar peer Hono/Zod
- PS4 contrato publicación dry-run.
- P5 CERT: typecheck, build, tests, instalación en proyecto consumidor temporal, healthcheck, aislamiento de tenant, rollback y GO/NO_GO. No usar tokens reales ni publicar/desplegar.

## Matriz de conectores a completar
Por cada SOP/capacidad: Composio si ofrece integración adecuada; MCP si aporta contrato estable; API directa cuando sea necesaria. Registrar proveedor, herramienta, OAuth scopes, cuenta manual, secretos, prueba dry-run y habilitación. No asumir disponibilidad.

## Prompt Codex
Trabaja solo en agntia-redes. Audita código actual y ramas antes de crear archivos, evitando duplicados. Diseña hunks/patchsets P0-P5 y ejecuta cambios seguros en este repo; usa agente solo como referencia de lectura, nunca lo edites. Documenta paquete o servicio consumible, contrato de instalación idempotente, manifiesto de capacidades y pruebas. No habilites acciones externas ni declares GO sin evidencia. Si hay incompatibilidad con el host, registra bloqueo y contrato solicitado.

## Macroturno de código · 2026-12-03

- Base inspeccionada: `f6832d377a6cc84fadb33e157ae3f6ae417c2bd3`.
- Paquete declarativo: `@agntia-install/agntia-redes`, en `integration/agente-module`. Expone el manifiesto y calcula huellas de artefactos previamente construidos. El host conserva registro, identidad, permisos, auditoría y ejecución.
- Fuentes reutilizadas: `src/bridge/host.ts`, `install/parent/redes-host.ts`.
- Estado: DECLARED. Pendientes las pruebas en consumidor aislado, la certificación y la decisión GO/NO_GO.
- Pendiente de integración: Verificar el adaptador de Hono y la allowlist con el contexto autenticado del padre. Revisar los cambios del instalador histórico sobre un consumidor desechable.

### Conectores y acciones manuales

- **Redes sociales publicitarias y orgánicas**. Proveedor, cuenta, scopes, permisos, secretos y prueba controlada se deben fijar con el operador tras elegir el adaptador. Estado DECLARED. Sin credenciales configuradas.

### Empaquetado y rollback

Construir el paquete declarativo con `npm pack ./integration/agente-module --ignore-scripts`. En el macroturno de verificación, instalar el tarball en un consumidor temporal e importar `@agntia-install/agntia-redes`. Para revertir el ensayo, quitar la dependencia y restaurar el lockfile desde el punto de partida del consumidor. Los artefactos de servicio usan sus mecanismos nativos. La huella SHA-256 identifica bytes y requiere cotejo con procedencia fiable antes de instalar.

## Macroturno de verificación · 2026-12-03

- **GO condicionado.** Typecheck, 103 tests y verify:install pasaron. Consumidor limpio con arranque e importación local.
- Base de campaña en GitHub: `d980b02b9cf92538adfb3b6aa1acb26a5ff4a431`.
- Evidencia común: Empaquetado npm del módulo declarativo, instalación offline en un consumidor temporal, importación ESM, estados deshabilitados, huellas reproducibles con ficheros sintéticos, rechazo de entradas inválidas y retirada del paquete comprobados.
- Pendiente: Validar principal y allowlist de Hono con el runtime padre. Publicación externa deshabilitada.
- La calificación corresponde al alcance indicado. La integración con el registro y las autorizaciones de agente queda pendiente. Sin cambios de estado en el host, conectores reales ni despliegue.
