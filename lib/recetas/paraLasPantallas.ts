/**
 * Lo que las pantallas operativas de la receta con pasos leen de la base — Parte 2a, tarea 13 (2026-10-03; integrada el 2026-10-04; contratos de los
 * Rulings T06-INV, T11-INV y T12-INV aplicados el 2026-10-16).
 * docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md: §4.1 (qué registro cumple qué tipo), §4.3 (el avance),
 * §4.5 (los avisos de recepción), §5.2 (la receta Libre se define antes de ejecutarse) y §5.3 (las lecturas de cierre).
 *
 * **Cuatro lecturas, y todas piden `view` sobre el lote que se mira**: leer lo que se podría hacer no es hacerlo, y el servicio de cada registro
 * vuelve a pedir `manage`. Un proceso que vive en un lote que quien mira no puede ver (R7, la decisión conservadora de la Parte 1: «las
 * asignaciones estrechan») NO enseña nada de lo suyo: ni los pasos de su receta, ni las lecturas de su lote, ni sus avisos de recepción.
 *
 * **Esta es la puerta de tres funciones que NO autorizan** (Ruling INV: la clasificación del inventario de acceso no es evidencia de protección, la
 * prueba de rechazo de cada una sí). `avanceDelProceso` (tarea 6), `lecturasCandidatasDeCierre` (tarea 11) y `avisosDeRecepcion` (tarea 12) leen sin
 * preguntar quién mira, y devuelven ids, fechas y valores de procesos, lecturas y recepciones que viven en lotes que quien mira quizá no ve. Aquí se
 * autoriza ANTES de llamarlas y se filtra lo que sale. Para que siga siendo cierto, dos guardias de arquitectura fijan quién importa dos de ellas
 * (`avisos-de-recepcion-por-una-puerta` para `avisosDeRecepcion`; `lecturas-candidatas-por-sus-puertas` para `lecturasCandidatasDeCierre`) y
 * `ritmo-con-quien-lo-lea` exige que `avisosDeRecepcion` tenga quien la use. De `avanceDelProceso` no hay guardia de importadores: la defiende la prueba de
 * rechazo de `pasosParaElegir` (`tests/recetas/paraLasPantallas.test.ts`), que fija el orden y lo que sale.
 *
 * **`pasosParaElegir`** dice, para el formulario de UN registro, qué pasos de la receta del proceso que cubre al lote puede cumplir y
 * cuál se propone. La regla de la propuesta es la del avance de la tarea 6 restringida al registro: *el primer paso posterior al
 * último cumplido que ESTE registro puede cumplir*. Si «el siguiente» del avance lo cumple el registro, es ése (la prueba lo ata); si
 * no —el siguiente global es un despulpado y el formulario es el de secado—, el avance no le sirve a ese formulario y se propone el
 * primero de su clase. **Inferencia de la casa sobre el §4.3, no del paquete.** Un paso se puede repetir (el multiproceso secado →
 * tratamiento → secado): se ofrecen TODOS los de su clase, con cuántas veces se cumplió cada uno, y sólo uno viene elegido.
 * **Del avance sólo sale un recuento** (`hechos`), nunca los ids ni las fechas de los registros (Ruling T06-INV): el hilo de un proceso dividido
 * pasa por procesos que viven en lotes ancestros que quien mira puede no ver. Si una pantalla futura necesitara enseñarlos, tiene que filtrarlos
 * por la cobertura con permisos del lote (`coberturaDelLote`), no por aquí.
 *
 * **`opcionesParaPlanear`** son los vocabularios del formulario de la receta Libre: los tipos de paso y los seis catálogos de ejes. Lo leen
 * las pantallas, no las escribe nadie: la receta Libre la crea el servicio de abrir (tarea 10).
 *
 * **`lecturasParaMarcar`** envuelve con la autorización de leer el lote la ÚNICA definición de qué se puede marcar como lectura de cierre,
 * `lecturasCandidatasDeCierre` (tarea 11, adjudicación I4): la que usa también el servicio al validar, así que la pantalla no ofrece lo que el
 * servicio rechazaría. De una corrida, el lote que ENTRÓ en ella (`loteDeLaCorrida`, R5 de la tarea 11) se TOMA de la corrida —la entrada de su primera
 * transformación, lo que lee `resolveRunSourceLot`— y no se supone igual al de la ficha que se mira (R21): el id de la corrida y el lote que se mira son
 * dos datos que nadie ata. Encima de la definición sólo quita lo de lotes que quien mira no puede ver, ordena por fecha y se queda con las más recientes.
 *
 * **`avisosParaLaPagina`** da los avisos de recepción del lote (tarea 12, `avisosDeRecepcion`) a quien puede ver el lote y el proceso que lo cubre.
 * Los cinco tipos de aviso (PE-77/78: la receta que no declara la recepción, o la declara sin banda, también se DICE) son o de la receta —no llevan
 * recepción— o de una recepción concreta. **De una recepción sólo sale lo que identifica (su id, su fecha, su Brix y de dónde viene) a quien puede ver
 * algún lote que ella armó** (Ruling T12-INV): a quien no, el mismo aviso se reduce a su tipo y su banda —lo que la receta pidió, que es suyo— y los
 * reducidos iguales se juntan en uno, para que ni la fecha, ni el Brix, ni cuántas recepciones son, ni de quién salgan. La lista de recepciones
 * que `avisosDeRecepcion` también calcula no se reenvía nunca.
 */
