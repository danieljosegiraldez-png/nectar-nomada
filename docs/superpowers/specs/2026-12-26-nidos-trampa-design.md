# Nidos trampa: se registran, se revisan y no cambian ninguna cuenta

**Estado: aprobado por Daniel el 2026-12-29 (opción «A»: escribir el plan, construir los dos PR y abrirlos;
fusionar se le pregunta aparte).** Medido contra `origin/main` en `722dd6e0` (2026-12-26).
La decisión se registrará como **ADR-202** en `docs/architecture/DECISIONS.md`: es el primero libre en
`main` y ningún PR abierto lo reclama hoy. Se vuelve a comprobar al fusionar.

Un **nido trampa** es el recipiente que se cuelga para que un enjambre lo ocupe. **No es la trampa de
broca**, que ya existe en el código como `trap_check`, `TrapRule` y `lib/sync/trapPhotoQueue.ts`. En
código, tablas y textos se usa siempre `nest_trap` / «nido trampa», nunca «trampa» a secas.

## Lo que Daniel supo antes de aprobar

1. **Una colonia capturada no contará hasta que se construya el paso a su caja definitiva.** Ese trabajo es
   otro PR, sin fecha; el documento de dominio pone el trasiego a los 3-6 meses o al año.
2. **Una trampa caída o recogida se queda en la lista** hasta que exista «retirar caja» (decisión 36). Tampoco
   se puede mover a otro sitio: si se cuelga en otro lugar, se registra allí como nueva.
3. **Si alguna trampa ya está dada de alta como caja normal**, sigue contando como colmena. Se podrá corregir
   sólo si está en un meliponario y nunca tuvo colonia.
4. **Deshacer una «ocupada» marcada por error borra la colonia que nació de ella**, si ninguna otra «ocupada» la
   sostiene, y queda su copia en la auditoría. **Sólo se puede mientras esa colonia no tenga nada más anotado**
   (alimento, inspección, foto o fin). Lo que otro teléfono no haya enviado de ella se pierde.
5. **Las revisiones no salen todavía en la visita ni en el informe del cliente.** Lo que se anote a una colonia
   que ya vive en una trampa (inspección, alimento, tratamiento) sí sale, con el rótulo «nido trampa».
6. **La ronda funciona sin señal si antes se abrió con señal** en ese teléfono, con la misma cuenta y hace menos
   de siete días. La foto necesita señal.

## Lo que Daniel ya decidió

De ADR-200 §4, con el literal en `FUENTE_DECISIONES_DEL_DUENO_2026-10-APIARIO.md`:

- **12:** «nido trampa» es un sistema de caja, para poder registrar colonias que viven en la trampa.
- **14:** cada trampa es una caja en su sitio, con la fecha en que se puso; mirarla es una revisión; al
  ocuparse nace una colonia «capturada», trazada a su trampa.
- **15:** la revisión guarda la fecha y el estado (**vacía**, **exploradoras entrando**, **ocupada** o
  **no se pudo revisar**), con nota y foto opcionales.

El 2026-12-26, sobre este diseño:

| # | qué se preguntó | respuesta literal | qué queda |
|---|---|---|---|
| 1 | ¿una colonia que vive en la trampa cuenta como colonia del sitio? | «a» | **No.** Se ve aparte y cuenta cuando pase a su caja definitiva |
| 2 | ¿qué pasa si no se recuerda la fecha en que se puso? | «leave it blank, show date not recorded» | Se deja en blanco y dice **«fecha sin registrar»**; se puede añadir después |
| 3 | ¿dónde están colgadas? | «in their own meliponary, they're for stingless bees» | **En un meliponario propio**, para abejas sin aguijón |

- «Un meliponario por cada lugar donde haya trampas» es lectura de este documento, no palabra suya.
- A la 3 no contestó cuántas trampas hay. El alta sirve igual para una que para varias.
- La respuesta 1 se parece a la 12A, que él había descartado («la caja es la que cuenta»), y la pregunta se lo
  decía. No la contradice: la colonia **se registra** mientras vive en la trampa, que es lo que pedía la 12B, y
  sólo queda fuera de las cuentas del sitio.

## El problema

