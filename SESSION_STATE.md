# Estado — Néctar Nómada OS

Dónde está el proyecto. Cómo se construye está en `CLAUDE.md`; son archivos
distintos a propósito. El registro largo de decisiones es
`docs/architecture/DECISIONS.md` (ADR-001 … ADR-103) y **no** se duplica aquí.

**Presupuesto: ≤450 líneas y <20.000 tokens.** Lo hace cumplir
`npm run check:state` y el test `tests/session-state-budget.test.ts`, no esta
frase. Pasado ese punto una lectura devuelve solo el principio **y reporta
éxito**. Lo viejo se va a `docs/SESSION_STATE_ARCHIVE.md`, lo más viejo primero.

---

## 1. Decisiones que solo Daniel puede tomar

Correr `bash scripts/open-decisions.sh` al arrancar. Las que sobrevivan van al
**primer mensaje a Daniel, antes de proponer trabajo**.

Convención: **0 = sigue abierta, 1 = cerrada, 2 = no se pudo determinar.**
«No se pudo determinar» nunca se reporta como cerrada. Las cinco pasaron un
flip-test el 2026-08-28, en ambas direcciones.

| Id | Decisión | Por qué es de Daniel | Prueba |
|----|----------|----------------------|--------|
| P-A | Alerta de backup **fuera de esta máquina** — **cerrada el 2026-09-04** | Daniel creó el check en healthchecks.io y puso su URL. Se deja la fila porque **vuelve a abrirse sola** si alguien borra la línea o caduca la cuenta: la alarma depende de un servicio externo que el repositorio no controla | Las **dos** mitades, y la fuente única es `scripts/open-decisions.sh` — no duplicar aquí: código (`ping_health` presente) **y** URL activa en `~/.config/nectar-nomada/backup.env`. Una sola mitad no es una alarma |
| P-B | A qué proyecto apunta el dominio de marca — **cerrada el 2026-08-28** | Decisión de Daniel. Se deja la fila porque vuelve a abrirse sola si el dominio volviera a este proyecto | `curl -s -L https://www.nectarnomada.com/ \| grep -q 'href="/login"'` |
| P-C | Quiénes reciben correo y, con él, acceso | Casi nadie en la base tiene correo; sin correo no hay contraseña. Hoy solo Daniel y José. Quién entra no lo decide el sistema | `! grep -qi "correos de las personas" docs/architecture/DECISIONS.md` |
| P-D | Nombres y roles de la **familia Huerbsch** — **cerrada el 2026-08-29** | La premisa era falsa: sí están en la base desde A7 — Bob (copropietario), Sherry (copropietaria) y Chris (representante familiar), con membresías reales. Faltaba el ADR, que es lo único que la prueba mira. Ver ADR-106 | `! grep -qi "huerbsch registrada" docs/architecture/DECISIONS.md` |
| P-F | Revisar las guías de `docs/dominio/` que quedan: **Varroa** y **Meliponini** (ADR-158). Las tres de café están **reemplazadas** por `docs/beneficio/10`–`12`, y el origen de los umbrales quedó decidido en ADR-181 (2026-09-19); selección, balance y enrutamiento de `12` siguen sin revisar | Las redactó un modelo a partir de indicaciones suyas y **esas dos nadie las ha repasado**. Traen umbrales con pinta de norma y frases como «PELIGRO: lave el café de inmediato». Qué respalda él y qué no, no lo decide el sistema | `grep -lq "^  estado    : borrador"` sobre los `.md` de la carpeta; carpeta ausente sale **2**, no cerrada |
| P-G | Quién aparece en «quién lo hizo» de una rutina (PR #435) | Hoy ofrece a todas las personas activas de la plataforma, como inspecciones y trampas: un operario ve nombres de otras organizaciones. Acotarlo por sitio es transversal | `! grep -qiE "^## ADR-[0-9]+.*quién lo hizo acotado"` sobre `DECISIONS.md` |
| P-H | Des-retirar un modelo de equipo (PR #435) | Hoy no se puede y el nombre retirado queda reservado. La acción es fácil; si debe existir, es de él | `! grep -qiE "^## ADR-[0-9]+.*des-retirar modelos"` |
| P-I | Cómo se da de alta un proveedor de equipos (PR #435) | Sólo se eligen organizaciones `supplier` aprobadas, dadas de alta por la vía de organizaciones | `! grep -qiE "^## ADR-[0-9]+.*alta de proveedores"` |
| P-E | Destino de backup fuera de la máquina | *Cerrada hoy* — `NN_BACKUP_DIR` está en `~/.zshrc`. Se deja en la tabla porque vuelve a abrirse sola si alguien lo quita, y porque una tabla donde todo dice «abierta» no demuestra que el mecanismo discrimine | `! grep -q "NN_BACKUP_DIR" "$HOME/.zshrc"` |

**Heredadas de dos entregas archivadas el 2026-10-05**, que seguían abiertas y el histórico no dirige trabajo: si **dos corridas abiertas en una cama** son conflicto de datos y si una receta de fermentación debe **obligar** a medir pH (#603/#605); si la **coordenada de un plantón** exige tablero, los dos puntos sin resolver de tu lego del 2026-10-03 (`docs/superpowers/specs/2026-10-02-forma-del-lote-y-densidad-design.md`), y si el rango de la microparcela sigue «opcional a propósito» o pasa a obligatorio como pide #621 §3.2.

**Heredada de la entrega archivada el 2026-10-10** (el cierre y la alarma de backup, #659–#666): **borrar la data**. Había punto de restauración verificado el 2026-10-06 —PASS, 216 tablas y 15.315 filas idénticas—, y la recomendación era dejar `core.user_account` fuera, porque borrar cuentas pone a NULL, en silencio, el actor de 4.922 filas de auditoría. Nada en el repositorio dice que se haya hecho; el detalle está en `docs/SESSION_STATE_ARCHIVE.md`.

**P-C y P-D no cambian ningún artefacto por sí solas.** Su veredicto aterriza
en un ADR de `docs/architecture/DECISIONS.md` que contenga literalmente la frase
de su prueba. Sin ese sitio nombrado, ninguna búsqueda distinguiría «sin hacer»
de «hecho y sin rastro».

---

#### Los seis productos de Finca Rosina: y la dosis en café NO está en sus etiquetas

**CORREGIDO EL 2026-10-01: este bloque pedía «las etiquetas». Llegaron, y el bloqueo es otro.** Las
cuatro que mandó Daniel **no registran café**: Regent (maíz, papa), Abamectin 18 EC y ABAMECTAN 1.8 EC
(frutales y hortalizas). Cero menciones de café, cafeto, broca ni *Hypothenemus*, con control positivo
de que los acentos se leen. Lo literal de cada una, con su procedencia, en
`docs/dominio/fitosanitarios-etiquetas.md`.

**Lo que falta de Daniel, en orden de lo que bloquea más:**

1. **De dónde sale la dosis en café** — de la etiqueta no sale. Si es del técnico, de Anacafé o de la
   práctica de la finca, se registra **con esa procedencia escrita**; lo que no se hace es tomar una
   dosis de alcachofa y escribirla como de café.
2. **Las páginas 2-4 de Bralic**, donde está su tabla. Esta máquina no tiene ninguna herramienta de PDF
   y el visor nativo sólo rinde la primera; los otros caminos devolvieron nada **y su control también**.
3. **Cuál de los DOS productos de abamectina** está en la bodega: sus reingresos son **24 h** y **48 h**,
   que es la diferencia entre dejar entrar a alguien al lote o no. **Para el catálogo ya no bloquea** —el
   2026-10-06 decidiste dar de alta las dos—, pero sigue bloqueando **registrar una aplicación**: ahí hay
   que elegir una, y el reingreso que la pantalla haga valer sale de esa elección.
4. **Las imágenes de Beauveria**, perdidas al compactarse la conversación del 2026-09-30.
5. **Cantidad y lote del fabricante** de los seis, si se quieren registrar EXISTENCIAS. **CORREGIDO EL
   2026-10-06: esta línea decía «no hay camino de catálogo sin existencias», y es falso.** `crearMaterial`
   (`lib/inventario/materiales.ts:131`) crea el material solo, y su comentario dice por qué: «sin identidad
   no hay existencias» — la identidad va primero. Lo que no hay es **pantalla**, así que hoy se hace por
   guion. Dar de alta sin existencias **sigue siendo decisión tuya**, y el 2026-10-06 la tomaste para las
   dos abamectinas: `npm run data:abamectinas` (simula; `-- --apply` escribe).

#### Preguntas tuyas rescatadas de entregas archivadas el 2026-10-04

- **Si dos corridas abiertas en una CAMA son un conflicto de datos.** Para un tanque sí; con varias
  bandejas puede ser lo normal. Hoy el recuento por unidad las marca como conflicto en los dos casos.
- **Si una receta de fermentación debe OBLIGAR a medir pH.** Hoy no obliga.
- **Si la coordenada de un plantón exige tablero**, y los dos puntos del esquema que tu lego del
  2026-10-03 deja sin resolver — en `docs/superpowers/specs/2026-10-02-forma-del-lote-y-densidad-design.md`.
- **Si el rango de la microparcela sigue «opcional a propósito»** (`schema.prisma:941`, su comentario
  en la 923) o pasa a obligatorio como pide el #621 §3.2.

## 2. Lo que se entregó — más nuevo primero

### 2026-11-29 · Parte 2a completa: la receta con pasos gobierna el proceso (#715, #759)

**Dos PR.** #715 (2026-10-12): esquema, vocabulario, autoría y editor. **#759** (2026-11-29, 96 archivos, sin migraciones): abrir un proceso exige receta; el **guardián de pasos** (`lib/recetas/guardian.ts`, §4.2 y §4.4) bloquea `paso_de_otra_receta` y `paso_no_corresponde` y sin paso exige motivo; el avance (§4.3); las lecturas por paso en la cola, el tablero y `compareRunToTargets`; la **receta Libre** al abrir (§5.2) y su parecido; las lecturas de cierre por las cuatro puertas y **convertir** la Libre en receta; los avisos de recepción (§4.5); y las pantallas operativas.
**Auditado antes de fusionar:** AUD-1 (ocho hallazgos y la Parte E) y una segunda tanda de calidad de pruebas —nueve mutaciones que sobrevivían y dos guardias que faltaban—, cada una con su flip por nombre. Fusionado con merge commit (`7a49db39`) bajo el turno; el árbol de `main` quedó idéntico al head medido (`2af406f8`).
**Lo que enseñó:** el único conflicto con `main` fue `docs/arquitectura/inventario-de-acceso.md`, y se resolvió **midiendo la unión** (662 operaciones en 180 archivos, 0 cambios de clase) en vez de sumar las dos prosas. El carril hermético murió con 134 en su propio `typecheck` por el montón de Node; con `--max-old-space-size=4096` pasó (289 archivos). Y Auto-fix no se puede encender desde una sesión en worktree: la app no casa el repositorio con la carpeta.

### 2026-10-11 · Por cookie, una foto de campo ya no queda a nombre de un aparato revocado o inexistente (#718)

`field-media?paso=finalizar` guardaba en `FieldEvent.deviceId` el aparato del cuerpo sin consultarlo. Medido por el `POST` real: uno **revocado** daba 200 y quedaba como autor, y uno **inexistente** reventaba contra `field_event_device_id_fkey` como 500. Hoy `finalizeFieldMedia` lo valida como `pushFieldEvents` (403 `device_revoked` / `device_not_found`, sin `FieldEvent` ni `Asset`), y una prueba compara las dos rutas —estado, error y filas escritas— para cuatro aparatos. Ningún cliente llamaba a field-media por cookie: sólo lo alcanzaba una petición fabricada. Vercel `success`; la ruta no se probó en producción.
**Tu decisión, entre cuatro: «como field-events».** A sabiendas: un aparato **vivo de otra cuenta** pasa por las **dos** rutas —el revisor decía que field-events lo rechaza; medido, no—, porque exigirlo propio rompería la PWA en un navegador compartido (`ensureDeviceId` guarda el id sin atarlo a la persona). Si cambia, en las dos a la vez.
**Lo que enseñó:** el verde del PR era de antes de #717 (CI a las 01:37Z, #717 a las 01:55Z con migración y `pruebas-por-compuerta.txt`): se juntó `main` y se empujó, no se relanzó. Y el primer control de `merge-tree` dio un «1» que era de una **redirección fallida**, no de un conflicto.
**Sigue abierto:** el carril del **token** lo cierran #702/#708/#711, **sin fusionar**. Un `deviceId` que no es UUID da 500 (`P2007`) en las dos rutas; tras revocar, el reintento de una foto ya aceptada da 200 y el de un lote 403; y la comprobación no cierra la carrera revocar/insertar, igual que `pushFieldEvents`.

### 2026-10-09 · ADR-198 completo: un beneficio puede existir sin finca, y `Las Nubes` ya tiene su organización (#672, #684, #687, #692)

**Cuatro PR.** #672 aprobó el diseño (ADR **198**: el 197 lo reservó #675, abierto). **#684**: `crearBeneficio` ya no copia `padre.organizationId` a ciegas y rechaza con `organizacion_requerida`; su test comparaba `null` con `null` porque el fixture creaba el sitio sin organización. **#687**: se crea sin padre diciendo la organización («Sin finca propia» en ajustes); la vista de bandejas acepta organizaciones con `beneficio` sin `site` (su test viejo afirmaba lo contrario y se **reescribió**). **#692**: una finca elige como destino los beneficios de **su organización** aunque no cuelguen de ella; la clasificación del beneficio manda y nunca concede ver sus lotes.
**No hay ámbito de organización en el RBAC**: «quien administra» se deriva de `manage_attributes` + `create_site` sobre una ubicación de esa organización, o plataforma. Quien lo crea sin padre **no lo ve** hasta tener una asignación sobre él mismo; la pantalla lo avisa.
**Producción:** `Las Nubes` (`9495b317…`) tenía `organization_id` nulo y ahora es **Finca Rosina** (`e43fd7ae…`); lo aplicó Daniel con `npm run data:beneficio-organizacion`. La relectura es del propio guion, no independiente.
**Lo que enseñó:** el flip-test destapó un respaldo por ancestros que ninguna prueba ejercía; una prueba mía suponía que el Farm Operator no tiene `lot:manage` sobre la finca, y **sí lo tiene**; el guardia del inventario paró el PR por **+2 operaciones** (626→628).
**Queda tuyo:** crear el beneficio de Kiva, asignar a Luis sobre él (`data:gestores-de-finca`) y declararlo destino de Finca 1 y 2. **En el ADR-198 para el primer caso de cereza ajena:** la concesión estrecha a un beneficio de otra organización y la procedencia en la etiqueta de cata.

### 2026-10-09 · El informe técnico de Apiario, y cuatro de los seis hallazgos de su revisión (#674, #677, #685, #690, #694)

El #674 trae el informe con los detalles de la inspección dentro, su fecha y la zona en el snapshot. La revisión interna que pediste —con la skill `beekeeping`, y entregada **antes** de tocar o fusionar nada— dio seis hallazgos priorizados; se cerraron cuatro.
**#677 · la clave de la población se llamaba como el valor** (`population_apiñada`): lo arregló otra sesión actuando sobre la entrega, con su guardia.
**#685 · una visita pasada se medía con las cajas de hoy.** El diseño obvio era falso y lo dijo una medición: `crearColocacionInicial` abre la colocación en `installedAt ?? createdAt`, y `createdAt` es *cuándo alguien tecleó la colmena*, así que un solapamiento estricto haría desaparecer de su visita a las colmenas registradas después. Su propio comentario registra **10 de 29 colmenas sin ninguna colocación** sobre datos reales. Hoy sólo se excluye a la que el registro sitúa **en otro sitio** en ese instante.
**#690 y #694 · a un meliponario no se le pregunta por cuadros**, ni en el formulario ni en el informe. La especie no está en `Colony` ni en `Hive` —medido— sino en el **tipo de sitio**, y el esquema explica por qué citando a ANSA/INTA: las cajas y sus medidas cambian por especie. El predicado vive en `lib/apiary/sitioDeAbejas.ts` como `Record` total, así que **añadir un tipo de sitio de abejas deja de compilar** hasta que alguien decida. El informe lo calcula desde el **snapshot congelado**: un documento ya emitido no cambia de preguntas si el sitio se reclasifica.
**Dos reincidencias mías, con la regla cargada:** una prueba que **falló su propio control positivo** (los campos de detalle viven tras `showDetails`, que un render estático no abre) y una mutación de flip que **no mutó** (el ancla aparecía cuatro veces: `sha` idéntico, 8 pruebas verdes). Las dos clases ya están en `CLAUDE.md`; lo que se anota es la reincidencia.
**Puerta abierta, medida en `39901dff`:** `lib/apiary/inspections.ts` y `lib/sync/pushFieldEvents.ts` siguen aceptando `beeCoveredFrames` para cualquier colonia —**0** menciones de `seManejaEnCuadros` en los dos, con sus 13 KB y 46 KB leídos como control—. Hoy no pasa nadie por ella; cerrarla es una regla de dominio sin aprobar.
**Queda tuyo, y son los tres que la revisión no puede decidir:** qué se pregunta en un meliponario **en lugar** de los cuadros (hoy no se pregunta nada — es honesto, no completo); si las recomendaciones de un informe se vuelven Tareas con responsable, fecha y evidencia de cumplimiento; y si un informe **ya emitido** puede cambiar su texto cuando mejora el formato de fecha. El bloque de §3 que pide **tu** reporte de visita sigue abierto y ahora pesa más: el #674 construyó el nuestro.

### 2026-10-09 · Un enlace con `.nn-button` ya no se parte ni pisa la línea de arriba en el teléfono (#686, #693)

`.nn-button` no declaraba `display`, así que sobre un `<a>` era `inline`: medía 39 px y no 44, y al partirse una etiqueta su segundo trozo pintaba el fondo encima de la línea anterior. Se vio en «Últimas jornadas» de la parcela a 390 px; la pestaña Trampas tenía lo mismo. Hoy `a.nn-button` es `inline-flex` sin subrayado, y `p > a.nn-button` deja 8 px entre filas; `<button>` y el único `<summary>` no cambian. Flip-test a 390×844 sobre una base desechable: solape 1.211 y 2.354 px² → 0. La CSS viva de producción lleva las dos reglas.
**Después, en #693:** ese `p > a.nn-button` daba por hecho que un `<p>` no es flex, y el de `/lots` lo es —en escritorio estiraba su fila de 46 a 54 px—; ahora el margen sólo va en un `<p>` con dos o más botones-enlace. Y fuera los `style` en línea que suplían a estas reglas: siete de `.nn-button`, tres de `.nn-button-quiet` —con su regla propia, que además centra «Recetas de proceso»— y el resto de `/research/[protocolId]`. No queda nada pendiente de esta entrada.

### 2026-10-08 · El vocabulario de la selección, y la entrega local de Codex integrada (#676, #678)

**#678 ejecuta el plan del #660** (§3.3 del diseño que entró con el #657). Tres nombres decían que una selección parte a su madre, que es justo lo que ADR-196 niega: `subdivisionReason` → `motivoDeLaSeleccion`, `subdivisionReasonNote` → `notaDelMotivoDeLaSeleccion`, `SubdivisionReason` → `MotivoDeSeleccion`, y las dos columnas con una migración escrita a mano con tres `RENAME`. **Los cuatro valores del enum quedan intactos** —son el `value` de los `<option>`, el sufijo de las claves i18n y las etiquetas del tipo de PostgreSQL—. ADR-196 gana su sección de vocabulario, y hay un guardia hermético nuevo de 8 pruebas cuyas tres mutaciones caen cada una en la prueba que le toca, por su nombre. `tsc` hizo **3 → 16 → 0**, que es el flip-test regalado del renombrado. `micro_plot` **no** se quita del enum (tu decisión del 2026-10-06): `core.location` tiene 5 disparadores con `UPDATE OF "location_type"` y en 203 migraciones no hay ni un `DROP TRIGGER`.
**Cuatro defectos del propio plan, encontrados al ejecutarlo**, y se anotan porque los cuatro devolvían un número plausible: un control positivo que esperaba **1** y vale **2** (`model PlotBlockRange` casa con el mismo patrón, y ya valía 2 antes de tocar nada); un paso que esperaba **0** y vale **1**, que es la línea que el propio plan mandó escribir; un paso que esperaba `tsc` en **0** y da **16**, porque las pruebas las arregla la tarea siguiente; y una consulta de comprobación con un `or` sin paréntesis, que busca en **toda** la base en vez de en `core.location` —aquí acertó por casualidad—.
**#676 es la entrega local de Codex** —muestra, tueste y cata—, medida contra el `main` de ese día. Su carril con base salió en rojo por una razón que no era de forma: `roastSessionId` en `SensoryLinkageEntry` chocaba con la lista blanca de ADR-043, el límite de la evaluación a ciegas. Tu decisión fue **ensanchar la lista con su razón escrita dentro del guardia**, dejando intactas las dos aserciones que cazan una fuga real, y corregir el doc de la función, que prometía no devolver nunca el mapping — una promesa que ya era falsa.
**Y corrigió una regla de `~/.claude/CLAUDE.md`:** tras un *squash* `ahead_by` **no discrimina** — cuatro PR fusionados dieron 7, 3, 5 y 6 y uno sin fusionar dio 2, o sea el veredicto invertido. Lo que lo dice es el **contenido**.

### 2026-10-06 · Kiva Estate tiene su geografía y sus dos fincas, y Luis, Kenis y Chris sus permisos (#668, #670)

Producción, **sin ningún borrado**, cada cifra releída por una lectura independiente. `Panamá → Coclé → Penonomé → Toabre → {Finca 1, Finca 2}` (provincias 2→3, localidades 4→6): el `site` que se llamaba como su organización es **Finca 1** y **Finca 2** se creó con `crearFinca` (`151f91e2…`). Bob y Robert Huerbsch eran la misma persona y quedaron unidos (Huerbsch 4→3, personas 19→18, las 14 asignaciones intactas); Chris, el 5-10. Luis: Farm Manager en las dos fincas. Kenis: sus dos apiarios — el guion pedía `Apiario Finca Rosina` y `Apiario Las Nubes`, nombres a los que los llevaría un renombrado **que nunca se aplicó**; hoy son `Apiario 1/2 — Finca Rosina` (#668). A Chris se le retiró su Platform Admin **global** con `revokeRole` (la fila queda `revoked`); conserva Café, Apiario y Cerro Azul.

**Lo que enseñó:** un `tsc` en un worktree sin `node_modules` sale 0 sin comprobar nada; y las filas «repetidas» de Chris eran **tres ámbitos distintos** —mi `join` imprimía `(plataforma)` donde el proyecto no resolvía—: casi retiro justo las que describían lo que Daniel quería.

**Queda tuyo:** aprobar el diseño del #672 y su ADR **(hecho: ADR-198, ver arriba)**; **`Las Nubes` tenía `organization_id` nulo en producción (resuelto el 2026-10-09, ver arriba)**, y siete guiones de datos llevan `Lote N` donde un renombrado dirá `Parcela N`, tres de ellos **crean una parcela nueva en vez de abortar**.


## 3. Bloqueado, y en qué

> **Auditado bloque por bloque el 2026-10-04:** once afirmaciones ciertas (listadas con su control en
> `docs/SESSION_STATE_ARCHIVE.md`, «Auditoría de §3»), una falsa —archivada— y ocho con cifras rancias, corregidas aquí con su fecha.


#### El aviso de floración está construido y no se puede alcanzar (PR #587, #590)

`floracionesDeLaParcela` devuelve `[]` en toda parcela porque **nada registra una floración**. Medido
con control positivo (`plotIntervention.create` sí tiene escritor): el único escritor de `plotBloom` es
`lib/traceability/floracion.ts`, **0 pantallas** llaman a `registrarFloracion` y **0 acciones de
servidor lo exponen**. Daniel dijo que la registraría él. Limitación a propósito: una intervención
dirigida sólo a PLANTAS deja `bloquesElegidos` vacío, que la contención lee como «la parcela entera»,
así que puede avisar por un bloque que esas plantas no tocan — de más, nunca de menos, y sin bloquear.

#### Que la intervención de finca sirva para cualquier producto (de Daniel, 2026-10-01)

Bioestimulante, fertilizante, insecticida, fungicida — no sólo fitosanitario. **No es quitar un
filtro.** Medido: el acto ya admite `aplicacion`/`liberacion`/`manejo_cultural` y el encierro son dos
líneas de `lib/traceability/intervenciones.ts` (193 filtra por `isPlantProtection`, 199 rechaza; re-medido el 2026-10-04 — decía 834, y el archivo tiene 896 líneas); pero
el objetivo es una lista cerrada de **13 plagas y enfermedades** sin ningún valor de nutrición, así que
un fertilizante no tendría cómo decir para qué se aplicó. **Y los nombres NO los fija el contrato:**
`docs/beneficio/03_public_api.md` no menciona ninguno de los ocho términos —control positivo, «enum»
sale 15 veces— y gobierna el beneficio, no la finca. La pregunta es si un fertilizante es otra clase
con su propio objetivo, o si «objetivo» pasa a ser «propósito» y las plagas son un caso suyo.

#### El tablero del beneficio: el paso 1 y las tres piezas de §4.5 están en `main`

Las tres piezas están en `main` (re-verificado el 2026-10-04) y la ruta la fijó **ADR-193**; el
diseño sigue en `docs/superpowers/specs/2026-09-16-tablero-del-beneficio-design.md`. La decisión que
esta entrada pedía ya la tomaste: recepción y selección dicen `sin_registro`, no un cero — **ADR-195**.

**Lo que SIGUE abierto, medido el 2026-10-01:**

- **El paso 2, capacidad con migración: sin plan propio** — re-medido el 2026-10-04: hay **47** planes (decía 39) y **ninguno se llama** «capacidad», aunque **5** mencionan «paso 2» y «capacidad» de pasada.
- **El umbral de color de §4.5, decisión tuya:** hoy un lote en «Aviso» deja su etapa en gris.
- **`PENDING_IMPLEMENTATIONS`: abiertas 014 y 023 (tuyas), 022 y 024 (defectos medidos, sin empezar)** — re-medido el 2026-10-09 **contra las fichas**, porque esta línea listaba la **021 como tuya y está HECHA desde el 2026-10-06**. La **023** es la pregunta que dejó el #648, hoy archivado: si una fila de auditoría debe decir a qué lote pertenece sin consultar la entidad, y si la historia de un ensayo y la del proceso que cubre al lote entran en su historial. La **024**, que la cosecha no registra quién la operó. Fusionadas el 2026-10-04: 015, 016, 017, 018, 019 y las dos partes de la 010; la 009 cerró de verdad en #648, porque su cierre del 2026-10-03 tenía las tres comprobaciones ciertas y las tres miran artefactos, no conducta.
- **Lo que §4.5 y la rúbrica 22 §1 dejan abierto**, y es decisión tuya: leer los `ProcessTarget` de
  la receta en vez de la plantilla del perfil; «Daño consumado» contra la literatura que el propio
  documento cita; y que el bloque de riesgo hable en la hora 0 de todo lote sano y **calle en la
  ventana óptima** —antipatrón 8, un solo asunto visto de los dos lados—.
- **Y de §4.5 queda «qué hacer», que no existe en ninguna fuente:** la columna está abierta y vacía
  en `docs/beneficio/10_ph_fermentation.md` §1, con su guardia, y **la rúbrica 22 §1 queda
  incumplida a propósito**. El detalle está en `docs/SESSION_STATE_ARCHIVE.md`,
  en «Los ejes de la curva, y una cita que sólo se hace cuando se sostiene».

**Y una advertencia del paso 1 que no se debe perder:** la base local tenía 0 tanques y 0
instrumentos, así que **la capacidad nunca quedó ejercida con unidades reales** — el bloque
salía «0 de 0». Verde no es lo mismo que probado.

#### Recetas: la 2a está en `main`; la 2b sin construir; la 2c con su PR 1 (medido el 2026-12-07)

De los **tres** diseños de `docs/superpowers/specs/` —2a la receta con pasos, 2b lo que vigila, 2c equipos y
capacidades—, la **2a está construida y fusionada** (#715 el 2026-10-12, #759 el 2026-11-29). La **2b** no tiene PR, ni fusionado ni
abierto, y su diseño sigue «pendiente de su lectura». De la **2c** está en `main` su PR 1 (#717: tanques,
bandejas y retirar un equipo); el resto del diseño no tiene PR. Y sigue sin medir `TRANSACCION_DEL_LINAJE` =
`{ timeout: 60_000, maxWait: 10_000 }`, hoy en **7** archivos de `lib/` (eran 6; el séptimo es
`lib/recetas/convertir.ts`), sin contrastar con Neon ni con el máximo de Vercel.

#### Recolectores: darles su perfil (de Daniel)

Movido aquí al archivar la entrada de la jornada de cosecha (PR #431): dar el perfil **Recolector**
(ámbito: la finca) a cada recolector con cuenta, para que anote su entrega en `/mis-entregas`.

**Y medido el 2026-10-05: no falta sólo el perfil — la cadena entera no se ha usado nunca.** El
perfil `Recolector` **existe** (1 de 14) y `/mis-entregas` **existe**, pero están a **cero las seis
tablas** de esa familia: `jornada_de_cosecha`, `asignacion_de_jornada`, `entrega_de_cosecha`,
`recepcion_de_cereza`, `lote_desde_recepcion` y `merma_de_recepcion`. Una entrega cuelga de una
jornada, así que sin jornada abierta no hay nada que anotar aunque tengan el perfil.

**PARADO POR DECISIÓN DE DANIEL, 2026-10-06:** va a **borrar esta data y empezar de cero**, así que
los nombres de los recolectores «no son necesarios ahora». Cuando vuelva a hacer falta había 23
cuentas activas contra las que cruzarlos — y las seis cifras de arriba estarán caducadas, porque lo
que miden es justo la data que se va.


**Y un defecto DISTINTO, que no hay que confundir con lo de arriba:** la cosecha no registra quién
la operó —35 de 35 con `operator_person_id` nulo, porque la acción no manda un campo que el
servicio sí guarda—. Es trabajo, no decisión: `PENDING_IMPLEMENTATIONS/024`.

#### Kiva Estate: falta crear su beneficio, y `Apiario NN-04-TOABRE-KIVAEST` sigue sin padre

Sus dos fincas ya existen bajo Toabre (2026-10-06). **El beneficio ya se puede crear** por la pantalla de ajustes con «Sin finca propia» (ADR-198, 2026-10-09, arriba); **falta crearlo**, asignar a Luis sobre él con `data:gestores-de-finca` y declararlo destino de Finca 1 y Finca 2. El apiario de Toabre cuelga de nada y nadie lo pidió: re-colgarlo cambia el alcance de cualquier asignación sobre él por ADR-144.


#### «Mis pedidos» no dice de qué lote salió el frasco (espera a Daniel)

Movido aquí al archivar la entrada del despacho por lote (ADR-169): el dato ya se guarda
(`OrderItemLot`), falta la pantalla del cliente, y **qué del lote se le enseña** —código, apiario,
cosecha, fotos— lo decide Daniel.

#### Nodos de sensores: lo que falta cuando haya nodos (de Daniel)

Movido aquí al archivar la entrada de artefactos (PR #405), porque sigue dirigiendo trabajo:
`NOTEHUB_ROUTE_SECRET` en Vercel y en la ruta de Notehub, y registrar cada nodo con su UID de
Notecard — registrar y calibrar **no tienen pantalla**. `POST /api/v1/ingest/notehub` sigue
**cerrada por defecto** hasta entonces.

#### Las pantallas en un móvil: dos decisiones de producto, y lo que sigue sin probarse

Del recorrido del 2026-09-05 (375×812, sesión iniciada). Lo mecánico se arregló y lo cerrado está en
`docs/SESSION_STATE_ARCHIVE.md`; **comprimido el 2026-10-04 porque dos de sus cuatro viñetas decían
ellas mismas que estaban cerradas y archivadas.** Queda, y es decisión tuya:

- **El menú tiene 10 entradas y el objetivo del móvil son 8.** Lo fija
  `tests/navigation.test.ts`, que mide al visor más privilegiado de verdad; un operario ve 4. **Lo que
  motivaba la decisión ya no existe:** eran 234 px de cabecera en tres filas (29 % de la pantalla) el
  2026-09-05, y el #643 la dejó en **61 px en una fila, el 8 %** —medido en vivo a 375 px con sesión
  de operario—. Cuántas entradas caben sigue siendo decisión tuya; el coste que la empujaba, no.
- **`/plots` no ofrece nada que pulsar** — las acciones existen un nivel abajo: **20 formularios**,
  19 de ellos en siete subrutas, y `/plots/[id]` es el tablero con 8 botones que llevan a ellas;
  subir alguna a la lista es decisión de producto.

**Y lo que el recorrido no prueba:** fue un ratón sobre 375 px — ni guantes, ni sol, ni una conexión
que se cae a mitad de un formulario. Sigue faltando que una persona registre un dato real en el campo.
Lo que sí aguantó: cero objetivos de toque por debajo de 44 px en un formulario de 134 campos.

#### Pendientes sueltos, sin sección propia

Una veintena de pendientes distintos colgaba de un encabezado que sólo nombraba
al primero; desde el 2026-09-29 ese primero es un punto más de la lista.

- **Un vocabulario de procedencia por formulario — declarado el 2026-09-08.**
  Los **cinco** subconjuntos viven en `lib/traceability/procedencia.ts` —decía ocho—, tipados
  contra el enum, y el servidor ya no acepta más de lo que la pantalla pinta
  —su entrada está en `docs/SESSION_STATE_ARCHIVE.md`—. **Sigue abierto cuál
  debe ofrecer cada una**: que una medición pueda declararse `interpretation` y
  una calicata no, que `MeasurementSourceType` tenga **siete** valores —decía diez, re-medido el
  2026-10-04— y los **cinco** subconjuntos de `procedencia.ts` ofrezcan menos, y si `manufacturer_specification` debería estar en alguna. Decisión de
  diseño, sin tomar.
- **Sin constar: si se cargó `protocolos/miel-competencia-100.json`** (#213). Salió de la
  fila de §4 del protocolo de cata: §4 es «lo que NO se vuelve a proponer» y una duda
  abierta ahí se entierra. Lo encontró otra sesión revisando el PR.
- **Área y rendimiento: bloqueado en el dueño, no en construir nada** (dos viñetas fundidas y
  **re-medidas el 2026-10-04** contra la base compartida; las cifras viejas decían «seis lotes» y
  «0 de 8», y ninguna de las dos era la cuenta). `area_hectares` vive en `core.location`, y **de
  las 38 parcelas, 16 sitios y 6 microparcelas, CERO tienen área**. De 35 eventos de cosecha, **17
  llevan `cherry_weight_kg` y 0 declaran su origen** (`harvest_event_source` está vacía). La
  densidad ya no depende del área —sale del marco— pero el rendimiento por hectárea sí. La cadena
  entera está en pantalla desde el 2026-08-31 y las dos entradas las carga él. **Ninguna de las dos
  caduca en el teclado**, y esta entrada decía lo contrario: no hay ninguna columna que guarde el
  rendimiento —las dos menciones de la palabra en el esquema son comentarios—, así que el kg/ha se
  calcula al mostrarlo y el área sirve igual para una cosecha ya registrada; y `recordHarvestSources`
  recibe el **id de la cosecha**, o sea que atribuir a bloques también se hace después. Lo que sí
  tiene ventana es **pesar por bloque mientras se cosecha**, que es del campo y no del programa:
  **la cosecha llega en febrero**.
- **Las páginas de `app/`: dos pasadas hechas, quedan las demás** — lo que la
  quinta y la sexta revisión (2026-09-05 y 06) encontraron ya está arreglado, y
  su detalle archivado. Sigue abierto que **quedan páginas sin mirar con esas
  lentes**, y cada lente nueva ha encontrado algo que las anteriores no podían ver.
- **Nadie barre las claves de idempotencia de las cuentas que dejan de
  escribir** — es lo único que quedó abierto al cerrar la idempotencia de
  envíos. Un barrido global pediría una tarea periódica y una ruta protegida, y
  este proyecto no tiene la primera —ni cron ni workflow programado—, y la ruta
  protegida ya existe desde el 2026-09-18: decisión aparte. Detalle en
  `docs/SESSION_STATE_ARCHIVE.md`.

- **La Decisión 3 de ADR-096 — «las secciones vacías de la ficha del lote se quedan», sin revisar.** Rescatado del #641–#645 al archivarlo el 2026-10-09, y re-leído entonces: su propia condición, «once the sections are routinely full», **no se cumple** — medición del 2026-10-05: mediciones 9 %, muestras 1 %, fotos 0 %. Darla por revisada o cambiarla es tuyo.
- **La pantalla de tueste no la ha abierto nadie en un navegador** — las
  acciones de servidor no las ejerce ninguna prueba —**no por la sesión**, que nueve
  pruebas de otras acciones simulan: nadie la ha escrito— y un worktree no tiene `.env`. Construida el 2026-09-06; detalle en
  `docs/SESSION_STATE_ARCHIVE.md`.

- **Humedad post-secado por proceso o variedad: NO existe, y esto es lo que
  hay.** `moisture` y `water_activity` **sí** son variables medibles, y
  `ProcessRecipe → ProcessRecipeVersion → ProcessTarget` permite fijar `min`/`max`
  para cualquier variable en un `moment`, con `compareRunToTargets` ya pintándolo
  en la página del lote. Lo que falta: la receta se identifica **sólo por nombre**
  dentro de una organización —no lleva método de proceso ni variedad—, el **lote
  no lleva variedad** (vive como valor de catálogo en el origen de la cosecha,
  `cultivarValueId`), y **ni la receta ni el lote llevan método de proceso** —sí lo
  lleva `LotProcess.processGradeValueId`, obligatorio contra el catálogo
  `grado_proceso` desde el 2026-09-08—. **Y ya NO es cierto que nada condicione el
  paso a almacén:** `exigeSecadoTerminado` lo bloquea por encima del objetivo de
  humedad (#228), aunque sólo cuando el lote o el ancestro que lo cubre tiene un
  proceso. Es el hueco que el audit llama `OperatingStandard` (Fase 3, parcial).
  **De Daniel sigue siendo el modelo:** método y variedad en la receta, variedad en
  el lote.


- **Clasificar por malla sobre muestra: decidido y sin construir (ADR-190, ADR-191)** —
  Daniel decidió el 2026-09-29 que son **dos operaciones** —medición sobre unos cientos de
  gramos, y el corte físico al procesar— y cómo se nombran: **`SampleKind.SCREEN`** y una
  tabla **`GreenScreenFraction`** que espeja las cuatro columnas `greenScreen*` de `Lot`.
  **No hace falta ninguna variable de medición**: una fila de `Measurement` no tiene dónde
  ir el rango. Falta construirlo —tabla, migración, y el servicio que escribe esas filas—
  y decidir si las tres lecturas deben distinguir en pantalla una fracción medida sobre
  muestra de una salida de un corte real. El corte de hoy no se toca.

- **Dónde se rompe «tarea de finca → puntaje de taza», medido.** Fumigar y
  sembrar se registran como *hechos* (`LabourEntry`, `MaterialConsumptionEntry`,
  `PlantingCohort`) y sólo son *comparables* como `TreatmentBatch`, que **exige**
  protocolo de investigación. Lote→muestra→cata está entero, y el tueste ya es
  variable desde la entrada de abajo. **Falta el reporte:** `VariableComparison`
  compara tratamientos, no puntajes entre lotes. Sí existe `/reports/proceso` (#236),
  proceso→tueste→puntaje: lo que falta atar son las faenas de FINCA. La Fase 6 está
  **empezada y sin cerrar**, no sin empezar.

- **Del plan S1 queda UNA entidad de la Tabla 15: el registro de microclima**
  (semanas 4–10), y está bloqueado en Daniel. `CLAUDE.md` §38 pide arquitectura
  separada para la serie temporal —~35.000 filas por sensor y año— y no dice
  cuál. **Es la única decisión de §6 que sigue abierta**: la de la enmienda la
  cerró Daniel el 2026-09-01 (opción A, `TreatmentBatch` con `locationId`) y ya
  está construida en #122.
- **Un reporte de visita a apiario, tal como está escrito** — pedido dos veces
  al dueño, sin llegar. De su contenido dependen tres decisiones distintas: si
  traen qué estaba floreciendo, el puente flora↔miel deja de ser teórico; si
  traen conteos por colmena, puede que la inspección se quede corta; si traen
  acciones y costos, empuja hacia el modelo de propuestas. Sin verlos, lo que se
  construya en apiario va contra una idea nuestra de un reporte, no contra el
  suyo. Medido el 2026-08-31: **una propuesta con presupuesto no cabe en ningún
  sitio** — `budget`, `presupuesto` y `proposal` dan **cero** en el esquema, y
  `Project` no tiene dinero, ni plan, ni aprobación. Eso es modelo nuevo y una
  decisión, no improvisación.
- **La siembra, contestada el 2026-10-05 — esta nota decía 200+200 y era falso.** Son **600
  Caturra** (400 + 200), **115 Geisha**, y el **Pink Bourbon** llega esta semana: lo único sin
  sembrar. El **Lote 4 ya tiene sus 200** —corrección suya del 2026-08-29, con su razón en la
  auditoría— así que **los 400 irían al Lote 5**, la única parcela de Rosina vacía; **eso es un
  supuesto**, dio totales sin nombrar parcelas. **Falta:** registrar los 400 y los 115 («Geisha»,
  no «Gesha»: el catálogo tiene las dos), y **crear el Lote 7, que no existe** (Rosina tiene 1–6;
  9 y 10 son de Cafelino).
- **`app.nectarnomada.com`: decidido el 2026-10-05, y lo que queda es trabajo, no decisión.**
  Medido: **6** archivos citan la URL de Vercel y `AUTH_URL` sale del **entorno** (1 mención en
  `lib`/`app`), así que es DNS + variable, no código. **El DNS y la variable son suyos.**
- **Y la `005` ya tiene mecanismo para «el guardia debido»** (mismo PR): se declara
  por dominio qué permiso gobierna qué modelo y una compuerta lo exige. Del dominio
  del **lote**: 15 modelos gobernados y **13 excepciones** declaradas con su razón.
  **Los dos defectos están arreglados** (2026-10-04, cada uno con su prueba en rojo
  primero y su control positivo, en el grupo `base-sembrada`):
  `completeExternalCoffeeOrigin` exige ahora `lot:view` sobre el lote que cita, y
  `recordWashMedium` exige mismo proyecto —su actor, `Research Lead`, **no tiene**
  permiso de `lot`, y exigírselo habría roto `mosto_de_otro_lote` y forzado una
  concesión de RBAC que es tuya—.
  **El `action` también está medido** y no hay defecto vivo: de 23 unidades que
  escriben un modelo del dominio, **0 exigen sólo `view`**, y las 28 raíces exigen
  todas una acción de escritura; el flip lo confirma mutando una línea. Si se
  convierte en compuerta tiene que resolver **valores por omisión de parámetro** o
  nace con un falso positivo —`bajarBandejaAction`, que autoriza bien—.
  **Queda tuyo:** los **12 veredictos** sin confirmar, si se construye esa compuerta
  del `action`, y los otros dominios (`location` 34, `equipment` 20, `specimen` 7,
  `sample` 4 llamadas a `can`), que son un bloque más en el mismo archivo.

---

## 4. Lo que NO se vuelve a proponer

| Propuesta | Por qué se rechazó |
|-----------|--------------------|
| Correr la suite contra la base de producción | Se hacía hasta 2026-08-21 (PR #10). `tests/setup.ts` ahora rechaza una base remota salvo `ALLOW_REMOTE_TEST_DB=1`. Usar `npm run test:db -- up` |
| Reponer una cuenta DEMO | Se eliminó el 2026-08-21 (ADR-066): tenía la única contraseña de la base |
| Conceder Platform Admin desde dentro de la aplicación | Requiere `rbac:manage_permissions`, que solo tiene Platform Admin. Sin titular, el rol no puede concederse nunca desde dentro. Por eso `auth:grant-admin` vive fuera |
| Pasar la contraseña como argumento a `auth:set-password` | Se niega a propósito: un argumento sobrevive en el historial y en la lista de procesos |
| Duplicar personas canónicas creando una cuenta nueva por «sign-up» | Ya existen con Assignments colgando |
| Construir herramienta de reconciliación de medios | Todavía no hay fotos reales. Ver `PENDING_IMPLEMENTATIONS/002` |
| Pedirle a Daniel que corra `sensory:create-protocol` | El protocolo de cata **ya está en producción**, v1 y v2, confirmado por él el 2026-09-18 |
| Pedirle la v2 del protocolo sensorial, o `apiary:load-protocol` v1 | **Ya los corrió** (2026-09-18 y 2026-09-16, `apiario-campo-v1`), confirmados por él. No se verificó contra la base y no se puede: leer producción está prohibido, es su palabra |
| Preguntar si los 200 Caturra del Lote 4 llevan marca de calidad | **Decidido por Daniel el 2026-10-05: sin marca, el conteo es firme** — la ausencia es literal, no una omisión. Asimetría medida, por si algún día importa: los Lotes 1–3 llevan 833 Catuaí con `provisional` y sin fecha; el 4 tiene fecha (2026-08-01) y ninguna marca |
| Dar de alta a Bob Huerbsch | **Ya entró**, lo dijo Daniel el 2026-09-17. Queda Kenis, que sigue en §3 |
| Tocar `~/Developer/nectarnomada-web` desde esta ventana | Es el sitio público, otro repositorio (D-001 allí) |
| Deducir el dueño de una Location por su nombre | Exactamente lo que salió mal en el renombrado de Finca Rosina. Se mira `core.location.organization_id` |
| Subir el límite de `check:state` cuando falle | El límite es la lectura, no la preferencia. Se archiva, no se sube |
| Fusionar `origin/fitosanitarios-pr-b` | No tiene **ningún** commit que `main` no tenga (medido 2026-09-29; control al revés: 384) y cero archivos que difieran. El trabajo ya está en `main`, en `lib/traceability/intervenciones.ts` |

---

## 5. Al cerrar la sesión

**Lo mecánico lo comprueba un script**, porque esta lista se re-tecleó a mano
seis veces el 2026-08-31 y una salió mal:

```bash
bash scripts/cierre-de-sesion.sh            # con compuerta
bash scripts/cierre-de-sesion.sh --rapido   # si ya la corriste
```

Mira y dice; no commitea, no empuja, no borra. Sale 0 cuando lo mecánico está
bien. Lo de abajo es lo que **ningún script puede hacer por ti**.

1. Actualizar este archivo. **Es el entregable, no el diff.**
2. `npm run check:state` — si se queja, mover la sección que nombra a
   `docs/SESSION_STATE_ARCHIVE.md`.
3. Escribir la lección donde **sí se cargue**: `CLAUDE.md`, memoria, o
   `PENDING_IMPLEMENTATIONS/`. Nunca solo en un log de sesión.
4. `npm run typecheck` y `npm test`, **leyendo la salida**. Sin tubería antes
   del commit: el estado de salida de una tubería es el del último comando.
5. `git add` **por archivo, nunca `git add -A`** — otras sesiones comparten este
   checkout. Luego `git commit -F <archivo>`.
6. Esperar el check de Vercel antes de fusionar. Push, y verificar desde git:
   `git rev-parse HEAD` = `git rev-parse @{u}`.
7. Parar los procesos que esta sesión arrancó, **por puerto**, nunca `pkill node`.
8. Reportar qué quedó **verificado** y qué **asumido**.