import { prisma } from "../db";
import { requireLotAccess, TraceabilityAccessError } from "../traceability/lots";
import { LotProcessError } from "../traceability/errorDeProceso";
import { detalleDeRecepciones } from "../traceability/lotesDeBeneficio";
import { enMinusculas, procesoQueCubre } from "../traceability/procesoDelLinaje";
import { avanceDelProceso } from "./avance";
import { lecturasCandidatasDeCierre, type RegistroDeLecturasDeCierre } from "./lecturasDeCierre";
import type { EjeDeCatalogo, OpcionDeCatalogo, OpcionesParaPlanear, PasoParaElegir, PasosParaElegir, TipoParaDeclarar } from "./pasosDelFormulario";
import { avisosDeRecepcion, type AvisoDeRecepcion, type BandaDeBrix } from "./recepcion";
import { TIPOS_DE_PASO, TIPOS_POR_REGISTRO, type RegistroDePaso, type TipoDePaso } from "./vocabulario";

export type { OpcionesParaPlanear, PasoParaElegir, PasosParaElegir, TipoParaDeclarar } from "./pasosDelFormulario";
export type { AvisoDeRecepcion } from "./recepcion";

const CATALOGO_TIPO_PASO = "tipo_paso";

/** Cuántas lecturas se ofrecen para marcar como mucho: las más recientes. */
export const MAX_LECTURAS_PARA_MARCAR = 20;

/** Lo que hace falta de un lote para preguntar si quien mira puede verlo. */
const LOTE_PARA_MIRAR = { projectId: true, locationId: true, classification: true } as const;
type LoteParaMirar = Parameters<typeof requireLotAccess>[2][number];

/** Una lectura que se ofrece como casilla: la que motivó un cierre o un manejo. El valor ya es un número. */
export interface LecturaParaMarcar {
  id: string;
  variable: string;
  valor: number;
  unidad: string;
  occurredAt: Date;
}

/**
 * Dónde se marcan las lecturas: los tres registros que tienen columna en `process_step_closing_reading` (tarea 11). El manejo del proceso aún
 * no existe cuando se ofrecen —se marca al registrarlo—, así que su proceso lo resuelve la función desde el lote que se mira. De una corrida basta su
 * id: el lote que entró en ella (`loteDeLaCorrida` de la tarea 11) también lo resuelve la función, desde la corrida y no desde el lote que se mira (R21).
 */