Una trampa será una fila de `Hive`, y hoy el código da por hecho que toda caja es una colmena.
`Hive.status` no protege: sólo se imprime como etiqueta, nadie filtra por él. Sin cambios, cuatro trampas
vacías en un meliponario harían que la aplicación dijera «0 colonias de 4 cajas», avisara de que las cajas
no cuadran cuando alguien cuente las de verdad, y las listara como cajas sin atender en cada visita.

## PR 1 · Las trampas existen y no mueven ninguna cifra

El PR 1 solo no puede registrar una trampa ocupada: eso lo hace la revisión, que llega en el PR 2. Se
construyen los dos y se pide fusionarlos seguidos. Una trampa que ya esté ocupada se anota entonces con el día
en que se vio.

### Datos

- `enum HiveSystem { langstroth  nido_trampa }` y `Hive.system HiveSystem?`, sin valor por omisión y sin
  rellenar lo existente. **`null` significa «sistema sin registrar» y cuenta como una colmena normal**, que
  es lo que son hoy todas las filas.
- ADR-200 §4 decidió también «vertical de módulos» y «otro». No entran todavía porque no hay colonias que
  los usen; añadirlos después es aditivo.

### La regla, escrita una sola vez

Un módulo puro, `lib/apiary/nidosTrampa.ts`, con `esNidoTrampa(caja)` y el filtro de Prisma
`SOLO_COLMENAS`. Dos trampas del propio filtro, resueltas ahí:

- `system: { not: "nido_trampa" }` descarta las filas con `null`, o sea **todas las cajas de hoy**. El filtro
  dice `system: null` **o** `system` distinto de nido trampa.
- Ese «o» es un `OR` de primer nivel, y mezclado con `...` pisa el `OR` que ya tiene
  `vitalesDelSitio.ts:246`. Se exporta envuelto en `AND`.

**El criterio: si la pantalla imprime un número de cajas o de colonias, filtra. Si imprime una fila por caja,
con su número, no filtra.**

### Qué lectores cambian

| lector | qué hace |
|---|---|
| `vitalesDelSitio.ts:245` | filtra la consulta: cajas, colonias activas, recuento del día, «hubo reposición», **alimento** y cosecha |
| `vitalesEnSitio.ts:164` | fuera del recuento comparado |
| `pendienteDeLaVisita.ts:152-176` | fuera de «sin tocar» y de lo que falta por propósito |
| `polinizacion.ts:208`, `emplazamiento.ts:105` | fuera de colmenas por hectárea y de los días de servicio |
| `irregularidades.ts:65`, `objetivoDelTratamiento.ts:70`, `traslado.ts:385` | fuera de «N colonias» |
| `traslado.ts:257`, `:258`, `:374` | fuera de «N cajas» en origen y destino |
| `app/apiaries/page.tsx:69`, `:205` | fuera de la lista de sitios y del total del grupo |
| `app/apiaries/[id]/page.tsx:196`, `:255`, `:274-285` | fuera del inventario, del manejo en lote y del **formulario de traslado** (opciones, «Todas» y número de origen) |
| `hives/[hiveId]/page.tsx:175-176` | no se ofrece como destino de una división ni como receptora de una unión |

**El alimento se filtra** porque «Alimento hasta» es un solo máximo por sitio (`vitalesDelSitio.ts:321`): el
de una trampa alimentada taparía el «alimento vencido» de las colmenas de verdad. A cambio, un meliponario que
sólo tiene trampas no avisa en la lista de sitios. Ese alimento se ve en la lista por colonia y en la página
de trampas.

**Se quedan sin filtrar, a propósito:**

- **permisos y visibilidad** (`hives.ts:593`, `polinizacion.ts:90`, `jornadaDeCampo.ts:56`,
  `ceraDeExtraccion.ts:41`): filtrar ahí le escondería a alguien un sitio que sólo tiene trampas;
- **números únicos** (`altaEnLote.ts:76`, `traslado.ts:174`) y **etiquetas QR**;
- **las listas con una fila por caja** (`alcanceDelAlimento.ts:65`, `avisoDeEnjambrazon.ts:62`, `cera.ts:168`,
  `cierreDeEvento.ts:178`, `cosechasSinSaldo.ts:46`): si a una colonia que vive en una trampa se le dio de
  comer, eso ocurrió.

