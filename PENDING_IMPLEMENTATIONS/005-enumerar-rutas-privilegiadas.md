# 005 · Probar la frontera de RBAC

**Estado: la propiedad que faltaba YA TIENE MECANISMO, y el primer dominio está
declarado** — #639, 2026-10-04, decisión de Daniel. Desde el 2026-10-11 están
declarados los cinco dominios medidos (lote, ubicaciones, equipos, especímenes y muestras), tus veredictos
quedaron **decididos el 2026-10-12**, el defecto de muestras está construido (PR apilado sobre el #714) y
**la compuerta por acción está construida desde el 2026-12-25**: falla si una operación escribe en un
modelo gobernado pidiendo sólo ver, hasta donde el analizador alcanza (sus límites, en la cabecera de
`scripts/inventario/flujo.mjs`). Sigue abierto que la acción de escritura sea *la* debida, y que se pida
sobre el objeto que de verdad se escribe.

Lo que había antes demostraba tres propiedades. La cuarta —que el guardia sea *el
debido*— está en la sección «El guardia debido, 2026-10-04».

## Lo que sí queda demostrado

**1 · Higiene del router** (2026-08-28). Las 50 entradas se declaran en
`scripts/rutas-declaradas.mjs`; `npm run check:rutas` falla ante una sin
declarar, una declarada que ya no existe, o código que contradice lo declarado.
`respuesta-anonima.mjs` contrasta 26 rutas estáticas contra el despliegue.

**2 · Un acceso crudo nuevo no aparece en silencio** (2026-08-31).
`tests/arquitectura/acceso-a-datos.test.ts` inventaría quién construye o importa
un cliente de base de datos, contra
`docs/arquitectura/acceso-a-datos.allowlist.json`, y falla ante cualquier
entrada nueva. ESLint prohíbe además importar un cliente desde `app/**`, con
cinco excepciones inventariadas y con razón escrita.

Flip-testeado en las cuatro direcciones: un tercer cliente, un import nuevo del
cliente total, un import del cliente restringido desde otro archivo, y un import
desde `app/**`. Los cuatro ponen algo en rojo.

**3 · Una operación nueva que ningún patrón explique tampoco pasa callada**
(2026-08-31). `scripts/inventario-de-acceso.mjs` clasifica **por operación**, no
por archivo: principal, guardia que domina la consulta, y acceso transitivo.
El mismo test lo corre con `--json` y falla si aparece una operación que ningún
patrón explica y que no esté justificada en el inventario. Dos comprobaciones lo
acompañan: que el inventario de excepciones **no nombre** operaciones que ya se
explican (detector de podredumbre), y que cada excepción **diga por qué**.

Medido el 2026-08-31, tras arreglar el detector y atender la revisión
independiente: **208 operaciones** sobre 53 archivos. Tres no las explica ningún patrón, y las tres están inventariadas con
su razón:

| Operación | Razón inventariada |
|---|---|
| `lib/auth/config.ts:authConfig` | Es la configuración de Auth.js: el propio flujo de autenticación, previo a que exista sesión. Exigirle un guardia sería imposible de satisfacer |
| `lib/commerce/cart.ts:addToCart` | Lee la variante aplicando la misma puerta pública que `lib/discover/service.ts`, y escribe el carrito del propio titular, identificado por el `userAccountId` que recibe |
| `lib/rbac/admin.ts:listScopeChoices` | No recibe principal. La llama `app/admin/users/page.tsx`, que antes hace `requirePermissionAdmin` |

El inventario emite **seis clases**, no una, porque hay seis formas distintas de
autorizar en este código:

| Clase | Operaciones |
|---|---|
| guardia directo | 151 |
| acotado por construcción | 23 |
| depende del llamador — **fijadas**, ver abajo | 19 |
| público por diseño (`PUBLIC_WHERE`, ADR-024 §3) | 10 |
| previo a la sesión | 4 |
| recibe principal, sin guardia visible | 1 |

Hay un séptimo patrón que **el inventario no puede emitir porque no está en el
código**: la frontera del camino de IA es una concesión de base de datos —el rol
`ai_service` de `aiPrisma`— y ninguna lectura del árbol de fuentes la vería.

**4 · El cajón «depende del llamador» ya no es una foto** (2026-08-31). Las 19
operaciones que no reciben principal están fijadas en el allowlist con razón y
fecha; el test falla si aparece una nueva, si una fijada deja de aplicar, o si
alguna se queda sin razón. Las tres direcciones comprobadas por mutación.

Antes de esto, añadir una consulta sin guardia a un archivo **ya inventariado**
pasaba la compuerta en verde — comprobado, no supuesto.

Y el detector que sostiene todo esto tenía un defecto que se descartaba
operaciones **en silencio**: `findUniqueOrThrow` no casaba con la enumeración de
métodos, y trece archivos la usan. Siete operaciones no existían para el
inventario. Al recuperarlas cayeron todas en clases ya autorizadas: era un
recuento corto, no un agujero. La historia entera está en
`docs/arquitectura/inventario-de-acceso.md`.

## Lo que NO demuestra, y hay que decirlo

- **Que la autorización sea correcta.** Un `requireLotAccess` con el permiso
  equivocado pasa igual. Esto inventaría *que hay* un guardia y cuál domina la
  consulta, no *que sea el guardia debido*. Es el hueco grande que queda.
- **Detección por tipo y por forma, no por comportamiento.** Un archivo que
  reciba el cliente con otro tipo —`typeof prisma`, un alias— no lo vería. Es el
  límite de siempre, y el que más veces ha mordido: se reconoce una forma
  escrita, no una propiedad.
- **Qué hace un receptor con la transacción que recibe.** Desde 2026-08-31 se
  inventaría **quién** puede recibir un `Prisma.TransactionClient` —hoy dos,
  `lib/traceability/balance.ts` y `lib/audit.ts`—, que pueden consultar
  cualquier cosa con el `tx` que les pasan sin importar ningún cliente. Sus
  operaciones sí entran en el inventario; lo que no se comprueba es que el
  llamador que abrió la transacción hubiera autorizado *ese* alcance.
- **La excepción que queda está justificada, no arreglada.** Justificar no es
  cerrar: son decisiones tomadas en voz alta, que es lo único que se pedía.

## El intento que se rechazó, para que nadie lo repita

Se planificó un `AuthzContext` universal: un tipo que sólo devolviera el
servicio de autorización, exigido por un envoltorio del cliente, con un
centinela `AUTHZ_DEFERRED` para la deuda — copiando ADR-062. **La revisión
independiente lo rechazó en compuerta 2**, antes de escribir código: «el coste
no vale la garantía obtenida».

Tenía razón, y su hallazgo principal fue un fallo de medición mío:

- **Se me escapó un segundo cliente entero.** `lib/ai/db.ts` exporta `aiPrisma`,
  y mi grep buscaba `prisma\.` en minúscula, que no aparece en `aiPrisma.`.
- **La unidad correcta es la operación, no el archivo.** El inventario por
  operación (punto 3) nace de esa corrección.
- Al comprobarlo apareció un patrón que ninguno de los dos tenía: **la frontera
  del camino de IA está en la base de datos**, no en el código — rol
  `ai_service`, `INSERT`+`SELECT` sobre `ai.recommendation` y nada más
  (AI_GOVERNANCE.md §3, ADR-033). Un `AuthzContext` habría envuelto en ceremonia
  el único camino ya protegido mejor que cualquier tipo.

## Lo que haría falta para cerrarlo del todo

Queda **una** propiedad, y es la cara: que el guardia que domina cada operación
sea *el debido*. Eso no lo da ningún inventario, porque no es una forma que se
pueda reconocer — hay que decir, por dominio, qué permiso corresponde a qué
dato, y comprobarlo.

El camino que el terreno sugiere es **capacidades estrechas por dominio**, o
repositorios que lleven el scope dentro de sus métodos, de modo que la pregunta
«¿el permiso correcto?» se conteste en un sitio por dominio y no en 194.
**Un token universal para todo Prisma no basta**, y eso ya está comprobado sobre
el terreno en vez de supuesto.

No hace falta hacerlo entero de una vez: por dominio, empezando por el de más
consecuencia, es una progresión legítima.

---

## El guardia debido — 2026-10-04, el primer dominio

Esta ficha decía que la propiedad que le quedaba *«no lo da ningún inventario,
porque no es una forma que se pueda reconocer — hay que decir, por dominio, qué
permiso corresponde a qué dato, y comprobarlo»*. Eso es exactamente lo que se
hizo: **decirlo** en `docs/arquitectura/permiso-por-dominio.json` y
**comprobarlo** en `tests/arquitectura/el-guardia-es-un-simbolo.test.ts`.

**Y respeta el rechazo de esta misma ficha.** El `AuthzContext` universal cayó en
compuerta 2 por coste; esto es la otra vía que ella sugiere — por dominio,
empezando por el de más consecuencia, y **sin tocar una línea de ningún
servicio**, así que no puede romper nada en producción.

### Por qué ahora se puede medir, y antes no

El permiso que exige una operación se resuelve **por símbolo**, no por el nombre
del guardia: el tercer argumento de
`can(userAccountId, action, resourceType, …)`, propagado desde el envoltorio que
lo pasa. Eso lo trajo el **escalón 2 de la ficha 007**, hecho el mismo día.
Medido: de las **109** llamadas al `can` real, **103 pasan el `resourceType`
literal** (94 %), y sólo 6 de 83 unidades pasan más de uno.

### Lo medido, dominio del lote

```
15 modelos gobernados · 118 operaciones los tocan · 89 con clase de guardia
   72 exigen «lot»
   17 usan otro permiso  →  las 17 declaradas, una a una, con razón y veredicto
```

| veredicto | cuántas |
|---|---|
| ~~PROPUESTO DEFECTO~~ → **arreglados el 2026-10-04** | **2** |
| propuesto legítimo | 14 (uno con una nota) |
| legítimo por construcción | 1 |
| **confirmadas por Daniel** | **0 — a propósito: son juicios suyos** |

**Los dos defectos propuestos son la misma forma**, y por eso van juntos:
`completeExternalCoffeeOrigin` (`samples.ts`) y `recordWashMedium`
(`treatments.ts`) autorizan sobre el ámbito de **otra** cosa —la muestra, el lote
de tratamiento— y después leen un lote cuyo id **lo da quien llama**, sólo para
comprobar que existe. **No filtran datos** (el valor se descarta) pero
**escriben el enlace**: con permiso sobre tu muestra puedes atarla a cualquier
lote de la base, incluido uno que no puedes ver, y la trazabilidad de ese lote
queda con algo colgado que su dueño no autorizó.

Las legítimas son tres patrones, y conviene nombrarlos porque se repiten: leer el
lote para **sacar su ámbito** y autorizar sobre ese ámbito (cinco); el lote lo
**crea** el otro dominio (`recordApiaryHarvest` hace `tx.lot.create` bajo la
colmena que ya autorizó); y el modelo es **compartido de verdad** (el origen de
una cosecha es dato del lote *y* de la parcela).

### La compuerta cazó dos errores de su propia declaración en la primera corrida

Es el mejor estreno que puede tener un guardia, y las dos van escritas **dentro**
de la declaración porque la forma reincide:

1. Declaré `lotClassification`, `lotStorageMove` y `greenSample` como modelos
   gobernados. **No existen**: me los inventé leyendo la prosa de esta ficha. La
   compuerta exige ahora que cada modelo declarado exista en `prisma/schema.prisma`.
2. Saqué la lista con un `grep '^model (Lot|Harvest|…)'` y **el prefijo barrió de
   más**: `harvestContainer` cuelga de `ApiaryHarvestEvent` —son los baldes y
   tambores de una cosecha de **miel**— y sólo `lib/apiary/*` lo toca. Lo que
   decide no es el nombre del modelo: es su relación.

### Los cuatro flip-tests

Cada aserción tiene el suyo, y cada uno tumba **exactamente la suya** por su
nombre: quitar una excepción declarada, añadir una **fantasma**, declarar un
modelo **inventado**, y —el que de verdad importa— **código nuevo** que toca el
lote autorizando con `sensory`. El cuarto se rehízo porque la primera versión
**no compilaba**, y una mutación que no compila prueba menos de lo que parece: la
buena compila (`tsc` 0), el inventario la clasifica «guardia directo» con
`modelos=["lot"]`, y la compuerta la caza.

### Los dos defectos, arreglados el 2026-10-04

Daniel los confirmó y se arreglaron **con prueba en rojo primero**, cada una con su
control —un rechazo puede venir de que el actor no pueda citar **ningún** lote, así
que cada prueba comprueba también que la cita legítima **sí** funciona—:

| operación | el arreglo | su guardia |
|---|---|---|
| `completeExternalCoffeeOrigin` | `requireLotAccess(userAccountId, "view", [lot])` sobre el lote que cita | `tests/traceability/loteCitadoExigeSuPermiso.test.ts` |
| `recordWashMedium` | el lote citado tiene que estar en el **mismo proyecto** que el lote de tratamiento | `tests/research/ro1.test.ts` |

**Por qué dos arreglos distintos, y no es inconsistencia.** El actor del primero es
un `Farm Operator`, que **tiene** `lot:view`, así que exigirlo es gratis y es el
cierre completo. El del segundo es un `Research Lead`, y medido el 2026-10-04 ese
perfil **no tiene ningún permiso de `lot`** —sólo `research:*` y
`classification:*`—: exigir `lot:view` ahí rompería `mosto_de_otro_lote`, que es
una función deliberada, y obligaría a conceder un permiso nuevo a los perfiles de
investigación. **Eso es una decisión de Daniel, no un arreglo.** La regla del
proyecto cierra «cualquier lote de la base» sin tocar el modelo de permisos,
porque la autorización de research ya es por proyecto. Si prefiere la vía fuerte,
el cambio está escrito en la declaración: conceder `["lot", "view"]` a
`Research Lead` y `Research Contributor`, más una siembra.

**Y una trampa de carril que casi deja los dos guardias sin ejercer.** La primera
versión de la prueba del primero fue a `s1.test.ts`, donde viven las demás pruebas
de esa operación — y **ese archivo está en el grupo `datos-reales`, que CI no
corre**: necesita el backup restaurado. Una prueba escrita ahí no se ejecuta nunca.
Las dos viven ahora en el grupo `base-sembrada`, y se verificó corriendo el carril
entero: 207 archivos, 2576 pruebas, salida 0.

### Lo que sigue abierto

- **Tus veredictos: DECIDIDOS el 2026-10-12**, de uno en uno por patrón. Esta viñeta decía «tus doce
  veredictos restantes», todos con `confirmado_por_daniel: false`. Hoy no queda ninguno sin decidir:

  | | cuántos |
  |---|---|
  | legítimos, confirmados | **26** (los 12 del lote, 9 de ubicaciones, 1 de equipos, 3 de especímenes, y `recordMeasurement`) |
  | **defectos** confirmados | **5**, todos de muestras: ver abajo |
  | confirmados antes (`recordWashMedium`, 2026-10-04) | 1 |

  Con los veredictos, Daniel pidió tres arreglos pequeños, hechos en el mismo #714:
  - **`opcionesParaInspeccion` filtra en la consulta**, en vez de leer la tabla entera de lotes y
    descartar después. Lo guarda `tests/traceability/opcionesDeInspeccion.test.ts`.
  - **El hueco de `recordMeasurement`, cerrado** (abajo).
  - **El comentario de `posicionDeBandeja`**, que decía que la llamaba `bandejasDeCorrida`.

  **Los 5 defectos de muestras** son `getLotDetail`, `listGreenSamplesForRoast`,
  `recordRoastSession`, `inspeccionesParaMedicion` y `correctMeasurement`. Hoy leen o escriben
  muestras sólo con el permiso del lote, y Daniel decidió que **deben exigir `sample`**:
  - leer, `sample:view` **o** `sample:manage`;
  - escribir, `sample:manage`.

  Lo de «o»: aquí `manage` no implica `view` (`lib/rbac/catalog.ts:98`), y Farm Manager y Farm
  Operator sólo tienen `sample:manage`. Exigir `view` les habría quitado ver las muestras que ellos
  mismos toman. Quien no tenga ninguno de los dos verá la ficha del lote **sin muestras**. Medido
  sobre el catálogo: el único perfil que pierde algo es **Project Viewer**, que tiene `lot:view` y
  ningún permiso de muestras.

  **Construido el 2026-10-12, en el PR apilado sobre el #714.** `requireSampleAccess` pasa de `samples.ts`
  a `lots.ts`, junto a `requireLotAccess`, con un predicado `puedeVerMuestra` que acepta ver o gestionar.
  Las tres lecturas filtran y las dos escrituras exigen `sample:manage`. Al exigirlo, la compuerta nombró
  las cinco excepciones como sobrantes, y se borraron: en el dominio `sample` queda sólo `recordMeasurement`.
  Lo guarda `tests/traceability/permisoDeMuestras.test.ts`. Usa un Farm Operator al que un override le quita
  `sample:manage`, porque ningún perfil del catálogo tiene `lot:manage` sin él. Con el código anterior caían
  exactamente las cinco filas de rechazo y del visor. Flip: quitar cada guardia tumba sólo su fila, y un
  predicado que aceptara sólo `view` tumba las tres lecturas de los gestores.

  **Dos cosas que esa primera versión dejó fuera, medidas el 2026-12-15 sobre el árbol unido con `main`.**
  La ficha seguía diciéndole al visor «Aún no se han tomado muestras de este lote» ante una lista que el
  filtro dejaba vacía aunque el lote las tuviera: `getLotDetail` devuelve ahora `puedeVerMuestras` y la
  ficha y el informe no pintan la sección sin él (la misma convención que `harvestSources`). Y las
  «muestras pendientes de cata» de `/lots` (`getActiveOperations`) leían las muestras sólo con la
  visibilidad del lote, así que el visor veía sus códigos: ahora filtran por el permiso de muestras
  **dentro de la consulta**, antes del tope de 50. Esa operación pasó de «acotado por construcción» a
  «guardia transitivo» y entró en el dominio `lot` como excepción **sin confirmar por Daniel**
  (`docs/arquitectura/permiso-por-dominio.json`): lo único que el analizador le resuelve es `sample`.
  Lo guardan `permisoDeMuestras.test.ts` y `muestrasOcultasEnLaFicha.test.ts`.
- **Los otros dominios.** Desde el 2026-10-11 están los cinco que la medición proponía: lote,
  ubicaciones, equipos, especímenes y muestras. No queda ninguno pendiente por volumen. Los permisos
  que no tienen dominio (`apiary`, `research`, `sensory`, `field_report`…) son trabajo nuevo, no
  esta lista.

  **Los veredictos de los cinco dominios** se decidieron el 2026-10-12; el reparto está en la viñeta
  de arriba.

  **Esta viñeta decía que añadir el siguiente «no toca la compuerta», y era falso.** La compuerta
  leía sólo `declaracion.dominios[0]`. Medido al declarar `location`: con la versión vieja, quitarle
  una excepción dejaba las 12 pruebas en verde. Ahora un `describe.each` recorre todos, y una
  prueba impide que un modelo tenga dos dominios.

  **El dominio de ubicaciones, opción B** (decisión de Daniel, 2026-10-11): los 13 modelos de datos
  que se registran SOBRE una ubicación (suelo, muestras foliares, rejilla de la parcela, siembras,
  biocarbón, regla de trampas, rutinas de lugar). 48 operaciones con guardia, 39 exigen `location`
  y **9 son tus veredictos nuevos**, todos «propuesto legítimo», en tres patrones:

  | patrón | cuántas |
  |---|---|
  | trabajo de campo con `lot` sobre la misma parcela (el Farm Operator no tiene `location:manage_attributes`) | 5 |
  | investigación con `research:execute_protocol` sobre el mismo bloque | 2 |
  | trampas, con su permiso de especimen | 2 |

  Donde quien llama nombra un bloque, el código comprueba que sea de esa parcela (leído en las tres).
  Una nota en `applyAmendment`: la respuesta distingue un id de biocarbón ajeno de uno inexistente.

  **El modelo `location` mismo queda fuera, a propósito.** Lo tocan 106 operaciones con guardia y
  59 exigen otro permiso, casi todas lecturas de contexto. Quién ESCRIBE una ubicación con el
  permiso equivocado lo vería la compuerta por acción de abajo, que es decisión tuya.

  Flip, con el JSON mutado y el sha distinto en cada vuelta:

  | mutación | cae, por su nombre |
  |---|---|
  | quitar la excepción de `createTrap` | «toda operación del dominio exige su permiso», del dominio `location` |
  | una excepción fantasma | «ninguna excepción declarada sobra» |
  | un modelo inventado | «la declaración nombra un dominio con modelos» |
  | `plotBlock` también en el dominio del lote | «ningún modelo lo gobiernan dos dominios», y el dominio del lote |

  **El dominio de equipos, el núcleo** (decisión de Daniel, 2026-10-11): 9 modelos (el aparato, sus
  traslados e informes de estado, el catálogo de modelos con su ficha técnica, y los cuatro de
  verificación de instrumentos). Las bandejas de secado quedan fuera: son tan del lote como del
  equipo y añadían cuatro excepciones que exigen `lot`. 42 operaciones con guardia, 41 exigen
  `equipment` y **una** es tu veredicto: `posicionDeBandeja`, «propuesto legítimo, sin llamador de
  producción». Sólo la usa una prueba, y su comentario dice que la llama `bandejasDeCorrida`, que ya
  no es cierto. Queda señalado en la declaración, sin tocar el código.

  **Y destapó un punto ciego del resolvedor, arreglado el mismo día.** Ocho de esas 41 salían «sin
  permiso resuelto»: `lib/equipos/modelos.ts` autoriza con `const GESTIONAR = { resourceType:
  "equipment", action: "manage" }` pasado a `requireCatalogoAccess`, y `simbolos.mjs` sólo leía un
  literal en el tercer argumento de `can`. Habrían sido ocho excepciones falsas. Ahora lee:
  - una constante objeto, y un objeto literal en línea, pasados a una función que autoriza;
  - `CONSTANTE.resourceType` dentro de `can`.

  Un `let` o un parámetro no se leen. Sobre el árbol: **10 operaciones ganan `equipment`, ninguna
  pierde nada**, y las de guardia sin permiso resuelto bajan de 28 a 18. Las 18 que quedan son de
  `lib/partner/workspace.ts` (6), `lib/sensory/*` (8), `lib/catalogos/propiedad.ts` (3, que reciben
  el permiso por parámetro) y `app/my-nectar/page.tsx` (1), por otras causas, sin mirar todavía.

  `tests/arquitectura/resolvedor-de-permisos.test.ts` lo prueba con entradas escritas a mano en un
  proyecto de juguete, no sólo contra el árbol. Flip:

  | mutación del resolvedor | cae, por su nombre |
  |---|---|
  | quitar la exigencia de `const` | «NO se lee: un `let`» |
  | contar el objeto aunque la función no autorice | «NO se lee: una constante pasada a una función que NO autoriza» |
  | no leer ningún objeto | las tres filas «se lee», y el dominio de equipos |

  **Especímenes y muestras** (decisión de Daniel, 2026-10-11), con la compuerta pidiendo ahora «no
  vacío» en vez de «más de 5 modelos y más de 20 operaciones», que eran las cifras del lote:

  | dominio | modelos | con guardia | exigen su permiso | tus veredictos |
  |---|---|---|---|---|
  | `specimen` | `specimen`, `specimenObservation` | 16 | 13 | 3 |
  | `sample` | `sample`, `samplingEvent`, `externalCoffeeOrigin` | 16 | 10 | 6 |

  La lectura de ambiente a mano usa `sample:manage`, pero es un dato del ambiente y queda fuera.

  **Un hueco latente en `recordMeasurement` — CERRADO el 2026-10-12, por decisión de Daniel.** Ahora
  exige que la muestra sea del lote (`sample_not_of_lot`), y lo guarda
  `tests/traceability/medicionDeMuestraDelLote.test.ts`, que caía con el código anterior: la medición
  con la muestra ajena **se guardaba**. Lo que decía antes: si llegan `lotId` y
  `sampleId` a la vez, `requireLotAccess` recibe los dos ámbitos y sale bien con el **primero** que
  pase, y nada comprueba que la muestra sea de ese lote. Con permiso sobre tu lote se colgaría una
  medición de una muestra ajena. Es la forma de los dos defectos del dominio del lote. **No es
  alcanzable hoy**, leído y no ejecutado: ninguna acción manda `sampleId`. El arreglo es el que ya tiene
  `recordRoastSession`: exigir que la muestra sea de ese lote (`sample_source_lot_mismatch`).

  Flip: vaciar el dominio de especímenes tumba «no vacío» (y «ninguna excepción sobra»); quitar la
  excepción de `recordMeasurement` tumba el dominio de muestras.
- **El `action`: medido el 2026-10-04, y NO hay defecto vivo.** Esta viñeta decía
  «hoy no está medida»; ya lo está, y el resultado es un cero con su flip detrás.

  La forma medible del permiso equivocado es **escribir un modelo del dominio
  exigiendo sólo `view`**: `view` es inequívocamente un permiso de lectura, así
  que no hace falta discutir el vocabulario para que el cruce signifique algo. La
  sonda cruza, por unidad, el `action` que exige —2.º argumento de `can`,
  propagado desde el envoltorio igual que el `resourceType`— contra los métodos
  de Prisma que la unidad llama sobre los 15 modelos que el dominio gobierna
  (`create|createMany|createManyAndReturn|update|updateMany|updateManyAndReturn|upsert|delete|deleteMany`).

  Lo medido, sobre 591 archivos y **19.997 llamadas con el 100 % resueltas**:

  | | |
  |---|---|
  | unidades que escriben un modelo del dominio | **23** |
  | de ellas, exigen una acción de escritura | **19** |
  | **exigen sólo `view` y escriben** | **0** ← el defecto, ausente |
  | sin acción medible (auxiliares de transacción) | 4 |
  | subiendo a las **raíces** de esas 23 escrituras | **28**, y las **28** exigen una acción de escritura |

  **El flip dice que ese cero mide.** Mutando una sola línea —`drying.ts:57`,
  `requireLotAccess(userAccountId, "manage", …)` → `"view"`, con el sha del
  archivo distinto antes y después y el archivo compilando— el cruce pasa de
  **0 a 1** y **nombra la unidad** (`startDryingRun`), y la columna de al lado
  cae de 19 a 18 y las raíces buenas de 27 a 26. Restaurado al sha original.

  **Y destapó un punto ciego del instrumento que hay que llevar dentro si esto
  se convierte en compuerta: el valor por omisión de un parámetro.** Sin
  resolverlo, la medición da **una** raíz sin acción de escritura —
  `app/actions/bandejasDelSecado.ts:bajarBandejaAction`— que **no es un defecto**:
  autoriza por `corridaConPermiso`, cuya firma es
  `(userAccountId, dryingRunId, accion: "manage" | "view" = "manage")`, y
  `bajarBandeja` la llama con dos argumentos. El literal vive en la firma, no en
  la llamada. Resolviéndolo —símbolo del `Identifier` → declaración de parámetro
  → `initializer` literal— el falso positivo se cierra **exacto**: raíces sin
  acción de escritura **1 → 0**, y lo único que se mueve es un sitio de guardia
  (315 → 316). Es decir: el mecanismo es limpio y **no necesita lista de
  excepciones**, pero sólo si resuelve omisiones. Sin eso nace con un falso
  positivo, que es como se enseña a ignorar una línea roja.

  **Lo que sigue sin medir, y es el nivel siguiente:** que la acción de escritura
  sea *la* debida — `edit` donde correspondía `manage`, `submit_data` donde
  correspondía `manage`. El cruce de arriba sólo distingue permiso-de-lectura
  contra operación-de-escritura. Y la partición lectura = {`view`, `export`} del
  vocabulario de 35 acciones del catálogo es **mía, no tuya**.

  **CONSTRUIDA como compuerta el 2026-12-25** (decisión de Daniel del 2026-10-12):
  `escriturasSinPermisoDeEscritura`, en `scripts/inventario/flujo.mjs`, y su prueba «toda escritura
  del dominio la cubre un permiso de escritura», en `tests/arquitectura/el-guardia-es-un-simbolo.test.ts`.
  Corre en los cinco dominios y no tiene lista de excepciones.

  **No salió de los tres cambios que esto anunciaba.** La primera versión propagaba la acción como el
  recurso y miraba los antepasados de cada `can`, y dos revisiones le encontraron caminos que no veía.
  La que quedó recorre el código como corre, sentencia a sentencia, y apunta en cada escritura qué
  está ya garantizado: la cubre su propia unidad o **todos** sus llamadores. La regla y lo que no ve,
  medido, están en la cabecera de `flujo.mjs`.

  El análisis carga sólo `app/`, `lib/` y las declaraciones globales: con todo lo que lista
  `tsconfig.json` no cabía en el montón por defecto de Node en una máquina de 8 GB (medido el
  2026-12-26; la salida del análisis completo sale igual, byte a byte, de las dos formas).

  Medido sobre el árbol el 2026-12-25, y repetido el 2026-12-26 con el mismo resultado, rebajando cada
  acción a `view` de una en una:

  | | |
  |---|---|
  | operaciones que escriben un modelo gobernado | **76** |
  | acciones de escritura, escritas como literal, debajo de ellas | **48** |
  | rebajarlas pone algo en rojo | **46** |
  | no pone nada en rojo | **2** |

  Y con ediciones de código real sobre copias, que compilan: **7 inseguras** (escribir antes del
  guardia, quitarle el `await`, quitar el de una rama, ver en vez de gestionar, un ayudante privado
  que escribe antes, un escritor pasado a `.map()` desde una operación que sólo pide ver) salen en
  rojo, y **3 seguras**
  (salida idempotente antes del guardia, `if/else`, mover la escritura a un ayudante) en verde.

  Las dos que sobreviven se leyeron:
  - `override_balance` (`lots.ts`, `requireBalanceOverride`) es un permiso **además** del `manage` que
    ya cubre la escritura, así que rebajarlo no destapa nada.
  - `roasting.ts` pide `sample:manage` al tostar desde una muestra, pero no escribe ningún modelo del
    dominio `sample`: la compuerta no lo juzga. Lo guarda `tests/traceability/permisoDeMuestras.test.ts`.

  `tests/arquitectura/resolvedor-de-permisos.test.ts` la prueba con casos escritos a mano en un proyecto
  de juguete —`mal_…` tiene que salir en rojo y `bien_…` en verde—, porque el árbol no contiene las
  formas que rompen un analizador. Cada regla se quitó de una en una y cayó su caso por su nombre.

  Se revisó cuatro veces (Sonnet sobre la versión de antepasados; Codex y Sonnet sobre la de caminos;
  y Codex otra vez sobre lo que quedó, el 2026-12-25). La última encontró 14 formas que salían en verde
  sin deberlo, 5 en rojo sin motivo y una escritura que el inventario no veía (`modelo["update"](…)`).
  Cada una tiene su caso en la prueba. **Lo arreglado después de esa revisión no tuvo revisor nuevo.**