export type DondeSeMarca =
  | { registro: "fermentationRun"; registroId: string }
  | { registro: "dryingRun"; registroId: string }
  | { registro: "lotProcessIntervention" };

/**
 * Un aviso de una recepción que quien mira no puede ver, reducido a lo que no la identifica: su tipo y la banda de la receta contra la que se
 * comparó. Sin el id de la recepción, sin su fecha, sin su Brix y sin el lado de la banda por el que se salió: cada uno diría algo de un lote
 * que quien mira no ve. Sólo los dos tipos que nacen de una recepción tienen forma reducida; los otros tres son de la receta.
 */
export type AvisoReducido =
  | { readonly tipo: "recepcion_sin_brix"; readonly banda: BandaDeBrix }
  | { readonly tipo: "brix_fuera_de_la_banda"; readonly banda: BandaDeBrix };

/**
 * Un aviso de recepción con lo que la pantalla necesita para decirlo. Tres formas, que se distinguen sin adivinar:
 * - un aviso de la receta o del lote (`sin_recepcion`, `receta_sin_paso_de_recepcion`, `paso_de_recepcion_sin_banda`): no tiene recepción, y
 *   `recepcion` es `null`;
 * - el aviso de una recepción que quien mira ve (lleva `recepcionId`): el aviso entero, con `recepcion` —de dónde viene— cuando se puede nombrar;
 * - el aviso de una recepción que no ve (`AvisoReducido`, sin `recepcionId`): sólo su tipo y su banda, y `recepcion` es `null`.
 */
export interface AvisoParaLaPagina {
  aviso: AvisoDeRecepcion | AvisoReducido;
  recepcion: { origen: string; detalle: string | null } | null;
}

/** De qué catálogo sale cada eje que es un valor de catálogo (diseño §3). */
const CATALOGO_DEL_EJE: Readonly<Record<EjeDeCatalogo, string>> = {
  estadoFruto: "estado_cereza",
  oxigeno: "condicion_oxigeno",
  temperatura: "manejo_temperatura",
  fuenteMicrobiana: "fuente_microbiana",
  medio: "medio_lavado",
  fisico: "fisico",
};

/**
 * Los ids del catálogo `tipo_paso` de estos tipos, en el orden en que se piden. Falla A VOZ ALTA si falta alguno: sin la semilla
 * de la tarea 2 un formulario sin tipos parecería un formulario sin nada que declarar, y es justo el cero que significa «no miré».
 */
async function idsDeTipos(tipos: readonly TipoDePaso[]): Promise<TipoParaDeclarar[]> {
  const valores = await prisma.variableCatalogValue.findMany({
    where: { catalog: { key: CATALOGO_TIPO_PASO }, value: { in: [...tipos] } },
    select: { id: true, value: true },
  });
  const idDe = new Map(valores.map((v) => [v.value, v.id]));
  return tipos.map((tipo) => {
    const id = idDe.get(tipo);
    if (id === undefined) throw new Error(`el catálogo tipo_paso no tiene «${tipo}»: la semilla no corrió después de la tarea 2`);
    return { id, tipo };
  });
}

/** ¿Puede quien mira VER este lote? Sólo se traga la negativa: un fallo de la base leído como «no puedes» sería un permiso denegado en silencio. */
async function puedeVer(userAccountId: string, lote: LoteParaMirar): Promise<boolean> {
  try {
    await requireLotAccess(userAccountId, "view", [lote]);
    return true;
  } catch (error) {
    if (error instanceof TraceabilityAccessError) return false;
    throw error;
  }
}

/**
 * ¿Ve quien mira el lote donde vive el proceso que cubre al lote que mira? (R7). El proceso puede vivir en un ancestro; el propio lote ya se
 * autorizó, y un ancestro que no se ve deja al proceso a oscuras: ni sus pasos, ni sus lecturas, ni sus avisos.
 */