`consultaAVecinos.ts:72` y `:265` deciden el permiso con **una** caja cualquiera del sitio (`take: 1`, sin
orden). Una trampa sin proyecto podría quitarle la consulta a vecinos a quien hoy la tiene. Pasan a mirar los
proyectos de todas, como ya hace `getApiaryDetail`.

### Dar de alta

- Página nueva **`/apiaries/[id]/nidos-trampa`**, enlazada desde la ficha del meliponario con su propia
  línea: «3 nidos trampa». Una trampa nunca desaparece sin decirse.
- El formulario pide prefijo, primer número, **cuántas** (1 por omisión), fecha opcional y proyecto. Enseña
  los números que va a crear, con la misma función que valida (`identificadoresDelLote`). Se amplía
  `altaDeColmenasEnLote` con el sistema; para nidos trampa rechaza que venga una colonia.
- **Sólo en un meliponario.** Lo comprueba el servicio, con un predicado en `sitioDeAbejas.ts`. En un
  apiario se rechaza con una frase. Es la respuesta 3, y además mantiene las trampas fuera de los sitios de
  *Apis*, donde están los conteos que ve un cliente.
- **La fecha es opcional.** Sin ella, la ficha dice «fecha sin registrar», nunca la fecha en que se tecleó.
  Se puede añadir o corregir después; el cambio ajusta también el inicio de su primera colocación y queda
  auditado. Una fecha futura se rechaza.
- **Corregir el sistema:** en un meliponario, una caja normal puede pasar a nido trampa y al revés, **mientras
  no haya tenido colonia ni revisiones**, auditado. Es la única salida de un alta equivocada, porque hoy ninguna
  caja se puede retirar.
- El meliponario se crea con lo que ya existe en `/apiaries/new`. Pide permiso de plataforma.

### La ficha de una trampa

Es lo que abre su etiqueta QR. Hoy, sin colonia, ofrece «Nueva colonia» (`hives/[hiveId]/page.tsx:238-247`),
y la acción no atrapa errores: con una trampa acabaría siempre en la pantalla de fallo. Pasa a mostrar «Nido
trampa», la fecha en que se puso o «fecha sin registrar», y el enlace a la página de trampas del sitio. Sin
«Nueva colonia», configuración, artefactos ni limpieza.

### Lo que una trampa rechaza, en el servicio

- `createColony`: en una trampa la colonia nace de una revisión, no de un formulario.
- `dividirColonia` con una trampa como destino, y `registrarFinDeColonia` por unión cuando la receptora vive
  en una trampa.
- `trasladarColmenas`.
- `actualizarConfiguracionDeCaja`: cámaras, alzas y cuadros se escriben directamente en `Hive`
  (`configuracionDeCaja.ts:92-97`), sin pasar por los artefactos.
- Instalar excluidor, piso o alzas, **dentro de `abrirIntervaloEn`**, porque la inspección llega ahí
  directamente (`inspections.ts:250`). Con `ArtefactoInvalido`, que la cola ya trata como rechazo. No en el
  ayudante `colmena()`, que también usa una lectura de la ficha.

### El aviso al contar

En los dos formularios de visita (`ReporteDeVisitaForms.tsx:239-249` y `:359-364`), junto a **«Colonias
vivas» y «Cajas presentes»**: «sin contar nidos trampa», cuando el sitio los tiene. Hace falta porque **lo
que escribe la persona manda sobre la cuenta del sistema** (`coloniasDelCociente.ts:12`). El filtro no puede
corregir una cifra tecleada.

## PR 2 · Revisar una trampa

### Datos

Tabla `apiary.nest_trap_check`:

- `hive_id`, `observed_on` (**un día**), `state`, `notes`, y `provenance_class` = `direct_observation`;
- `colony_id` opcional, con borrado `RESTRICT`, y `CHECK (colony_id IS NULL OR state = 'ocupada')`, en un solo
  sentido: una «ocupada» sin colonia es un estado válido, el que espera a una persona;
- `client_draft_id` único, y las columnas de captura que exige el repositorio (`recorded_at`, `synced_at`,
  `capture_device_id`, `clock_offset_ms`);
- `voided_at`, `voided_by`, `void_reason`.

La foto se une a la revisión con una columna nueva en `Asset`, como las demás. **No se pregunta la hora:** era
parte de la opción C de la pregunta 15, y Daniel eligió la A.

