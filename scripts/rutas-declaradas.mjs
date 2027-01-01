/**
 * Manifiesto de rutas: la clasificación se **declara**, no se infiere.
 *
 * La revisión independiente del plan (compuerta 2) lo pidió así: clasificar por
 * grep mide «presencia de una señal conocida», no «página gateada», y un
 * clasificador que reconoce su propio vocabulario no reconoce la pérdida del
 * control. Aquí la intención es un dato; el análisis estático de
 * `inventario-de-rutas.mjs` sólo **contrasta** y falla si discrepan.
 *
 * Añadir una ruta pública es un acto deliberado y visible en el diff.
 *
 * Categorías:
 *
 * - `publica-discover`   Lee por `lib/discover/service.ts`, cuyo `PUBLIC_WHERE`
 *                        exige `classification: 'public'` Y `status: 'approved'`
 *                        en las consultas de nivel superior. ADR-024 §3: «the
 *                        single path every public route reads». **No se ha
 *                        comprobado que cada relación incluida (program, tags,
 *                        autor, variantes) lleve el mismo filtro**; eso es parte
 *                        de la frontera de RBAC, no de este manifiesto.
 * - `publica-sin-datos`  **GET sin lectura de datos observada** (inspección del
 *                        2026-08-28). No es una fuente normativa: si mañana la
 *                        portada incorpora contenido, la clase cambia.
 * - `publica-rueda`      Lee sólo ruedas marcadas públicas y su única versión
 *                        publicada. Con sesión sensorial puede mostrar borradores;
 *                        la ampliación se decide en el servicio, no en la ruta.
 * - `flujo-auth`         Es el propio flujo de autenticación.
 * - `firma`              Se autentica por firma, no por sesión.
 * - `requiere-sesion`    Debe exigir sesión antes de servir.
 *
 * **Esto NO es la frontera de autorización.** `proxy.ts` y `SECURITY.md` §2 son
 * explícitos: la frontera es el servicio único de RBAC que atraviesa toda
 * lectura o escritura de datos gobernados. Este manifiesto declara *intención de
 * acceso por ruta*; que los datos estén protegidos es otra propiedad y otro
 * control.
 */