async function elProcesoSeVe(userAccountId: string, lot: LoteParaMirar & { id: string }, loteDelProceso: string): Promise<boolean> {
  if (loteDelProceso === lot.id) return true;
  const dueno = await prisma.lot.findUnique({ where: { id: loteDelProceso }, select: LOTE_PARA_MIRAR });
  return dueno !== null && (await puedeVer(userAccountId, dueno));
}

export async function pasosParaElegir(userAccountId: string, lotId: string, registro: RegistroDePaso): Promise<PasosParaElegir> {
  const lot = await prisma.lot.findUnique({ where: { id: enMinusculas(lotId) } });
  if (!lot) throw new LotProcessError("lot_not_found");
  await requireLotAccess(userAccountId, "view", [lot]);

  // Sólo una fermentación declara su tipo desde su formulario (ver `PasosParaElegir.tipos`).
  const tipos = registro === "fermentationRun" ? await idsDeTipos(TIPOS_POR_REGISTRO[registro]) : [];
  const cobertura = await procesoQueCubre(prisma, lot.id);
  if (cobertura.estado !== "abierto") return { visible: true, recetaTienePasos: false, pasos: [], tipos };

  if (!(await elProcesoSeVe(userAccountId, lot, cobertura.vigente.lotId))) {
    // R7: el proceso vive donde quien mira no ve. Sus pasos no se enseñan, y el avance —que no autoriza y trae los ids y las fechas de los registros
    // de TODO el hilo— ni se calcula (Ruling T06-INV). El único dato que sale es si la receta tiene pasos, que es lo que el servicio dirá al rechazar
    // un registro sin paso ni motivo (`desviacion_sin_motivo`), y se lee de la versión y no del avance.
    const versionId = cobertura.vigente.processRecipeVersionId;
    const recetaTienePasos = versionId !== null && (await prisma.processRecipeStep.count({ where: { recipeVersionId: versionId } })) > 0;
    return { visible: false, recetaTienePasos, pasos: [], tipos };
  }

  const avance = await avanceDelProceso(prisma, lot.id);
  if (avance === null) return { visible: true, recetaTienePasos: false, pasos: [], tipos };
  const recetaTienePasos = avance.pasos.length > 0;
  const cumple: readonly string[] = TIPOS_POR_REGISTRO[registro];
  const ultimoHecho = Math.max(0, ...avance.pasos.filter((p) => p.registros.length > 0).map((p) => p.seq));
  const intenciones = new Map<string, string | null>();
  if (avance.recipeVersionId !== null) {
    const filas = await prisma.processRecipeStep.findMany({
      where: { recipeVersionId: avance.recipeVersionId },
      select: { id: true, intencion: true },
    });
    for (const s of filas) intenciones.set(s.id, s.intencion);
  }
  // De los registros de cada paso sólo cuántos son: ni sus ids ni sus fechas (ver la cabecera).
  const pasos: PasoParaElegir[] = avance.pasos
    .filter((p) => cumple.includes(p.tipo))
    .map((p) => ({
      stepId: p.stepId,
      seq: p.seq,
      tipo: p.tipo,
      intencion: intenciones.get(p.stepId) ?? null,
      opcional: p.opcional,
      hechos: p.registros.length,
      pendiente: p.seq > ultimoHecho,
    }));
  return { visible: true, recetaTienePasos, pasos, tipos };
}