### La pantalla

`/apiaries/[id]/nidos-trampa` pasa a ser también la ronda: una tarjeta por trampa con su último estado y
cuatro botones, **Vacía**, **Exploradoras**, **Ocupada** y **No se pudo revisar**. Nota y foto son
opcionales. La línea de la ficha del sitio pasa a decir «3 nidos trampa · 1 ocupado».

- El día lo calcula el teléfono al tocar, y se puede cambiar. Un día futuro se corrige ahí, antes de guardar.
- **«Ocupada» pregunta antes de guardar:** «¿Ya vive un enjambre dentro, o sólo ves abejas entrando?».
- **Sin señal**, con un tipo nuevo en la cola del apiario. Se abre con un enlace normal y no con el de Next,
  porque el *service worker* sólo guarda navegaciones completas (`public/sw.js:105`). Como la copia guardada
  enseña el estado del día en que se guardó, **cada tarjeta muestra también la revisión que espera en ese
  teléfono**, para no anotar dos veces la misma trampa.
- **La foto necesita señal**, como todas las del apiario (`ApiaryPhotoUploadForm.tsx:25`).

### Qué día es

- Todas las comparaciones son **entre días en la zona del sitio**: `location.timezone ?? ZONA_POR_DEFECTO`, con
  `diaDelSitio`, igual en el teléfono y en el servicio. Ningún meliponario creado desde la aplicación tiene zona,
  y el respaldo de `diaDeHoy(…, null)` es otro: entre medianoche y las siete, en Panamá, daría «ayer» y una
  revisión verdadera se rechazaría por futura.
- **Los días se guardan como medianoche UTC** (`fechaDeDia`) y se comparan y se muestran sin convertir: el de la
  revisión, el de colocación y el **inicio de una colonia capturada**. Pasarlos por `diaDelSitio` los movería un
  día atrás.
- **Sólo se convierten los instantes:** la hora de ahora y el **fin** de una colonia. Un fin a las 20:00 en Panamá
  ya es el día siguiente en UTC. Para una colonia nacida en una trampa, `registrarFinDeColonia` compara el fin con
  el inicio por día, no con la comparación directa de `hives.ts:395`, y la ficha enseña el día del sitio, no el UTC
  (`hives/[hiveId]/page.tsx:297`).
- Dos revisiones del mismo día se ordenan por la hora del teléfono en que se anotaron. Nada mide hoy cuánto se
  desvía ese reloj: si dos teléfonos no coinciden, el orden de ese día puede salir al revés.

### Cuándo nace una colonia

**Toda revisión se guarda.** Sólo se rechazan un estado que no existe y un día imposible o futuro. Una
revisión anterior a la fecha de colocación se guarda y se avisa: un rechazo en esta cola es definitivo
(`cuentaDelBorrador.ts:140`) y destruiría una observación verdadera por una errata.

Con la fila de la trampa bloqueada, y mirando las revisiones no anuladas que dicen algo (todas menos «no se
pudo revisar»), una «ocupada» del día D se resuelve así. Una colonia **cubre D** si empezó ese día o antes y no
había terminado antes de D: el día de su fin todavía cuenta.

1. **La anterior dice «ocupada» y tiene una colonia que no había terminado antes de D:** es el mismo enjambre.
   Se enlaza.
2. **La siguiente dice «ocupada» y tiene una colonia que no había terminado antes de D, y ninguna otra colonia
   cubre D:** es el mismo, visto antes. Se enlaza. El inicio de la colonia pasa a D **sólo si D es anterior**,
   con su propio registro de auditoría.
3. **No hay ninguna revisión posterior, y ninguna colonia de la trampa sigue viva ni terminó en D o
   después:** nace una colonia `captured`, con inicio en D y procedencia `direct_observation`.
4. **Cualquier otro caso:** se guarda sin colonia, y la trampa queda **por resolver**.

El inicio se muestra como **«vista ocupada por primera vez el…»**. Nadie sabe qué día entró el enjambre.

### Lo que resuelve una persona

- **«Es el mismo enjambre»:** elige cuál, entre las colonias de esa trampa que no habían terminado antes de D y
  que se pueden extender hasta D sin pisar a otra. El inicio sólo se mueve hacia atrás.
