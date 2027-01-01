# Inventario de acceso a datos, por operación

Lo pidió la revisión que rechazó el plan del `AuthzContext`: **sustituir la
unidad «archivo» por «operación»**. 51 archivos no son 51 decisiones de acceso.

Se genera, no se escribe a mano — un inventario escrito a mano está obsoleto al
día siguiente:

```bash
node scripts/inventario-de-acceso.mjs          # resumen
node scripts/inventario-de-acceso.mjs --json   # una fila por operación
```

## Lo medido el 2026-09-05, actualizado el 2026-09-26 con las lecturas de la clasificación de verde y el 2026-10-01 con la Parte 1 (el proceso cubre al lote)

**668 operaciones** que tocan la base, en **181 archivos** — medido el 2026-12-30 con `node scripts/inventario-de-acceso.mjs` sobre la rama `nidos-trampa` (ADR-202) con `origin/main` `722dd6e0` dentro. Son **cuatro más** que las 664 de abajo: `corregirFechaDeNidoTrampa` y `corregirSistemaDeCaja` (`lib/apiary/manejoDeNidosTrampa.ts`, un archivo nuevo), **guardia directo** —de 414 a 416—, y `contarNidosTrampa` (el mismo archivo) y `esNidoTrampaEn` (`lib/apiary/hives.ts`), **depende del llamador** —de 111 a 113—. Las otras cinco filas no se mueven.