export async function opcionesParaPlanear(userAccountId: string, lotId: string): Promise<OpcionesParaPlanear> {
  const lot = await prisma.lot.findUnique({ where: { id: enMinusculas(lotId) } });
  if (!lot) throw new LotProcessError("lot_not_found");
  await requireLotAccess(userAccountId, "view", [lot]);
  const [tipos, valores] = await Promise.all([
    idsDeTipos(TIPOS_DE_PASO),
    prisma.variableCatalogValue.findMany({
      where: { catalog: { key: { in: Object.values(CATALOGO_DEL_EJE) } } },
      select: { id: true, value: true, catalog: { select: { key: true } } },
      orderBy: [{ displayOrder: "asc" }, { value: "asc" }],
    }),
  ]);
  // Un objeto con cada eje escrito, y no un `Object.fromEntries(…) as …` (no compila: TS2352) ni un `{} as …`: añadir un eje a `EjeDeCatalogo` sin
  // ofrecerlo aquí no compila.
  const delEje = (eje: EjeDeCatalogo): OpcionDeCatalogo[] =>
    valores.filter((v) => v.catalog.key === CATALOGO_DEL_EJE[eje]).map((v) => ({ id: v.id, label: v.value }));
  return {
    tipos,
    ejes: {
      estadoFruto: delEje("estadoFruto"),
      oxigeno: delEje("oxigeno"),
      temperatura: delEje("temperatura"),
      fuenteMicrobiana: delEje("fuenteMicrobiana"),
      medio: delEje("medio"),
      fisico: delEje("fisico"),
    },
  };
}

/**
 * El lote que ENTRÓ en una corrida: la entrada de su primera transformación, que es lo que leen `resolveRunSourceLot` (fermentación y secado) y la
 * apertura de bandejas, y el lote sobre el que el servicio pide `manage` al cerrarla. `null` si la corrida no tiene transformación (una corrida cruda,
 * o un id que no es de ninguna): sin lote de entrada no hay lecturas «de la corrida», y el servicio tampoco la cerraría. No autoriza: quien la llama ya
 * pidió `view` sobre el lote que mira, y el lote de entrada —que puede ser otro— pasa después por la misma pregunta, lote por lote.
 */
async function loteDeEntradaDeLaCorrida(corrida: { registro: "fermentationRun" | "dryingRun"; registroId: string }): Promise<string | null> {
  const transformacion = await prisma.lotTransformation.findFirst({
    where: corrida.registro === "fermentationRun" ? { fermentationRunId: corrida.registroId } : { dryingRunId: corrida.registroId },
    orderBy: { occurredAt: "asc" },
    select: { inputs: { select: { lotId: true } } },
  });
  return transformacion?.inputs[0]?.lotId ?? null;
}

/**
 * Las lecturas que se ofrecen como casillas «las que motivaron este cierre o este manejo» (diseño §5.3), más recientes primero y como mucho
 * `MAX_LECTURAS_PARA_MARCAR`. Qué se puede marcar lo dice `lecturasCandidatasDeCierre` y sólo ella: de una fermentación o de un secado, la
 * lectura VIGENTE de cada cadena de correcciones cuya raíz se tomó en ESA corrida y en el lote que entró en ella; de un manejo del proceso, la de
 * las cadenas del lote donde vive el proceso o de un descendiente suyo, desde que el proceso empezó. Aquí se añade lo que ella no puede saber: que
 * quien mira vea el lote de cada lectura (un descendiente puede estar en una parcela que no ve; y el lote de entrada de una corrida, también) y,
 * para el manejo, que vea el lote donde vive el proceso (R7). Es la autorización de LEER el lote de la corrida que pide el Ruling T11-INV: la
 * definición devuelve valores, no autoriza, y sin este filtro un id de corrida de otro lote traería sus lecturas.
 *
 * **El lote que entró en una corrida se toma de la corrida (R21), no se supone el de la ficha que se mira.** El id de la corrida y el lote que se mira
 * son dos datos que nadie ata (con una corrida ABIERTA coinciden hoy: su transformación de arranque no tiene salidas, y sólo la ficha del lote de entrada
 * la muestra abierta; aquí no se apoya en eso). Con el lote de la ficha como «lote de entrada», la definición de la tarea 11 repetiría lo que quien llama
 * dice, el servicio —que decide por el lote de entrada de la corrida— rechazaría lo que aquí se ofreciera, y el filtro de abajo no trabajaría nunca en una
 * corrida: lo único en la lista sería del lote que ya se ve. Tomarlo de la corrida lo deja trabajar: el lote que entró puede ser uno que quien mira no ve,
 * y entonces no se ofrece nada.
 *
 * Para el manejo del proceso sin proceso abierto que cubra al lote, o con uno que quien mira no ve, no hay nada que ofrecer: `[]`. Tampoco de una
 * corrida sin lote de entrada.
 */