export const RUTAS = {
  // — Públicas que leen por el camino público —
  "/discover": { clase: "publica-discover", razon: "Índice de Discover. ADR-024 §3." },
  "/products/[slug]": { clase: "publica-discover", razon: "Detalle de producto aprobado y público." },
  "/projects/[slug]": { clase: "publica-discover", razon: "Detalle de proyecto aprobado y público." },
  "/experiences/[slug]": { clase: "publica-discover", razon: "Detalle de experiencia aprobada y pública." },
  "/stories/[slug]": { clase: "publica-discover", razon: "Detalle de historia aprobada y pública." },
  "/locations/[slug]": { clase: "publica-discover", razon: "Detalle de lugar aprobado y público." },

  // — Públicas que no leen datos —
  "/": { clase: "publica-sin-datos", razon: "GET sin lectura de datos observada (2026-08-28): sólo traducciones." },
  "/login": { clase: "publica-sin-datos", razon: "GET sin lectura de datos observada: traducciones y una acción importada, ninguna consulta." },
  "/signup": { clase: "publica-sin-datos", razon: "GET sin lectura de datos observada: traducciones y una acción importada, ninguna consulta." },

  // — Autenticación y firma —
  "/api/auth/[...nextauth]": { clase: "flujo-auth", razon: "Handler de Auth.js. Exigirle sesión sería imposible de satisfacer." },
  "/api/webhooks/stripe": { clase: "firma", razon: "Stripe se autentica por firma del webhook, no por sesión." },

  // — Todo lo demás exige sesión —
  "/admin/users": { clase: "requiere-sesion", razon: "Administración de usuarios y permisos." },
  "/admin/users/[assignmentId]/permisos": { clase: "requiere-sesion", razon: "Ajustes de permiso de una asignación concreta." },
  "/ai": { clase: "requiere-sesion", razon: "Asistente sobre datos del titular." },
  "/api/export": { clase: "requiere-sesion", razon: "Descarga de datos. Responde 401/403, no redirige: es una descarga." },
  "/api/v1/devices": { clase: "requiere-sesion", metodos: ["POST"], razon: "P4 §1. Registra un aparato que sincronizará. Responde 401 en JSON, no redirige: la llama un cliente, no un navegador que navega." },
  "/api/v1/auth/device": { clase: "flujo-auth", razon: "P4 §2. Alta de aparato con credenciales: es el propio flujo de autenticación del carril de tokens, así que exigirle sesión sería imposible de satisfacer." },
  "/api/v1/auth/token": { clase: "flujo-auth", razon: "P4 §2. Canje de refresh por access. Se autentica con el refresh, no con sesión." },
  "/api/v1/ingest/notehub": { clase: "secreto-de-ruta", metodos: ["POST"], razon: "Artefactos de colmena T7. Lo que mandan los nodos de sensores por la ruta de Blues Notehub. Se autentica con un secreto portador (NOTEHUB_ROUTE_SECRET), comparado en tiempo constante; sin secreto configurado responde 401 a todo. Después, el notecard_uid tiene que ser de un nodo del registro." },
  "/api/v1/sync/field-events": { clase: "requiere-sesion", metodos: ["POST"], razon: "P4 §4. Push por lotes. 401 en JSON; 200 aunque haya rechazos, porque un rechazo es respuesta del protocolo y no fallo de la petición." },
  "/api/v1/sync/authorization": { clase: "requiere-sesion", razon: "P4 §8. Instantánea de autorización firmada. Decide qué OFRECE la interfaz; la autorización real sigue siendo can() en cada mutación." },
  "/api/v1/sync/field-media": { clase: "requiere-sesion", metodos: ["POST"], razon: "P4 §7. Cola de medios en dos pasos: firma una URL y luego registra el Asset y su FieldEvent. El servidor nunca sostiene los bytes." },
  "/api/v1/sync/field-work": { clase: "requiere-sesion", razon: "P4 §5. Pull por cursor. El ámbito lo resuelve el servidor contra el RBAC, no lo pide el aparato." },
  "/apiaries": { clase: "requiere-sesion", razon: "Operación de apiarios." },
  "/apiaries/new": { clase: "requiere-sesion", razon: "Crear un apiario: exige apiary:manage a nivel plataforma." },
  "/apiaries/[id]": { clase: "requiere-sesion", razon: "Operación de apiarios." },
  "/apiaries/[id]/etiquetas": { clase: "requiere-sesion", razon: "La hoja de calcomanias QR de un apiario. Mismo regimen que el apiario: quien no lo ve, no imprime sus codigos." },
  "/apiaries/[id]/nidos-trampa": { clase: "requiere-sesion", razon: "Los nidos trampa de un meliponario (ADR-202). Autoriza getApiaryDetail; 404 a quien no ve el sitio y en un apiario de Apis." },
  "/apiaries/[id]/hives/[hiveId]": { clase: "requiere-sesion", razon: "Operación de apiarios." },
  "/bookings/success": { clase: "requiere-sesion", razon: "Confirmación de una reserva del titular." },
  "/calibration": { clase: "requiere-sesion", razon: "Calibración sensorial." },
  "/calibration/[calibrationSessionId]": { clase: "requiere-sesion", razon: "Calibración sensorial." },
  "/cart": { clase: "requiere-sesion", razon: "Carrito del titular." },
  "/checkout/success": { clase: "requiere-sesion", razon: "Confirmación de compra del titular." },
  "/competitions": { clase: "requiere-sesion", razon: "Gestión de competencias." },
  "/competitions/[editionId]": { clase: "requiere-sesion", razon: "Gestión de competencias." },
  "/content": { clase: "requiere-sesion", razon: "Autoría de contenido, incluido el no aprobado." },
  "/content/new": { clase: "requiere-sesion", razon: "Autoría de contenido." },
  "/content/[id]": { clase: "requiere-sesion", razon: "Autoría de contenido." },
  "/lots": { clase: "requiere-sesion", razon: "Trazabilidad de lotes." },
  "/lots/[id]": { clase: "requiere-sesion", razon: "Trazabilidad de lotes." },
  "/lots/[id]/report": { clase: "requiere-sesion", razon: "Informe de lote." },
  "/lots/[id]/clasificacion": { clase: "requiere-sesion", razon: "Comparar la clasificación por malla entre lotes; la página exige sesión y la lectura recorta con `resolveLotVisibility`, que devuelve `sinAmbito` en vez de una lista vacía cuando la cuenta no alcanza ningún lote." },
  "/lots/[id]/drying/new": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/lots/[id]/fermentation/new": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/lots/[id]/green-selection/new": { clase: "requiere-sesion", razon: "Clasificación de café verde; la página exige sesión y el servicio vuelve a autorizar el lote de entrada." },
  "/lots/[id]/hulling/new": { clase: "requiere-sesion", razon: "Trilla de café almacenado; la página exige sesión y el servicio vuelve a autorizar el lote de entrada." },
  "/lots/[id]/process": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/reports/proceso": { clase: "requiere-sesion", razon: "Reporte transversal de lotes: proceso, tueste y taza." },
  "/lots/[id]/roast/new": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/lots/[id]/samples/new": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/lots/[id]/storage/new": { clase: "requiere-sesion", razon: "Operación sobre un lote." },
  "/my-nectar": { clase: "requiere-sesion", razon: "Espacio del titular. Único prefijo que además gatea `proxy.ts`." },
  "/partner": { clase: "requiere-sesion", razon: "Espacio de socios, por asignación." },
  "/partner/[projectId]": { clase: "requiere-sesion", razon: "Espacio de socios, por asignación." },
  "/fincas": { clase: "requiere-sesion", razon: "Elegir la finca (spec fincas y parcelas §3.1): lista las de `listarFincas`, que parte de `getManageableContext`; elegir sólo guarda una cookie que acota, nunca autoriza." },
  "/fincas/[siteId]/logotipo": { clase: "requiere-sesion", razon: "Cambiar el logotipo de una finca (2026-09-21): 404 sin `location:manage_attributes` sobre esa finca; las dos acciones de subida lo vuelven a exigir." },
  "/fincas/[siteId]/destino": { clase: "requiere-sesion", razon: "A qué beneficio envía su cereza una finca (ADR-194, 2026-09-30): 404 sin `lot:manage` sobre esa finca —el MISMO permiso que exige `declararDestinoDeFinca`, no el de atributos, para que la pantalla no se abra con un permiso y guarde con otro—, y la acción lo vuelve a exigir junto a `lot:view` sobre el beneficio elegido." },
  "/fincas/nueva": { clase: "requiere-sesion", razon: "Dar de alta una finca (spec fincas y parcelas §3.2): 404 sin `organization:create_farm`, que sólo tiene el administrador de plataforma; la acción lo vuelve a exigir." },
  "/mis-entregas": { clase: "requiere-sesion", razon: "La pantalla del recolector (spec jornada y entrega §3.6): 404 sin harvest_delivery:create_own; `misEntregas` sólo lee las asignaciones y entregas de la Person de la propia cuenta, y anotar, reportar y subir fotos lo vuelve a autorizar cada servicio." },
  "/beneficio/recepcion": { clase: "requiere-sesion", razon: "Recepción de cereza del beneficio elegido (spec recepción §4): 404 sin lot:view o lot:manage; cada lector exige lot:view sobre ESE beneficio y recibir, rechazar y anular exigen lot:manage y la regla de dos personas en el servicio." },
  "/beneficio/pedidos": { clase: "requiere-sesion", razon: "Pedidos de cereza del beneficio elegido (spec recepción §3.3): 404 sin lot:view o lot:manage; listar exige lot:view sobre ESE beneficio y crear o cerrar, lot:manage en el servicio." },
  "/finca/jornadas": { clase: "requiere-sesion", razon: "Jornadas de cosecha de la finca elegida (spec jornada y entrega §3.6): 404 sin lot:view o lot:manage; `jornadasDeFinca` exige lot:view sobre ESA finca, y abrir o añadir recolectores lo vuelve a exigir el servicio con lot:manage." },
  "/finca/jornadas/[id]": { clase: "requiere-sesion", razon: "Una jornada de cosecha: `detalleDeJornada` exige lot:view sobre su finca y da 404 si no; anotar, anular y cerrar los vuelve a autorizar cada servicio." },
  "/finca": { clase: "requiere-sesion", razon: "Índice de la sección Finca, sin formularios: exige location:manage_attributes, lot:view o lot:manage, la misma regla que su entrada del menú, y cada enlace sólo se ofrece a quien puede usar su destino." },
  "/finca/trampas": { clase: "requiere-sesion", razon: "Todas las trampas de una finca, filtradas a los lotes que el visor puede ver (specimen:view o specimen:manage); sin ningún lote accesible, getFincaTrampas lanza y la pantalla dice explícitamente que no hay acceso." },
  "/finca/trampas/ronda": { clase: "requiere-sesion", razon: "La ronda de trampas en tarjetas, spec §4.2: misma comprobación de acceso que /finca/trampas (specimen:view o specimen:manage sobre alguno de los lotes de la finca)." },
  "/plots": { clase: "requiere-sesion", razon: "Parcelas de finca." },
  "/plots/[id]": { clase: "requiere-sesion", razon: "Lo sembrado en una parcela." },
  "/plots/[id]/ajustes": { clase: "requiere-sesion", razon: "Gestionar una parcela: siembras, condiciones y calicatas." },
  "/plots/[id]/jornada/nueva": { clase: "requiere-sesion", razon: "Abrir una jornada de campo, mudado fuera del tablero (Tarea 6)." },
  "/plots/[id]/muestras/nueva": { clase: "requiere-sesion", razon: "Registrar una muestra de suelo o foliar, mudado fuera del tablero (Tarea 6)." },
  "/plots/[id]/suelo/nuevo": { clase: "requiere-sesion", razon: "Describir una calicata nueva, mudado fuera del tablero (Tarea 6)." },
  "/plots/[id]/fotos/nueva": { clase: "requiere-sesion", razon: "Subir una fotografía general de la parcela, mudado fuera del tablero (Tarea 6, fix round 1)." },
  "/plots/[id]/manejo/nuevo": { clase: "requiere-sesion", razon: "Registrar un manejo fitosanitario de la parcela." },
  "/plots/[id]/manejo/[interventionId]": { clase: "requiere-sesion", razon: "Detalle y corrección de una intervención fitosanitaria." },
  "/plots/[id]/floracion/nueva": { clase: "requiere-sesion", razon: "Registrar una floración de la parcela (F1): la puerta del aviso de polinizadores de /manejo/nuevo." },
  "/plots/[id]/microparcela/nueva": { clase: "requiere-sesion", razon: "Crear una microparcela dentro de esta parcela (spec fincas y parcelas §3.3): es configuración, no captura de campo, y se mudó fuera del tablero — decisión de Daniel del 2026-09-19, la microparcela nunca fue un tipo de bloque." },
  "/biochar": { clase: "requiere-sesion", razon: "Lotes de biochar producidos en la finca." },
  "/biochar/[id]": { clase: "requiere-sesion", razon: "Un lote de biochar y su registro de quema." },
  "/field-sessions/[id]": { clase: "requiere-sesion", razon: "Una jornada de campo y su hilo de eventos." },
  "/informe/[token]": {
    clase: "publica-sin-datos",
    razon:
      "El informe de una visita abierto por su enlace. SIN sesión a propósito: el token ES la " +
      "autorización, va hasheado en la base, caduca y se puede revocar. No expone nada más que el " +
      "snapshot de esa versión, y devuelve 404 igual si no existe, caducó o fue revocado.",
  },
  "/field-sessions/[id]/report": { clase: "requiere-sesion", razon: "Una jornada de campo y su hilo de eventos." },
  "/inspecciones/nueva": { clase: "requiere-sesion", razon: "Inspección manual: sample:manage sobre lote y cama; registrarInspeccion autoriza cada contexto y guarda acto y muestras juntos." },
  "/instalaciones": { clase: "requiere-sesion", razon: "Árbol de secado con location:manage_attributes; la ausencia de permiso se muestra como fallo explícito." },
  "/instalaciones/nueva": { clase: "requiere-sesion", razon: "Alta de instalación: location:manage_attributes sobre el sitio padre, comprobado también por el servicio." },
  "/instalaciones/[id]": { clase: "requiere-sesion", razon: "Administración de instalación y camas: autorización individual de lectura, creación y edición; escrituras con auditoría atómica." },
  "/bodegas": { clase: "requiere-sesion", razon: "Lista de bodegas con location:manage_attributes; la ausencia de permiso se muestra filtrando la lista." },
  "/bodegas/nueva": { clase: "requiere-sesion", razon: "Alta de bodega: location:edit_beneficio sobre el padre, comprobado también por el servicio." },
  "/bodegas/[id]": { clase: "requiere-sesion", razon: "Detalle de bodega y sus rutinas: autorización individual de lectura." },
  "/beneficio": { clase: "requiere-sesion", razon: "El tablero del beneficio arriba y el índice de la sección abajo (ADR-193): exige lot:view o lot:manage, la misma regla que su entrada del menú. Es de LECTURA — los lotes del tablero los acota `datosDelTablero` con la visibilidad real, y sin ámbito lo dice en vez de pintar un tablero vacío—, y cada enlace sólo se ofrece a quien puede usar su destino." },
  "/beneficio/ajustes": { clase: "requiere-sesion", razon: "Configuración del beneficio, separada de la operación: exige location:manage_attributes y location:create_site sobre el sitio padre, comprobados también por el servicio; sin permiso da 404, no una página vacía." },
  "/beneficio/secado": { clase: "requiere-sesion", razon: "La cola de secado: qué hay en cada área y qué le toca. Sólo lee, y lo que trae lo acota `resolveLotVisibility` sobre los lotes —no permisos de instalación, que le cerrarían la cola al operario para quien se escribe—; sin ámbito responde «no ves ninguno todavía», que no es «no hay ninguno»." },
  "/beneficio/secado/[unidad]": { clase: "requiere-sesion", razon: "La ficha de una unidad de secado. Sólo lee, y la autorización VIENE DE LA COLA: si la cuenta no ve el lote, la unidad no aparece en su cola y la ficha da 404. No distingue «no existe» de «no la ves» a propósito — distinguirlas diría que la unidad existe y está ocupada a quien no debe saberlo." },
  "/beneficio/bandejas": { clase: "requiere-sesion", razon: "Tipos de bandeja, su capacidad por estado, registro numerado y pesaje: cada sección se ofrece según el permiso real (equipment:view/edit_beneficio) y el servicio vuelve a exigirlo." },
  "/tienda": { clase: "requiere-sesion", razon: "La tienda por dentro (ADR-163): recepciones pendientes y variantes. Exige commerce:manage_store y contesta 404 a quien no lo tiene; confirmarRecepcion y crearVariante vuelven a exigirlo." },
  "/inventario": { clase: "requiere-sesion", razon: "Inventario de materiales consumibles: exige lot:view sobre el ámbito de cada lote, y la lista omite lo que quien mira no puede ver. Un lote sin ubicación cae a plataforma." },
  "/inventario/recibir": { clase: "requiere-sesion", razon: "Recibir un medicamento en el botiquín: ofrece sólo los sitios con lot:manage de quien mira; recibirLote vuelve a juzgar el permiso, y completar o crear el producto exige equipment:manage." },
  "/inventario/lotes/[id]": { clase: "requiere-sesion", razon: "Un lote del inventario y sus cuatro movimientos (contar, cuadrar, botar, perder). No tiene lector propio: reusa listarInventario, que ya exige lot:view, y un lote fuera de lo que esa cuenta ve es un 404. Las cuatro escrituras vuelven a juzgar lot:manage en el servicio." },
  "/equipos": { clase: "requiere-sesion", razon: "Inventario de equipos e instrumentos: exige equipment:view sobre el ámbito de cada uno, y la lista omite lo que quien mira no puede ver." },
  "/equipos/nuevo": { clase: "requiere-sesion", razon: "Registrar un equipo. Sólo ofrece los sitios donde quien mira tiene equipment:manage, y vuelve a resolverlos en el servidor: el value de un desplegable no es autorización." },
  "/equipos/[id]": { clase: "requiere-sesion", razon: "Un equipo, su verificación contra patrones y su condición. Verificar e informar exigen equipment:report_condition; sin permiso da 404, no una página vacía." },
  "/equipos/modelos": { clase: "requiere-sesion", razon: "Catálogo de modelos de equipo: compartidos y los de las organizaciones cuyos sitios quien mira puede ver (lib/catalogos/propiedad.ts)." },
  "/equipos/modelos/nuevo": { clase: "requiere-sesion", razon: "Dar de alta un modelo. Compartido sólo con equipment:manage en plataforma; propio, en un sitio de esa organización, que el servidor vuelve a resolver." },
  "/equipos/proveedores/nuevo": { clase: "requiere-sesion", razon: "Dar de alta un proveedor de equipos (ADR-188). Formulario sólo; la compuerta es el servicio, que exige equipment_supplier:create en algún ámbito — un proveedor no tiene ubicación sobre la que juzgarlo." },
  "/equipos/modelos/[id]": { clase: "requiere-sesion", razon: "Un modelo, sus especificaciones y documentos. Fuera de lo visible da 404; editar y retirar exigen el permiso de catálogo." },
  "/recipes": { clase: "requiere-sesion", razon: "Recetas y formulación." },
  "/recipes/new": { clase: "requiere-sesion", razon: "Recetas y formulación." },
  "/recipes/[id]": { clase: "requiere-sesion", razon: "Recetas y formulación." },
  "/recipes/[id]/pasos/nuevo": { clase: "requiere-sesion", razon: "Añadir un paso a un borrador de receta (diseño de la Parte 2a, §6): exige el permiso de autoría de recetas en la organización de la receta (lot:approve_exception, el del Coffee Process Manager, V16; puedeAutoriaDeReceta), con el que getRecipeForEditor la abre sin que haga falta operar ningún lote (Ruling C4), y responde 404 a quien puede leer la receta pero no escribirla (a quien no puede leerla, la negativa de getRecipeForEditor); con la versión ya publicada vuelve a la receta, y agregarPaso vuelve a exigirlo todo." },
  "/recipes/[id]/pasos/[stepId]": { clase: "requiere-sesion", razon: "Editar un paso de un borrador de receta, o VERLO de sólo lectura si su versión ya no es un borrador (publicada o del historial: el formulario entero dentro de un fieldset deshabilitado, sin botón de guardar): las mismas condiciones que añadirlo, sin ampliar quién puede leer; un paso que ninguna versión de la receta tiene vuelve a la receta, y actualizarPaso vuelve a exigirlo todo." },
  "/research": { clase: "requiere-sesion", razon: "Protocolos de investigación." },
  "/research/new": { clase: "requiere-sesion", razon: "Protocolos de investigación." },
  "/research/[protocolId]": { clase: "requiere-sesion", razon: "Protocolos de investigación." },
  "/research/execute/[protocolVersionId]": { clase: "requiere-sesion", razon: "Ejecución de un protocolo." },
  "/research/treatments/[id]": { clase: "requiere-sesion", razon: "Tratamientos de investigación." },
  "/sensory/new": { clase: "requiere-sesion", razon: "Montar una cata: exige sensory:manage_session." },
  "/sensory/external-report": {
    clase: "requiere-sesion",
    razon: "Registrar el informe de un evaluador externo: exige sensory:manage_session.",
  },
  "/sensory": { clase: "requiere-sesion", razon: "Evaluación sensorial, incluida la ciega." },
  "/sensory/[sessionId]": { clase: "requiere-sesion", razon: "Evaluación sensorial." },
  "/sensory/herramientas/ruedas": {
    clase: "publica-rueda",
    razon: "Catálogo educativo: sin sesión sólo lista ruedas isPublic con versión published; el servicio acota antes de consultar.",
  },
  "/sensory/herramientas/ruedas/[wheel]": {
    clase: "publica-rueda",
    razon: "Detalle educativo: sin sesión exige rueda isPublic y versión published; borradores sólo con permiso sensorial.",
  },
  "/start": { clase: "requiere-sesion", razon: "Aterrizaje tras iniciar sesión." },
};

// Las clases válidas las valida `inventario-de-rutas.mjs`; no se exporta una
// segunda lista que pudiera desincronizarse en silencio.