**La medición anterior:** 664 operaciones en 180 archivos, el 2026-12-23 con `node scripts/inventario-de-acceso.mjs` sobre la rama del #726 con `origin/main` `8cf945ba` dentro. Es **una más** que las 663 de abajo: `lotesDuenosVisibles` (`lib/traceability/lots.ts`), **guardia directo**, la regla de qué lotes dueños de un proceso ve quien mira, que `coberturaDelLote` tenía en su bucle y que ahora comparte con el historial de la ficha. `coberturaDelLote` sigue en su fila; «guardia directo» sube de 413 a 414 y las otras seis no se mueven.
Antes, **663 operaciones** en **180 archivos**, medidas el 2026-12-14 con `node scripts/inventario-de-acceso.mjs` sobre la unión de catorce PR (entre ellos el de la ficha 014, #742, y el de la entrada «Recetas» del menú, #766) sobre `main` `a8dde8ed`. No es la suma de las dos cifras de abajo: `ambitosConLaClave`, que trae el menú y allí se contaba como «acotado por construcción», lee las asignaciones por `getResolvedAssignments`, que la ficha 014 hizo exportada, así que ya no la absorbe y no se cuenta. 661 + 2 = 663.
Antes, en la rama del menú «Recetas» (#766), **665**, medidas el 2026-12-10, con las tres que trae: `ambitosConLaClave` (`lib/rbac/service.ts`, **acotado por construcción**), `organizacionesDeLoQueCuelgaDe` (`lib/traceability/locations.ts`, **depende del llamador**) y `escribeRecetasEnAlguna` (`lib/traceability/processTargets.ts`, **recibe principal, sin guardia visible**, explicada en el allowlist); los tres archivos ya se contaban.
Antes, en la rama de la ficha 014 (#742), **661**, medido el 2026-11-29 con `node scripts/inventario-de-acceso.mjs` sobre la rama de la ficha 014 (#742) juntada con `origin/main` (`7a49db39`), comparando clase por clase: es **una menos** que las 662 de `main`, y no porque se quite acceso. `lib/rbac/service.ts` exporta `getResolvedAssignments` para que las listas lean los permisos efectivos de `can()`, y eso entra como operación **acotada por construcción** (su `where` filtra por la cuenta). Al dejar de ser privada, sus cuatro llamadores ya no la **absorben**: `resolvedPermissionKeys` y `permissionKeysAnywhere` salen del inventario —no tocan la base por sí mismas— y `can` y `resolveLotVisibility` pasan de «acotado» a «recibía principal sin guardia visible», porque lo único que les queda propio es recorrer el árbol de ubicaciones. Las dos van explicadas en el allowlist. 662 + 1 − 2 = 661; «acotado» 34 + 1 − 4 = 31; «sin guardia visible» 23 + 2 = 25.
Antes eran **662**, en 180 archivos — medido el 2026-11-29 con `node scripts/inventario-de-acceso.mjs` sobre la unión de la rama de la Parte 2a (PR-B, `443d5fc4`, ya con las dos tandas de la auditoría AUD-1) con
`origin/main` (`0e899cdd`), para el PR #759. Son **tres más** que las 659 en 180 de la rama sola, y las tres vienen de `main`: `cerrarFloracion` y `floracionesDeLaPortada` (`lib/traceability/floracion.ts`, la floración de F1), las dos
**guardia directo** —esa fila sube de 411 a 413—, y `consumosDeLaVisita` (`lib/traceability/operations.ts`, lo gastado en una visita), **depende del llamador** —de 109 a 110—; los dos archivos ya los contaba la rama, así que los archivos
y las otras cinco filas no se mueven. **Contra `main` solo** (`0e899cdd`: 644 operaciones en 173 archivos) son **dieciocho más** en **siete archivos más**, y son las de la Parte 2a que cuentan las notas de abajo: `avanceDelProceso`
(`lib/recetas/avance.ts`), `exigePasoCoherente` (`lib/recetas/guardian.ts`), las cuatro de las lecturas de cierre (`lib/recetas/lecturasDeCierre.ts`), las dos de convertir la Libre (`lib/recetas/convertir.ts`), las dos de la Libre (`lib/recetas/libre.ts`),
las tres de `lib/recetas/pasos.ts` (`exigeVerLosLotesDeLaLibre`, `validarPasosPlaneados`, `escribirPasosPlaneados`), las cuatro de `lib/recetas/paraLasPantallas.ts` y `avisosDeRecepcion` (`lib/recetas/recepcion.ts`); 644 + 18 = 662 y 173 + 7 = 180.
**Ninguna operación cambia de clase al unir:** medido comparando, fila por fila (archivo y nombre), el inventario de cada punta —cada una con el script en un worktree aparte, no leída de su documento— con el de la unión: 0 cambios de clase
desde la rama y 0 desde `main`, y la unión es exactamente la rama más esas tres de `main`.

**Lo que `main` midió por su lado mientras la rama avanzaba** (y por eso las dos puntas discrepaban en este párrafo al unirlas): el 2026-10-18, **644 operaciones** en **173 archivos**, sobre la rama `gasto-de-visita` juntada con `origin/main`
(`5ef53785`, ya con la floración de F1): **una más** que las 643 de `main`, `consumosDeLaVisita` (`lib/traceability/operations.ts`), **depende del llamador**, de 102 a 103. Y el 2026-10-13, **643** en **173**, sobre la rama `f1-floracion`
juntada con `origin/main` (`5ce5ca68`): **tres más** que las 640 del 2026-10-11, dos de F1 —`cerrarFloracion` y `floracionesDeLaPortada`, **guardia directo** con `requireLotAccess`, de 402 a 404— y `negativaDelAparato`
(`lib/sync/deviceTokens.ts`, la revocación en las escrituras por token, #708), **depende del llamador**, de 101 a 102. Las otras cinco filas no se movían. (La rama contó esa misma `negativaDelAparato` al unir `1efa8d9c`, abajo.)

**La medición anterior de la rama**, del 2026-11-12: **659 operaciones** en **180 archivos**, tras el hallazgo 1 de la ronda de arreglo AUD-1 de la tarea 13 del PR-B. Es **una más** que las 658 en 180 de la
medición anterior (2026-10-16, tras la parte A) y es `exigeVerLosLotesDeLaLibre` (`lib/recetas/pasos.ts`), que ya existía y ahora se exporta (la primera nota de abajo): «guardia directo». Los archivos y las otras seis filas no se mueven.
**La medición de la parte A** (2026-10-16): **658 operaciones** en **180 archivos**. Eran **cuatro más** que las 654 en 179 de la medición anterior, las cuatro de `lib/recetas/paraLasPantallas.ts` (un archivo nuevo), las cuatro «guardia directo».
**La medición anterior**, también del 2026-10-16: **654 operaciones** en **179 archivos**, al unir `origin/main` (`1efa8d9c`) en la rama de la Parte 2a (PR-B) antes de la tarea 13.
**Contra la rama sola** (`287c1a79`: 653 operaciones en 179 archivos) es **una más**, y es `negativaDelAparato` (`lib/sync/deviceTokens.ts`, la revocación en las escrituras por token, #708), que trajo `main` y es de la clase
«depende del llamador»: el archivo ya lo contaba la rama, así que los archivos no se mueven, esa fila sube de 108 a 109 y las otras seis no se mueven.
**Contra `main` solo** (`1efa8d9c`: 641 operaciones en 173 archivos, que son las 640 en 173 del ancestro común `7c6a2cda` más esa misma `negativaDelAparato`, medida por #708 el 2026-10-13) son **trece más** en **seis archivos más**, y son las de la Parte 2a
que cuentan las notas de abajo: `avanceDelProceso` (`lib/recetas/avance.ts`), `exigePasoCoherente` (`lib/recetas/guardian.ts`), las cuatro de la receta Libre (`lib/recetas/libre.ts` y dos de `lib/recetas/pasos.ts`), las cuatro de las lecturas de cierre
(`lib/recetas/lecturasDeCierre.ts`), las dos de convertir la Libre en receta (`lib/recetas/convertir.ts`) y `avisosDeRecepcion` (`lib/recetas/recepcion.ts`). **El 641 de `main` y el 641 de las notas de abajo no son el mismo número:** el de `main` es el ancestro común
más `negativaDelAparato`; el de las notas es el ancestro común más `avanceDelProceso`, medido antes de que `main` trajera aquélla. La cuenta cuadra por clase: «guardia directo» 402 + 4 = 406, «guardia transitivo» 67 + 1 = 68, «depende del llamador» 102 + 7 = 109,
«recibía principal sin guardia visible» 22 + 1 = 23, y las otras tres no se mueven; 641 + 13 = 654 y 173 + 6 = 179. **Ninguna operación cambia de clase al unir:** medido comparando, fila por fila, el inventario de cada punta —medida cada una con el script, en un worktree aparte,
y no leída de su documento— con el de la unión (654 filas, 0 cambios de clase, y la unión es exactamente la rama más `main`). **La medición anterior**, la de la rama antes de unir, del 2026-10-16 y de la tarea 12 del PR-B: **653 operaciones** en **179 archivos**,
**una más** que las 652 en 178 de la anterior, y era `avisosDeRecepcion` (`lib/recetas/recepcion.ts`, un archivo nuevo, tarea 12 del PR-B: ver la primera nota de abajo), de la clase
«depende del llamador»; las otras seis filas no se movían. **La anterior a ésa**, del 2026-10-14 y de la parte B de la tarea 11 del PR-B: **652 operaciones** en **178 archivos**, **dos más**
que las 650 en 177 de la anterior, y eran las dos de convertir la Libre en receta (`lib/recetas/convertir.ts`, un archivo nuevo: ver la segunda nota de abajo), las dos «guardia directo». **La anterior a ésa**, del mismo día y de la parte A de la tarea 11:
**650 operaciones** en **177 archivos**, **cuatro más** que las 646 en 176 de la anterior, y eran las cuatro de las lecturas de cierre (`lib/recetas/lecturasDeCierre.ts`, un archivo nuevo: ver la
tercera nota de abajo): una «guardia directo», dos «depende del llamador» y una «guardia transitivo». **La anterior a ésa**, del 2026-10-14 y de la tarea 10 del PR-B:
**646 operaciones** en **176 archivos**, **cuatro más** que las 642 en 175 de la anterior, y eran las cuatro de la receta Libre (`lib/recetas/libre.ts`, un archivo nuevo, y dos de `lib/recetas/pasos.ts`: ver la
cuarta nota de abajo): una «guardia directo», dos «depende del llamador» y una «recibe principal». **La anterior a ésa**, del
2026-10-12 y de la tarea 7 del PR-B: **642 operaciones** en **175 archivos**, **una más** que las 641 en 174 de la anterior, y era `exigePasoCoherente`
(`lib/recetas/guardian.ts`: ver la quinta nota de abajo), de la clase «depende del llamador». **La anterior a ésa**, también del 2026-10-12 y de la tarea 6 del PR-B: **641 operaciones**
en **174 archivos**, **una más** que las 640 en 173 de la anterior, y era `avanceDelProceso` (`lib/recetas/avance.ts`: ver la sexta nota de abajo), de la
misma clase. **La anterior a ésa**, del 2026-10-11 con el mismo script, al volver a unir
`origin/main` (`62a206da`) en la rama de la Parte 2a: **640 operaciones** en **173 archivos**, **tres más** que las 637 en 173 de la unión anterior, y las tres vienen de `main`
(`lib/equipos/equipos.ts`, Parte 2c PR 1, #717: ver la séptima nota de abajo), todas **guardia directo**, así que «guardia directo» sube de 399 a 402
y las otras seis filas no se mueven (ninguna operación de la rama cambia de clase). **La unión anterior**, medida el 2026-10-10 al unir `a2f269b5`: **637 operaciones** en **173 archivos**, que eran **tres más** que las 634 en 173 de la rama antes de unir, y las tres
vienen de `main` —`puedeCrearBeneficioEnOrganizacion`, **guardia directo**, y `organizacionesParaBeneficio`,
**guardia transitivo**, las dos de `lib/traceability/beneficios.ts` (ADR-198 PR 2, #687), y
`getReportRoastPreparations`, **guardia directo**, de `lib/traceability/reports.ts` (#679)—, así que
«guardia directo» sube de 397 a 399, «guardia transitivo» de 66 a 67 y las otras cinco filas no se mueven
(ninguna operación de la rama cambia de clase al unir: medido comparando, fila por fila, el inventario de la
rama antes de unir con el de la unión). **La cuenta cuadra con `main` solo:** `a2f269b5` mide 628 operaciones en 170 archivos, y
628 + 11 − 2 = 637 y 170 + 3 = 173 con lo que la Parte 2a añade y retira (abajo). Las **634 en 173** de la rama
eran: las **625 en 170** de la medición del 2026-10-05; sobre ellas, las once operaciones y los tres archivos de más son de la Parte 2a (tarea 3, `lib/recetas/pasos.ts`; tarea 4, `lib/recetas/versiones.ts`; tarea 14, `lib/recetas/catalogosDelEditor.ts` y `crearRecetaEnBorrador`: ver las notas de abajo), y las dos operaciones de menos son las que la Parte E de la tarea 14 retiró (`createRecipeWithVersion` y `createRecipeVersion`: 625 + 11 − 2 = 634; `processTargets.ts` sigue teniendo operaciones, así que el archivo no baja). Y `main` solo, medido el 2026-10-08 con
ADR-198 PR 2 sobre `origin/main` (`1a28e5ae`), daba 628 operaciones en 170 archivos: **dos más** que las 626 del
2026-10-05, las dos de `lib/traceability/beneficios.ts`, así que esas dos filas subían y las otras cinco no se
movían. Antes, medido el 2026-10-05 con
`node scripts/inventario-de-acceso.mjs`, ya **sobre el AST** (`PENDING_IMPLEMENTATIONS/007`), sobre
**el árbol fusionado** con `origin/main` (`a8f50df709`). El 2026-10-04 daban **624 en 170** sobre
`origin/main` (`966ada98d1`): la de más es **`situacionesDeLaFinca`** en
`lib/traceability/situacionesDeCampo.ts`, que trajo `main` y es **guardia directo** — por eso esa
fila sube de 396 a 397 y las otras seis no se mueven. La medición anterior, con el detector de texto, daba **618 en 168**:
las seis que aparecen y las catorce que cambian de clase están explicadas en la nota de abajo, y
**no hay ninguna baja** (el árbol fusionado del 2026-10-03 daba 618; el del 2026-09-26, sobre
`origin/main` `326bd584`, otra cifra):

<!-- Estas cifras las comprueba tests/arquitectura/cifras-del-inventario.test.ts
     contra la salida del script. Si cambian aquí sin cambiar allí —o al revés—
     la compuerta falla y dice cuál. Todo el trabajo del 2026-08-31 empezó por
     una discrepancia de uno entre este documento y la medición. -->

| Operaciones | Patrón | Qué significa |
|---:|---|---|
| **416** | guardia directo | Llama al servicio de autorización, directamente o por un guardia local del archivo |
| **69** | guardia transitivo | **No** llama al servicio de autorización: llama a otra función —de su archivo o importada— que sí guarda. Hasta el 2026-10-04 esta fila **no existía**, y no porque no hubiera operaciones así: la clase era **inalcanzable por construcción** (`locales` y `transitivo` eran la misma expresión y `guardias` su unión), así que estas 59 se contaban en «guardia directo» |
| **30** | acotado por construcción | La consulta filtra por el propio principal **dentro de un `where`** —o por un `resolve*Visibility` que sale de sus asignaciones—: **no puede** devolver lo ajeno. Firmar con él (`createdBy`, `actorUserAccountId`) no cuenta |
| **113** | depende del llamador | No recibe principal. La autorización, si existe, está en quien la llama |
| **10** | público por diseño | `lib/discover/service.ts` y su `PUBLIC_WHERE` (ADR-024 §3) |
| **4** | previo a la sesión | El flujo de autenticación, incluido `lib/auth/config.ts` |
| **26** | recibía principal sin guardia visible | Desde el 2026-10-14, también `can` y `resolveLotVisibility`: leen las asignaciones por `getResolvedAssignments`, que es acotada y ya no la absorben (arriba). Las otras 24: las dieciocho que ya estaban explicadas en el allowlist, más seis que entraron después, menos `listScopeChoices`, que el AST movió a «depende del llamador» —su cuerpo no menciona `userAccountId`: el troceo por texto lo leía de la función de al lado—, 24 en total (la penúltima, de la tarea 10 de la Parte 2a; la última, `escribeRecetasEnAlguna`, la del menú, del 2026-12-10, que sólo devuelve el booleano que decide `puedeAutoriaDeReceta`): `cerrarCorridaEnTransaccion` y `crearInspeccionEnTransaccion`, ayudantes transaccionales cuyo llamador autoriza antes de abrir la transacción; `fichaDeUnidad`, que autoriza por dentro con `colaDeSecado`; y `abrirProcesoEnTx`, `dividirProcesoEnTx` y `crearRecetaLibreEnTx` (que firma la receta Libre y su evento), que reciben el principal sólo para firmar |

> **Las muestras pendientes de cata exigen el permiso de muestras (ficha 005, PR #735, 2026-12-15): 663→663 y 180 archivos, sin cambio; «acotado por construcción» 31→30 y «guardia transitivo» 68→69.**
> Medido con `node scripts/inventario-de-acceso.mjs --json` sobre la rama juntada con `origin/main` (`7e36f03a`), antes y después del cambio, comparando fila por fila (archivo y nombre): 663 filas las dos
> veces y **una sola cambia de clase**, `getActiveOperations` (`lib/traceability/lots.ts`), de «acotado por construcción» a «guardia transitivo». Antes sólo leía las muestras por la visibilidad del lote; ahora
> pregunta por `dondeVeLasMuestras`, que llama a `puedeVerMuestra` y éste a `can()` con `sample:view` o `sample:manage`. `dondeVeLasMuestras` es privada: el script la absorbe en su llamador y no la cuenta como operación
> propia, y lo que `--json` anota en `getActiveOperations` es `guardias: ["puedeVerMuestra"]` (y sigue `acotado: true`, pero el guardia gana). La etiqueta no es la protección, lo es la prueba: `tests/traceability/permisoDeMuestras.test.ts` («las muestras pendientes de cata exigen sample:view o sample:manage»), con su control —el gestor
> las ve— y su flip.

> **Convertir una Libre pide leerla (Parte 2a, tarea 13 del PR-B, ronda AUD-1, hallazgo 1, 2026-11-12): 658→659 y «guardia directo» 410→411; los 180 archivos no se mueven.**
> `exigeVerLosLotesDeLaLibre` (`lib/recetas/pasos.ts`) ya existía —es la regla con la que `pasosDeLaVersion` abre una Libre: `view` sobre el lote de CADA proceso que usa su
> versión— y se exporta para que `convertirLibre` y `puedeConvertirLibre` (`lib/recetas/convertir.ts`) la pidan antes de copiar los pasos y las intenciones de la Libre. Sin ella,
> quien ve el lote de su proceso y no el de otro que usa la misma versión (una división) se llevaba una copia legible de lo que la Libre original no le deja leer. Es
> «guardia directo» porque llama a `requireLotAccess`; la etiqueta no es la protección, lo es la prueba (Ruling INV): `tests/recetas/convertir.test.ts` (R3E y «la oferta de convertir
> dice lo mismo que la lectura de la Libre»), con su control —quien ve todos los lotes de la Libre convierte— y su flip.

> **Lo que las pantallas operativas leen de la receta con pasos (Parte 2a, tarea 13 del PR-B, parte A, 2026-10-16): 654→658,
> 179→180 archivos y «guardia directo» 406→410.** `pasosParaElegir`, `opcionesParaPlanear`, `lecturasParaMarcar` y
> `avisosParaLaPagina` (`lib/recetas/paraLasPantallas.ts`) son nuevas y piden `view` sobre el lote antes de leer. Son la **puerta** de tres lecturas que
> **no** autorizan y que este inventario clasifica «depende del llamador» (Ruling INV: la etiqueta no es una protección, lo es una prueba): `avanceDelProceso`
> (tarea 6), `lecturasCandidatasDeCierre` (tarea 11) y `avisosDeRecepcion` (tarea 12). Lo que cada una hace para que esas tres sigan sin filtrar nada ajeno:
> `pasosParaElegir` no llama al avance si el proceso vive en un lote que quien mira no ve, y del avance deja pasar un recuento por paso y ni un id ni una fecha
> de los registros del hilo; `lecturasParaMarcar` toma de la corrida el lote que entró en ella y descarta las lecturas de los lotes que quien mira no ve;
> `avisosParaLaPagina` nombra una recepción —y deja salir su id, su fecha y su Brix— sólo a quien ve algún lote que ella armó, y a quien no, le da el aviso
> reducido a su tipo y su banda, sin repetir. Cada una lo prueba con la cuenta que no debe (`tests/recetas/paraLasPantallas.test.ts` y
> `tests/recetas/avisosParaLaPagina.test.ts`); quién importa `lecturasCandidatasDeCierre`, `vigenteDe` y `avisosDeRecepcion` lo fijan dos guardias de arquitectura,
> y `ritmo-con-quien-lo-lea` exige que `avisosDeRecepcion` tenga quien la use. Esto cierra la promesa de la nota de la tarea 12 (la puerta que «no existe todavía»).
> El archivo importa el cliente total y por eso tiene su entrada en `importan_cliente_total`. Los módulos puros `pasosDelFormulario` y `errorParaLaFicha` no tocan
> la base y no cambian ninguna cifra.

> **Los avisos de recepción de la receta (Parte 2a, tarea 12 del PR-B, 2026-10-16): 652→653,
> 178→179 archivos y «depende del llamador» 107→108.** `avisosDeRecepcion`
> (`lib/recetas/recepcion.ts`) es nueva y no recibe principal: para el lote que recibe, lee por el resolvedor el proceso que lo
> cubre y, si su receta declara un paso `reception`, las recepciones de cereza de la ascendencia del lote contra la banda de Brix
> del paso; y si la receta no declara el paso o el paso no trae banda, lo dice con un aviso propio (PE-77/78) en vez de callar o prestarle
> una banda. Devuelve ids, fechas, Brix y avisos de las recepciones de TODA la ascendencia —incluidas las de lotes que quien mira quizá no ve—, no filas de
> recepción, y por no recibir principal **depende del llamador** (Ruling INV): esa etiqueta no es una protección. Lo que acota quién la llama es una
> prueba: `tests/arquitectura/avisos-de-recepcion-por-una-puerta.test.ts` fija que sólo `lib/recetas/paraLasPantallas.ts` (la puerta de la
> tarea 13, que no existe todavía) pueda importarla. Que esa puerta pida `view` sobre el lote antes de llamarla y filtre lo que enseña de las recepciones de
> lotes que quien mira no ve, con su prueba del lote oculto, es de la tarea 13. Hasta entonces sólo la llaman sus pruebas. No escribe nada: el aviso se calcula al leer, y la receta y la recepción, que sí están guardadas, bastan para reproducirlo (su
> prueba corre dentro de una transacción de sólo lectura). No cambia ninguna otra cifra.

> **Convertir la Libre en receta (Parte 2a, tarea 11 del PR-B, parte B, 2026-10-14): 650→652, 177→178 archivos y «guardia directo» 404→406.**
> `lib/recetas/convertir.ts` es nuevo. `convertirLibre` y `puedeConvertirLibre` tienen guardia directo: `requireLotAccess(view)`
> sobre el lote del proceso —`view` y no `manage`: convertir es un acto de autoría que lee el proceso, no trabajo de campo (C8)—, la
> autoría de recetas de su organización (`exigeAutoriaDeReceta` / `puedeAutoriaDeReceta`, el permiso del Coffee Process Manager; ya no
> `edit_beneficio`) y, por cada lote de cada registro del hilo del proceso que aporta una lectura (R3), `exigeVerLosLotes`. Los
> ayudantes privados que leen el hilo y proponen (`leerProceso`, `hiloDelProceso`, `aporteDelHilo`, `proponerFines`) los absorbe
> `convertirLibre`: reciben el cliente de su transacción, ya autorizada y con el linaje bloqueado, y el archivo está en el allowlist por
> eso y por importar el cliente. El nivel no cambia la clase: el inventario sólo ve la llamada al guardia, así que «guardia directo»
> sale igual con `view` que con `manage`; **lo que fija el nivel es una prueba** (`tests/recetas/convertir.test.ts`, con el lector que ve
> el lote y no lo gestiona, y las filas de flip 26 y 27 que cambian `view` por `manage`). Coincide con el plan de la tarea
> (+2 operaciones, +1 archivo, «guardia directo» +2, ninguna otra clase cambia). Las dos llevan su prueba de rechazo de quien no debe, con
> el orden de las comprobaciones (ver el lote antes que la autoría): el operario y el Farm Manager, que ven el lote y no tienen la autoría;
> quien tiene la autoría y no ve el lote; quien ve el lote y escribe recetas sólo en OTRA organización (R16); y quien no alcanza un lote
> confidencial (R24). `vigenteDe` y `lecturasCandidatasDeCierre`, que no autorizan, las llama `convertirLibre` DESPUÉS de esas
> comprobaciones y antes de escribir nada.

> **Las lecturas de cierre (Parte 2a, tarea 11 del PR-B, 2026-10-14): 646→650, 176→177 archivos, «guardia directo» 403→404,
> «guardia transitivo» 67→68 y «depende del llamador» 105→107.** `lib/recetas/lecturasDeCierre.ts` es nuevo y trae cuatro operaciones.
> `lecturasCandidatasDeCierre` (la definición única de qué lectura se puede marcar: la vigente de cada cadena de correcciones, del lote de
> la corrida o del proceso) y `vigenteDe` (lleva una lectura a su vigente) sólo leen: no reciben principal ni autorizan, dependen del
> llamador y están en el allowlist. `exigeVerLosLotes` pide `view` sobre cada lote con `requireLotAccess` (guardia directo), y
> `marcarLecturasDeCierre` —que escribe, dentro de la transacción de quien cierra, las marcas de las lecturas que motivaron el cierre
> de una corrida o de un manejo del proceso (diseño §5.3)— llama a `exigeVerLosLotes` por el lote de cada lectura que no es el que su puerta
> ya autorizó (R5) y por eso es **guardia transitivo**, no directo: **el plan de la tarea la daba por «guardia directo»**, y el guion mide
> lo que el AST ve, que es una delegación (+1 directo y +1 transitivo, no +2 directo). La llaman `endFermentationRun`,
> `cerrarCorridaEnTransaccion` —que comparten `endDryingRun` y bajar la última bandeja— y `registrarIntervencion`, que siguen en su clase
> de antes: cambian su cuerpo, no su fila. `marcarLecturasDeCierre` **no** es un guardia para ellos: `cerrarCorridaEnTransaccion` sigue en
> «recibe principal, sin guardia visible», explicada en el allowlist, porque lo que la protege es que su llamador autoriza antes de abrir
> la transacción. Eso sí: `tests/arquitectura/el-guardia-es-un-simbolo.test.ts` resuelve las llamadas hasta su símbolo y ve que
> `cerrarCorridaEnTransaccion` ahora ALCANZA el servicio de autorización (por `marcarLecturasDeCierre` y `exigeVerLosLotes`), así que
> las operaciones «que autorizan sin que el nombre lo vea» pasan de dos a tres; la clase no cambia y la prueba lo registra como hecho.
> **Lo que dicen sus razones lo sostiene una prueba, no el comentario** (Ruling INV): el rechazo de quien no ve el lote
> de una lectura (`exigeVerLosLotes`, `view` y no `manage`) y el de una cuenta que sólo gestiona la parcela hermana, por las cuatro puertas,
> están en `tests/recetas/lecturasDeCierre.test.ts`, cada uno con su control y su flip; las dos lecturas sin principal las autoriza quien
> las llama, y esa obligación pasa a la tarea 13 (`lecturasParaMarcar`, con su prueba de rechazo del lote oculto).

> **La receta Libre dentro de la apertura (Parte 2a, tarea 10 del PR-B, 2026-10-14): 642→646, 175→176 archivos,
> «guardia directo» 402→403, «depende del llamador» 103→105 y «recibía principal sin guardia visible»
> 22→23.** `lib/recetas/libre.ts` es el archivo nuevo: `parecidoDeLaLibre` pregunta si los pasos de una Libre ya son una
> receta publicada y pide `lot:manage` sobre el lote ANTES de leer nada (guardia directo); `crearRecetaLibreEnTx` es el núcleo con `tx` que crea la
> receta Libre dentro de la transacción de `abrirProceso` y recibe el principal sólo para firmar (la clase «recibe principal»,
> como `abrirProcesoEnTx`). En `lib/recetas/pasos.ts`, `validarPasosPlaneados` y `escribirPasosPlaneados` no reciben principal; la
> primera la llama `abrirProceso` y la segunda `crearRecetaLibreEnTx`, las dos después de gestionar el lote: dependen del llamador.
> **Lo que dicen sus razones lo sostiene una prueba, no el comentario** (Ruling INV):
> `tests/arquitectura/pasos-planeados-un-solo-camino.test.ts` falla si otro archivo nombra `escribirPasosPlaneados` (sólo `libre.ts`) o
> `crearRecetaLibreEnTx` (sólo `lotProcess.ts`). El plan de la tarea fijaba sólo la primera; la segunda —que crea una receta publicada en la
> organización que se le pase, sin pedir la autoría— se fijó también, porque su razón decía «su único llamador es `abrirProceso`» y nada lo
> comprobaba. Ninguna de las cuatro pide la autoría de recetas, a propósito: una Libre no la exige (V13: abrir un proceso es `lot:manage`;
> diseño §5.2). `abrirProceso` y `parecido.ts` (puro, sin base) no cambian ninguna fila.

> **El guardián de pasos (Parte 2a, tarea 7 del PR-B, 2026-10-12): 641→642, 174→175 archivos y «depende del llamador» 102→103.**
> `exigePasoCoherente` (`lib/recetas/guardian.ts`) es nueva y recibe sólo la transacción de quien la llama, como el resto de la familia «reciben
> transacción» del allowlist: decide si una corrida o un manejo de fermentación cumple un paso de la receta de su proceso o es una desviación (diseño
> §4.2 y §4.4), lee el paso y los valores de `tipo_paso`, y no escribe, no bloquea ni autoriza. **Es «depende del llamador» y no «guardia transitivo»**:
> esa clase es la de las funciones que llaman a otra que guarda, y ésta no llama a ninguna. El plan de la tarea también la daba por «depende del
> llamador» (+1 operación, +1 archivo, +1 en esa fila): lo medido coincide en la clase y en el +1 de cada cifra, y sólo difieren las cifras de partida (el
> plan se redactó con 618, 168 y 94; hoy son 641, 174 y 102). `startFermentationRun`, `startDryingRun` y `recordFermentationIntervention` la llaman y
> siguen en «guardia directo»: las tres piden gestionar el lote ANTES de abrir la transacción. **La clase no es la prueba de esto** (Ruling INV): lo que
> demuestra que el acceso llega antes que el guardián son las tres pruebas de «el acceso al lote se pide ANTES que el guardián» de
> `tests/recetas/guardian.test.ts` —una por puerta, cada una con su control (quien sí gestiona el lote, con lo mismo, llega al guardián) y su mutación
> (quitar el acceso de la puerta)—. La tercera puerta, además, pasa a escribir dentro de una transacción con el linaje bloqueado y deja su evento
> (`fermentation_intervention.record`): cambia su cuerpo, no su fila.

> **El avance de la receta sobre el hilo del proceso (Parte 2a, tarea 6 del PR-B, 2026-10-12): 640→641,
> 173→174 archivos y «depende del llamador» 101→102.** `avanceDelProceso`
> (`lib/recetas/avance.ts`) es nueva y no recibe principal: para el lote que recibe, lee por el resolvedor el proceso que lo
> cubre y, sobre su hilo —él y los procesos de los que deriva por división o devolución, con su misma versión—, los pasos de la
> receta y los registros de las cuatro tablas que los cumplen. Devuelve ids, fechas de inicio y el siguiente paso, no filas. La
> llamarán las pantallas de empezar corridas y registrar manejos (tarea 13), después de autorizar ese lote; hasta entonces sólo
> la llaman sus pruebas. Que `ProcesoEnCadena` lleve la versión de receta (`procesoDelLinaje.ts`) no cambia ninguna cifra.

> **Arreglos previos de la Parte 2c, PR 1 (2026-10-11): 628→631 operaciones, 170→170 archivos; «guardia directo» 399→402.**
> Medido con `--json` sobre los dos árboles (`origin/main` `637cabce` y la rama), no sumado a mano. Las 3 nuevas son de `lib/equipos/equipos.ts`: `retirarEquipo` en «guardia directo» (guardias: `can`, `puedeConfigurar`, `exigePermiso`; toca `equipment`, `fermentationRun`, `dryingRunTray`, `roastSession`, `equipmentTransfer`, `SQL-crudo`); `reactivarEquipo` en «guardia directo» (guardias: `can`, `puedeConfigurar`, `exigePermiso`; toca `equipment`, `equipmentTransfer`, `SQL-crudo`); `recipientesParaFermentar` en «guardia directo» (guardias: `requireLotAccess`, `puedeVerEquipo`; toca `lot`, `equipment`).
> Ninguna sale ni cambia de clase. El allowlist no cambia. docs/arquitectura/permiso-por-dominio.json gana `lib/equipos/equipos.ts:retirarEquipo`: confirmada por Daniel (1 de 1 con `confirmado_por_daniel: true`).

> **Se retiran `createRecipeWithVersion` y `createRecipeVersion` (Parte 2a, tarea 14, Parte E): 636→634 operaciones, «guardia transitivo» 68→66; los 173 archivos y «guardia directo» (397) no se mueven.**
> Eran las dos puertas viejas de las metas de versión; desde que el editor las sustituyó sólo las llamaban pruebas (medido: ningún archivo de `app/`,
> `lib/`, `prisma/` ni `scripts/`), y una receta que escribían no se podía publicar (`version_sin_pasos`). **Eran «guardia transitivo» desde la tarea 3**
> —delegaban en `exigeAutoriaDeReceta`, que guarda en su archivo y se importa—, no «guardia directo»: **el plan de esta Parte E las daba por «guardia
> directo»** (−2 en esa fila y «transitivo» sin moverse) **y es la misma lectura que ya midieron falsa las tareas 3, 4 y 14**; lo midió el script
> (`node scripts/inventario-de-acceso.mjs --json`: cero filas para cada una, y `updateRecipeMetadata`, que se queda, sigue en «guardia transitivo») y
> lo comprueba `cifras-del-inventario`. `processTargets.ts` sigue teniendo operaciones, así que los archivos no bajan. Las notas de las tareas 3 y 4
> que las nombran se refieren a ellas tal como fueron. `crearRecetaEnBorrador` y `nuevaVersionBorrador` ocupan su lugar con la misma guardia,
> `exigeAutoriaDeReceta`.

> **El editor de recetas por pasos (Parte 2a, tarea 14): 634→636, 172→173 archivos, «guardia transitivo» 67→68 y «depende del llamador» 100→101; «guardia directo» no se mueve (397).**
> `crearRecetaEnBorrador` (en `lib/recetas/versiones.ts`) pide sólo `exigeAutoriaDeReceta` (`lib/recetas/autoria.ts`: el permiso del Coffee Process
> Manager en alguna ubicación de la organización de la receta —una plantilla, sólo con alcance de plataforma—), que guarda en su archivo y **se
> importa**: por eso sale **«guardia transitivo»**, como `nuevaVersionBorrador` y `derivarReceta` en la tarea anterior. **El plan de la tarea 14 la daba
> por «guardia directo»** (+1 en esa fila y «transitivo» sin moverse) **y es la misma lectura que ya midieron falsa las tareas 3 y 4**; lo midió el
> script (`node scripts/inventario-de-acceso.mjs --json`, con `derivarReceta` como control, también «guardia transitivo») y lo comprueba
> `cifras-del-inventario`: la autorización es la misma, y la clase sólo dice si el guardia vive en el archivo o se importa.
> `lib/recetas/catalogosDelEditor.ts` es nuevo y `catalogosDelEditor` **depende del llamador** y está en el allowlist: lee el vocabulario de los
> desplegables del editor (valores canónicos de catálogo, no dato de nadie) y las pantallas que la llaman ya pasaron por `getRecipeForEditor` y
> `puedeAutoriaDeReceta`.

> **`abrirProceso` valida la versión que se le pasa (Parte 2a, tarea 5a): ninguna cifra cambia.** Sigue en «guardia directo»
> (`loteGestionable`). Lo nuevo —que la versión, si se pasa, exista y esté publicada, su receta viva y sea de la organización del lote o
> compartida, con la fila de la versión y la de su receta bloqueadas (`FOR SHARE`) después del linaje— vive en
> `exigeRecetaParaAbrir`, privada del mismo archivo, que el script absorbe en `abrirProceso`: gana el modelo `SQL-crudo` por su
> `SELECT … FOR SHARE`. `listRecipeVersionsForLot` sigue en su fila: sólo filtra más (ni recetas archivadas ni Libres) y trae
> cuántos pasos tiene cada versión. `recordRoastSession` y `elegirPerfilDeTueste` rechazan una versión no publicada o Libre con
> un ayudante privado sin acceso a la base (`exigeVersionPublicada`): tampoco cambian de fila.

> **Versiones y plantillas de la receta con pasos (2026-10-06): 631→634, 171→172 archivos; «guardia transitivo» 65→67 y «depende del llamador» 99→100; «guardia directo» no se mueve (397).**
> Parte 2a, tarea 4. `lib/recetas/versiones.ts` es el archivo nuevo, con tres operaciones. `nuevaVersionBorrador` y `derivarReceta` piden sólo
> `exigeAutoriaDeReceta` —el permiso del Coffee Process Manager en alguna ubicación de la organización de la receta; una plantilla, sólo con
> alcance de plataforma—, que guarda en `lib/recetas/autoria.ts` y **se importa**: por eso salen **«guardia transitivo»**, el mismo mecanismo
> de `quitarPaso`, `moverPaso` y `publicarVersion` en la tarea anterior. **El plan de la tarea 4 las daba por «guardia directo»** (+2 y
> «transitivo» sin moverse) **y es la misma lectura que ya midió falsa la tarea 3**; lo midió el script (`node scripts/inventario-de-acceso.mjs
> --json`) y lo comprueba `cifras-del-inventario`: la autorización es la misma, y la clase sólo dice si el guardia vive en el archivo o se importa.
> `copiarContenidoDeVersion` **depende del llamador** y está en el allowlist: copia lo que cuelga de una versión a otra dentro de la transacción de
> quien la llama, que ya autorizó (las dos de arriba y `createRecipeVersion`). `createRecipeVersion` cambia su cuerpo —deja de copiar sólo las fases
> y pasa por esa copia—, no su fila.

> **La autoría de recetas pasa por `exigeAutoriaDeReceta` (2026-10-06): 397→394 «guardia directo», 59→62 «guardia transitivo», ninguna operación más.**
> Parte 2a, tarea 3. Las tres puertas de `lib/traceability/processTargets.ts` que escriben recetas
> (`createRecipeWithVersion`, `updateRecipeMetadata` y `createRecipeVersion`) dejaron de llamar ellas mismas a
> `requireLotAccess` y a `exigeEditarBeneficioEnOrganizacion` y llaman a `exigeAutoriaDeReceta`
> (`lib/recetas/autoria.ts`, la regla única de V16: el permiso del Coffee Process Manager). Esa función guarda en su archivo y
> **se importa**, así que el inventario las ve como «guardia transitivo» —delegan en otra función que guarda— y no como
> «guardia directo»: la autorización es la misma, y es más fuerte que antes (`edit_beneficio` ya no basta). Medido con
> `node scripts/inventario-de-acceso.mjs --json`: las tres salen con `exigeAutoriaDeReceta` como guardia y clase «guardia
> transitivo», y ninguna otra operación cambia de clase. **El plan de la tarea 3 daba por hecho que seguirían en «guardia
> directo»** (`.superpowers/plan-2a/tareas/T03.md`, paso 9h); lo midió la compuerta (`cifras-del-inventario`), no la lectura.
> `lib/recetas/autoria.ts` no toca la base y no aparece en el inventario.

> **La receta con pasos: borrador, pasos y publicar (2026-10-06): 625→631, 170→171 archivos; «guardia directo» 394→397 y «guardia transitivo» 62→65.**
> Parte 2a, tarea 3. `lib/recetas/pasos.ts` es el archivo nuevo, con seis operaciones. **Tres son «guardia directo»**: `agregarPaso` y
> `actualizarPaso` piden `requireLotAccess(view)` —por el lote de cada lectura de cierre que un fin cita (R6)— además de `exigeAutoriaDeReceta`, y
> `pasosDeLaVersion`, que sólo lee, pide `requireLotAccess` por `exigeLecturaDeLosPasos` (la autoría, o `manage` sobre un lote de la organización,
> como `getRecipeForEditor`) o, si la receta es Libre, `requireLotAccess(view)` sobre el lote de cada proceso que la usa
> (`exigeVerLosLotesDeLaLibre`, R24). **Las otras tres son «guardia transitivo»**: `quitarPaso`, `moverPaso` y `publicarVersion` sólo piden
> `exigeAutoriaDeReceta` —el permiso del Coffee Process Manager en alguna ubicación de la organización de la receta o con alcance de
> plataforma; una plantilla, sólo plataforma—, que guarda en `lib/recetas/autoria.ts` y **se importa**: el mismo mecanismo por el que las tres
> puertas de `processTargets.ts` pasaron a «transitivo» en el commit anterior de la tarea. **El plan de la tarea 3 daba las seis por «guardia
> directo»** (+6) **sin haber contado ese mecanismo**; lo midió el script (`node scripts/inventario-de-acceso.mjs --json`) y lo comprueba
> `cifras-del-inventario`: la autorización es la misma, y la clase sólo dice si el guardia vive en el archivo o se importa. Y
> `createRecipeVersion` calcula ahora el número de versión dentro de su transacción, con la receta en `FOR UPDATE`: cambia su cuerpo, no su fila.

> **DOS MECANISMOS DE AUTORIZACIÓN QUE ESTE INVENTARIO NO VE (2026-10-04).** Los destapó la revisión
> independiente al mirar las razones nuevas del allowlist, y conviene leerlos antes de apoyarse en una cifra:
>
> 1. **Una página que autoriza atrapando un error.** Llama a un servicio que **lanza** (`LocationAccessError`,
>    `TraceabilityAccessError`) y lo convierte en `notFound()`. No hay ninguna llamada a un guardia en la
>    página, así que sale «no autoriza». Pasa en `app/plots/[id]/page.tsx`,
>    `app/field-sessions/[id]/page.tsx` y las dos de `app/plots/[id]/manejo/`.
> 2. ~~**Un guardia en español.**~~ **RESUELTO el 2026-10-04 por el escalón 2.** La convención es
>    `require\w*(Access|Admin|Override)|can|…` y la casa usa además `exigePoderAnotar`,
>    `exigeReportarEnJornada`, `exigePermiso`… Hay **50** funciones `exige*` contra **18**
>    `require*(Access|Admin|Override)`, y ampliar la convención habría sido **peor**: la mayoría de las 50
>    son **validadores** (`exigeFecha`, `exigeNombre`, `exigePct`), así que meterlas marcaba «guardia
>    directo» de **396 a 432** por la fuerza de un validador de fechas. Con **símbolos no hay nada que
>    enumerar**: `node scripts/inventario-de-acceso.mjs --simbolos` resuelve cada llamada hasta su
>    declaración real y los tres que autorizan **alcanzan** el servicio mientras los cuatro validadores
>    **no**. Lo vigila `tests/arquitectura/el-guardia-es-un-simbolo.test.ts`.
>
> Y una corrección de método que costó tres razones mal escritas el mismo día: **que un archivo tenga un
> guardia no significa que lo tenga el camino.** `lib/traceability/floracion.ts` llama a
> `ubicacionesEmparentadas` desde `floracionesDeLaParcela`, que no autoriza; su `requireLotAccess` vive en
> `registrarFloracion`. Por eso `--llamadores` pasó a responder **por unidad** y no por archivo: `OK` 48 → 32
> y `MIRAR` 51 → 67. El modo se volvió más estricto, que es la dirección correcta.

> **El detector pasó a leer el AST (2026-10-04, `PENDING_IMPLEMENTATIONS/007`): 618→624, 168→170 archivos, cero bajas.**
> Un acceso ya no es `prisma|aiPrisma|tx|client` seguido de un modelo: es **cualquier receptor** seguido de un modelo que
> declare `prisma/schema.prisma`. Eso destapó **seis operaciones que no existían en el inventario** —no «sin clasificar»:
> con cero modelos la fila se descartaba entera— sólo porque su cliente se llama `db`: `personasPermitidas`
> (`quienLoHizo.ts`), `getGate0Status` (`amendments.ts`), `parcelaDeOrigen` (`entregasDeCosecha.ts`),
> `intervencionesVigentes` (`intervenciones.ts`), `nombreLibreBajo` (`locations.ts`) y `ubicacionesEmparentadas`.
> Cuatro de las seis caen en «depende del llamador» y tienen su entrada en el allowlist desde hoy.
>
> **Y las catorce que cambian de clase son correcciones, no movimientos.** Doce venían de **un comentario**:
> `lib/traceability/lots.ts` línea 683 dice ``// … `can()` sube por los ancestros del recurso …``, y el detector de texto
> contaba ese `can(` como una llamada. Con eso `resolveLotVisibility` pasaba por «guardia directo» y, al quedar
> registrado como guardia visible de su archivo, **arrastraba a las once operaciones que lo llaman**. Ninguna de las doce
> llama a ningún guardia: todas filtran por un `resolve*Visibility`, que es la fila «acotado por construcción» —la que
> existe precisamente para ellas, y que el falso positivo tapaba—. La catorceava es `listScopeChoices`. **Un comentario
> no es un nodo**, así que ninguna de las dos formas puede repetirse.
>
> Lo que **no** cambia: `require\w*(Access|Admin|Override)` sigue siendo una convención de **nombres** —una función que
> no haga nada con ese nombre sigue contando como guardia—, y sigue sin decir si el guardia es el **debido**
> (`PENDING_IMPLEMENTATIONS/005`). Lo primero sólo lo cierra el escalón 2 de la ficha 007, que es una decisión del dueño
> por su coste en CI.

> **`coberturaDelLote` autoriza cada lote dueño de un proceso (2026-10-03): ninguna cifra cambia.** Revisión final de la Parte 1,
> ronda de arreglo 1 (Codex; registro, línea 205). Sigue en «guardia directo», en su fila: además de `requireLotAccess(view)`
> sobre el lote mirado, llama a `requireLotAccess(view)` una vez por cada lote DONDE VIVE un proceso que devuelve —una por lote,
> porque con varios candidatos autoriza si pasa cualquiera—, y un proceso cuyo lote no se ve sale `oculto`, sin sus datos. Es
> el único lector de la Parte 1 que enseña procesos de otros lotes con su detalle; las compuertas y el grado de la lista de
> catas y del tablero no cambian (pregunta abierta a Daniel).

> **La garantía de R7, «una sola línea viva bajo un proceso» (2026-10-03): 614→615, 167 archivos y «guardia directo»
> 464→465; «depende del llamador» sigue en 93, con una fila que cambia de nombre.** Revisión final de la Parte 1, ronda
> de arreglo 1. `puedeEmpezarCorrida` (`lib/traceability/lotProcess.ts`) es nueva, con guardia directo
> (`requireLotAccess(view)` sobre el lote): decide si la ficha y las dos páginas `/new` ofrecen empezar una corrida. Lo que
> decide sale de `procesoAbiertoParaCorrida` a una función nueva sin bloqueo, `procesoParaUnaCorrida`, para que pantalla y
> servicio pregunten lo mismo: `procesoAbiertoParaCorrida` ya no toca la base por sí misma (bloquea y delega) y sale del
> inventario, y `procesoParaUnaCorrida` entra en «depende del llamador» con su fila en el allowlist. Los cambios de las
> decisiones de Daniel del 2026-10-02 —`exigeSinOtroProcesoAbierto` mira la bodega de la descendencia; `loteDividido` recibe
> la fecha del registro— cambian el cuerpo de operaciones que ya estaban, no su fila.

> **Tercera unión con `origin/main` (2026-10-03, `193772c9`): 616→618, 167→168 archivos y «guardia directo»
> 465→467.** Medido con `--json` sobre los dos árboles: las dos nuevas son de `main`, `declararTrozoDeForma` y
> `quitarTrozoDeForma` de `lib/traceability/formaDeLaParcela.ts`, archivo nuevo, las dos con guardia directo.

> **Segunda unión con `origin/main` (2026-10-03, `1d24c431`): 615→616 y «depende del llamador» 93→94.** Medido con
> `--json` sobre los dos árboles: la única operación nueva es de `main`, `rejillaDelBloque` de
> `lib/traceability/plotBlocks.ts`, que no recibe principal y está en el allowlist.

> **Al juntar `origin/main` en la rama de la Parte 1 (2026-10-03): 609→614, 166→167 archivos, «guardia directo»
> 461→464 y «depende del llamador» 91→93.** Medido con `--json` sobre los dos árboles, no sumado a mano: las cinco son de
> `main`. `lib/traceability/floracion.ts` es el archivo nuevo —`registrarFloracion` con guardia directo; `enFloracion` y
> `floracionesDeLaParcela` dependen del llamador y están en el allowlist—, y `anadirRangoAlBloque` y
> `quitarRangoDelBloque` de `lib/traceability/plotBlocks.ts`, con guardia directo.

> **Los formularios del proceso, según el lote donde vive (2026-10-02): 608→609, 166 archivos y «guardia directo»
> 460→461.** Parte 1, tarea 9, ronda de arreglo 1. Una operación nueva en `lib/traceability/lotProcess.ts`,
> `puedeGestionarProceso`, con guardia directo: pide `manage` sobre el lote DONDE VIVE el proceso por el mismo
> `loteGestionable` que usan sus servicios (manejo, cierre, intención, objetivo), para que la página del proceso no
> ofrezca esos formularios a quien sólo gestiona un hijo. `fraseDeNoAbrir` no toca la base y no es operación;
> `procesosParaEntrada` gana un parámetro opcional (la cobertura ya resuelta) y sigue en su fila. Los tres lectores de
> lista que atrapan `lineage_too_deep` fila a fila —`colaDeSecado`, `datosDelTablero` y la lista de catas— cambian su
> cuerpo, no su fila.

> **Los lectores leen el proceso que cubre al lote (2026-10-02): 605→608, 166 archivos y «guardia directo»
> 457→460.** Parte 1, R7 (tarea 9). Tres operaciones nuevas en `lib/traceability/lotProcess.ts`, las tres con
> guardia directo (`requireLotAccess(view)` sobre el lote, antes de leer ningún proceso): `coberturaDelLote`, lo que la ficha y
> la página del proceso enseñan; `puedeAbrirProceso` y `puedeDevolverASecado`, que deciden si la pantalla OFRECE
> abrir un proceso o devolver a secado preguntando lo mismo que el servicio. Los lectores que pasan a buscar el
> proceso hacia arriba —`datosDelTablero`, `colaDeSecado`, la lista de catas, la ocupación de tanques, el reporte y la
> muestra verde— cambian su consulta, no su fila: siguen siendo las mismas operaciones con su mismo guardia.

> **La bodega mira el proceso que cubre al lote (2026-10-01): 605→605, 166 archivos y ninguna cifra de la tabla
> cambia.** Parte 1, R7. `exigeSecadoTerminado` deja de leer con el cliente global y fuera de la transacción de
> `moveLotToStorage`: recibe el `tx` y corre dentro de ella, con el linaje bloqueado. Sigue siendo **«depende del
> llamador»** —no recibe principal, y su único llamador ya pidió `manage` sobre ese lote—, así que cambia su razón y
> su fecha, no su fila. Lo que sí cambia es que `lib/traceability/lotProcess.ts` entra en `reciben_transaccion`:
> recibe el cliente del llamador en esa operación, aunque el archivo siga importando el cliente global para el resto.

> **Dividir bajo un proceso abierto (2026-10-01): 604→605, 166 archivos y «recibía principal sin guardia
> visible» 22→23.** Parte 1, R6. Una operación nueva en `lib/traceability/procesoDelLinaje.ts`:
> `dividirProcesoEnTx`, que **sí recibe el principal, pero sólo para firmar** el cierre `divided` y la
> apertura de cada parte; entra en `operaciones_sin_patron`, porque su único llamador,
> `recordTransformation`, pide `manage` sobre las entradas antes de abrir la transacción y bloquea sus
> linajes al empezarla. La otra pieza de la división, `antesDeTransformar`, **no es operación** para el
> script: sólo delega en otras exportadas (`bloquearLinajes`, `loteDividido`, `procesoQueCubre`,
> `exigeSinCorridasAbiertas`), igual que `bloquearLinaje`, y fijarla haría caer «no quedan fijadas
> operaciones que ya no dependen del llamador». `recordTransformation`, `recordMeasurement` y
> `createSampleFromLot` siguen siendo las mismas operaciones, con guardia directo.

> **No se cierra un proceso con corridas abiertas (2026-10-01): 603→604, 166 archivos y «depende del
> llamador» 90→91.** Parte 1, R5. Una operación nueva en `lib/traceability/procesoDelLinaje.ts`:
> `exigeSinCorridasAbiertas` es **«depende del llamador»**. No recibe principal, sólo cuenta las
> fermentaciones y los secados abiertos del linaje que cubre el proceso y lanza `corridas_abiertas`.
> Su único llamador, `cerrarProceso`, autoriza con `loteGestionable` y toma el linaje antes de llamarla.
> `cerrarProceso` sigue siendo la misma operación, con guardia directo: ahora relee el proceso y cuenta las
> corridas dentro de su transacción, con el linaje bloqueado.

> **Empezar una corrida bajo el proceso que cubre al lote (2026-10-01): 603→603, 166 archivos,
> «guardia directo» 458→457 y «depende del llamador» 89→90.** Parte 1, R3. Sale una operación y entra
> otra, así que el total no cambia. Sale `colgarCorrida`, de `lotProcess.ts`, que era **guardia
> directo** y autorizaba contra el lote del proceso. Entra `procesoAbiertoParaCorrida`, en
> `procesoDelLinaje.ts`, que es **«depende del llamador»**: no recibe principal, bloquea el linaje,
> lanza el motivo si el lote no admite una corrida y devuelve el proceso y su receta. Sus dos
> llamadores, `startFermentationRun` y `startDryingRun`, piden el permiso sobre el lote de la corrida
> antes de abrir la transacción.

> **Abrir un proceso, un solo proceso abierto por café (2026-10-01): 601→603, 166 archivos,
> «depende del llamador» 88→89 y «recibía principal sin guardia visible» 21→22.** Parte 1, R2. Dos
> operaciones nuevas en `lib/traceability/procesoDelLinaje.ts`, que ya estaba en
> `reciben_transaccion`. `exigeSinOtroProcesoAbierto` es **«depende del llamador»**: no recibe
> principal, sólo lee y lanza el motivo por el que un lote no admite un proceso nuevo.
> `abrirProcesoEnTx` **sí recibe el principal, pero sólo para firmar** `createdBy` y la auditoría, y
> eso no cuenta como guardia: entra en `operaciones_sin_patron`, porque quien la llama autoriza el
> lote antes de abrir su transacción (`abrirProceso`, por `loteGestionable`) y la comprobación de R2
> va dentro, con el linaje bloqueado.

> **El resolvedor del proceso que cubre a un lote (2026-10-01): 596→601, 165→166 archivos y
> «depende del llamador» 83→88.** Parte 1, R1. `lib/traceability/procesoDelLinaje.ts` es archivo
> nuevo, y entra en `reciben_transaccion`: recibe el cliente del llamador y no abre conexión. Seis
> operaciones suyas son **«depende del llamador»** —`procesoQueCubre`, `idsDeAscendencia`,
> `idsDeDescendencia`, `bloquearLinajes`, `loteDividido` y `procesosParaEntrada`— porque ninguna
> recibe principal: sus llamadores autorizan el lote antes de invocarlas. `idsDeDescendencia` ya
> estaba en esa fila con otro archivo (`lots.ts`); se mueve aquí, así que la fila suma seis y
> resta una. `bloquearLinaje` y `gradoDelProcesoQueCubre` **no** entran: sólo delegan en otras
> exportadas, y fijarlas haría caer «no quedan fijadas operaciones que ya no dependen del
> llamador».

> **La línea de etapas pierde dos consultas (2026-09-30, ADR-195): 596→596, 165 archivos, sin cambio.**
> Decisión de Daniel: «recepción» y «selección» pasan a `sin_registro`, igual que la flotación,
> porque contaban un acumulado (cuántos lotes pasaron alguna vez) donde proceso, secado y almacén
> cuentan lo que hay ahora. `datosDelTablero` deja de hacer **dos** `prisma.lot.count` —la de
> `desdeRecepciones` con recepción `recibida` y la de la transformación `selection`— y le quedan
> **tres** en la línea (proceso, secado, almacén), todas con el mismo `lotWhere`. **Las cifras del
> script no se mueven por la misma razón que no se movieron al añadirlas:** cuenta operaciones por
> función y por archivo, y esas dos consultas vivían dentro de una función que ya estaba
> inventariada como «guardia directo». O sea que quitar acceso **tampoco** aparece en el número:
> la medición es `node scripts/inventario-de-acceso.mjs` (596 operaciones, 165 archivos, 458
> guardia directo) y la confirman `cifras-del-inventario` y `acceso-a-datos`, no esta aritmética. La
> razón de la allowlist se corrigió de «cinco recuentos» a «tres».

> **Las tres piezas visuales del tablero (2026-09-30): 596→596, 165 archivos, sin cambio.** Diseño
> §4.5. `datosDelTablero` ya estaba inventariada como «guardia directo» y sigue igual: la línea de
> etapas, «cuándo se libera» y la curva de un lote son **más lecturas dentro de la misma función**
> y de un ayudante **no exportado** (`curvaDeUnLote`), que el script no cuenta aparte. Que la cifra
> no se mueva **no quiere decir que no haya acceso nuevo**: hay siete consultas crudas más, y por eso
> la razón de la allowlist las nombra. Las cinco de la línea cuentan LOTES con el mismo `lotWhere` que
> ya acota lo demás, y la curva comprueba con ese mismo `lotWhere` que el lote es visible **antes**
> de leer una sola medición; si no lo es devuelve `null`, igual que si no se hubiera pedido —
> distinguirlo diría que el lote existe. Medido con el script y confirmado por
> `cifras-del-inventario` y `acceso-a-datos`, no por esta aritmética.

> **La ficha de una unidad (2026-09-30): 595→596, 164→165 archivos y «recibía principal sin
> guardia visible» 20→21.** Diseño §B.3. `lib/beneficio/fichaDeUnidad.ts` es archivo nuevo y su
> autorización **no es propia: viene de `colaDeSecado`**, que ya acota por `resolveLotVisibility`
> sobre los lotes. Si la cuenta no ve el lote, la unidad no sale en su cola y la ficha devuelve
> `null`; la pantalla responde 404 **sin distinguir «no existe» de «no la ves»**, porque
> distinguirlas diría que la unidad existe y está ocupada a quien no debe saberlo. Sus consultas
> crudas son posteriores a esa comprobación y acotadas al `dryingRunId` ya autorizado.

> **Qué tiene encima cada bandeja (2026-09-30): 590→591 y guardia directo 453→454, sin
> archivo nuevo.** Diseño §B.4. `ocupacionDeBandejas` en `lib/beneficio/vistaDeBandejas.ts` lee
> `DryingRunTray`, que ya sabía qué bandeja tiene café encima y desde cuándo — la lista decía
> que las ocho están «en Finca Rosina» cuando cuatro estaban cargadas. **El código del lote se
> acota por visibilidad de LOTES, no por la de la bandeja**: una bandeja visible puede tener
> encima un lote que no lo es, y entonces dice «ocupada» sin nombrarlo. Lo contrario convertiría
> esta lista en un canal para leer códigos de lote ajenos.

> **Muestras verdes disponibles para tueste (2026-09-23): 573→574 y guardia directo
> 433→434, sin archivo nuevo.** `listGreenSamplesForRoast` consulta muestras de un lote
> sólo después de `requireLotAccess`; calcula el saldo de la muestra restando las cargas
> de sus tuestes registrados, para que la pantalla no ofrezca masa ya consumida.

> **El destino de cereza por finca (2026-09-30): 590→594, 163→164 archivos y guardia
> directo 453→457.** `lib/traceability/destinoDeFinca.ts` es archivo nuevo: una escritura
> (`location.beneficioDestinoId`), su lectura del valor anterior para poder auditar el
> `before`, el `AuditEvent` en la misma transacción, y la lectura acotada que alimenta la
> pantalla (`fincaParaDestino`, que comprueba el MISMO `lot:manage` que exige la escritura —
> una pantalla que se abre con un permiso y guarda con otro enseña un formulario que falla).
> Las cuatro van detrás de los DOS
> permisos que ADR-194 exige —`lot:manage` sobre la finca y `lot:view` sobre el
> beneficio—, reusados de `jornadasDeCosecha.ts` en vez de duplicados. Medido con
> `node scripts/inventario-de-acceso.mjs`.
>
> **Las lecturas del tablero del beneficio (2026-09-30): 589→590, 162→163 archivos y
> guardia directo 452→453.** `lib/beneficio/datosDelTablero.ts` es archivo nuevo: junta lo
> que el tablero necesita —corridas abiertas, sus procesos y recetas, las mediciones de la
> fase y las desviaciones sin acción correctiva— y se acota con `resolveLotVisibility`
> sobre los LOTES, igual que la cola de secado; sin ámbito devuelve `sinAmbito: true` y no
> un tablero vacío. Los equipos NO se consultan crudos: salen de `listarEquipos`, que ya
> filtra por `can(view, equipment)`. Las camas se acotan por las organizaciones de los
> lotes visibles, que es un apoderado dicho en el código y no la regla ideal.

> **La cola de secado (2026-09-29): 586→587, 161→162 archivos y guardia directo
> 450→451.** `lib/beneficio/colaDeSecado.ts` es archivo nuevo: arma la cola de trabajo del
> operario de secado —qué hay en cada área y qué le toca a cada unidad— leyendo corridas,
> procesos, mediciones y ubicaciones. Se acota con `resolveLotVisibility` sobre los LOTES,
> no con permisos de instalación, que le cerrarían la cola justo a quien se escribe; sin
> ámbito devuelve `sinAmbito: true`, que la pantalla dice con otras palabras que «no hay
> ninguna».

> **La tanda de volteo (2026-09-29): 587→588 y guardia directo 451→452, sin archivo nuevo.**
> Diseño §A.5. `registrarTandaDeVolteo` en `lib/traceability/drying.ts` escribe UN acto sobre
> varias unidades: la tanda, un volteo por unidad y un solo `AuditEvent` con la lista. Pide
> `requireLotAccess` **una vez por unidad**, no una vez con todas: ese guardia es un O y vuelve
> en cuanto uno de los candidatos pasa, así que pasarle las seis de golpe autorizaría la tanda
> entera a quien sólo puede tocar una. La comprobación va fuera de la transacción, para que una
> unidad ajena deje la base intacta.

> **La inspección implícita al medir (2026-09-29): 588→589 y «recibía principal sin guardia
> visible» 19→20, sin archivo nuevo.** `crearInspeccionEnTransaccion` en
> `lib/traceability/samplingEvents.ts` es el ayudante que `recordMeasurement` llama para crear la
> inspección cuando llega una zona de muestreo sin ninguna: una zona es la zona DE una inspección,
> y nadie en el patio abre una para anotar una humedad. Recibe la transacción porque anidar otra
> usaría una conexión distinta y la inspección podría persistir mientras la medición se deshace.
> Sus dos llamadores autorizan antes, y `recordMeasurement` comprueba además que la corrida sea
> del lote autorizado. `createSamplingEvent` pasa ahora por el mismo ayudante.

> **Varias fincas por organización (2026-09-29): 585→586 y guardia directo 449→450, sin
> archivo nuevo.** ADR-189. `organizacionesDeFinca` en `lib/traceability/fincas.ts` lista las
> organizaciones de finca con cuántas fincas tiene cada una, para que `/fincas/nueva` pueda
> elegir una que YA tiene terreno — `organizacionesSinTerreno` deja fuera justo a ésas. Sale
> vacía sin `puedeCrearFincas`, igual que su hermana.

> **Alta de proveedores de equipos (2026-09-27): 583→584, 160→161 archivos y guardia
> directo 448→449.** ADR-188. `lib/equipos/proveedores.ts` es archivo nuevo, calcado de
> `lib/traceability/proveedoresDeCereza.ts`: `crearProveedorDeEquipos` exige
> `equipment_supplier:create` en algún ámbito —con `permissionKeysAnywhere`, porque un
> proveedor no tiene ubicación— antes de escribir, y crea la Organization y su `AuditEvent`
> en la misma transacción.

> **Des-retirar un modelo de equipo (2026-09-27): 582→583 y guardia directo 447→448, sin
> archivo nuevo.** ADR-187. `desRetirarModelo` (`lib/equipos/modelos.ts`) exige el mismo permiso
> que retirar —`requireEntradaDeCatalogoAccess` con `equipment:manage` sobre el dueño— antes de
> tocar nada, y escribe su `AuditEvent` en la misma transacción.

> **Las tres lecturas de la clasificación de verde (2026-09-26): 580→582, 159→160
> archivos y guardia directo 445→447.** `clasificacionDeLote` y
> `compararClasificacionVerde` (`lib/traceability/clasificacionVerde.ts`) sólo leen: la
> primera exige `requireLotAccess(view)` antes de mirar nada; la segunda recorta con
> `resolveLotVisibility` y devuelve `sinAmbito` en vez de una lista vacía cuando la cuenta
> no alcanza ningún lote.
>
> **Y aquí se cazó una afirmación que el merge volvió falsa.** Antes de fusionar
> `conDescendientes`, la segunda salía **acotada por construcción** y así lo escribí. Al
> fusionar pasó a **guardia directo** —es una de las siete que la cita de abajo predice—,
> así que la clase de una operación no es suya: depende del árbol en que se mide. La
> discrepancia la enseñó volver a correr el script sobre el árbol fusionado; ni mi rama ni
> `origin/main` por separado daban 446/20.

> **Selección verde por mallas (2026-09-24): 574→575, 158→159 archivos y guardia
> directo 434→435.** `recordGreenGrading` verifica que el origen sea verde y delega
> autorización, genealogía y balance a `recordTransformation`; cada fracción sigue
> siendo un lote del inventario, no una tabla paralela de existencias.

> **Un sello de actor no es un filtro (2026-09-21): tras fusionar #464, 41→28 acotado por construcción, 5→18
> sin guardia visible; el total no cambia, 557.** La regla tenía una segunda forma,
> `/userAccountId,\s*$/m`, que casaba cualquier línea terminada así — sobre todo
> `createdBy: userAccountId,` y `actorUserAccountId: userAccountId,` en `recordAuditEvent`.
> Medido con el script instrumentado: antes de #464, de 42 «acotadas», **14** lo eran sólo por
> esa forma y **ninguna** filtraba por el principal. `declararCanal` era el control positivo:
> salía «acotada» sin estar autorizada y #464 le añadió la guardia real. Sobre el árbol ya
> fusionado, esa operación queda en guardia directo y las otras **13** pasan a sin guardia
> visible. Leídas una a una:
>
> - **Seis ayudantes de transacción** (`abrirIntervaloEn`, `cerrarIntervaloEn`,
>   `cerrarAbiertosEn`, `asentarPesoDeCosechaEn`, `crearConsumoEnTx`, `ligarAVisitaAbierta`):
>   todos sus llamadores guardan.
> - **Dos con guardia que el detector no ve**: `registrarBandejas` (`puedeConfigurarEn`) y
>   `declararModoDeInstrumento` (`puedeGestionarEquipo`), los dos acaban en `can()`.
> - **`createAssignment`**: el `userAccountId` es el de quien recibe el rol; `grantRole` exige
>   `requirePermissionAdmin`.
> - **Dos escrituras sobre uno mismo**: `createBookingForSession` (sesiones públicas) y
>   `registerDevice` (ADR-108).
> - **`cargarProtocoloDeCampo`**: sin guardia, sólo la llama un guion de consola que actúa como
>   Platform Admin.
> - **Un hallazgo pendiente**: `proposeResearchActivity`, escritor sin autorización y sin
>   llamador hoy; quién puede proponer no está escrito en ninguna parte y lo decide Daniel.
>   `declararCanal`, el segundo hallazgo original, quedó corregido por #464. Las razones están
>   en el allowlist.
>
> Lo guarda `tests/arquitectura/acotado-por-construccion.test.ts`, por nombre, en las dos
> direcciones: con la regla vieja caen los cinco sellos, y sin la del `where` caen los filtros
> de verdad.

> **`declararCanal` gana su guardia (2026-09-21): 417→418 guardia directo, 42→41 acotado por
> construcción, sin operaciones ni archivos nuevos.** Contaba como «acotado por construcción» y
> **no lo estaba**: recibía `userAccountId` sólo para ponerlo de actor en el `AuditEvent`, y
> escribía la preferencia de canal de cualquier `personId`. Lo que el script reconoció fue su
> segunda forma de «acotado» —una línea que termina en `userAccountId,`— en
> `createdBy: userAccountId,` y `actorUserAccountId: userAccountId,`: sellos de actor, no un
> filtro. Es la advertencia de su propio pie («reconoce formas escritas, no propiedades»),
> hecha caso. Ahora llama a `exigirPuedeDeclararCanal`
> (`can(..., "manage_notifications", "person", ...)`), y mueve la fila que le toca.

> **El logotipo de la finca (2026-09-21, rebasado 2026-09-22): 557→561, y un archivo nuevo,
> `lib/traceability/fincaLogo.ts`.** `finalizeFincaLogoUpload` y la lectura de su pantalla,
> `fincaParaLogotipo` y `requestFincaLogoUpload` entran como «guardia directo» (418→421 sobre el árbol rebasado,
> con `requireLocationAttributeAccess`); pedir la firma comprueba además que la ubicación sea una finca antes de crear
> el objeto remoto. `urlDelLogotipo` es «depende del llamador» (79→80): firma la URL de
> un `logoAssetId` que llega de `listarFincas`, que ya acota a lo que quien mira ve.

> **Secado por bandeja, plan 2b, tarea 2 (2026-09-21, rebasado 2026-09-22): 561→569, y un archivo nuevo,
> `lib/traceability/bandejasDelSecado.ts`.** Sus siete funciones exportadas —`posicionDeBandeja`,
> `cargarBandeja`, `bajarBandeja`, `bandejasDeCorrida`, `bandejasDisponibles`, `moverBandeja` y
> `posicionesParaMover`— suben **guardia directo**, 421→428: cada una exige `requireLotAccess`
> sobre el lote de la corrida (`corridaConPermiso`), o `puedeVerEquipo`/`puedeConfigurarEn` sobre
> el equipo o la posición. Y `lib/traceability/drying.ts` gana `cerrarCorridaEnTransaccion`, que
> entra como **«recibe principal sin guardia visible»**, 18→19: no autoriza por sí misma — lo hace quien la llama
> (`endDryingRun` y `bajarBandeja`) antes de abrir la transacción que la envuelve.

> **La lectura de ambiente del secado (paso 4, 2026-09-21): +3 operaciones (545→548 al escribirse, 557→560 tras rebasar), y un archivo nuevo,
> `lib/traceability/ambiente.ts`.** `registrarLecturaDeAmbiente`, `ambienteDeInstalacion` y
> `puedeRegistrarAmbienteEn` suben las tres **guardia directo** (407→410 sobre la base de entonces; 417→420 tras rebasar sobre las rutinas de lugar): pasan por `puedeEn`,
> que llama a `can(…, "sample", …)` sobre la instalación. La regla de qué lectura vale para cada
> punto vive aparte, en `lib/traceability/ambienteVigente.ts`, que no toca la base.

> **Las pantallas de la pieza 3 (tarea 6, 2026-09-19): 522→526, las cuatro «depende del
> llamador»**, 71→75. Son lectores para pintar: `mermasDeRecepciones`, `detalleDeRecepciones`,
> `veredictoDeCalidadDelLote` y `veredictosDePedidos`. Ninguno recibe principal a propósito —un
> lector que exige principal parece una compuerta y termina usándose como tal—: cada uno recibe
> ids que su página acaba de obtener de una lectura que SÍ autoriza.

> **El veredicto del lote (pieza 3, tarea 5, 2026-09-19): 521→522, y un archivo nuevo,
> `lib/traceability/veredictoDelLote.ts`.** `recalcularVeredicto` entra como **«depende del
> llamador»**, 70→71, y además en `reciben_transaccion`: las dos cosas por la misma razón, que
> corre DENTRO de la transacción de `recordSelection` —que ya autorizó el lote— para que una
> selección no pueda guardarse sin su veredicto.

> **Armar el lote (pieza 3, tarea 4, 2026-09-19): 518→521, y un archivo nuevo,
> `lib/traceability/lotesDeBeneficio.ts`.** `armarLote` y `recepcionesArmables` suben **guardia
> directo**, 390→392, por `exigeGestionarBeneficio` y `exigeVerBeneficio`. `origenDelLote` entra
> como **«depende del llamador»**, 69→70: camina la genealogía de un lote que su llamador ya
> autorizó.

> **La merma de una recepción (pieza 3, tarea 3, 2026-09-19): 515→518.** `anotarMerma` y
> `anularMerma` en `lib/traceability/recepcionesDeCereza.ts` suben **guardia directo**, 388→390:
> las dos pasan por `exigeGestionarBeneficio`, que llama a `requireLotAccess(manage)` sobre el
> beneficio de la recepción. `disponibleDeRecepciones` entra como **«depende del llamador»**,
> 68→69: la comprobación que decide —si la merma cabe— no es ésa, sino la que corre dentro de la
> transacción con la fila bloqueada.

> **Merge de `origin/main` en `vistas-finca-parcela` (2026-09-19, merge-main-3).** Unión de esta
> rama —la finca de la trampa, `resolveFarmSiteId`— con el manejo fitosanitario PR B, la pesada
> por recipiente, la recepción de cereza y la cera como subproducto, fusionados en `origin/main`.
> Cifras de arriba REALES, medidas con `node scripts/inventario-de-acceso.mjs` sobre el árbol
> fusionado, no derivadas por aritmética de los dos lados.

> **Las trampas son de la finca elegida (2026-09-21).** `/finca/trampas` y su ronda pasan a usar
> la finca elegida de la sección (`fincaDeLaPagina`), así que `getFincasConTrampas` —que servía al
> selector de fincas que Daniel pidió quitar— queda sin uso y se quita: **guardia directo 408→407,
> 546→545**, en los mismos 152 archivos. Medido con `node scripts/inventario-de-acceso.mjs`.

> **La finca de la trampa (2026-09-19).** Una operación nueva en `lib/traceability/fincas.ts`,
> `resolveFarmSiteId` —camina hasta la Location `site` antepasada, para `createTrap` y
> `getPlotDetail`—, sube la fila de **depende del llamador**: no recibe principal, y las
> dos llamadoras ya comprobaron acceso (`requireTrapAccess`/`requireLocationAttributeAccess`)
> antes de invocarla.

`origin/main` (`5afbe3f3`) mide **521 operaciones en 146 archivos**; la diferencia —**+14
operaciones en +4 archivos** (+11 guardia directo, +2 depende del llamador, +1 acotado por
construcción)— es lo que trae `secado-2a` por encima. Remedido el 2026-09-21 sobre el árbol
fusionado con `node scripts/inventario-de-acceso.mjs`, y cuadra fila por fila con la suma.

> **Segunda revisión final del plan 2a de secado (2026-09-19), F4.**
> `lotesGestionablesDeOrganizacion` (`lib/beneficio/vistaDeBandejas.ts`), nueva
> función que pagina los lotes candidatos hasta llenar la cuota de gestionables
> en vez de autorizar sólo los primeros 100 tomados de golpe. 503→504,
> guardia directo 377→378; mismos 144 archivos (el archivo ya estaba contado).

> **Secado por bandeja, paso 2a, tras la revisión final (ADR-179, 2026-09-19).**
> Rebasar `secado-2a` sobre este árbol y aplicar la revisión final trae **4
> archivos nuevos** —`lib/traceability/estantes.ts`, `lib/equipos/bandejas.ts`,
> `lib/traceability/capacidadDeBandeja.ts`, `lib/beneficio/vistaDeBandejas.ts`—,
> 140→144. Medido con `node scripts/inventario-de-acceso.mjs --json` contra un
> checkout limpio de `origin/main` (490/140) y contra el árbol rebasado
> (503/144): **+14** operaciones nuevas —9 guardia directo y 1 acotado por
> construcción en los 4 archivos nuevos; `puedeConfigurarEn`/`puedeVerEquipo`
> en `lib/equipos/equipos.ts` (2, guardia directo, alcanzadas ahora desde el
> nuevo `bandejas.ts`); `instalacionDe` (`instalaciones.ts`) y
> `lugaresDeOrganizacion` (`locations.ts`) entran como **depende del llamador**,
> las dos ya explicadas en el allowlist— y **−1**: `exigeEditarBeneficioEnOrganizacion`
> deja de contarse aparte; el detector reconoce formas escritas y no
> propiedades (cabecera del script), y no se investigó más allá de confirmar
> que la función sigue existiendo y sigue siendo guardia directo por lectura
> del código. 367→377, 39→40, 65→67; las demás filas no se movieron.

> **Manejo fitosanitario, ronda final de arreglos (2026-09-19, hallazgo 5).** Una
> operación nueva en `lib/traceability/intervenciones.ts`, ya inventariado:
> `contextoDeManejo` sube **guardia directo**. El arreglo de
> `bloquesDeLaParcela` (entrada de abajo) dejó incompleto el permiso de las
> pantallas de manejo: `/plots/[id]/manejo/nuevo` y `/manejo/[interventionId]`
> seguían pidiendo `getPlotDetail` (`location:manage_attributes`) ANTES de
> llegar a `bloquesDeLaParcela`, así que un operario con `lot:view`/`lot:manage`
> y sin ese permiso distinto recibía `notFound()` igual. `contextoDeManejo` lee
> sólo nombre y zona de la parcela, autorizada con el MISMO `requireLotAccess("view")`
> que ya exige leer o corregir sus intervenciones — `getPlotDetail` y el
> tablero (`/plots/[id]`) siguen exigiendo `location:manage_attributes`, sin
> cambios.

> **Manejo fitosanitario, ronda de arreglos 1 (2026-09-19).** Dos operaciones nuevas en
> `lib/traceability/intervenciones.ts`, ya inventariado. `bloquesDeLaParcela` sube **guardia
> directo**: lee los bloques de una parcela con el MISMO permiso (`lot:view`/`manage`,
> vía `requireLotAccess`) que ya exige leer o corregir sus intervenciones — reemplaza a
> `listPlotBlocks` (`location:manage_attributes`) para este consumidor, porque ese permiso
> distinto era lo que dejaba borrar un bloque en silencio al corregir sin tenerlo. `motivoValidoParaParcela`
> no autoriza nada a propósito —sólo decide si `?motivo=` de la URL sirve para precargar el
> formulario— y va en **depende del llamador**: su único llamador,
> `NuevoManejoPage` (`app/plots/[id]/manejo/nuevo/page.tsx`), ya pasó `getPlotDetail`
> (`location:manage_attributes`) sobre la misma parcela antes de invocarla.

> **Pesada por recipiente (ADR-177, 2026-09-19).** Un archivo nuevo, `lib/apiary/recipientes.ts`:
> `anotarRecipiente` y `quitarRecipiente` suben **guardia directo** (`requireApiaryAccess`
> manage sobre la caja de la cosecha antes de escribir). Y `asentarPesoDeCosechaEn`, extraído de
> `completarCierreDeCosecha`, entra como **«acotado por construcción»** — **la etiqueta del
> script no es exacta**: no se autoriza sola, recibe el `tx` de quien la llama, y sus dos llamadores
> (`completarCierreDeCosecha` y `recipientes.ts`) comprueban `apiary:manage` antes.

> **La cera como subproducto (ADR-178, 2026-09-19).** `lib/apiary/ceraDeExtraccion.ts` sube
> **guardia directo**: anotar exige `apiary:manage` y leer `apiary:view` sobre el apiario,
> los dos por `fincaDelApiario`, con los mismos candidatos que `getApiaryDetail` (ubicación y los
> proyectos de sus colmenas).

> Tras la revisión de Codex, `bloquearCosechaEn` —el `FOR UPDATE` que ordena a quien cambia el peso
> de una misma cosecha— entra como **«depende del llamador»**: sus tres llamadores autorizan antes.

> **Recepción de cereza en beneficio (2026-09-19).** `lib/traceability/recepcionesDeCereza.ts`,
> `recepcionDeEntregas` entra como **depende del llamador**: no recibe principal, y sus dos
> llamadores (`detalleDeJornada`, `misEntregas`) ya autorizaron esas entregas antes.

> **Rutinas de lugar (Tarea 4, spec 2026-09-19 §4.2), con un archivo nuevo.**
> `lib/rutinas/lugares.ts` aporta **cuatro** operaciones. Tres suben la fila
> de **guardia directo**: `puedeSobreLugar` llama a `can(` directo;
> `insumosDeLugar` y `equiposAqui` se gatean sobre `puedeSobreLugar` antes de
> consultar. Además, en `lib/rutinas/rutinas.ts`, ya inventariado, se le suman
> `rutinasDeLugar` y `vencidasPorLugar` —dos operaciones más de **guardia
> directo**, fuera de la cuenta de `lugares.ts`—, que exigen
> `puedeSobreLugar(…, "view")` antes de leer. La cuarta operación de
> `lugares.ts`, `lugarParaRutina`, no recibe principal a propósito: lee el
> lugar ANTES de que `requireRutinaAccess` compruebe el permiso, para
> distinguir «no admite rutinas» de «prohibido» — mirada a mano y explicada en
> el allowlist, y cae en **depende del llamador**. `rutaDeLugar` no toca la
> base y no cuenta. Cifras exactas de esta fusión, regeneradas al final de la
> Tarea 8 más abajo.

> **Acciones y la tarjeta (Tarea 5, spec 2026-09-19 §5), sin archivo nuevo.**
> `app/actions/rutinas.ts` no puede importar `lib/db` directamente (guardia
> `no-restricted-imports`, `docs/arquitectura/acceso-a-datos.allowlist.json`), así
> que `volverA()` —a dónde redirige cada acción, equipo o lugar— pasó a apoyarse
> en `lugarParaVolver`, nueva en `lib/rutinas/lugares.ts`. Como se escribió
> entonces, no recibía principal a propósito y subía la fila de **depende del
> llamador**.
>
> **CORREGIDO en la ola de arreglos de revisión final (2026-09-19, Hallazgo A
> de la revisión independiente de Codex): era exactamente el riesgo que el
> párrafo de arriba minimizaba.** El `locationId` viene del formulario, sí,
> pero un formulario lo rellena el NAVEGADOR de quien sea, así que un llamador
> AUTENTICADO sin ningún permiso podía mandar el id de un lugar ajeno y
> aprender su existencia y su tipo/padre por la URL de redirección misma,
> incluso cuando la acción terminaba en `forbidden` — la autorización de la
> ACCIÓN no protegía la RUTA de vuelta. `lugarParaVolver` ahora exige
> `userAccountId` y comprueba `puedeSobreLugar(…, "view")` antes de leer nada;
> sin permiso, `null`, igual que un id que no existe. Pasó de **depende del
> llamador** a **guardia directo** (comprobado con
> `node scripts/inventario-de-acceso.mjs --json`).

> **La bodega (Tarea 2, spec 2026-09-19 §4.1), con un archivo nuevo.**
> `lib/traceability/bodegas.ts` aporta **cuatro** operaciones y las cuatro
> llevan **guardia directo**: `crearBodega` y `padresParaBodega`
> resuelven `location:edit_beneficio` (`exigeEditarBeneficioEn`/`can()`) sobre
> el candidato a padre; `listarBodegas` y `detalleBodega` resuelven
> `manage_attributes` sobre la propia bodega. `padresParaBodega` llama a
> `can(` directo y no al booleano `puedeEditarBeneficioEn` — ese envoltorio
> sólo invoca `exigeEditarBeneficioEn` dentro de un try/catch, sin `can(`
> literal en su propio cuerpo, así que el detector no lo reconoce como guardia
> transitivo y la operación habría quedado «sin guardia visible» pese a estar
> autorizada igual que sus hermanas. 4 = 4: si la cuenta no cerrara con la fila
> de «guardia directo», alguna se habría colado sin ese permiso. Cifras exactas
> de esta fusión, regeneradas al final del rebase más abajo.

> **Marcos negros (ADR-176, 2026-09-19).** Una operación nueva en `lib/apiary/cera.ts`,
> `marcosNegrosDelApiario`, que sube la fila de **guardia directo** tras rebasar sobre reinas y fitosanitarios: llama a
> `requireApiaryAccess` view sobre el apiario antes de leer. El archivo ya estaba contado.

> **Y el de 468→469, sin archivo nuevo, es `crearConsumoEnTx` (Tarea 3, spec
> 2026-09-19).** Vive en `lib/traceability/operations.ts`, que ya estaba
> inventariado, y sube la fila de **acotado por construcción**, 38→39. No es
> el patrón de siempre —filtrar un `where` por el principal—: es el heurístico
> `userAccountId,$` de fin de línea, porque el `create` termina en
> `createdBy: userAccountId,`. La lectura correcta no es «autoriza por sí
> misma»: es lo que dice su propio comentario, **«No autoriza: autoriza quien
> la llama»** — `recordMaterialConsumptionEntry` aquí mismo, y en el plan
> siguiente el registro de una rutina. Recibe el `tx` de quien la invoca en vez
> de abrir el suyo, así que también entra en `reciben_transaccion` de
> `acceso-a-datos.allowlist.json`, con su razón — es la misma forma que
> `crearColocacionInicial` (`lib/apiary/hives.ts`, ADR-135): escribe unas pocas
> filas y no consulta nada por su cuenta, así que no puede leer de más aunque
> reciba el cliente entero.

> **La cera con el color de su año (ADR-173, 2026-09-18).** Un archivo nuevo, `lib/apiary/cera.ts`,
> con tres operaciones —`registrarCeraNueva`, `registrarSalidaDeMarcos` y `leyendaDeCera`— que
> suben la fila de **guardia directo**, 341→344 tras rebasar sobre catálogos (#435): las tres pasan por `fincaDe`, que llama a
> `requireApiaryAccess` (manage para anotar, view para leer) antes de tocar nada. 461→464, en 136
> archivos.

> **Alzas con marca (2026-09-18).** Un archivo nuevo, `lib/apiary/alzas.ts`, con cuatro
> operaciones —`registrarAlza`, `ponerAlza`, `darDeBajaAlza` y `alzasDelApiario`— y las cuatro
> suben la fila de **guardia directo**, 310→314: llaman a `requireApiaryAccess` (manage para
> escribir, view para listar) antes de tocar nada. 430→434, en 131 archivos.

> **Catálogos, rutinas y modelos de equipo (2026-09-19, ADR-172).** Cuatro archivos nuevos
> —`lib/catalogos/propiedad.ts`, `lib/equipos/modelos.ts`, `lib/equipos/documentos.ts` y
> `lib/rutinas/rutinas.ts`— y operaciones nuevas en `lib/equipos/equipos.ts`. Las 27 suben la
> fila de **guardia directo**, 314→341: cada una pasa por `can(` o por un `require…Access`
> (`requireCatalogoAccess`, `requireEntradaDeCatalogoAccess`, `requireRutinaAccess`) antes de
> leer o escribir. 434→461, en 135 archivos.
> **Tarea 5 del plan 2a de secado (la pantalla de bandejas — tipos, registro
> numerado, pesaje y capacidad, 2026-09-19), con un archivo nuevo.** Partiendo
> de 442 operaciones en 133 archivos: `lib/beneficio/vistaDeBandejas.ts` es el
> modelo de vista de `/beneficio/bandejas` — vive en `lib/` y no en la página
> porque `app/**` no puede importar `lib/db` directamente
> (`tests/arquitectura/acceso-a-datos.test.ts`). Aporta **una** operación:
> `vistaDeBandejas` sale **guardia directo** (+1) porque el detector sigue su
> llamada transitiva a `pesajesDeTipo` (que sí llama a `requireLotAccess`); el
> resto de lo que autoriza —`tiposDeBandeja`, `bandejasDeLaFinca`,
> `puedeEditarBeneficioEnOrganizacion`, `puedeConfigurarEn`,
> `resolveLotVisibility`/`lotWhereFromVisibility`— son las mismas funciones ya
> inventariadas en sus propios archivos; ésta sólo compone lo que ya filtran.
> Total: guardia directo 318 + 1 = **319**; 442 + 1 = **443** operaciones en
> 133 + 1 = **134** archivos.

> **Alzas con marca (2026-09-18).** Un archivo nuevo, `lib/apiary/alzas.ts`, con cuatro
> operaciones —`registrarAlza`, `ponerAlza`, `darDeBajaAlza` y `alzasDelApiario`— y las cuatro
> suben la fila de **guardia directo**, 310→314: llaman a `requireApiaryAccess` (manage para
> escribir, view para listar) antes de tocar nada. 430→434, en 131 archivos.

> **Catálogos, rutinas y modelos de equipo (2026-09-19, ADR-172).** Cuatro archivos nuevos
> —`lib/catalogos/propiedad.ts`, `lib/equipos/modelos.ts`, `lib/equipos/documentos.ts` y
> `lib/rutinas/rutinas.ts`— y operaciones nuevas en `lib/equipos/equipos.ts`. Las 27 suben la
> fila de **guardia directo**, 314→341: cada una pasa por `can(` o por un `require…Access`
> (`requireCatalogoAccess`, `requireEntradaDeCatalogoAccess`, `requireRutinaAccess`) antes de
> leer o escribir. 434→461, en 135 archivos.

> **Anular una asignación a tienda (ADR-170, 2026-09-18).** Una operación nueva,
> `anularAsignacion` en `lib/commerce/tienda.ts`, y sube la fila de **guardia directo**,
> 309→310 tras rebasar sobre las fincas (#425): exige `commerce:manage_store` o, si no, `requireLotAccess("manage")` sobre el lote
> de la asignación, antes de escribir nada. 429→430.

> **El de 420→421, sin archivo nuevo, es `requestTrampaPhotoUpload`
> (`lib/traceability/landMedia.ts`, ronda de arreglos finales de vistas de
> finca y parcela, A6 / I2).** Antes no sumaba fila: no hacía ningún
> `prisma.*` directo, sólo llamaba al guardia y firmaba la URL. El arreglo de
> I2 —una `storageKey` derivada del `photoClientDraftId` podía sobrescribir
> los bytes de un `Asset` ajeno antes de que `finalizeTrampaPhotoPorBorrador`
> llegara a comprobar de quién era— le añadió dos lecturas propias
> (`asset.findUnique` por la clave, `specimenObservation.findUnique` por la
> revisión) para rechazar ANTES de firmar el PUT cuando la clave ya
> pertenece a otra revisión. Sigue gateada por `requireTrapAccess`, sin
> cambio de clase. `listLandAssets` (A8/M1, gana `location` y la llamada a
> `can()` para no listar fotos de trampa sin `specimen:view`/`manage`),
> `recordTrapCheck` (A9/M2, reordena su lookup por `clientDraftId` para que
> corra después del control de acceso) y `pushFieldEvents`
> (`aplicarRevisionDeTrampa`, mismo A9, ahora resuelve la trampa y llama a
> `requireTrapAccess` directamente en vez de sólo delegar en
> `recordTrapCheck`) también cambiaron su lista de modelos/guardias, pero
> ninguna cambió de clase — las tres ya eran **guardia directo**.
>
> **El de 419→420, sin archivo nuevo, es `finalizeTrampaPhotoPorBorrador`
> (`lib/traceability/landMedia.ts`, Tarea 12 de vistas de finca y parcela).**
> Sube la fila de **guardia directo**: llama a `requireTrapAccess`
> (`specimen:manage`), nunca a `requireLocationAttributeAccess` — ruling P2 del
> controlador, para que la foto de la ronda se autorice igual que la revisión
> que documenta. `requestTrampaPhotoUpload`, su pareja del paso 1, **no** suma
> fila: como `requestLandAssetUpload` (ya inventariado, cero filas propias),
> no hace ningún `prisma.*` directo — sólo llama al guardia y al proveedor de
> almacenamiento. Las dos nuevas Server Actions
> (`requestTrampaPhotoUploadAction`, `finalizeTrampaPhotoPorBorradorAction`,
> en `app/actions/traceability.ts`) tampoco suman: delegan toda su
> autorización en `lib/traceability/landMedia.ts`, el mismo criterio de la
> nota de la Tarea 3 más abajo.

> **Y el de 417→419, con un archivo nuevo, es `lib/traceability/fincaTrampas.ts` (Tarea 7 de
> vistas de finca y parcela).** `getFincasConTrampas` y `getFincaTrampas` suben dos veces la
> fila de **guardia directo**: las dos recorren los lotes de la finca y llaman a
> `puedeVerTrampasDelLote` (`can(..., "view"/"manage", "specimen", ...)`) lote por lote —la
> misma comprobación que ya usa `requireTrapAccess` en `traps.ts`, sólo que agregada sobre
> varios lotes en vez de uno—. `getFincaTrampas` lanza `FincaTrapAccessError` si ningún lote de
> la finca es accesible, en vez de devolver una lista vacía que se leería como «sin trampas»
> (spec §6). 2 = 2: si la cuenta no cerrara con la fila de «guardia directo», alguna de las dos
> habría quedado sin comprobar el ámbito lote por lote.

> **El de 416→417, sin archivos nuevos, es `setPlotBlockType` (Tarea 1 de vistas de
> finca y parcela).** Vive en `lib/traceability/plotBlocks.ts`, que ya estaba
> inventariado por `createPlotBlock` y `listPlotBlocks`. Sube la fila de **guardia
> directo**: llama a `requireLocationAttributeAccess` sobre la parcela del bloque
> —leída primero con `findUnique`, nunca confiando en el `locationId` del formulario—
> antes de escribir el tipo o la descripción.

> **Fusión de `origin/main` en `trampas-broca` (2026-09-18).** Los dos lados
> traían cifras propias —356/106 la rama, 376/116 `main`— y **ninguna de las dos
> vale para el árbol combinado**. Las de arriba son las que imprime
> `node scripts/inventario-de-acceso.mjs` sobre la fusión: **382 en 119**.

> **Y el de 419→422, con un archivo nuevo, es el plan 3 de «editar beneficio»
> (Tarea 4, ADR-168, 2026-09-18): conceder y quitar desde `/beneficio/ajustes`.**
> `lib/traceability/concesiones.ts` aporta **tres** operaciones y las tres
> llevan **guardia directo**, 300→303: `concederEditarBeneficio`,
> `quitarEditarBeneficio` y `personasDelBeneficio` empiezan las tres por
> `exigeEditarBeneficioEn` (ADR-167) sobre el propio beneficio, antes de leer o
> escribir nada. 3 = 3: si la cuenta no cerrara con la fila de «guardia
> directo», alguna se habría colado sin esa guardia. Las pantallas y acciones
> de servidor (`app/actions/beneficios.ts`, `app/beneficio/ajustes/Concesiones.tsx`,
> `sitiosParaCrearInstalacion` en `instalaciones.ts`) no suman fila propia: sólo
> llaman a operaciones ya inventariadas o a los booleanos `puedeEditarBeneficioEn`/
> `puedeEditarBeneficioEnOrganizacion`, que no tocan la base por su cuenta.

> **Y el de 350→354, con un archivo nuevo, es el servicio de beneficio (Tarea 2 del
> plan de alta de beneficio).** `lib/traceability/beneficios.ts` aporta **cuatro**
> operaciones y las cuatro llevan **guardia directo**: `sitiosParaBeneficio`,
> `listarBeneficios`, `crearBeneficio` y `actualizarBeneficio` resuelven `can()` contra
> el sitio antes de leer u ofrecer nada, y crear exige además `location:create_site`
> sobre el padre, que es el permiso nuevo de la Tarea 1. 4 = 4: si la cuenta no
> cerrara con la fila de «guardia directo», algo se habría colado sin ese segundo
> permiso.

> **Tarea 3 (2026-09-17, sin cambio de cifras): la pantalla de ajustes del beneficio.**
> `app/actions/beneficios.ts`, `app/beneficio/ajustes/page.tsx` y su formulario no
> aparecen como operaciones propias: no llaman a `prisma` directamente, sólo a
> `sitiosParaBeneficio`, `listarBeneficios`, `crearBeneficio` y `actualizarBeneficio`,
> que ya están inventariadas desde la Tarea 2. `node scripts/inventario-de-acceso.mjs`
> vuelve a imprimir exactamente **354** operaciones en **104** archivos — el mismo
> reparto de la nota anterior—, y eso es lo esperado: una pantalla que delega toda su
> autorización en el servicio no suma una fila nueva al inventario.

> **Tarea 8 del plan fitosanitario (2026-09-18): 383→386, con tres operaciones
> nuevas, las tres guardia directo.** `productosFitosanitarios()`
> (`lib/traceability/intervenciones.ts`) resuelve `requireLotAccess(view)` sobre la
> parcela; `listPlantSpecimens()` y `lecturaDeTrampaQueMotivo()`
> (`lib/traceability/specimens.ts`) resuelven `requireSpecimenAccess(view)`. Ningún
> archivo nuevo: las tres viven en archivos ya inventariados.

> **Ronda final de revisión (2026-09-18, hallazgo 3): 386→387, una operación
> nueva, guardia directo.** `requireOpenFieldSessionForEvent()`
> (`lib/traceability/fieldSessions.ts`) se extrajo de `recordFieldEvent()` para que
> `registrarIntervencion()` la reutilizara antes de escribir su `FieldEvent`: antes
> sólo comprobaba parentesco de ubicación con la jornada, nunca autorización sobre
> ELLA. Resuelve `requireFieldSessionAccess()` sobre `session.locationId`, que es la
> misma compuerta que ya usaba `recordFieldEvent()` — de ahí que sume una fila y no
> dos: la llamada existente no cambió de forma, sólo de sitio. Ningún archivo nuevo:
> vive en `fieldSessions.ts`, ya inventariado.

> **Y el de 387→389, sin archivo nuevo, es el plan 2 de «editar beneficio» (Tarea 4,
> 2026-09-18).** Dos operaciones más en `lib/traceability/locations.ts`:
> `exigeEditarBeneficioEn` (sobre una ubicación, sea del tipo que sea) y
> `exigeEditarBeneficioEnOrganizacion` (en algún lugar de una organización, o en
> plataforma si no hay ninguna) — las dos **guardia directo**, 274→275. La otra
> unidad, «acotado por construcción» 34→35, es la propia
> `exigeEditarBeneficioEnOrganizacion`: recorre las `Location` de la organización y
> se detiene en la primera donde `can()` acepta, así que no puede devolver una
> concesión ajena a esa organización. `instalaciones.ts` y `processTargets.ts` pasan
> a llamar a estas dos guardias, y `equipos.ts` gana `puedeConfigurar` — sin fila
> propia porque no es una función exportada, sólo una que las seis escrituras de
> equipos y `sitiosParaRegistrar` ya citaban por su cadena `guardias`/`transitivo`.
> **Fuera del cambio de cifras:** `lib/inventario/materiales.ts` y `recepcion.ts`
> siguen comprobando `equipment:manage` directamente y no pasan por
> `puedeConfigurar` — el módulo de insumos reutiliza el permiso de equipos y este
> plan no lo toca (§3 de la spec, nota del 2026-09-18).

> **Fusión de `origin/main` en `fitosanitarios` (2026-09-18).** Los dos lados
> traían cifras propias sobre árboles distintos —387/118 aquí, tras la ronda final
> de revisión, y 430/130 en `main`— y **ninguna de las dos vale para el árbol
> combinado**. Las cifras del encabezado y de la tabla de arriba son las que
> imprime `node scripts/inventario-de-acceso.mjs` sobre la fusión: **437 en 131**.

> **Segunda integración de `origin/main` en `fitosanitarios` (2026-09-19).** Volvió a
> pasar lo mismo: 437/131 aquí (con los arreglos post-merge de la primera integración) y
> 434/131 en `main` (alzas con marca, ADR-171 de `main`), y **ninguna de las dos vale
> para el árbol combinado**. Las cifras de arriba son las que imprime
> `node scripts/inventario-de-acceso.mjs` sobre esta segunda fusión: **441 en 132**.

> **Tercera integración de `origin/main` en `fitosanitarios` (2026-09-19).** Otra vez la
> misma forma: 441/132 aquí y 461/135 en `main` (catálogos, rutinas y modelos de equipo,
> ADR-172 de `main`), y **ninguna de las dos vale para el árbol combinado**. Las cifras de
> arriba son las que imprime `node scripts/inventario-de-acceso.mjs` sobre esta tercera
> fusión: **468 en 136**.

> **Tareas 8 y 9 (2026-09-16):** el inventario incluye las opciones de inspección y
> el servicio de instalaciones. Las cifras anteriores se regeneraron con
> `node scripts/inventario-de-acceso.mjs --json`. Las lecturas usan los permisos de
> muestreo o de administración de atributos; las escrituras de instalaciones autorizan
> el padre o la ubicación editada y auditan dentro de la transacción.

> **Las de 331→333 son `instrumentosParaMedicion` (`lib/equipos/equipos.ts`) e
> `inspeccionesParaMedicion` (`lib/traceability/measurements.ts`)**, las dos de la Tarea 7 del
> plan de secado y las dos **guardia directo**. Alimentan el formulario de medición: los
> instrumentos que este usuario puede usar, y las inspecciones a las que puede colgar la lectura.
>
> **CORREGIDO EL 2026-09-16.** Esta nota decía antes que las dos operaciones eran «la lectura de
> los modos y la escritura de la marca dentro de `recordMeasurement`». **Era falso, y lo encontró
> una revisión independiente.** El detector cuenta **funciones exportadas** que alcanzan la base;
> dos ramas nuevas dentro de una función que ya estaba inventariada no suman nada. La explicación
> era plausible y nadie la había medido — que es exactamente el defecto que este documento
> existe para impedir.
>
> **Y la de 333→334 es `registrarInspeccion`** (`lib/traceability/samplingEvents.ts`), de la
> Tarea 8: el acto de muestreo y sus muestras en una sola transacción. Guardia directo, y desde
> el hallazgo I1 de esa misma revisión autoriza **cada contexto declarado** —el lote, la cama y
> la corrida— y no sólo el lote.
>
> **El de 329→330, con un archivo nuevo, es `createSamplingEvent`.** Vive en
> `lib/traceability/samplingEvents.ts`, que entra hoy al inventario. Es **guardia directo**: no
> hereda el permiso de nadie, lo resuelve él por tres caminos según lo que traiga la entrada —la
> corrida de secado a través del lote de su transformación, la cama, o ámbito de plataforma
> cuando no hay ninguno de los dos— y sólo entonces escribe. Su `AuditEvent` va en la MISMA
> transacción que el evento, y su prueba «revierte el evento si falla la auditoría» lo comprueba
> en vez de darlo por hecho.
>
> **Y el de 327→328, sin archivos nuevos, es `crearColocacionInicial` (ADR-135).** Vive en
> `lib/apiary/hives.ts`, que ya estaba inventariado. Recibe el `tx` de quien acaba de crear la
> colmena y escribe **una** fila; no consulta nada, así que no puede leer de más aunque reciba
> el cliente entero. Lleva sus dos entradas —`reciben_transaccion` y `dependen_del_llamador`—
> porque las dos preguntas son distintas: por qué se le pasa una transacción abierta, y quién
> autoriza en su lugar.

> **Y el inventario con existencias suma cinco archivos** —`lib/inventario/`
> materiales, lotes, existencias y lista— y sube la fila de **guardia directo**:
> definir un material exige `equipment:manage`, recibir y gastar `lot:manage`,
> leer existencias `lot:view`, y la lista filtra cada lote por su ubicación.

> **Y el de 347→350, con dos archivos nuevos, es la trilla y sus subproductos.**
> `lib/traceability/trilla.ts` es un envoltorio fino sobre `recordTransformation`
> —no toca la base por su cuenta— y `lib/traceability/subproductos.ts` sí, con su
> entrada propia en el allowlist. Las tres suben la fila de **guardia directo**:
> `crearSubproducto` autoriza contra los lotes de ENTRADA de la transformación,
> porque quien no puede tocar ese lote no puede declarar lo que salió de él.

> **Y el de 350→352, con un archivo nuevo, es `lib/traceability/plotBlocks.ts`.**
> `createPlotBlock` y `listPlotBlocks` (Tarea 2 de trampas de broca) suben la fila de
> **guardia directo**: las dos llaman a `requireLocationAttributeAccess` antes de tocar
> `PlotBlock`, la misma compuerta de «configurar la parcela» que usa `locations.ts`.

> **Y el de 352→353, con un archivo nuevo, es `lib/traceability/traps.ts`.**
> `createTrap` (Tarea 3 de trampas de broca) sube la fila de **guardia directo**: llama a
> `can(..., "manage", "specimen", ...)` en su propio `requireTrapAccess`, la compuerta de
> `specimens.ts` — no la de la parcela, porque dar de alta una trampa es gestionar un
> `Specimen`, no configurar la parcela.

> **Y el de 353→354, sin archivo nuevo, es `recordTrapCheck` en el mismo
> `lib/traceability/traps.ts` (Tarea 4 de trampas de broca).** Sube otra vez la fila de
> **guardia directo**: pasa por el mismo `requireTrapAccess` que `createTrap`, después de su
> propio `prisma.specimen.findUnique` para confirmar que el `id` recibido es una trampa
> (`specimenType: "trap"`) y no cualquier otro `Specimen`. No necesita entrada nueva en el
> allowlist — el archivo ya estaba en la lista desde la fila anterior.

> **Y el de 354→356, con un archivo nuevo, es `lib/traceability/trapRules.ts` (Tarea 7 de
> trampas de broca).** `saveTrapRule` y `getTrapRule` suben dos veces la fila de **guardia
> directo**: las dos pasan por `requireLocationAttributeAccess` sobre la finca
> (`farmLocationId`) antes de tocar `trap_rule` — la compuerta de «configurar la parcela»,
> la misma de `plotBlocks.ts`. Entrada nueva en el allowlist como módulo de dominio.

> **Y el de 382→383, sin archivo nuevo, es exportar `requireTrapAccess` (ronda de arreglos
> finales de trampas de broca, F5).** No cambia ningún permiso: sigue siendo exactamente
> `can(..., "manage", "specimen", ...)`, sin tocar. Lo que cambia es que
> `lib/traceability/landMedia.ts` ahora la LLAMA — antes, colgar la foto de una revisión de
> trampa sólo exigía `location:manage_attributes` (la compuerta genérica de la parcela), así
> que a alguien con la parcela pero sin `specimen:manage` le bastaba para adjuntar evidencia
> a una revisión que ni siquiera podía crear. Como `requireTrapAccess` no era `export`, el
> inventario no la veía como operación propia; al exportarla para reutilizarla, la cuenta la
> recoge por primera vez — aunque llevaba autorizando `createTrap`/`recordTrapCheck` desde la
> Tarea 3. `getPlotDetail` (`lib/traceability/plantingCohorts.ts`) recibió el mismo tipo de
> arreglo —ahora exige además `specimen:view` antes de incluir la sección de trampas— pero no
> sube la cuenta: ya era **guardia directo** por `requireLocationAttributeAccess`, y añadir un
> segundo `can(...)` dentro de una función ya contada no crea una fila nueva.

> **Y el de 342→345 son los tres ajustes de permiso por asignación (ADR-146).** Viven en
> `lib/rbac/admin.ts`, que ya estaba inventariado, y suben la fila de **guardia directo**:
> `listAssignmentPermissions`, `setPermissionOverride` y `clearPermissionOverride` exigen
> `platform:manage_users` antes de leer o escribir nada. Ninguna es acotada por construcción:
> tocan la asignación de otra persona, así que el guardia tiene que ser explícito.

> **Y el de 364→366 son las dos de la limpieza de la caja (ADR-159).** `registrarLimpiezaDeCaja`
> sube **guardia directo**: exige `requireApiaryAccess` sobre la caja antes de escribir.
> `limpiezasDeCaja` **no recibe principal** y va en `dependen_del_llamador`: su único llamador es
> la ficha de la colmena, que la invoca DESPUÉS de que `getHive` autorice —y `getHive` lanza si
> no hay permiso—, pasándole el id de la caja ya autorizada.

> **Y el de 366→367 es `registrarLecturaDeRefractometro` (ADR-160).** Vive en
> `lib/apiary/cierreDeCosecha.ts`, que ya estaba inventariado, y sube **guardia directo**: exige
> `requireApiaryAccess` sobre la colmena de la cosecha antes de leer modos o escribir, y cada
> medición pasa además por `recordMeasurement`, que vuelve a autorizar contra el lote.
> `cosechasDeColonia` sigue en `dependen_del_llamador` sin cambio de cifra: ahora lee también
> el Brix, pero es la misma consulta sobre los mismos lotes ya autorizados.

> **Y dos más, con un archivo nuevo, son los pasos de la miel (ADR-161).**
> `lib/apiary/mielDelLote.ts` lee el lote DESPUÉS de `requireLotAccess("manage")` —ni siquiera
> dice si es miel antes de autorizar— y escribe por `recordTransformation`, que vuelve a
> autorizar. La otra es `getLotDetail`, ya inventariado: busca la cosecha de origen de una miel
> subiendo por la genealogía, dentro de la lectura que ya exigió `requireLotAccess("view")`.

> **Y el de 378→379 es `dividirMiel` (ADR-162)**, en el mismo archivo: pasa por `loteDeMiel`, que
> autoriza con `requireLotAccess("manage")` antes de leer nada, y escribe por `recordTransformation`.

> **Y el de 380→382, con un archivo nuevo, es `registrarIntervencion`/`corregirIntervencion`
> (Tarea 5, manejo fitosanitario, spec 2026-09-18).** Viven en
> `lib/traceability/intervenciones.ts`. Las dos suben **guardia directo**: resuelven
> `requireLotAccess("manage")` sobre la parcela —la de la intervención al registrar, la de la
> original al corregir— antes de tocar materiales, frascos, plantas o jornada. Sus ayudantes
> privados `crearAreas`/`crearLineasDeIntervencion` reciben el `tx` del llamador ya autorizado
> —la misma razón que `crearColocacionInicial`— y por eso llevan su propia entrada en
> `reciben_transaccion`, no en `dependen_del_llamador`: no son funciones exportadas que el
> detector cuente como operación propia.

> **Y el de 382→383, sin archivo nuevo, es `listarIntervenciones` (Tarea 6,
> manejo fitosanitario, spec 2026-09-18 §3.3/§3.4).** Vive en
> `lib/traceability/intervenciones.ts`, ya inventariado desde la Tarea 5, y sube
> **guardia directo**: resuelve `requireLotAccess("view")` sobre la parcela antes
> de listar sus intervenciones. **`intervencionesVigentes`, la otra función nueva
> de esta tarea, no aparece como operación propia**: no recibe principal —toma
> una lista de `locationIds` ya resuelta por `ubicacionesEmparentadas`, que
> tampoco autoriza— porque quien la llama (`recordHarvestEvent`) ya pasó su
> propia compuerta. Es la misma razón que ya excluye a
> `crearAreas`/`crearLineasDeIntervencion` de la nota de arriba: el detector
> cuenta operaciones con principal, no cada función que toca `prisma`.

> **Y seis más, con un archivo nuevo, son la tienda (ADR-163).** `lib/commerce/tienda.ts`
> aporta cuatro de **guardia directo** —`asignarATienda` con `requireLotAccess("manage")`;
> `confirmarRecepcion`, `crearVariante` y `tiendaParaGestionar` con `commerce:manage_store`— y
> dos que **dependen del llamador**: `asignacionesDeLote` y `variantesParaAsignar`, que sólo llama
> la ficha del lote después de que `getLotDetail` autorice. 4 + 2 = 6.

> **Y dos más, con un archivo nuevo, son las cosechas sin saldo (ADR-166).**
> `lib/apiary/cosechasSinSaldo.ts`: `asentarPesoDeCosecha` sube **guardia directo**
> (`requireApiaryAccess("manage")`) y `cosechasSinSaldo` **depende del llamador**: sólo la llama
> la ficha del apiario después de que `getApiaryDetail` autorice.

> **Y dos más, en `lib/commerce/tienda.ts`, son el despacho (ADR-169).** `pedidosPorDespachar` y
> `despacharPedido` suben **guardia directo**: los dos exigen `commerce:manage_store` antes de
> leer nada.

> **Y el de 355→356 es `registrarVitalesEnSitio` (ADR-157).** Vive en
> `lib/apiary/vitalesEnSitio.ts` y sube la fila de **guardia directo**: exige
> `requireApiaryAccess` sobre el sitio de la visita antes de escribir. Su puerta afirma **una
> sola cosa** —que la visita seguía abierta— y a propósito no comprueba GPS: las coordenadas de
> `startLatitude` son del arranque, no de ahora, y exigirlo dejaría sin registrar una visita bajo
> dosel cerrado, que es justo donde están las abejas.

> **Y el de 350→351 es `registrarValoracionDeInspeccion` (ADR-154).** Vive en
> `lib/apiary/valoracionDeInspeccion.ts` y sube la fila de **guardia directo**: exige
> `requireApiaryAccess` resuelto por la colmena de la colonia antes de escribir. Y aplica las
> reglas de plazo de la **visita** —no unas nuevas— porque `Inspection` no tiene cierre
> propio; inventarle uno duplicaría la máquina de `FieldSession`.

> **Y el de 341→342 es `lugaresParaSitioDeAbejas` (ADR-145).** Vive en `lib/apiary/hives.ts`,
> que ya estaba inventariado, y sube la fila de **acotado por construcción**: filtra por
> `resolveApiaryVisibility`, que sale de las asignaciones del propio principal, así que **no
> puede** devolver los lugares de otro. Por eso no necesita entrada en el allowlist.

> **El de 329→330, con un archivo mas, es lo que quedo pendiente al cerrar (ADR-138).**
> `pendientesDeLaVisita` vive en `lib/apiary/pendienteDeLaVisita.ts`, nuevo. Cae en **«depende
> del llamador»** por la misma razon que `vitalesDeColmenas`: recibe un id de jornada que la
> pantalla ya tiene concedido, y con un id ajeno devolveria el dato ajeno. Lleva su entrada en
> el allowlist con su fecha.

> **Y el de 328→329, tampoco con archivo nuevo, es el manejo en lote (ADR-136).**
> `registrarEventoEnLote` vive en `lib/apiary/colonyEvents.ts`, que ya estaba inventariado, y
> sube la fila de **guardia directo**: llama a `requireColonyEventWriteAccess` con **todos**
> los ámbitos concretos en juego antes de escribir nada, porque las colmenas de un mismo
> apiario pueden colgar de proyectos distintos y pasar uno solo rechazaría el caso normal. Por
> eso **no** necesita entrada en el allowlist.
>
> Las dos subidas llegaron el mismo día por ramas distintas y **las dos decían 328**. Se
> rebasó la segunda y se volvió a medir: 329, con una fila distinta movida por cada una. Lo
> dijo el guardia de cifras, que es exactamente para lo que está.

> **El de 326→327, con un archivo más, son los vitales por colmena del Anexo E §3.**
> `vitalesDeColmenas` vive en `lib/apiary/vitalesDeColmena.ts`, nuevo, así que sube archivo y
> operación. Cae en **«depende del llamador»** y no en «acotado por construcción», y la
> diferencia con la fila de abajo es exactamente la que importa: `jornadaAbiertaDe` filtra por
> el propio principal, así que la base le impide devolver lo ajeno; éste recibe **ids de
> colmena** que la ficha del apiario ya tiene concedidos, y **con un id ajeno devolvería el
> dato ajeno**. Su seguridad está en quien lo llama, que es lo que dice ese cajón, y por eso
> lleva entrada en el allowlist con su fecha.

> **Y el de 325→326, con los archivos igual, es la jornada abierta del Anexo E §5.**
> `jornadaAbiertaDe` vive en `lib/traceability/fieldSessions.ts`, que ya estaba inventariado,
> así que sólo sube la cuenta de operaciones. Y sube la de **acotado por construcción** —no la
> de «depende del llamador»—: filtra `createdBy` por el propio principal, así que **no puede**
> devolver la jornada de otra persona. Por eso **no necesita entrada en el allowlist**; el
> script la clasifica solo, y está comprobado que no aparece entre las que hay que mirar a
> mano.

> **El salto del 2026-09-14 por la tarde —311→318 y 93→94— es de una pieza**: el módulo
> de equipos e instrumentos, `lib/equipos/equipos.ts`. Aporta **catorce** operaciones y las
> **catorce llevan guardia directo**, que es por lo que la fila de «guardia directo» sube
> exactamente 207→217 y ninguna otra fila se mueve. 14 = 14: si la cuenta no cerrara, alguna
> se habría colado sin autorizar. (La octava, `estadosDeInstrumentoPorMedicion`,
> resuelve el permiso una vez por instrumento en vez de una por lectura.)
>
> **Y una de las siete no lo llevaba.** `estadoDelInstrumento` se escribió sin recibir
> principal —leía el equipo y sus verificaciones para decir si estaba revisado— y lo cazó
> este mismo guardia, no una relectura. Se le puso `equipment:view`, que §9 de
> `EQUIPMENT_AND_READINESS.md` creó justo para esa lectura: ver un lote no es ver el
> inventario de instrumentos de un sitio.

> **Y el del 2026-09-14 —305→311 y 92→93— también**: la consulta a fincas vecinas del
> Anexo E §4. `lib/apiary/consultaAVecinos.ts` aporta **dos** operaciones con guardia
> directo —`registrarConsultaAVecinos` y `vecinosOfrecidos`, las dos con
> `requireApiaryAccess("manage")` sobre el apiario— y **cuatro** lectores que dependen del
> llamador, los cuatro anotados con su fecha. 2 + 4 = 6, que es exactamente el salto: si no
> cuadrara, significaría que entró algo más sin pasar por aquí.

> **El salto del 2026-09-13 —299→305 y 91→92— es de una sola rebanada**, el traslado de
> colmenas del Anexo E §8: `lib/apiary/traslado.ts` aporta una operación con guardia
> directo (`trasladarColmenas`, que autoriza origen **y** destino) y cinco lectores que
> dependen del llamador, los cinco anotados en el allowlist con su fecha. Que el delta
> cuadre exactamente con lo añadido es la comprobación de que ninguna otra operación entró
> sin pasar por aquí.

> Estas cifras son de la segunda medición. La primera decía 195 y 51, y estaba
> mal por un defecto del propio detector — la historia está abajo, en «El
> detector no veía siete operaciones».
>
> **Subida del 2026-09-04 (227→229, 58→60):** los dos archivos nuevos de la
> primera rebanada de P4, `lib/sync/devices.ts` y `lib/sync/pushFieldEvents.ts`.
> Uno cuenta como «guardia directo» y el otro como «acotado por construcción»:
> `pushFieldEvents` no llama al servicio de autorización por su cuenta —lo hace
> `recordFieldEvent`, en cada mutación—, y su propia consulta previa sólo mira
> `client_draft_id` y el estado del aparato. Que el detector lo clasifique así
> es correcto y vale la pena decirlo, porque «acotado por construcción» aquí no
> significa «sin autorización»: significa que la autorización está una capa más
> abajo, en la escritura, que es donde el audit §18 la quiere.
>
> **Subida del 2026-09-05 (229→230, 60→61):** `lib/sync/pullFieldWork.ts`, el
> pull por cursor de P4 §5. Cuenta como «guardia directo» y es correcto: llama
> a `can()` por Location para resolver el ámbito antes de leer nada, que es
> justo lo que esa clase describe.
>
> **Subida del 2026-09-05 (230→232, 61→62):** `lib/sync/fieldMedia.ts`, la cola
> de medios de P4 §7. Dos operaciones y un archivo: gatea por la Location de la
> jornada antes de tocar nada, así que las dos cuentan como «guardia directo».
>
> **Y (232→233, 62→63):** `lib/sync/authorizationSnapshot.ts`, la instantánea
> de P4 §8. «Guardia directo» porque resuelve con `can()` antes de incluir nada
> — pero conviene decirlo: lo que produce es una ayuda de interfaz, no una
> frontera. La frontera sigue siendo `can()` en cada mutación.
>
> **Y (233→235, 63→64):** `lib/sync/deviceTokens.ts`, el carril de tokens de
> P4 §2. Sus dos operaciones caen en «recibía principal sin guardia visible», y
> la etiqueta es literal pero engañosa aquí: **no comprueban principal porque lo
> ESTABLECEN**. `registrarAparato` valida correo y contraseña; `refrescarAcceso`
> se autentica con el refresh token y es donde muerde la revocación. Son el
> equivalente de la clase «flujo-auth» del inventario del router, que este
> detector no tiene.

> **Y (545→544, acotado por construcción 41→40), 2026-09-21, decisión P-G:**
> `getObserverCandidates` dejó de consultar la base —era la lista de TODA persona activa— y
> delega en `personasPermitidas` de `lib/people/quienLoHizo.ts`. Ese módulo nuevo **no suma
> operaciones**: consulta a través de su parámetro `db` (el cliente o el `tx` de quien llama), una
> forma que el detector no cuenta. Está inventariado a mano en el allowlist, en
> `importan_cliente_total` y en `reciben_transaccion`, con su razón.

> **Y (577→578, «guardia directo» 435→436), 2026-09-25:** `exigirMuestraUsable`
> (`lib/sensory/sessions.ts`), la comprobación de que una muestra es visible y no está retirada,
> extraída para que el informe externo pregunte lo mismo que la cata interna. Llama a `can()` con el
> principal, así que entra como guardia directo. La caminata de ascendencia de
> `tieneSecadoTerminadoArriba` (`samples.ts`) no suma: es privada y consulta con el cliente del
> módulo, que ya está inventariado.

> **Y (578→579, «guardia directo» 436→437), 2026-09-25:** `puedeSubdividirParcela`
> (`lib/traceability/fincas.ts`), el predicado que pinta «Nueva microparcela». Llama a `can()` con el
> principal y el mismo permiso que exige `createMicrolot`, así que entra como guardia directo. Existe
> porque el botón se pintaba sin comprobar nada.

> **Y (579 igual, «guardia directo» 437→444, «acotado por construcción» 27→20), 2026-09-25:**
> `resolveLotVisibility` baja a los descendientes de un ámbito de lugar (`conDescendientes`), la
> mitad que faltaba de ADR-144. **Siete operaciones cambian de clase sin cambiar su autorización**:
> `resolveLotVisibility`, `getLotList`, `getActiveOperations` y `getManageableContext` (lots.ts),
> `buildProducerExport`, `reporteDeProceso` y `listRoastSessions`. Pasan de «acotado por
> construcción» a «guardia directo» porque la caminata hacia abajo añade una consulta que no filtra
> por el principal, y el detector reconoce **formas**: ya no ve el patrón de acotado, ve el guardia
> que esas funciones siempre tuvieron. Lo que se ve en pantalla sí cambia, y para eso están sus
> pruebas; la autorización por recurso es la misma de antes.
>
> **Y una lección de medición, porque casi la firmo mal:** al aislar el efecto alterné SÓLO la línea
> del `conDescendientes` y las dos corridas dieron lo mismo, así que concluí que mi cambio no movía
> las cifras. Falso: lo que las mueve es el diff completo —el ayudante nuevo en el archivo—. Aislar
> una línea de un cambio de varias no aísla nada.

> **Y (579→580, «guardia directo» 444→445), 2026-09-25:** `darDeBajaRecolector`
> (`lib/traceability/jornadasDeCosecha.ts`), el inverso que a `agregarRecolector` le faltaba desde el
> principio. Exige `exigeGestionarFinca` antes de escribir, así que entra como guardia directo.

### Las tres que no encajaban en ninguna regla (medición del 2026-08-31, por la mañana)

> **Hoy queda una.** `authConfig()` y `addToCart()` dejaron de ser excepciones esa misma
> tarde, al mejorar el detector — no porque cambiara su código. Se conservan aquí porque
> el razonamiento a mano sigue siendo el que sostiene la clasificación automática.

> **Y (575→577, «depende del llamador» 80→82), 2026-09-25:** `esTuesteDeLaMuestra` y
> `tienePreparacionTostada` (`lib/sensory/sessions.ts`), la regla del tueste servido extraída para
> que la usen los DOS escritores de sesiones de cata. Sólo leen; quien llama ya autorizó la muestra
> y exige `sensory:manage_session`. Están en el allowlist con su razón.

> **Y (601→602, «depende del llamador» 85→86), 2026-10-02:** `rejillaDelBloque`
> (`lib/traceability/plotBlocks.ts`) se **exporta**, y por eso entra al inventario: ya existía,
> privada. Resuelve la parcela que pone la numeración de un sitio y su rejilla (D3), y **su nombre
> es más estrecho que la función** — toma un `locationId`, no un bloque—. Se exportó para que
> `createSpecimen` no escribiera una segunda copia de la regla: en la base vive en una sola
> función, `core.raiz_de_la_numeracion`, por lo mismo. `specimens.ts` la importa con alias
> `rejillaDelSitio`, que es como se lee allí. Sus tres llamadores autorizan antes —
> `requireLocationAttributeAccess` los dos de `plotBlocks.ts`, `requireSpecimenAccess(manage)` el
> de `specimens.ts`— y eso se comprobó **leyendo los tres sitios**, no deduciéndolo.

> **Y (602→604, «guardia directo» 461→463), 2026-10-03:** `declararTrozoDeForma` y
> `quitarTrozoDeForma` (`lib/traceability/formaDeLaParcela.ts`), que es donde vive la FORMA
> declarada de un lote. Las dos exigen `requireLocationAttributeAccess` **sobre la raíz de la
> numeración**, no sobre el sitio que pase quien llama: con el permiso de una microparcela no se
> cambia la forma de su madre (D3). Ese archivo ya existía con su mitad pura —`celdasDeLaForma`,
> `celdasSinPlantar`, `tableroDe`, que no tocan la base— y entra al inventario el día que gana las
> dos que escriben.
>
> **Lo cazó el guardia por segunda vez en dos días**, y por el mismo mecanismo que la vez
> anterior: añadir acceso a datos a un archivo que no lo tenía no se siente como añadir acceso a
> datos. La primera fue exportar una función privada; ésta, darle a un módulo puro sus dos
> escrituras.
>
> **Lo cazó el guardia, no yo.** Al exportarla, `acceso-a-datos` falló con «Operación nueva sin
> principal» nombrándola, y `cifras-del-inventario` con las dos filas descuadradas. Exportar una
> función privada no se siente como añadir acceso a datos, y para este inventario lo es.

- **`lib/auth/config.ts authConfig()`** — es la configuración de Auth.js: el
  propio flujo de autenticación, previo a que exista sesión.
- **`lib/commerce/cart.ts addToCart()`** — lee una variante aplicando «la misma
  puerta pública que `lib/discover/service.ts`» y escribe **el carrito del
  propio titular**.
- **`lib/rbac/admin.ts listScopeChoices()`** — la llama
  `app/admin/users/page.tsx`, que antes hace `requirePermissionAdmin`.

**Ninguna es un agujero.**

### Las 19 que dependen del llamador: verificadas una a una, y ahora fijadas (2026-08-31)

`node scripts/inventario-de-acceso.mjs --llamadores` resuelve quién llama a cada
una y si ese llamador autoriza. Ocho salen con guardia en todos sus llamadores.
Las once restantes, miradas a mano:

| Operación | Por qué está bien |
|---|---|
| `lib/audit.ts recordAuditEvent()` | Escribe una fila de auditoría; no **lee** datos gobernados. Es infraestructura posterior a una operación ya autorizada. De sus 30+ llamadores, cuatro no gatean —los flujos de alta, sesión y comercio—, y ninguno le pasa datos ajenos |
| `markOrderPaid()` · `markBookingPaid()` | Los invoca el webhook de Stripe, **autenticado por firma** y no por sesión. Actor de sistema |
| `createCheckoutSessionForOrder()` · `createCheckoutSessionForBooking()` | Sus acciones exigen sesión y construyen el pedido o la reserva **desde `user.userAccountId`**: nunca desde un id recibido |
| `getFieldEventKinds()` | Lee `variableCatalogValue` — catálogo de referencia, no datos gobernados. Su página exige sesión |
| `hasProcessingStage()` · `getBedLevelContext()` | **Sin llamador de producción**: sólo las usan los tests. Exportadas para poder probarlas |
| `applyInputDecrements()` | La llama `settleMassBalance()` en su **propio archivo**, que sí guarda |
| `getSelectionOutturn()` · `getSelectionCatalogs()` | `app/lots/[id]/page.tsx`, que gatea antes |

**Ninguna de las 208 operaciones quedó sin explicar.**

### Lo que esta verificación NO establece

Que la autorización sea **correcta**. Un `requireLotAccess` con el permiso
equivocado sigue contando como guardia, y un llamador que gatea sobre el recurso
equivocado también. Lo que queda demostrado es más modesto y más comprobable:
**no hay operaciones cuyo camino de autorización nadie haya mirado.**

Dos cosas menores que salieron al mirar, anotadas y no arregladas:
`hasProcessingStage()` y `getBedLevelContext()` son código de producción con
llamadores sólo en tests.

### Cómo cambió el mapa al arreglar el detector

| | Sin explicar |
|---|---:|
| Primer intento | 42 |
| Tras resolver **guardias locales** | 28 |
| Tras reconocer **resolutores de visibilidad** y **dependencia del llamador** | 3 |
| Tras mirar esas tres a mano | **0** |

El salto de 42 a 28 fue un fallo mío: el detector reconocía
`require\w*(Access|Admin|Override)` **por el nombre**, y se perdía
`requireManagePermission()` —un guardia local, no exportado, que llama a
`can()`— y con él las siete operaciones de `lib/sensory/calibration.ts`.
Reconocer un nombre no es reconocer un guardia. Es la sexta vez en esta jornada
que el mismo defecto aparece en un sitio distinto.

## Lo que esto NO dice

Reconoce **formas escritas, no propiedades**:

- Un guardia con el permiso equivocado se cuenta como guardia.
- Un acotado por construcción escrito de otra manera aparece como «sin guardia».
- El troceo por función es textual. Una primera versión cortaba en el siguiente
  `export` y atribuía a `slugify()` —una función pura— las consultas del
  `uniqueSlug()` no exportado de debajo. Corregido, pero el método sigue siendo
  sintáctico.

Sirve para **decidir dónde mirar**, no para dar nada por bueno.

## El inventario ya no sólo informa

Desde el 2026-08-31, `tests/arquitectura/acceso-a-datos.test.ts` **falla** si
aparece una operación que ningún patrón explique. La excepción que queda
—`listScopeChoices()`— está inventariada en
`acceso-a-datos.allowlist.json` con su razón, y el test también falla si el
inventario nombra una que ya pasó a explicarse sola.

Antes esto era un informe: una operación nueva sin patrón aparecía en una salida
que nadie corre. Ahora la cuarta hay que justificarla o arreglarla, que es
exactamente la decisión que no conviene tomar en silencio.

Flip-testeado en las dos direcciones.

## El detector no veía siete operaciones

Encontrado el 2026-08-31, al comprobar por qué el documento decía 195 y el
script 194.

`MODELOS` enumeraba los métodos de Prisma y cerraba con `\b`:

```
findMany|findFirst|findUnique|create|...
```

**`findUniqueOrThrow` no tiene frontera de palabra tras `findUnique`.** No
coincidía, `modelos.length === 0`, y la operación **se descartaba entera** — ni
siquiera aparecía como «sin clasificar». Trece archivos usan esa variante.
`app/actions/checkout.ts` y `app/actions/bookings.ts` salían con **cero**
operaciones teniendo una consulta cada uno.

Dos huecos más del mismo tipo, cerrados a la vez:

- **SQL crudo.** `$queryRaw`/`$executeRaw` no llevan `.modelo.`, así que no
  había nada que capturar. Es justo el que más importa ver, porque se salta la
  capa de modelos entera. Hoy se registra con el modelo `SQL-crudo`. Hay uno:
  `lib/traceability/lots.ts getLotLineage()`, y tiene guardia directo.
- **El cliente entre paréntesis.** `lib/audit.ts` escribe
  `(tx ?? prisma).auditEvent.create(...)`. Un nombre suelto no lo ve, y el
  archivo entero salía con cero operaciones — mientras el documento lo citaba
  como una de las verificadas a mano. En todo el árbol hay **una** coincidencia
  de `).modelo.metodo(` y es esa, así que aceptarla no trae ruido.

Las siete operaciones recuperadas cayeron en clases ya autorizadas —cinco
`guardia directo`, dos `acotado por construcción`—: **el arreglo no destapó
ningún agujero de autorización, destapó un recuento corto.** Conviene decirlo
así y no dramatizarlo.

Es la misma lección del día por octava vez, ahora dentro del propio detector:
**se reconoce una forma escrita, no una propiedad.** Y la forma en que falla
importa — descartar en silencio es peor que clasificar mal, porque «sin
clasificar» tiene quien lo mire y lo descartado no aparece en ninguna parte.

## El cajón «depende del llamador» ya no es una foto

Hasta el 2026-08-31 estas 19 se verificaron a mano una vez y **nada detectaba
que el conjunto cambiara**. Una operación nueva sin principal caía aquí y nadie
volvía a mirarla.

Comprobado por mutación, no por argumento: añadir

```ts
export async function fugaDePrueba(lotId: string) {
  return prisma.lot.findUniqueOrThrow({ where: { id: lotId } });
}
```

a `lib/traceability/lots.ts` —un archivo **ya inventariado**, así que el guardia
de imports calla— pasaba la compuerta en verde, con las doce pruebas pasando.

Desde hoy las 19 están fijadas en `acceso-a-datos.allowlist.json` con su razón y
su fecha de verificación, y el test falla en tres direcciones, las tres
comprobadas por mutación:

| Mutación | Veredicto |
|---|---|
| Operación nueva sin principal en archivo ya inventariado | **falla** |
| Entrada fijada que ya no depende del llamador (podredumbre) | **falla** |
| Entrada sin razón escrita | **falla** |
| Árbol limpio | pasa |

Lo que sigue **sin** demostrarse es lo de siempre, y conviene no confundirlo con
esto: que el guardia del llamador sea *el debido*. Aquí sólo se asegura que
nadie entre en el cajón sin que un humano lo mire y lo firme.


## Lo que encontró la revisión independiente (2026-08-31)

Rechazó las afirmaciones de cobertura dos veces. La primera vez acertó en dos de
tres hallazgos; ambos
comprobadas por mutación antes de creerlas, y ambas cerradas.

**1 · Una consulta delegada a un ayudante privado desaparecía entera.** Una
función exportada que delega todo su acceso en un ayudante no exportado del
mismo archivo no aparecía: ni ella ni el ayudante. `modelos.length === 0`, y la
compuerta en verde. Era el **mismo modo de fallo** que `findUniqueOrThrow`, que
se creía cerrado ese mismo día, sobreviviendo en otra forma.

Ahora el cuerpo de una operación exportada absorbe el de los ayudantes privados
que llama, transitivamente, y un ayudante con acceso al que no llega ninguna
exportada se emite como operación propia.

Un efecto secundario que merece decirse: `addToCart()` pasó de «sin patrón» a
**acotado por construcción**, porque la absorción trajo el
`where: { userAccountId }` de `getOrCreateActiveCart()`. Lo que antes era una
razón escrita a mano ahora lo demuestra la estructura. De tres excepciones
anotadas quedó **una**.

**2 · Los guardias se reconocían por nombre suelto, sin identidad de archivo.**
`guardanDirecto` era un `Set` global: una función homónima de un guardia de
cualquier otro archivo promovía la operación a «guardia directo» — justo la
transición que el detector de podredumbre da por buena.

Ahora un guardia cuenta si el archivo **lo declara o lo importa**. Limitarse al
propio archivo era demasiado estricto y degradaba `getLotReport()`, que delega
en `getLotDetail()` importado de `./lots`; la conciencia de `import` es lo que
pedía la propia revisión.

**3 · Rechazado: una validación de Persona supuestamente retirada.** No existió.
El paquete de revisión se armó con `git diff origin/main..HEAD`, que compara los
dos extremos, y presentó como bajas de este cambio 85 líneas que **otra sesión
había añadido** en `main` (PR #98). El revisor gastó un hallazgo entero en una
regresión fantasma, y su recomendación —«restaurar la comprobación»— habría
borrado un arreglo real de otro. Corregido en `tools/pack-for-review.sh`.

### Lo que sigue abierto, y se comprueba que sigue abierto

Un nombre con forma de guardia basta. Comprobado por mutación:

```ts
function requireFakeAccess(_x: string) { return true; }
export async function fugaPorConvencion(x: string) {
  requireFakeAccess(x);
  return prisma.lot.findUniqueOrThrow({ where: { id: x } });
}
```

sale como **guardia directo** y la compuerta pasa en verde. `GUARDIAS` reconoce
`require\w*(Access|Admin|Override)` como convención deliberada, y cerrarlo exige
resolver el símbolo hasta el servicio de autorización de verdad. No se hace
aquí. Se deja escrito, con la mutación que lo demuestra, para que nadie lea
«208 operaciones inventariadas» como «208 operaciones autorizadas».

> Medición local del 2026-10-07: 626 operaciones en 170 archivos. El informe de preparación ahora llama directamente a `requireLotAccess` para cada código relacionado: 398 guardias directos y 59 transitivos; total sin cambio. Esta medición corresponde a esta rama, no a main.