- **«Fue otro»:** no se ofrece mientras otra colonia cubra ese día, **salvo que terminara ese mismo día**. Primero
  hay que decir cuándo se fue la anterior. Si después hubo otra, pide también cuándo se fue ésta, como tarde el
  día en que empezó la siguiente. «Después» se mira por el orden de las revisiones, con la hora dentro del día.
- **«Fue un error»:** anula la revisión.

Después de resolver o de anular, las revisiones que sigan pendientes vuelven a pasar por las reglas 1 y 2, de la
más antigua a la más reciente, **y se repite hasta que ninguna cambie**. Nunca por la 3: un acto de corrección no
hace nacer colonias.

### Deshacer un error

Una revisión se **anula** con un motivo, no se borra: conserva quién, cuándo y por qué, y deja de contar en
las reglas. Al anular una «ocupada» con colonia:

- si el inicio de la colonia no cambia, sólo se anula;
- si cambia, pasa al día de la primera «ocupada» que quede;
- si era la última, la colonia se elimina en la misma transacción, con su contenido completo en la auditoría.
  Se sueltan antes los enlaces de todas sus revisiones, también las ya anuladas, y quedan anotados ahí.

Los dos últimos casos se rechazan **si la colonia tiene algo más registrado**, incluido su fin. Las revisiones
de la trampa no cuentan como «algo más».

Se elimina, en vez de darla por terminada, porque terminarla inventaría una pérdida que no ocurrió. El
precedente es `quitarRecipiente` (`lib/apiary/recipientes.ts:122`). Se bloquea antes la fila de la colonia y
se cuentan todas sus referencias: ocho claves ajenas lo impedirían solas, pero `asset` se pondría a `NULL` y
`colony_loss_cause` se borraría, las dos sin avisar.

**Un límite:** el servidor no ve lo que otro teléfono aún no ha enviado. Un registro de esa colonia que llegue
después se rechazará. Por eso la confirmación lo dice: «Si otro teléfono tiene registros de esta colonia sin
enviar, sincronízalo antes; si no, se perderán».

### La prueba de las reglas

**Por fuerza bruta, como modelo y no como código:** todas las secuencias de hasta cinco hechos, repartidos en
uno o varios días, en todos los órdenes de llegada, con un acto de una persona en cualquier momento; y dos
millones de secuencias al azar de cinco a nueve hechos con varios actos. En total, 27.955.264 corridas sin un
fallo: nunca dos colonias vivas, ninguna solapada con otra, ninguna revisión perdida, ninguna colonia sin
revisión, y el inicio siempre es el de su primera «ocupada». **Si nadie tiene que resolver nada, el resultado
no depende de qué teléfono sincronizó primero.**

Diez versiones rotas a propósito caen donde deben. **Dos condiciones no las ve la fuerza bruta** y llevan su
prueba con nombre: que no haya revisión posterior en la regla 3, y repetir el repaso hasta que nada cambie. El
modelo entra en el PR 2 como prueba de la función pura.

### Avisos

Salen de lo guardado, no de la respuesta de la sincronización, que no puede llevar un mensaje de vuelta en
un borrador aceptado:

- «Ocupada sin colonia: falta resolverla».
- **«Vista vacía, o con exploradoras, después de ocupada».** Salta mientras la colonia no tenga fin, o si su fin es
  posterior al día de esa revisión; no salta por una revisión anterior a la primera «ocupada» del mismo día. Tiene
  **tres** salidas:
  - **«Se fue»**, que lleva a su fin, y advierte que con el fin registrado la «ocupada» ya no se podrá anular;
  - **«La “ocupada” fue un error»**, que la anula;
  - **«Esta revisión fue un error»**, que anula la «vacía» o la de exploradoras.
- **«Vista ocupada después de la fecha de fin».** Si era otro enjambre, se anula esa revisión y se vuelve a anotar.
  Si lo que está mal es la fecha de fin, hoy la aplicación no permite corregirla.
- «Revisada antes de la fecha en que consta puesta».

### La ficha con una colonia dentro

- **Se muestra:** la inspección, la alimentación y demás eventos, el fin y las fotos. En una visita abierta, esos
  registros entran en el informe del cliente como los de cualquier caja (`reporteDeVisita.ts:241`); la fila dice
  «nido trampa» junto al número, porque el informe se congela al emitirse. La inspección va **sin
  cuadros**, que en un meliponario ya no se preguntan, y **sin cambios de caja**.