export async function lecturasParaMarcar(userAccountId: string, lotId: string, donde: DondeSeMarca): Promise<LecturaParaMarcar[]> {
  const lot = await prisma.lot.findUnique({ where: { id: enMinusculas(lotId) } });
  if (!lot) throw new LotProcessError("lot_not_found");
  await requireLotAccess(userAccountId, "view", [lot]);

  let registro: RegistroDeLecturasDeCierre;
  if (donde.registro === "lotProcessIntervention") {
    const cobertura = await procesoQueCubre(prisma, lot.id);
    if (cobertura.estado !== "abierto") return [];
    if (!(await elProcesoSeVe(userAccountId, lot, cobertura.vigente.lotId))) return [];
    const proceso = await prisma.lotProcess.findUnique({ where: { id: cobertura.vigente.id }, select: { startedAt: true } });
    if (proceso === null) return [];
    // `registroId` es el del manejo, que aún no existe: la definición de qué se puede marcar no lo usa.
    registro = { registro: "lotProcessIntervention", registroId: "", loteDelProceso: cobertura.vigente.lotId, desde: proceso.startedAt };
  } else {
    // R21: el lote que ENTRÓ en la corrida, tomado de la corrida; sin él no hay lecturas «de la corrida» que ofrecer.
    const loteDeLaCorrida = await loteDeEntradaDeLaCorrida(donde);
    if (loteDeLaCorrida === null) return [];
    registro = { registro: donde.registro, registroId: donde.registroId, loteDeLaCorrida };
  }

  const { candidatas } = await lecturasCandidatasDeCierre(prisma, registro);
  const seVe = new Map<string, boolean>([[lot.id, true]]);
  const ofrecidas: typeof candidatas = [];
  for (const c of candidatas) {
    if (c.lotId === null) continue;
    let ve = seVe.get(c.lotId);
    if (ve === undefined) {
      const dueno = await prisma.lot.findUnique({ where: { id: c.lotId }, select: LOTE_PARA_MIRAR });
      ve = dueno !== null && (await puedeVer(userAccountId, dueno));
      seVe.set(c.lotId, ve);
    }
    if (ve) ofrecidas.push(c);
  }
  return ofrecidas
    .sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())
    .slice(0, MAX_LECTURAS_PARA_MARCAR)
    .map((c) => ({ id: c.id, variable: c.variable, valor: c.value.toNumber(), unidad: c.unit, occurredAt: c.occurredAt }));
}

/**
 * De dónde viene cada recepción —quién entregó, de qué parcela o de qué proveedor—, **sólo** de las que armaron algún lote que quien mira puede
 * ver. Una recepción puede haber armado varios lotes; basta uno. Las demás no están en el mapa: y no estar en el mapa es lo que decide que su aviso se
 * reduzca (ver `avisosParaLaPagina`), de modo que esta pregunta es la ÚNICA que separa lo que se nombra de lo que se oculta.
 */
async function recepcionesQueQuienMiraVe(userAccountId: string, recepcionIds: readonly string[]) {
  if (recepcionIds.length === 0) return new Map<string, { origen: string; detalle: string | null }>();
  const vinculos = await prisma.loteDesdeRecepcion.findMany({
    where: { recepcionId: { in: [...recepcionIds] } },
    select: { recepcionId: true, lotId: true, lot: { select: LOTE_PARA_MIRAR } },
  });
  const seVe = new Map<string, boolean>();
  const visibles = new Set<string>();
  for (const v of vinculos) {
    if (visibles.has(v.recepcionId)) continue;
    let ve = seVe.get(v.lotId);
    if (ve === undefined) {
      ve = await puedeVer(userAccountId, v.lot);
      seVe.set(v.lotId, ve);
    }
    if (ve) visibles.add(v.recepcionId);
  }
  const detalle = await detalleDeRecepciones([...visibles]);
  return new Map([...detalle].map(([id, d]) => [id, { origen: d.origen, detalle: d.detalle }] as const));
}

