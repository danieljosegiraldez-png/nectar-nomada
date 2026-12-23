# Ideas aplazadas

Toda idea diferida vive aquí **con su razón y con qué la desbloquearía**. Esto
impide que la misma propuesta se vuelva a litigar cada sesión, y que una buena
idea se pierda cuando la respuesta es «ahora no».

«Ahora no» va aquí. «Nunca» va a `SESSION_STATE.md` §4, que es otra cosa.

| # | Idea | Bloqueada por |
|---|------|---------------|
| [002](002-reconciliacion-de-medios-r2.md) | Reconciliar `core.asset` con el bucket R2 | Todavía no hay fotos reales |
| [005](005-enumerar-rutas-privilegiadas.md) | Probar la frontera de RBAC, no sólo el router | Nada — trabajo pendiente |
| [028](028-la-floracion-de-un-especimen.md) | La floración se anota por parcela, microparcela o bloque, **no por planta** | Un caso real · decisión de Daniel, 2026-10-16 |

Hecho y retirado de esta lista: **004 · apuntar `nectarnomada.com` al sitio
público**, resuelto el 2026-08-28, y **008 · un test hermético nuevo no corre en
CI**, resuelto el 2026-09-06 en el PR #177. Los dos están en
`docs/SESSION_STATE_ARCHIVE.md` — **esta línea decía «en `SESSION_STATE.md` §2» y
ese puntero ya estaba muerto**: las entradas de §2 se archivan, y las de agosto
llevan semanas fuera. Es la misma forma que `scripts/check-archivo-de-estado.mjs`
vigila dentro del estado, y que no vigila aquí.
Y **006 · qué cubre CI**, cerrada el 2026-10-12: la base efímera y la protección de `main` ya
existían, y las tres pruebas que dependían de datos sin necesitarlos salieron a CI con sus fixtures.
Fuera quedan, a propósito, las de datos reales y `open-decisions`.
Y **012 · pruebas que ven toda la base y afirman sobre una lista con
tope**, cerrado el 2026-09-18 en el PR #402 y en el del buscador de muestras de cata. Y **013 · las clases que `friendlyError` relanzaba**, hecho el 2026-09-21 en el PR #450.
Y **003 · correo y acceso para más personas**, retirada el 2026-10-16: su fila decía «P-C · decisión
del dueño» y P-C se cerró el 2026-09-04 con el ADR-107; el 2026-09-06 se actualizaron sus cifras y
no su cabecera. Lo que queda es un dato que falta, no un trabajo: los Huerbsch no han dado sus correos.
Y **020 · corregir una lectura de ambiente no tiene pantalla**, hecho el 2026-10-01 en el PR #583,
el mismo día en que se encontró recorriendo la pantalla en un navegador.
Y **014 · las listas de lotes no miraban la clasificación**, hecha el 2026-10-14 de raíz, por
decisión de Daniel: las listas filtran ya con la regla de `can()`, y en el mismo cambio cuentan los
permisos quitados y añadidos a una persona, que se saltaban. Y **022 · una limpieza que se ponía roja
por basura ajena**, hecha el 2026-10-06 en el PR #664; su cabecera siguió diciendo «abierto» hasta el
2026-10-14. Ninguna de las dos estuvo nunca en la tabla.
Sus fichas siguen en la carpeta con el estado escrito arriba del todo.
Y **026 · páginas que daban 500 con un id mal formado en la URL**, cerrada el 2026-10-10 en el PR #696: medidas
las 52 páginas con segmento dinámico, ninguna da 500 con un id basura ni con uno que no existe.
Y **027 · la lista de recetas daba 500 sin acceso y decidía con un lote cualquiera**, hecha el
2026-10-12 en el mismo PR. El 500 ahora vuelve a `/lots`. El «lote cualquiera» lo arregló la Parte 2a
(#715), y Daniel eligió su regla de quién ve la lista sobre la que la 027 había construido: lo cuenta la ficha.
Y **025 · el verificador de backup decía «no restauró» cuando lo que no pudo fue contar**, hecha
el 2026-10-06 — y su diagnóstico original era más flojo que la realidad: el fallo estaba **dentro
de la rama PASS**, después de que el `diff` ya hubiera probado la copia idéntica. Lo peor que
puede hacer una alarma es gritar sobre algo que acaba de salir bien.
Y **023 · una fila de auditoría no dice de qué lote habla**, cerrada con las respuestas de Daniel del
2026-10-12 y del 2026-10-14: el lote se sigue resolviendo al leer, y el historial del lote incluye el
proceso que lo cubre, con su cadena —en una mezcla, el último de cada rama—, sólo de los lotes que quien
mira puede ver. Los ensayos **no** entran: van en su pantalla, donde esa lista de cambios no está construida.
Y **009 · el único lector de `AuditEvent` no puede acertar**, cerrada el 2026-10-05 — **y su
cierre anterior, del 2026-10-03, era falso con las tres comprobaciones en verde**: las tres
miraban artefactos (existe el lector, no existe el comentario, existe el guardia) y ninguna
llamaba a la función para contar filas. El panel seguía vacío en los 108 lotes. Está en su
ficha, y es la razón de que la **023** nazca como decisión y no como tarea.

**Y tres que seguían en la tabla estando cerradas, retiradas el 2026-10-11.** Cada una se
comprobó contra el árbol, no contra su fila:

- **001 · aviso cuando un backup no corre.** P-A cerrada: `bash scripts/open-decisions.sh` la da
  cerrada, y su prueba exige las dos mitades (el `ping_health` de `run-scheduled.sh` y la URL
  configurada fuera del repositorio).
- **007 · el inventario lee texto.** Su propia cabecera decía «CERRADA», en el #639 del 2026-10-04.
- **024 · la cosecha no registra quién la operó.** Hecha el 2026-10-06: la acción manda el campo,
  con `tests/traceability/cosechaConOperario.test.ts`. La otra mitad, el campo en el formulario, no
  se hará porque el formulario ya no existe. Su cabecera seguía diciendo «sin construir».

Una fila de esta tabla que se queda atrás manda a hacer trabajo ya hecho: la 024 se ofreció como
«la siguiente» ese mismo día.