- **No se muestra:** configuración, artefactos, limpieza, varroa, división, unión, reinas y cosecha. Son
  trabajos de la caja definitiva.
- La colonia nace **«sin identificar»** (entrada 16): la identificación de especies es otro tema (ADR-200 §3).

### Permiso

Revisar pide lo mismo que inspeccionar, `apiary:manage`, porque una «ocupada» crea una colonia. Quien sólo
puede anotar eventos de colonia no puede revisar trampas.

## Lo que queda fuera, y cuándo toca

- **Pasar la colonia a su caja definitiva.** Hoy ninguna operación mueve una colonia de caja. Toca cuando se
  ocupe la primera trampa. Ese PR tiene que decidir tres cosas que este deja anotadas: la fecha desde la que
  cuenta (sin ella, «hubo reposición» compararía con el día de la captura), a qué caja pertenecen los registros
  anteriores, y qué pasa con una «ocupada» tardía de antes del trasiego.
- **Retirar una caja** (decisión 36), que hoy no existe para ninguna. Conviene que siga a éste.
- **Trasladar una trampa** a otro meliponario.
- **Las revisiones dentro de la visita y del informe del cliente.** El trabajo de V-9 (el informe que congela
  cajas y colonias) tiene que usar `SOLO_COLMENAS`, o las trampas le llegarán al cliente como cajas sin
  atender.
- **Fotos sin señal** y **trampas para enjambres de *Apis***, que nadie ha pedido.

## Sin comprobar

- **Producción.** Nadie la ha consultado: no consta si alguna trampa ya está dada de alta como caja normal.
- **La ronda sin señal en un teléfono de verdad.** Está leída en el código; hay que probarla en un navegador
  sin conexión antes de fusionar el PR 2.

## Pruebas que mandan

- **PR 1:** medir todas las cifras de un meliponario con dos colmenas, añadir cuatro trampas y exigir las
  mismas cifras. Después quitar el filtro lector por lector y ver caer cada caso por su nombre. Un control
  con `system: null`, que tiene que seguir contando.
- **PR 1:** un guardia que **descubre** las lecturas de `Hive`, `HivePlacement` y `Colony` en vez de
  enumerarlas, y exige que cada una diga si filtra o por qué no. Con entradas hostiles escritas a mano. No ve lo
  que una pantalla hace con `apiary.hives`: eso lo cubre una prueba de la página con trampas.
- **PR 1:** alguien con permiso de proyecto ve y abre un meliponario que sólo tiene trampas, y no pierde la
  consulta a vecinos en uno mixto.
- **PR 2:** repetir la prueba de las cifras con una trampa **ocupada, alimentada y tratada** junto a una colmena
  con el alimento vencido: el aviso tiene que seguir saltando.
- **PR 2:** el modelo de fuerza bruta sobre la función pura, y contra la base las secuencias que rompieron los
  diseños anteriores: 3/5/10 desordenada; 3/10/fin/3; 3, 10, «vacía» 5 y «ocupada» 7 tardías; dos teléfonos el
  mismo día.
- **PR 2:** lo que la fuerza bruta no ve: «vacía» del 7 guardada y «ocupada» del 5 que llega tarde, que no hace
  nacer colonia; y 6, «vacía» 5, 4 y 3, anulando la «vacía», que deja el inicio en el 3.
- **PR 2:** «ocupada» 3, exploradoras 5, «ocupada» 7, en los dos órdenes de llegada: avisa siempre. Y un enjambre
  que se va el mismo día en que se ve otro: «Fue otro» tiene que ofrecerse.
- **PR 2:** un fin a las 20:00 de Panamá y una «ocupada» al día siguiente; un fin a las 20:00 del día anterior al
  inicio, que se rechaza; y una revisión a las 06:30 en un sitio sin zona.
- **PR 2:** dos envíos simultáneos del mismo enjambre dan una colonia; el mismo borrador dos veces responde
  «duplicado»; y el mismo borrador contra otra trampa se rechaza.
- **PR 2:** anular la única «ocupada», la primera de dos, y la segunda y después la primera; con y sin otros
  registros en la colonia, incluidos su fin y una foto suya.