/** El aviso de una recepción, sin lo que la identifica: su tipo y su banda. */
function reducir(aviso: Extract<AvisoDeRecepcion, { recepcionId: string }>): AvisoReducido {
  return aviso.tipo === "recepcion_sin_brix"
    ? { tipo: "recepcion_sin_brix", banda: aviso.banda }
    : { tipo: "brix_fuera_de_la_banda", banda: aviso.banda };
}

/**
 * Los avisos de recepción del lote (diseño §4.5): qué recepciones de su ascendencia caen fuera de la banda de Brix que la receta pide a la
 * llegada, cuáles llegaron sin Brix, que no hay ninguna, o que la receta no declara lo que se iba a comparar (PE-77/78). Se CALCULAN al leer
 * (`avisosDeRecepcion`, tarea 12); nada se guarda. Avisan, no bloquean. `[]` si ningún proceso cubre al lote (sin proceso o una mezcla), o si el
 * proceso vive en un lote que quien mira no ve (R7).
 *
 * **Lo que sale de cada recepción depende de lo que quien mira ve** (Ruling T12-INV), y se decide recepción por recepción: si puede ver algún lote que
 * ella armó, el aviso va entero y con la recepción nombrada; si no, va reducido a su tipo y su banda y los reducidos iguales (mismo tipo y mismo paso de
 * la receta) salen una sola vez. La lista `recepciones` que la tarea 12 calcula —ids, fechas y Brix de TODA la ascendencia— no sale.
 *
 * **Un linaje más hondo que el tope sale como `LotProcessError("lineage_too_deep")` y no como una lista vacía.** Un `[]` por no haber podido mirar
 * se leería «sin avisos», que es justo el cero que significa «no miré»; con el error, la página dice el motivo con su texto (`processLineageTooDeep`), como
 * hace con el de la cobertura.
 */
export async function avisosParaLaPagina(userAccountId: string, lotId: string): Promise<AvisoParaLaPagina[]> {
  const lot = await prisma.lot.findUnique({ where: { id: enMinusculas(lotId) } });
  if (!lot) throw new LotProcessError("lot_not_found");
  await requireLotAccess(userAccountId, "view", [lot]);

  const cobertura = await procesoQueCubre(prisma, lot.id);
  if (cobertura.vigente === null) return [];
  if (!(await elProcesoSeVe(userAccountId, lot, cobertura.vigente.lotId))) return [];

  const calculados = await avisosDeRecepcion(prisma, lot.id);
  if (calculados === null) return [];
  const idsDeRecepcion = [...new Set(calculados.avisos.flatMap((a) => ("recepcionId" in a ? [a.recepcionId] : [])))];
  const nombradas = await recepcionesQueQuienMiraVe(userAccountId, idsDeRecepcion);

  const salida: AvisoParaLaPagina[] = [];
  const reducidosYaDichos = new Set<string>();
  for (const aviso of calculados.avisos) {
    // Un aviso de la receta o del lote: no nombra ninguna recepción.
    if (!("recepcionId" in aviso)) {
      salida.push({ aviso, recepcion: null });
      continue;
    }
    const nombre = nombradas.get(aviso.recepcionId);
    if (nombre !== undefined) {
      salida.push({ aviso, recepcion: nombre });
      continue;
    }
    // Una recepción de lotes que quien mira no ve: sin su id, sin su fecha y sin su Brix, y una sola vez por tipo y paso.
    const reducido = reducir(aviso);
    const clave = `${reducido.tipo}:${reducido.banda.stepId}`;
    if (reducidosYaDichos.has(clave)) continue;
    reducidosYaDichos.add(clave);
    salida.push({ aviso: reducido, recepcion: null });
  }
  return salida;
}
