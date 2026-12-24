import { tuesteVisible } from "./tuesteVisible";
import { CLASSIFICATION_LEVELS, permissionKey, type ClassificationLevel } from "../rbac/types";
/**
 * Phase 1, ticket T1 (docs/implementation/PHASE_1_TECHNICAL_EXECUTION_PLAN.md
 * §8, §34). Canonical Lot + LotTransformation — the mechanism underneath
 * DOMAIN_MODEL.md §4's Agricultural Traceability chain, reconciling it with
 * COMMERCE_OPERATIONS_TOOLS_ARCHITECTURE.md §F's already-approved design.
 *
 * Append-only by construction: there is deliberately no `updateLot` or
 * `updateLotTransformation` function in this file. A correction is always a
 * new LotTransformation, never an edit to an existing one — the same
 * principle already proven for sensory.Assessment and
 * SensoryProtocolVersion elsewhere in this codebase (execution plan §8.2).
 *
 * RBAC: Farm Operator Assignments may be scoped to `project` or `location`
 * (execution plan §26 decision record) — a *location*-scoped Assignment only
 * authorizes an action against a Lot if the Lot itself resolves to that
 * location (RBAC.md §3's leaf-scope containment rule), so every check here
 * tries every scope target a Lot actually carries (project, location),
 * never just one.
 */
import { prisma } from "../db";
import { LIST_LIMIT, truncate } from "../listLimit";
import { sortByName } from "../naturalOrder";
import { can, getResolvedAssignments } from "../rbac/service";
import { recordAuditEvent } from "../audit";
import type { ScopeTarget } from "../rbac/types";
import type { Prisma, ProvenanceClass } from "../../generated/prisma/client";
import { settleMassBalance } from "./balance";
import { antesDeTransformar, dividirProcesoEnTx, procesoQueCubre, TRANSACCION_DEL_LINAJE, type ProcesoEnCadena, type TipoConReglaDeProceso } from "./procesoDelLinaje";
import { LotProcessError } from "./errorDeProceso";
import { validarMasaDeSubproducto } from "./subproductos";
import type { ByproductDestination, ByproductType, HoneyProcessAct } from "../../generated/prisma/client";
import { leerEnmiendas } from "./enmiendas";
import { exigirPersonaPermitida, personasPermitidas, type Ancla } from "../people/quienLoHizo";
import { UUID } from "../validation/uuid";

export class TraceabilityAccessError extends Error {}

/**
 * Las dos lecturas que reciben el id de la URL (`/lots/[id]` y sus subrutas) lo
 * comprueban aquí antes de ir a la base. Sin esto, `/lots/no-es-un-id` llegaba a
 * Postgres, Prisma lanzaba `P2007` y la página —que sólo atrapa esta clase— daba
 * un 500 en vez de «no existe» (2026-10-09). No se atrapa el error de Prisma: así
 * cualquier otro sigue subiendo como lo que es.
 */
function exigirFormaDeId(lotId: string) {
  if (!UUID.test(lotId)) throw new TraceabilityAccessError("lot_not_found");
}

/**
 * P0 §6 — `lot:override_balance`, held by Platform Admin and deliberately not
 * by Farm Operator. Separate from `lot:manage` for the same reason A7 kept
 * `apiary:manage` away from the Colony Event Recorder: recording what
 * happened and accepting that it does not add up are different acts, and the
 * second one is the one worth restricting.
 */
export async function requireBalanceOverride(
  userAccountId: string,
  lots: ReadonlyArray<{ projectId: string | null; locationId: string | null; classification: ClassificationLevel }>,
) {
  for (const lot of lots) {
    for (const target of scopeTargetsFor(lot)) {
      if (await can(userAccountId, "override_balance", "lot", target, lot.classification)) return;
    }
  }
  throw new TraceabilityAccessError("no_balance_override");
}

/** Every concrete scope target a Lot (or a to-be-created Lot's parent context) resolves against — never just one. */
export function scopeTargetsFor(input: { projectId?: string | null; locationId?: string | null }): ScopeTarget[] {
  const targets: ScopeTarget[] = [];
  if (input.projectId) targets.push({ scopeType: "project", scopeRefId: input.projectId });
  if (input.locationId) targets.push({ scopeType: "location", scopeRefId: input.locationId });
  // A Lot with neither is only manageable platform-wide — `can()` already
  // resolves a Platform Admin's assignment against any concrete target, but
  // with no project/location to point at, the only target left to check is
  // platform scope itself.
  if (targets.length === 0) targets.push({ scopeType: "platform", scopeRefId: null });
  return targets;
}

/**
 * ADR-062/063 — `classification` is required on every candidate, deliberately.
 *
 * The gate was skipped here for as long as it was optional. A caller that has
 * the Lot loaded passes `lot.classification`; a caller creating a record
 * passes the classification the record will carry, which for a new Lot is the
 * schema default `internal`. "May this user create an internal lot" is a real
 * question and now gets asked.
 *
 * **ESTO ES UN «O», NO UN «Y» — y la diferencia autoriza de más.** Vuelve en cuanto UNO de los
 * candidatos pasa, así que pasarle varias unidades de golpe **autoriza el conjunto entero a quien
 * sólo puede tocar una**. Medido el 2026-09-29 sobre las seis unidades de una tanda de volteo
 * (PR #526): se pide UNA VEZ POR UNIDAD, y fuera de la transacción. Quien pase una lista tiene que
 * querer decir «con que pueda con cualquiera de éstos, basta».
 */
export async function requireLotAccess(
  userAccountId: string,
  // `release` se añadió el 2026-09-16 y NO es un escalón más de `manage`: es un
  // permiso distinto porque todo `Farm Operator` tiene `manage`, y autorizar una
  // venta no es trabajo de campo (§A.4 del spec de reposo).
  action: "manage" | "view" | "release",
  candidates: ReadonlyArray<{
    projectId?: string | null;
    locationId?: string | null;
    classification: ClassificationLevel;
  }>,
) {
  for (const candidate of candidates) {
    for (const target of scopeTargetsFor(candidate)) {
      if (await can(userAccountId, action, "lot", target, candidate.classification)) return;
    }
  }
  throw new TraceabilityAccessError("no_lot_access");
}

/**
 * De los lotes DUEÑOS de unos procesos, los que quien mira puede VER. **La regla de quién ve un proceso que vive en
 * otro lote, en un solo sitio**: la usan `coberturaDelLote` y el historial de la ficha (`sujetosDelProcesoQueCubre`).
 *
 * `view` sobre el lote mirado no autoriza los procesos de otros lotes (revisión final de la Parte 1, 2026-10-03), así
 * que cada dueño se pregunta por SEPARADO: `requireLotAccess` con varios candidatos autoriza si pasa cualquiera.
 * `loteMirado` entra sin preguntar: quien llama ya lo autorizó.
 *
 * Vive aquí y no en `procesoDelLinaje.ts`, que no autoriza ni importa este archivo.
 */
export async function lotesDuenosVisibles(userAccountId: string, loteMirado: string, duenos: readonly string[]): Promise<Set<string>> {
  const filas = await prisma.lot.findMany({
    where: { id: { in: [...new Set(duenos)] } },
    select: { id: true, projectId: true, locationId: true, classification: true },
  });
  const visibles = new Set<string>([loteMirado]);
  for (const dueno of filas) {
    if (dueno.id === loteMirado) continue;
    try {
      await requireLotAccess(userAccountId, "view", [dueno]);
      visibles.add(dueno.id);
    } catch (error) {
      if (!(error instanceof TraceabilityAccessError)) throw error;
    }
  }
  return visibles;
}

/**
 * The classification a not-yet-created record will carry. Matches the schema
 * default on Lot/Sample/SensorySession; kept as a named constant so a caller
 * asking "can this user create one" is visibly asking about `internal`.
 */
export const DEFAULT_NEW_RECORD_CLASSIFICATION: ClassificationLevel = "internal";

export interface CreateLotInput {
  lotCode: string;
  // A3 (22_APIARY_V1_SCOPING_REPORT.md §2) added "honey" to the DB enum;
  // kept in sync here rather than left stale — a caller creating or
  // filtering a honey Lot through the generic createLot()/getLotList()
  // path needs this widened, same as every prior lotType addition.
  lotType: "cherry" | "processing" | "drying" | "parchment" | "dry_cherry" | "green" | "roast" | "sample" | "other" | "honey";
  // P0 §7 — required, matching Lot.organizationId. A batch belongs to whoever
  // owns it, and the per-organization lotCode uniqueness has nothing to scope
  // against without it.
  organizationId: string;
  projectId?: string | null;
  locationId?: string | null;
}

export async function createLot(userAccountId: string, input: CreateLotInput) {
  await requireLotAccess(userAccountId, "manage", [{ ...input, classification: DEFAULT_NEW_RECORD_CLASSIFICATION }]);

  return prisma.lot.create({
    data: {
      lotCode: input.lotCode,
      lotType: input.lotType,
      organizationId: input.organizationId,
      projectId: input.projectId ?? null,
      locationId: input.locationId ?? null,
      createdBy: userAccountId,
    },
  });
}

export interface RecordTransformationInput {
  transformationType:
    | "split"
    | "merge"
    | "blend"
    | "stage_change"
    | "sample_extraction"
    | "loss"
    | "disposal"
    | "sale"
    // P3 — kept in sync with the DB enum by hand, same as CreateLotInput.lotType.
    | "selection"
    // La trilla. Va aquí Y en el enum de Prisma: esta unión se mantiene a mano,
    // así que añadir el valor al esquema NO la actualiza, y sin esta línea
    // ninguna llamada podría registrar una trilla aunque la base la aceptara.
    | "hulling"
    // ADR-161 — procesar y envasar miel. Misma regla: el enum de Prisma NO actualiza esta unión.
    | "honey_processing"
    | "packaging";
  occurredAt: Date;
  operatorPersonId?: string | null;
  notes?: string | null;
  // T9.5: required, no fallback — the caller (app/actions/traceability.ts)
  // must state a real class for every transformation type; there is no
  // single correct default across split/merge/blend/stage_change/etc.
  provenanceClass: ProvenanceClass;
  sourceReference?: string | null;
  /**
   * Cómo estaba la cereza al pesarla. Se declara **sólo cuando el método moja la cereza** —la
   * flotación— porque es entonces cuando la diferencia entre escurrida y mojada es agua y no
   * calidad (decisión de Daniel, 2026-09-19). `null` es «sin declarar», nunca una suposición.
   */
  condicionDePesaje?: "DRAINED" | "WET" | "DRY" | null;
  /**
   * Un gancho que corre DENTRO de la transacción, justo antes de confirmarla. Existe para que un
   * cálculo derivado —hoy el veredicto de calidad de un lote— no pueda guardarse por separado de
   * la transformación que lo cambia: si lanza, la transformación entera revierte. No es un sitio
   * para efectos de fuera (correos, subidas): lo que haga aquí tiene que poder deshacerse.
   */
  enLaMismaTransaccion?: (tx: Prisma.TransactionClient, transformationId: string) => Promise<void>;
  inputs: ReadonlyArray<{ lotId: string; quantity?: number | null; unit?: string | null }>;
  // New Lot(s) this transformation produces — every LotTransformation output
  // is a freshly created Lot row (execution plan §8.1's lineage diagram: a
  // stage change, a split, a merge all produce a *new* node, never mutate an
  // existing one), never a reference to a pre-existing Lot. Empty for
  // loss/disposal/sale, and for sample_extraction in this ticket (Sample
  // creation is T5, not T1 — the transformation record itself is still
  // valid with zero Lot outputs).
  outputs: ReadonlyArray<{
    lotCode: string;
    lotType: CreateLotInput["lotType"];
    quantity?: number | null;
    unit?: string | null;
    // P3 §3 — set on a rejection stream. Its presence is what marks the
    // resulting Lot as a reject; `lotType` still states the material's stage.
    rejectionCategoryValueId?: string | null;
    greenScreenMin?: number | null;
    greenScreenMax?: number | null;
    greenScreenSystem?: string | null;
    greenScreenStatus?: "measured" | "supplier_declared" | "qualitative" | "unknown" | null;
    greenGradeNote?: string | null;
    greenUniformityPct?: number | null;
  }>;
  // P0 (§4) — material that leaves without becoming an output lot: mucilage,
  // water, handling. Declaring it is what turns an unexplained difference
  // into an explained one.
  declaredLossQuantity?: number | null;
  declaredLossUnit?: string | null;
  declaredLossReason?: string | null;
  // P3 §1 — only meaningful for transformationType `selection`.
  selectionMethodValueId?: string | null;
  equipmentNote?: string | null;
  /** ADR-161 — sólo en `honey_processing`; la base lo exige con un CHECK. */
  honeyProcessActs?: HoneyProcessAct[];
  honeyProcessOtherNote?: string | null;
  /** ADR-161 — sólo en `packaging`; la base lo exige con un CHECK. */
  packageCount?: number | null;
  packageNetMassG?: number | null;
  /**
   * P0 (§4, §6) — accept a transformation that does not reconcile within the
   * organization's tolerance. Requires `lot:override_balance`, which Farm
   * Operator deliberately does not hold: the operator records what the scale
   * says; accepting a discrepancy is someone else's call.
   *
   * Never suppresses the Deviation — the discrepancy happened either way.
   * What this records is that someone with the authority to do so
   * acknowledged it at write time, with a reason, rather than leaving it open
   * for review.
   */
  acceptUnexplained?: { reason: string } | null;
  /**
   * **Custodia — §B.1.** Quién ejecutó la transformación cuando NO fue la
   * organización dueña (Cafelino, Kiva Estate), dónde ocurrió, y cuándo salió y
   * volvió el material. Todos opcionales: mazo y pilón en la propia finca es
   * una de las tres formas reales, y exigirlos la prohibiría.
   */
  performedByOrganizationId?: string | null;
  performedAtLocationId?: string | null;
  custodyOut?: Date | null;
  custodyIn?: Date | null;
  /**
   * **Subproductos que salen de esta transformación** — la cascarilla de una
   * trilla, la pulpa de un despulpado.
   *
   * Van aquí y no en una llamada aparte por dos razones. La primera es
   * atomicidad: una trilla que descuenta el pergamino y falla al crear la
   * cascarilla dejaría material desaparecido del libro mayor. La segunda es el
   * BALANCE: su masa cuenta como salida, y sin eso los 18 kg de cascarilla de
   * una trilla de 100 saldrían como **inexplicados** — el mismo hueco del 18 %
   * que clasificar `hulling` como conservadora existe para evitar, entrando por
   * la otra puerta.
   */
  byproducts?: ReadonlyArray<{
    byproductType: ByproductType;
    destination: ByproductDestination;
    massKg: number;
    producedAtLocationId: string;
    notes?: string | null;
  }>;
}

/**
 * Creates a LotTransformation plus its input rows (referencing existing
 * Lots) and output rows (each backed by a brand-new Lot), atomically. RBAC
 * is checked against every *input* Lot's own project/location scope — an
 * operator must have manage access to at least one of the lots actually
 * being transformed; newly-created outputs inherit no independent scope
 * requirement of their own since they don't exist until this call succeeds.
 */
/**
 * De qué lote de entrada hereda su contexto —organización, proyecto, sitio— el
 * lote que sale de una transformación.
 *
 * **Extraída sin cambiar su comportamiento** para poder probarla de forma
 * determinista: el defecto que tiene depende del orden en que Postgres devuelva
 * las filas, y eso no se puede provocar desde una prueba contra la base.
 */
export function loteDeReferencia<T extends { id: string }>(
  lotesCargados: readonly T[],
  entradas: readonly { lotId: string }[],
): T {
  // **El primero que el operario ESCRIBIÓ**, no el primero que la base devuelva.
  // `findMany` sin `orderBy` no promete ningún orden, así que antes de esto el
  // origen de un lote fusionado lo decidía el recorrido de un índice — y con él
  // la altitud, la parcela y el huso horario que la pantalla imprime (V-001).
  const primero = entradas[0];
  if (!primero) throw new TraceabilityAccessError("inputs_required");
  const elegido = lotesCargados.find((l) => l.id === primero.lotId);
  // **Falla en vez de caer al primero que haya.** Caer sería el defecto original
  // con otra cara: un origen elegido por algo que no es la intención de nadie.
  if (!elegido) throw new TraceabilityAccessError("lot_not_found");
  return elegido;
}

/** Parte 1, R6: las transformaciones que tienen reglas cuando un proceso abierto cubre la entrada. */
const TIPOS_CON_REGLA_DE_PROCESO = new Set<string>(["split", "selection", "merge", "blend"]);

export async function recordTransformation(userAccountId: string, input: RecordTransformationInput) {
  if (input.inputs.length === 0) {
    throw new TraceabilityAccessError("inputs_required");
  }

  const inputLots = await prisma.lot.findMany({
    where: { id: { in: input.inputs.map((i) => i.lotId) } },
  });
  if (inputLots.length !== new Set(input.inputs.map((i) => i.lotId)).size) {
    throw new TraceabilityAccessError("lot_not_found");
  }

  await requireLotAccess(
    userAccountId,
    "manage",
    inputLots.map((lot) => ({ projectId: lot.projectId, locationId: lot.locationId, classification: lot.classification })),
  );
  // Selección y trilla llegan aquí también (`selection.ts`, `trilla.ts`): este guardia es el suyo.
  await exigirPersonaPermitida(
    userAccountId,
    input.operatorPersonId,
    inputLots.map((lot) => ({ projectId: lot.projectId, locationId: lot.locationId })),
  );

  // P0 §6 — the override is authorized before the transaction opens, not
  // discovered halfway through it. Checked against the same scope targets as
  // the write itself, so holding the permission platform-wide or on the
  // relevant project/location both work.
  if (input.acceptUnexplained) {
    await requireBalanceOverride(userAccountId, inputLots);
  }

  const provenanceClass = input.provenanceClass;
  // Parte 1, R6 (2026-10-01). La miel no tiene procesos —y divide en parcial a propósito
  // (`dividirMiel` deja el remanente en el origen)—, así que queda fuera.
  const tocaProceso =
    TIPOS_CON_REGLA_DE_PROCESO.has(input.transformationType) && !inputLots.every((l) => l.lotType === "honey");

  const result = await prisma.$transaction(async (tx) => {
    // Parte 1, R6: lo PRIMERO de la transacción, porque bloquea el linaje de las entradas y ese bloqueo tiene
    // que ir antes que cualquier otra fila que se toque aquí (orden global por id, R2).
    const division = tocaProceso
      ? await antesDeTransformar(tx, {
          tipo: input.transformationType as TipoConReglaDeProceso,
          inputLotIds: input.inputs.map((i) => i.lotId),
          numeroDePartes: input.outputs.length,
        })
      : null;
    const transformation = await tx.lotTransformation.create({
      data: {
        transformationType: input.transformationType,
        occurredAt: input.occurredAt,
        condicionDePesaje: input.condicionDePesaje ?? null,
        operatorPersonId: input.operatorPersonId ?? null,
        notes: input.notes ?? null,
        createdBy: userAccountId,
        provenanceClass,
        sourceReference: input.sourceReference ?? null,
        selectionMethodValueId: input.selectionMethodValueId ?? null,
        equipmentNote: input.equipmentNote ?? null,
        honeyProcessActs: input.honeyProcessActs ?? [],
        honeyProcessOtherNote: input.honeyProcessOtherNote ?? null,
        packageCount: input.packageCount ?? null,
        packageNetMassG: input.packageNetMassG ?? null,
        // Custodia: quién la hizo, dónde, y cuándo salió y volvió el material.
        // Nulos cuando la hizo la propia organización en su propio patio, que
        // es una de las tres formas reales de trillar (§B.1).
        performedByOrganizationId: input.performedByOrganizationId ?? null,
        performedAtLocationId: input.performedAtLocationId ?? null,
        custodyOut: input.custodyOut ?? null,
        custodyIn: input.custodyIn ?? null,
        inputs: {
          create: input.inputs.map((i) => ({
            lotId: i.lotId,
            quantity: i.quantity ?? null,
            unit: i.unit ?? null,
          })),
        },
      },
    });

    // Inherit the first input lot's project/location/organization context —
    // the same farm/plot a material came from, unless a future ticket needs
    // to model a genuine cross-project transfer explicitly. Guaranteed to
    // exist: input.inputs.length was checked non-zero above, and inputLots
    // was verified to match that count.
    const sourceLot = loteDeReferencia(inputLots, input.inputs);

    const outputLots = [];
    for (const output of input.outputs) {
      const outputLot = await tx.lot.create({
        data: {
          lotCode: output.lotCode,
          lotType: output.lotType,
          organizationId: sourceLot.organizationId,
          projectId: sourceLot.projectId,
          locationId: sourceLot.locationId,
          rejectionCategoryValueId: output.rejectionCategoryValueId ?? null,
          greenScreenMin: output.greenScreenMin ?? null,
          greenScreenMax: output.greenScreenMax ?? null,
          greenScreenSystem: output.greenScreenSystem ?? null,
          greenScreenStatus: output.greenScreenStatus ?? null,
          greenGradeNote: output.greenGradeNote ?? null,
          greenUniformityPct: output.greenUniformityPct ?? null,
          createdBy: userAccountId,
        },
      });
      await tx.lotTransformationOutput.create({
        data: {
          transformationId: transformation.id,
          lotId: outputLot.id,
          quantity: output.quantity ?? null,
          unit: output.unit ?? null,
        },
      });
      // Seed the new lot's own quantity ledger so computeCurrentQuantity
      // (lib/traceability/quantity.ts) reports correctly for it from
      // creation, not just for lots created by HarvestEvent/ReceivingEvent
      // — LotTransformationOutput.quantity was previously only a snapshot
      // on the join row, disconnected from SUM(QuantityEvent). Skipped
      // when quantity isn't given, same "missing stays missing" rule as
      // everywhere else.
      if (output.quantity != null && output.unit) {
        await tx.quantityEvent.create({
          data: {
            lotId: outputLot.id,
            eventType: "process_output",
            quantity: output.quantity,
            unit: output.unit,
            occurredAt: input.occurredAt,
            transformationId: transformation.id,
            createdBy: userAccountId,
            // Same reliability as the transformation that produced it.
            provenanceClass,
            sourceReference: input.sourceReference ?? null,
          },
        });
      }
      outputLots.push(outputLot);
    }

    // Los subproductos, DENTRO de la misma transacción: si uno falla, la
    // transformación entera se revierte y el lote de entrada queda intacto.
    for (const sub of input.byproducts ?? []) {
      validarMasaDeSubproducto(sub.massKg);
      await tx.byproductBatch.create({
        data: {
          transformationId: transformation.id,
          byproductType: sub.byproductType,
          destination: sub.destination,
          massKg: sub.massKg,
          producedAtLocationId: sub.producedAtLocationId,
          organizationId: sourceLot.organizationId,
          notes: sub.notes ?? null,
          provenanceClass,
          createdBy: userAccountId,
        },
      });
    }

    // P0 — the half of the ledger that was missing. Guarded by
    // movesMaterial() so a run-opening stage_change (one input, zero outputs)
    // records its marker without consuming anything; see balance.ts.
    const reconciliation = await settleMassBalance(tx, {
      transformationId: transformation.id,
      transformationType: input.transformationType,
      organizationId: sourceLot.organizationId,
      inputs: input.inputs,
      // La masa de cada subproducto cuenta como salida. No crea lote de café
      // —la cascarilla no es café— pero sí es masa que salió del pergamino, y
      // el balance tiene que verla o la declarará inexplicada.
      outputs: [
        ...input.outputs,
        ...(input.byproducts ?? []).map((b) => ({ quantity: b.massKg, unit: "kg" })),
      ],
      occurredAt: input.occurredAt,
      provenanceClass,
      sourceReference: input.sourceReference ?? null,
      createdBy: userAccountId,
      declaredLossQuantity: input.declaredLossQuantity ?? null,
      declaredLossUnit: input.declaredLossUnit ?? null,
      declaredLossReason: input.declaredLossReason ?? null,
      acceptUnexplained: input.acceptUnexplained ?? null,
    });

    // Parte 1, R6: con las partes creadas y la masa ya descontada, cierra el proceso como dividido y da a cada
    // parte su copia. Después del balance, porque el remanente que mira es el saldo que queda tras descontar.
    if (division) {
      await dividirProcesoEnTx(tx, userAccountId, {
        procesoId: division.procesoId,
        transformationId: transformation.id,
        occurredAt: input.occurredAt,
        loteDividido: input.inputs[0]!.lotId,
        cantidadDeEntrada: input.inputs[0]!.quantity ?? null,
        partes: outputLots.map((l) => l.id),
        organizationId: sourceLot.organizationId,
      });
    }

    // C1 §3: evidentiary write (LotTransformation carries provenanceClass).
    //
    // Va DENTRO de la transacción y con `tx`. Antes iba fuera, y su comentario
    // lo justificaba así: «an audit row for a transaction that later rolled
    // back would misrepresent what actually happened». Esa razón no se
    // sostiene — si el audit va dentro y la transacción revierte, el audit
    // revierte con ella, que es exactamente lo que da la atomicidad. Lo que sí
    // ocurría era el fallo contrario: una escritura confirmada podía quedarse
    // SIN su AuditEvent si esta llamada fallaba después del commit. Lo señaló
    // una revisión independiente el 2026-08-31 y es la razón de que
    // `recordAuditEvent` acepte `tx` (ver la cabecera de `lib/audit.ts`).
    await recordAuditEvent(
      {
        actorUserAccountId: userAccountId,
        operation: "lot_transformation.create",
        entityType: "lot_transformation",
        entityId: transformation.id,
        after: transformation,
        sourceInterface: "traceability.service",
      },
      tx,
    );

    // El último acto de la transacción, para que lo que derive de ella no pueda quedarse a medias.
    if (input.enLaMismaTransaccion) await input.enLaMismaTransaccion(tx, transformation.id);

    return { transformation, outputLots, reconciliation };
  }, TRANSACCION_DEL_LINAJE);

  return result;
}

/**
 * Both directions of lineage, via recursive CTEs — "where did this come
 * from" (ancestors, walking output → input backward) and "what did this
 * become" (descendants, walking input → output forward). Execution plan
 * §8.3: no graph database needed, ordinary recursive SQL over the
 * input/output join tables.
 */
export async function getLotLineage(userAccountId: string, lotId: string) {
  const lot = await prisma.lot.findUnique({ where: { id: lotId } });
  if (!lot) throw new TraceabilityAccessError("lot_not_found");

  await requireLotAccess(userAccountId, "view", [{ projectId: lot.projectId, locationId: lot.locationId, classification: lot.classification }]);

  const ancestors = await prisma.$queryRaw<Array<{ lot_id: string; depth: number }>>`
    WITH RECURSIVE ancestry AS (
      SELECT lto.lot_id AS output_lot_id, lti.lot_id AS input_lot_id, 0 AS depth
      FROM traceability.lot_transformation_output lto
      JOIN traceability.lot_transformation_input lti ON lti.transformation_id = lto.transformation_id
      WHERE lto.lot_id = ${lotId}::uuid
      UNION ALL
      SELECT lto.lot_id, lti.lot_id, ancestry.depth + 1
      FROM ancestry
      JOIN traceability.lot_transformation_output lto ON lto.lot_id = ancestry.input_lot_id
      JOIN traceability.lot_transformation_input lti ON lti.transformation_id = lto.transformation_id
    )
    SELECT DISTINCT input_lot_id AS lot_id, depth FROM ancestry ORDER BY depth ASC;
  `;

  const descendants = await prisma.$queryRaw<Array<{ lot_id: string; depth: number }>>`
    WITH RECURSIVE descent AS (
      SELECT lti.lot_id AS input_lot_id, lto.lot_id AS output_lot_id, 0 AS depth
      FROM traceability.lot_transformation_input lti
      JOIN traceability.lot_transformation_output lto ON lto.transformation_id = lti.transformation_id
      WHERE lti.lot_id = ${lotId}::uuid
      UNION ALL
      SELECT lti.lot_id, lto.lot_id, descent.depth + 1
      FROM descent
      JOIN traceability.lot_transformation_input lti ON lti.lot_id = descent.output_lot_id
      JOIN traceability.lot_transformation_output lto ON lto.transformation_id = lti.transformation_id
    )
    SELECT DISTINCT output_lot_id AS lot_id, depth FROM descent ORDER BY depth ASC;
  `;

  // Cada lote de la genealogía se autoriza por separado. De los que no se ven sólo sale cuántos son.
  const todosLosAncestros = ancestors.map((r) => r.lot_id);
  const todosLosDerivados = descendants.map((r) => r.lot_id);
  const visibles = await lotesDuenosVisibles(userAccountId, lotId, [...todosLosAncestros, ...todosLosDerivados]);
  const ancestorLotIds = todosLosAncestros.filter((id) => visibles.has(id));
  const descendantLotIds = todosLosDerivados.filter((id) => visibles.has(id));
  const contarOcultos = (ids: string[]) => new Set(ids.filter((id) => !visibles.has(id))).size;

  // Resolve the ids to lot codes here rather than leaving the page to render
  // "32311e6d" (ADR-080). A batch's parent means something as "PE-98" and
  // nothing as a uuid prefix — the same defect /my-nectar had with scope
  // references. One query covers both directions.
  const related =
    ancestorLotIds.length + descendantLotIds.length > 0
      ? await prisma.lot.findMany({
          where: { id: { in: [...ancestorLotIds, ...descendantLotIds] } },
          select: { id: true, lotCode: true },
        })
      : [];

  return {
    lot,
    ancestorLotIds,
    descendantLotIds,
    /** id → lotCode for everything in `ancestorLotIds` and `descendantLotIds`. */
    lotCodesById: new Map(related.map((l) => [l.id, l.lotCode])),
    /** Cuántos lotes de origen y derivados hay que quien mira no puede ver. */
    ancestrosOcultos: contarOcultos(todosLosAncestros),
    derivadosOcultos: contarOcultos(todosLosDerivados),
  };
}

/**
 * T10 (§29, §34): what Lots (and, by extension, Samples) a user can see for
 * list/dashboard purposes — distinct from `requireLotAccess`'s per-resource
 * check, since "list everything I can see" needs the actual set of
 * project/location scope refs a user's Assignments grant `lot:view`
 * against, not just a yes/no answer for one already-known Lot. A
 * platform-scoped Assignment (RBAC.md §3: "platform always contains")
 * sees everything; a project/location-scoped one sees only Lots resolving
 * to those scopes; a user with no qualifying Assignment sees nothing.
 */
// Exported for R1's listRoastSessions (lib/traceability/roasting.ts) — a
// RoastSession has no projectId/locationId of its own (same as
// FermentationRun/DryingRun), so "which roast sessions can this user see"
// resolves through the same lot-visibility mechanism as everything else,
// applied to the source lot each session's transformation references.
export interface LotVisibility {
  mode: "all" | "none" | "scoped";
  projectIds: string[];
  locationIds: string[];
  /**
   * Las clasificaciones que la cuenta puede ver, por objetivo (`PENDING_IMPLEMENTATIONS/014`, decisión
   * de Daniel del 2026-10-14). `can()` exige, además del permiso, `classification:clear_<nivel>` —salvo
   * para `public`—, y lo cuenta sumando las asignaciones que cubren ESE objetivo. `todo` vale para
   * cualquier lote cuando `mode` es "all"; los mapas, por id, con los descendientes de cada ubicación ya
   * dentro. Un nivel que no aparece no se lista.
   */
  niveles: {
    todo: readonly ClassificationLevel[];
    porProyecto: ReadonlyMap<string, readonly ClassificationLevel[]>;
    porUbicacion: ReadonlyMap<string, readonly ClassificationLevel[]>;
  };
}

const SIN_NIVELES: LotVisibility["niveles"] = { todo: [], porProyecto: new Map(), porUbicacion: new Map() };

/** Lo que `can()` deja pasar con este conjunto de permisos: `public` siempre, el resto con su autorización. */
function nivelesQueLimpia(permisos: ReadonlySet<string>): ClassificationLevel[] {
  return CLASSIFICATION_LEVELS.filter((n) => n === "public" || permisos.has(permissionKey("classification", `clear_${n}`)));
}

/**
 * Los ids dados más todo lo que cuelga de ellos, bajando por `parentLocationId`.
 *
 * Es la mitad que faltaba de ADR-144: `conAncestros` (lib/rbac/service.ts) sube desde el recurso
 * para decidir si UN ámbito lo cubre; esto baja desde el ámbito para construir la LISTA de lo que
 * alcanza. El tope de profundidad no es adorno: un `parentLocationId` en ciclo —nada en el esquema
 * lo impide— colgaría el punto por el que pasa toda la visibilidad de lotes.
 */
const PROFUNDIDAD_MAXIMA_DE_UBICACION = 12;
async function conDescendientes(ids: readonly string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const todos = new Set(ids);
  let frontera = [...ids];
  for (let nivel = 0; nivel < PROFUNDIDAD_MAXIMA_DE_UBICACION && frontera.length > 0; nivel += 1) {
    const hijos = await prisma.location.findMany({
      where: { parentLocationId: { in: frontera } },
      select: { id: true },
    });
    frontera = hijos.map((h) => h.id).filter((id) => !todos.has(id));
    for (const id of frontera) todos.add(id);
  }
  return [...todos];
}

export async function resolveLotVisibility(
  userAccountId: string,
  // "export" reuses this resolver rather than growing a second one: the
  // question "which lots may this person export" is the same scope question
  // as "which may they view", asked of a different permission.
  action: "view" | "manage" | "export" = "view",
): Promise<LotVisibility> {
  // **Los permisos EFECTIVOS, los mismos de `can()`.** Esto leía `roleProfile.permissions` por su
  // cuenta y se saltaba los ajustes por asignación (#357): quitarle a alguien `lot:view` le impedía
  // abrir un lote y la lista, el tablero y el CSV se lo seguían enseñando. Decisión de Daniel,
  // 2026-10-14.
  const asignaciones = await getResolvedAssignments(userAccountId);
  const permiso = permissionKey("lot", action);
  const sumar = (destino: Set<string>, permisos: ResolvedAssignmentPermissions) => {
    for (const [recurso, accion] of permisos) destino.add(permissionKey(recurso, accion));
  };

  // **Por OBJETIVO, como `can()`.** Para un objetivo, `can()` suma las asignaciones de plataforma y las
  // de ESE objetivo exacto —no las de sus ancestros—, y exige ahí el permiso y la autorización de la
  // clasificación. Así que el permiso de una asignación y la autorización de otra se juntan sólo si
  // cubren lo mismo.
  const dePlataforma = new Set<string>();
  const exactos = { project: new Map<string, Set<string>>(), location: new Map<string, Set<string>>() };
  for (const a of asignaciones) {
    if (a.scope.scopeType === "platform") sumar(dePlataforma, a.permissions);
    else if ((a.scope.scopeType === "project" || a.scope.scopeType === "location") && a.scope.scopeRefId) {
      const mapa = exactos[a.scope.scopeType];
      const permisos = mapa.get(a.scope.scopeRefId) ?? new Set<string>();
      sumar(permisos, a.permissions);
      mapa.set(a.scope.scopeRefId, permisos);
    }
  }
  const conPlataforma = (permisos: ReadonlySet<string>) => new Set([...dePlataforma, ...permisos]);

  const todo = dePlataforma.has(permiso) ? nivelesQueLimpia(dePlataforma) : [];

  const porProyecto = new Map<string, ClassificationLevel[]>();
  for (const [id, propios] of exactos.project) {
    const permisos = conPlataforma(propios);
    if (permisos.has(permiso)) porProyecto.set(id, nivelesQueLimpia(permisos));
  }

  // **Y todo lo que cuelga de cada ubicación.** `can()` sube por los ancestros del recurso desde ADR-144
  // —quien manda en la finca manda en lo que hay dentro—, pero esta LISTA miraba sólo el id exacto.
  // Las dos mitades discrepaban: la ficha de una parcela autorizaba y la lista no la enseñaba.
  //
  // Medido el 2026-09-25 con una cuenta Farm Manager de ámbito «Finca Rosina»: la finca tiene seis
  // parcelas y `getManageableContext` devolvía CERO, así que /plots salía vacío y parecía que las
  // parcelas hubieran desaparecido. No es ensanchar permisos: es reconocer la misma contención que
  // la comprobación por recurso ya aplica. Un HERMANO sigue fuera.
  //
  // Una ubicación que cuelga de dos raíces ve la UNIÓN de lo que limpia cada una: `can()` contesta que
  // sí en cuanto un ancestro reúne permiso y autorización. Las raíces se agrupan por niveles para bajar
  // una vez por grupo, no una por raíz.
  const raicesPorNiveles = new Map<string, { niveles: ClassificationLevel[]; ids: string[] }>();
  for (const [id, propios] of exactos.location) {
    const permisos = conPlataforma(propios);
    if (!permisos.has(permiso)) continue;
    const niveles = nivelesQueLimpia(permisos);
    const grupo = raicesPorNiveles.get(niveles.join()) ?? { niveles, ids: [] };
    grupo.ids.push(id);
    raicesPorNiveles.set(niveles.join(), grupo);
  }
  const porUbicacion = new Map<string, ClassificationLevel[]>();
  for (const { niveles, ids } of raicesPorNiveles.values()) {
    for (const id of await conDescendientes(ids)) {
      const ya = porUbicacion.get(id) ?? [];
      porUbicacion.set(id, CLASSIFICATION_LEVELS.filter((n) => ya.includes(n) || niveles.includes(n)));
    }
  }

  const niveles = { todo, porProyecto, porUbicacion };
  if (todo.length > 0) return { mode: "all", projectIds: [], locationIds: [], niveles };
  if (porProyecto.size === 0 && porUbicacion.size === 0) {
    return { mode: "none", projectIds: [], locationIds: [], niveles: SIN_NIVELES };
  }
  return { mode: "scoped", projectIds: [...porProyecto.keys()], locationIds: [...porUbicacion.keys()], niveles };
}

type ResolvedAssignmentPermissions = Awaited<ReturnType<typeof getResolvedAssignments>>[number]["permissions"];

type ClausulaDeVisibilidad = {
  projectId?: { in: string[] };
  locationId?: { in: string[] };
  classification?: { in: ClassificationLevel[] };
};

/** Sin condición de nivel cuando se limpian todos: no se le pide a la base un filtro que no filtra. */
function filtroDeNiveles(niveles: readonly ClassificationLevel[]): Pick<ClausulaDeVisibilidad, "classification"> {
  return niveles.length === CLASSIFICATION_LEVELS.length ? {} : { classification: { in: [...niveles] } };
}

/**
 * Las cláusulas de la lista, una por grupo de ids con los mismos niveles —la consulta crece con los
 * conjuntos distintos de niveles, no con los ids—. Sirven igual para lotes que para muestras: las dos
 * tablas tienen `projectId`, `locationId` y `classification`.
 */
function clausulasDeVisibilidad(visibility: LotVisibility): ClausulaDeVisibilidad[] {
  const { todo, porProyecto, porUbicacion } = visibility.niveles;
  const clausulas: ClausulaDeVisibilidad[] = [];
  if (visibility.mode === "all") clausulas.push(filtroDeNiveles(todo));
  for (const [campo, mapa] of [["projectId", porProyecto], ["locationId", porUbicacion]] as const) {
    const grupos = new Map<string, { niveles: readonly ClassificationLevel[]; ids: string[] }>();
    for (const [id, niveles] of mapa) {
      // Con ámbito de plataforma, un id sólo añade algo si limpia un nivel que `todo` no limpia.
      if (visibility.mode === "all" && niveles.every((n) => todo.includes(n))) continue;
      const grupo = grupos.get(niveles.join()) ?? { niveles, ids: [] };
      grupo.ids.push(id);
      grupos.set(niveles.join(), grupo);
    }
    for (const { niveles, ids } of grupos.values()) clausulas.push({ [campo]: { in: ids }, ...filtroDeNiveles(niveles) });
  }
  return clausulas;
}

/**
 * Null return means "matches nothing" — the caller should short-circuit rather than query with an empty OR (which Prisma/Postgres would read as "matches everything").
 * `{}` sólo cuando la cuenta lo ve todo a todos los niveles: un ámbito de plataforma sin la autorización
 * de `confidential` ya no es «sin filtro» (ficha 014).
 */
export function lotWhereFromVisibility(visibility: LotVisibility): Prisma.LotWhereInput | null {
  return whereDeVisibilidad(visibility);
}

export function sampleWhereFromVisibility(visibility: LotVisibility): Prisma.SampleWhereInput | null {
  return whereDeVisibilidad(visibility);
}

function whereDeVisibilidad(visibility: LotVisibility): { OR: ClausulaDeVisibilidad[] } | ClausulaDeVisibilidad | null {
  if (visibility.mode === "none") return null;
  const clausulas = clausulasDeVisibilidad(visibility);
  // Una cláusula vacía casa con todo, así que las demás sobran.
  if (clausulas.some((c) => Object.keys(c).length === 0)) return {};
  return clausulas.length === 1 ? clausulas[0]! : { OR: clausulas };
}

/**
 * ¿Puede esta cuenta **registrar** en este lote?
 *
 * Pregunta al mismo guardia que usa la escritura en vez de reimplementar la
 * regla, que es justo lo que hacía que la pantalla y el servicio pudieran
 * discrepar: `/lots/[id]` ofrecía seis botones y 16 formularios sin consultar
 * ningún permiso, y los 15 que exigen `lot:manage` los negaba el servicio
 * después. Reimplementar aquí «proyecto o ubicación en el alcance» habría
 * dejado fuera la clasificación, que `requireLotAccess` sí comprueba.
 *
 * Sólo se traga `TraceabilityAccessError` —la negativa—; cualquier otro error
 * sube, porque un fallo de base leído como «no puedes» es un permiso denegado
 * en silencio.
 */
/**
 * El guardia de las MUESTRAS. Vivía privado en `samples.ts`; está aquí desde el 2026-10-12 para que la
 * ficha del lote, el tueste y las mediciones pregunten al MISMO guardia (`PENDING_IMPLEMENTATIONS/005`,
 * dominio `sample`, decisión de Daniel de ese día). `samples.ts` ya importa de este archivo, así que no hay
 * ciclo. Como `requireLotAccess`, aprueba en cuanto UN candidato pasa.
 */
export async function requireSampleAccess(
  userAccountId: string,
  action: "manage" | "view",
  candidates: ReadonlyArray<{ projectId?: string | null; locationId?: string | null; classification: ClassificationLevel }>,
) {
  for (const candidate of candidates) {
    for (const target of scopeTargetsFor(candidate)) {
      if (await can(userAccountId, action, "sample", target, candidate.classification)) return;
    }
  }
  throw new TraceabilityAccessError("no_sample_access");
}

/**
 * ¿Puede VER esta muestra? `sample:view` **o** `sample:manage` (Daniel, 2026-10-12). Aquí `manage` no
 * implica `view` (`lib/rbac/catalog.ts`), y Farm Manager y Farm Operator sólo tienen `sample:manage`:
 * exigir `view` les quitaría ver las muestras que toman ellos mismos. Sólo se traga la negativa.
 */
export async function puedeVerMuestra(
  userAccountId: string,
  ambito: { projectId?: string | null; locationId?: string | null; classification: ClassificationLevel },
): Promise<boolean> {
  for (const accion of ["view", "manage"] as const) {
    try {
      await requireSampleAccess(userAccountId, accion, [ambito]);
      return true;
    } catch (error) {
      if (!(error instanceof TraceabilityAccessError)) throw error;
    }
  }
  return false;
}

/**
 * `donde`, acotado a las muestras que esta cuenta puede VER, o `null` si no puede ver ninguna. Es para
 * las LISTAS con tope (`getActiveOperations`): el permiso se decide por ámbito —proyecto, ubicación y
 * clasificación, que es todo lo que mira el predicado de arriba—, así que se pregunta una vez por cada
 * ámbito que aparece y los permitidos vuelven a la consulta en el `where`. Filtrar la lista ya cortada
 * dejaría a quien ve un proyecto como visor y otro como gestor sin las del segundo, tapadas por las más
 * nuevas del primero. La regla de permisos es de Daniel (2026-10-12; `PENDING_IMPLEMENTATIONS/005`); que
 * entre en la consulta, antes del tope, es de este arreglo.
 */
async function dondeVeLasMuestras(userAccountId: string, donde: Prisma.SampleWhereInput): Promise<Prisma.SampleWhereInput | null> {
  const ambitos = await prisma.sample.groupBy({ by: ["projectId", "locationId", "classification"], where: donde });
  const visibles: Prisma.SampleWhereInput[] = [];
  for (const { projectId, locationId, classification } of ambitos) {
    if (await puedeVerMuestra(userAccountId, { projectId, locationId, classification })) visibles.push({ projectId, locationId, classification });
  }
  return visibles.length === 0 ? null : { AND: [donde, { OR: visibles }] };
}

export async function puedeGestionarLote(
  userAccountId: string,
  lot: { projectId?: string | null; locationId?: string | null; classification: ClassificationLevel },
): Promise<boolean> {
  try {
    await requireLotAccess(userAccountId, "manage", [lot]);
    return true;
  } catch (error) {
    if (error instanceof TraceabilityAccessError) return false;
    throw error;
  }
}

/** La misma regla que `lotWhereFromVisibility`, sobre un lote ya leído. Necesita su clasificación (ficha 014). */
export function lotMatchesVisibility(
  lot: { projectId: string | null; locationId: string | null; classification: ClassificationLevel },
  visibility: LotVisibility,
): boolean {
  if (visibility.mode === "none") return false;
  const { todo, porProyecto, porUbicacion } = visibility.niveles;
  const limpia = (niveles: readonly ClassificationLevel[] | undefined) => niveles?.includes(lot.classification) ?? false;
  return (
    (visibility.mode === "all" && limpia(todo)) ||
    (lot.projectId != null && limpia(porProyecto.get(lot.projectId))) ||
    (lot.locationId != null && limpia(porUbicacion.get(lot.locationId)))
  );
}

export interface LotListFilters {
  lotType?: CreateLotInput["lotType"];
}

// La organización se trae ACOTADA a lo que se pinta, y no entera.
//
// El gate de estas consultas es la clasificación del LOTE: `requireLotAccess`
// recibe `classification: lot.classification`. (Sin paréntesis a propósito —
// `scripts/inventario-de-acceso.mjs` reconoce formas escritas: el nombre de un
// guardia seguido de un paréntesis de apertura, aunque esté en un comentario,
// asciende a guardia la declaración que lo contenga.
// Pasó el 2026-09-05: promovió `lotMatchesVisibility` y con ella
// `getActiveOperations`, que no se había tocado.) La organización
// tiene la suya propia y no se comprueba aquí, así que `organization: true`
// cargaba `contactEmail`, `contactPhone`, `websiteUrl` y `attributes` de una
// organización que puede estar clasificada por encima del lote.
//
// **Medido el 2026-09-05: hoy no expone nada.** Ningún consumidor usa más que
// `name` —comprobado en todo el código—, los componentes cliente reciben
// `{ id, name }`, y en producción no hay ni un lote menos restringido que su
// organización (0 de 43). Lo que se arregla es que eso lo garantizaban los
// datos y el hábito, no el código: el día que alguien pinte un teléfono o pase
// `lot.organization` a un cliente, se envía, y nada avisa.
//
// No se inventa política de clasificación: se deja de traer lo que nadie pinta.
const ORGANIZACION_VISIBLE = { select: { id: true, name: true } } as const;

/**
 * Filterable list for the `/lots` screen (§30 screen 2) — newest first, capped
 * at LIST_LIMIT and reporting when the cap was reached (ADR-087). Still not
 * pagination; the page can now at least say it is not showing everything,
 * where before it silently presented the newest 200 as the whole set.
 *
 * Visibility is in the `where`, so the cap is spent on rows this caller can
 * actually see.
 */
export async function getLotList(userAccountId: string, filters: LotListFilters = {}) {
  const visibility = await resolveLotVisibility(userAccountId);
  const where = lotWhereFromVisibility(visibility);
  // `sinAmbito` distingue «no hay lotes» de «no puedes ver ninguno», que hasta
  // hoy llegaban a la pantalla como el mismo array vacío. La quinta revisión
  // (2026-09-05) lo encontró: `/lots` decía «Nada en curso ahora mismo» a una
  // cuenta sin asignaciones — una afirmación sobre la finca, cuando puede haber
  // fermentaciones corriendo. Y es lo primero que ve alguien recién dado de
  // alta: 13 de 14 cuentas siguen sin poder entrar (P-C).
  if (where === null)
    return {
      ...truncate<
        Prisma.LotGetPayload<{
          include: { project: true; organization: { select: { id: true; name: true } }; location: true; rejectionCategoryValue: { select: { value: true } } };
        }>
      >([]),
      sinAmbito: true,
    };

  const rows = await prisma.lot.findMany({
    where: { ...where, ...(filters.lotType ? { lotType: filters.lotType } : {}) },
    // P3 §3 — a rejection stream is still `cherry` by lotType, deliberately,
    // so without this the batch list shows floaters and accepted coffee as
    // indistinguishable rows. The category is what tells them apart.
    include: { project: true, organization: ORGANIZACION_VISIBLE, location: true, rejectionCategoryValue: { select: { value: true } } },
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT + 1,
  });
  return { ...truncate(rows), sinAmbito: false };
}

// Placeholder threshold for the "requiring attention" card (§23: "past a
// configurable threshold") — Phase 1 has no settings UI to make this
// actually configurable yet, so it's a named constant, not a magic number.
const ATTENTION_MEASUREMENT_STALENESS_HOURS = 24;

/**
 * The four Active Operations cards (§23) — concrete, actionable queries,
 * not a decorative dashboard. Every card is scoped to what this user's
 * Assignments actually let them see.
 */
export async function getActiveOperations(userAccountId: string) {
  const visibility = await resolveLotVisibility(userAccountId);
  if (visibility.mode === "none") {
    // Ver el comentario de `getLotList`: un vacío por falta de ámbito no es un
    // vacío, y la pantalla necesita poder decirlo.
    return { activeFermentationRuns: [], activeDryingRuns: [], lotsNeedingMeasurement: [], samplesAwaitingSensory: [], sinAmbito: true };
  }

  const runInclude = {
    transformations: {
      where: { transformationType: "stage_change" as const },
      orderBy: { occurredAt: "asc" as const },
      take: 1,
      include: { inputs: { include: { lot: { include: { project: true } } } } },
    },
  };

  const [fermentationRunRows, dryingRunRows] = await Promise.all([
    prisma.fermentationRun.findMany({ where: { endedAt: null }, include: runInclude }),
    prisma.dryingRun.findMany({ where: { endedAt: null }, include: runInclude }),
  ]);

  const withSourceLot = <T extends { transformations: Array<{ inputs: Array<{ lot: NonNullable<unknown> }> }> }>(rows: T[]) =>
    rows
      .map((run) => ({ run, lot: run.transformations[0]?.inputs[0]?.lot ?? null }))
      .filter((entry): entry is { run: T; lot: NonNullable<(typeof entry)["lot"]> } => entry.lot != null);

  const activeFermentationRuns = withSourceLot(fermentationRunRows).filter((e) => lotMatchesVisibility(e.lot as Parameters<typeof lotMatchesVisibility>[0], visibility));
  const activeDryingRuns = withSourceLot(dryingRunRows).filter((e) => lotMatchesVisibility(e.lot as Parameters<typeof lotMatchesVisibility>[0], visibility));

  const staleThreshold = new Date(Date.now() - ATTENTION_MEASUREMENT_STALENESS_HOURS * 60 * 60 * 1000);
  const activeLotIds = [
    ...activeFermentationRuns.map((e) => (e.lot as { id: string }).id),
    ...activeDryingRuns.map((e) => (e.lot as { id: string }).id),
  ];
  const recentlyMeasuredLotIds =
    activeLotIds.length === 0
      ? new Set<string>()
      : new Set(
          (
            await prisma.measurement.findMany({
              where: { lotId: { in: activeLotIds }, occurredAt: { gte: staleThreshold } },
              select: { lotId: true },
            })
          ).map((m) => m.lotId),
        );
  const lotsNeedingMeasurement = [...activeFermentationRuns, ...activeDryingRuns]
    .map((e) => e.lot as { id: string; lotCode: string })
    .filter((lot) => !recentlyMeasuredLotIds.has(lot.id));

  // Las muestras pendientes de cata llevan su código en la pantalla: se enseñan sólo a quien puede verlas
  // (`sample:view` o `sample:manage`), no a quien sólo ve el lote (Daniel, 2026-10-12;
  // `PENDING_IMPLEMENTATIONS/005`). El permiso entra en la consulta, antes del tope de 50.
  const sampleWhere = sampleWhereFromVisibility(visibility);
  const pendientesDeCata =
    sampleWhere === null
      ? null
      : await dondeVeLasMuestras(userAccountId, { ...sampleWhere, sourceLotId: { not: null }, blindMappings: { none: {} } });
  const samplesAwaitingSensory =
    pendientesDeCata === null ? [] : await prisma.sample.findMany({ where: pendientesDeCata, orderBy: { createdAt: "desc" }, take: 50 });

  return { activeFermentationRuns, activeDryingRuns, lotsNeedingMeasurement, samplesAwaitingSensory, sinAmbito: false };
}

/**
 * Los sujetos del historial que vienen del PROCESO que cubre al lote: `lot_process`, `lot_process_intervention`
 * y `lot_process_return`. Decisión de Daniel del 2026-10-12 (`PENDING_IMPLEMENTATIONS/023`).
 *
 * El proceso entra con **su cadena**: el vigente y los de más arriba; en una mezcla, el más reciente de cada rama
 * y no su cadena. Se pregunta a `procesoQueCubre`, no por `lotId`: el proceso se abre sobre la cereza y CUBRE a
 * los lotes que salen de ella, y preguntarlo por el lote perdería la primera generación.
 *
 * **Ver el lote mirado no autoriza los procesos que viven en otros lotes.** Entran sólo los de lotes visibles
 * (`lotesDuenosVisibles`, la regla de `coberturaDelLote`): de uno oculto no sale ni él, ni sus intervenciones, ni
 * las devoluciones que lo abrieron, y `procesoOculto` lo dice para que la ficha avise.
 *
 * **Una devolución a secado es del proceso que ABRIÓ** (`continuationLotProcessId`). Buscarla también por el que
 * cerró traía las de las hermanas: un mismo proceso cerrado cubre a todas las partes, y devolver una no toca a las
 * otras.
 *
 * **Los ENSAYOS del lote (`treatment_batch`, `processing_stage`) NO van aquí** (Daniel, 2026-10-14: «No, en su
 * pantalla»). Lo guarda `tests/traceability/historialDelProceso.test.ts`.
 *
 * **Si el linaje es demasiado hondo para leerlo**, `procesoQueCubre` lanza `lineage_too_deep`. El historial no
 * calla el proceso: lo dice (`historialSinProceso`), porque una omisión callada se lee como «no hubo proceso».
 */
async function sujetosDelProcesoQueCubre(
  userAccountId: string,
  lotId: string,
): Promise<{ sujetos: { entityType: string; entityId: string }[]; procesoIlegible: boolean; procesoOculto: boolean }> {
  let enCadena: readonly ProcesoEnCadena[] = [];
  let procesoIlegible = false;
  try {
    const cobertura = await procesoQueCubre(prisma, lotId);
    enCadena = cobertura.estado === "mezcla" ? cobertura.composicion.procesos : cobertura.cadena;
  } catch (error) {
    if (!(error instanceof LotProcessError && error.message === "lineage_too_deep")) throw error;
    procesoIlegible = true;
  }
  const visibles = await lotesDuenosVisibles(userAccountId, lotId, enCadena.map((p) => p.lotId));
  const procesos = enCadena.filter((p) => visibles.has(p.lotId)).map((p) => p.id);
  const [intervenciones, devoluciones] = procesos.length
    ? await Promise.all([
        prisma.lotProcessIntervention.findMany({ where: { lotProcessId: { in: procesos } }, select: { id: true } }),
        prisma.lotProcessReturn.findMany({ where: { continuationLotProcessId: { in: procesos } }, select: { id: true } }),
      ])
    : [[], []];

  return {
    sujetos: [
      ...procesos.map((id) => ({ entityType: "lot_process", entityId: id })),
      ...intervenciones.map((i) => ({ entityType: "lot_process_intervention", entityId: i.id })),
      ...devoluciones.map((d) => ({ entityType: "lot_process_return", entityId: d.id })),
    ],
    procesoIlegible,
    procesoOculto: procesos.length < enCadena.length,
  };
}

type TransformacionConLotes = Prisma.LotTransformationGetPayload<{ include: { inputs: true; outputs: true } }>;

/**
 * Una operación vista por quien no puede ver alguno de sus lotes: se queda lo que es de los que sí ve, y
 * `lotesOcultos` dice cuántos faltan. Las notas y las cifras de la operación entera no salen.
 *
 * **Se enumera campo por campo, sin `...t`**: el tipo obliga a decidir cada columna nueva.
 */
function recortarTransformacion(
  t: TransformacionConLotes,
  visibles: ReadonlySet<string>,
): TransformacionConLotes & { lotesOcultos: number } {
  const inputs = t.inputs.filter((i) => visibles.has(i.lotId));
  const outputs = t.outputs.filter((o) => visibles.has(o.lotId));
  const entradasOcultas = t.inputs.length - inputs.length;
  const salidasOcultas = t.outputs.length - outputs.length;
  if (entradasOcultas + salidasOcultas === 0) return { ...t, lotesOcultos: 0 };

  return {
    id: t.id,
    transformationType: t.transformationType,
    occurredAt: t.occurredAt,
    createdAt: t.createdAt,
    provenanceClass: t.provenanceClass,
    selectionMethodValueId: t.selectionMethodValueId,
    roastSessionId: t.roastSessionId,
    honeyProcessActs: t.honeyProcessActs,
    // Los envases describen las salidas; una corrida, la entrada que la corrió.
    packageCount: salidasOcultas ? null : t.packageCount,
    packageNetMassG: salidasOcultas ? null : t.packageNetMassG,
    fermentationRunId: entradasOcultas ? null : t.fermentationRunId,
    dryingRunId: entradasOcultas ? null : t.dryingRunId,
    notes: null,
    sourceReference: null,
    equipmentNote: null,
    equipmentId: null,
    honeyProcessOtherNote: null,
    declaredLossQuantity: null,
    declaredLossUnit: null,
    declaredLossReason: null,
    unexplainedQuantity: null,
    condicionDePesaje: null,
    custodyOut: null,
    custodyIn: null,
    operatorPersonId: null,
    createdBy: null,
    performedByOrganizationId: null,
    performedAtLocationId: null,
    inputs,
    outputs,
    lotesOcultos: entradasOcultas + salidasOcultas,
  };
}

/**
 * Full Lot Detail aggregation (§23) — everything the page needs in one
 * call except current quantity (lib/traceability/quantity.ts's
 * computeCurrentQuantity, called separately by the page to avoid a
 * lots.ts → quantity.ts → lots.ts import cycle).
 *
 * **`auditEvents` estuvo roto meses, y este párrafo lo certificaba.** Decía que
 * la sección renderizaba vacía «honestamente» porque ninguna ruta de la Fase 1
 * escribía para una entidad de trazabilidad. Era cierto cuando se escribió y
 * dejó de serlo: hoy se auditan las transformaciones, los perfiles de tueste,
 * las mediciones, las cosechas y los eventos de cantidad. La consulta se quedó
 * atrás preguntando por un tipo que **nadie escribe nunca**, así que el panel
 * afirmaba «sin historial» con una pregunta que no podía acertar
 * (`PENDING_IMPLEMENTATIONS/009`).
 *
 * **CORREGIDO EL 2026-10-05, y lo que había aquí volvía a certificar lo que no
 * era.** Decía que «ahora lee por `leerEnmiendas` sobre los CINCO tipos», y era
 * verdad a medias: los tipos sí eran los buenos y **el `entityId` no**. Las
 * cinco escrituras guardan el id del PROPIO evento —`transformation.id`,
 * `creada.id`, `elegido.id`, `quantityEvent.id`, `harvestEvent.id`— y la
 * consulta preguntaba por `lotId`. Medido sobre una copia desechable de la base
 * compartida: de 1.792 filas de esos cinco tipos, las que esta función podía
 * encontrar eran **0**, en los 108 lotes. El arreglo del 2026-09-07 cambió el
 * vocabulario y dejó el id, así que el panel siguió diciendo «este lote no
 * tiene historial» con una pregunta que seguía sin poder acertar.
 *
 * **Y faltaba un sexto tipo, que es el único con el id bueno.** `"lot"` —
 * `lot.release`, `lot.assembled_from_receptions`,
 * `lot.flag_conflicting_quantity`— se escribe con el id del lote y **no se
 * consultaba**. O sea que la liberación, que `liberarLote` llama «una
 * autorización comercial sin rastro de quién la dio», tampoco salía.
 *
 * Hoy la consulta vive en el SEGUNDO lote de consultas, porque los ids de los
 * hechos no existen hasta que el primero vuelve. Eso es la forma del arreglo,
 * no un detalle de estilo.
 *
 * **Y son NUEVE sujetos, no seis, por una objeción de la revisión de Codex que
 * era justa:** con seis, esto seguía siendo una omisión callada. Entraron los
 * tres que esta función ya consultaba y nadie leía —`sample`,
 * `receiving_event`, `apiary_harvest_event`—, así que un lote nacido de una
 * recepción o de una cosecha de miel ya no enseña esas secciones con el
 * historial en blanco. **Lo que queda fuera está nombrado con su cifra en el
 * propio bloque de sujetos**, abajo, y medido en
 * `PENDING_IMPLEMENTATIONS/023`: lo peor que puede pasarle a esta función es
 * volver a parecer completa. Desde el 2026-10-12 entran además los tres del
 * proceso que cubre al lote, de los lotes que quien mira puede ver
 * (`sujetosDelProcesoQueCubre`).
 *
 * **Por qué el guardia que había no lo vio, dicho para no contarlo dos veces.**
 * `tests/arquitectura/vocabulario-de-audit.test.ts` comprueba que todo
 * `entityType` leído lo escriba alguien, y pasaba con razón: los cinco se
 * escriben. No mira el `entityId`, y no puede. El que mide la conducta es
 * `tests/traceability/historialDelLote.test.ts`, que llama a esta función y
 * cuenta lo que devuelve para un lote real.
 */
export async function getLotDetail(userAccountId: string, lotId: string) {
  exigirFormaDeId(lotId);
  const lot = await prisma.lot.findUnique({
    where: { id: lotId },
    // P3 §3 — the batch header marks a rejection stream; without the category
    // a floater batch reads as ordinary cherry, which is precisely the
    // confusion keeping lotType physical was meant to avoid creating.
    include: { project: true, organization: ORGANIZACION_VISIBLE, location: true, rejectionCategoryValue: { select: { value: true } } },
  });
  if (!lot) throw new TraceabilityAccessError("lot_not_found");

  await requireLotAccess(userAccountId, "view", [{ projectId: lot.projectId, locationId: lot.locationId, classification: lot.classification }]);

  const [
    lineage,
    transformations,
    quantityEvents,
    measurements,
    todasLasMuestras,
    storageAssignments,
    tasks,
    perfilDeTueste,
    harvestEvent,
    receivingEvent,
    apiaryHarvestEvent,
  ] = await Promise.all([
    getLotLineage(userAccountId, lotId),
    prisma.lotTransformation.findMany({
      where: { OR: [{ inputs: { some: { lotId } } }, { outputs: { some: { lotId } } }] },
      include: { inputs: true, outputs: true },
      orderBy: { occurredAt: "asc" },
    }),
    prisma.quantityEvent.findMany({ where: { lotId }, orderBy: { occurredAt: "asc" } }),
    prisma.measurement.findMany({ where: { lotId }, orderBy: { occurredAt: "asc" } }),
    prisma.sample.findMany({ where: { sourceLotId: lotId }, orderBy: { createdAt: "asc" } }),
    prisma.storageAssignment.findMany({ where: { lotId }, include: { location: true }, orderBy: { startedAt: "asc" } }),
    lot.projectId
      ? prisma.task.findMany({ where: { projectId: lot.projectId }, orderBy: { createdAt: "desc" }, take: 20 })
      : Promise.resolve([]),
    // Sólo su id, y sólo para poder preguntar por su auditoría más abajo: el
    // perfil en sí lo trae la página por `getPerfilDeTuesteElegido`. Es
    // `findUnique` porque `lot_roast_profile` es único por lote.
    prisma.lotRoastProfile.findUnique({ where: { lotId }, select: { id: true } }),
    // T12.5: the originating HarvestEvent, if this lot came from one.
    // Tarea 8 fitosanitaria (spec §3.4) añade `marcasDeCarencia`: la foto de
    // qué intervenciones seguían en carencia al cosechar, con lo mínimo de
    // cada una para enlazarla y rotularla — nunca se recalcula desde aquí.
    prisma.harvestEvent.findUnique({
      where: { resultingLotId: lotId },
      include: {
        marcasDeCarencia: {
          include: { intervention: { select: { id: true, occurredAt: true, target: true, locationId: true } } },
        },
      },
    }),
    // T12.6: the originating ReceivingEvent, if this lot came from one
    // instead — needed so labour can attach to Receiving specifically
    // (unlike T12.5's photos, which attach receiving-stage media via
    // lotId directly since Asset has no receivingEventId FK; labour_entry
    // does have one, per the source report's own field spec).
    prisma.receivingEvent.findUnique({ where: { resultingLotId: lotId } }),
    // A5 (22_APIARY_V1_SCOPING_REPORT.md) — the originating
    // ApiaryHarvestEvent, if this lot is a honey batch. Mutually exclusive
    // with harvestEvent/receivingEvent in practice (a Lot originates from
    // at most one of the three), fetched unconditionally the same way —
    // cheap for a lot that isn't honey (a single indexed unique lookup
    // that just returns null), no lotType branching needed to decide
    // whether to ask.
    prisma.apiaryHarvestEvent.findUnique({ where: { resultingLotId: lotId } }),
  ]);

  // Las muestras se enseñan sólo a quien puede verlas: `sample:view` o `sample:manage` (Daniel, 2026-10-12;
  // PENDING_IMPLEMENTATIONS/005). Quien sólo tiene `lot:view` —el Project Viewer— ve el lote SIN muestras, y
  // con ellas desaparece lo que cuelga de esta lista: sus adjuntos, su vínculo sensorial y su auditoría.
  // Una a una: cada muestra lleva su propio ámbito.
  const samples: typeof todasLasMuestras = [];
  for (const muestra of todasLasMuestras) {
    if (await puedeVerMuestra(userAccountId, muestra)) samples.push(muestra);
  }
  // ¿Puede la ficha hablar de las muestras? Una lista vacía no lo dice: para el visor vacía es «no puedes
  // verlas», no «no hay», y «Aún no se han tomado muestras» sería falso. Con muestras en el lote, puede si
  // alguna le llega —la clasificación de una muestra no se copia del lote, y quien ve el lote puede no ver
  // la muestra—; sin ninguna, si tiene el permiso sobre el lote. Así la presencia de la sección no le dice
  // a quien no puede verlas qué lotes las tienen.
  const puedeVerMuestras = todasLasMuestras.length > 0 ? samples.length > 0 : await puedeVerMuestra(userAccountId, lot);

  // Los lotes relacionados que quien mira puede ver: su genealogía (ya filtrada) y los que comparten una
  // operación con él, que pueden no estar en ella (una hermana). **Todo lo que viene de otro lote sale de este
  // conjunto**, aquí, en el informe y en la página.
  const lotesVisibles = new Set([
    ...(await lotesDuenosVisibles(userAccountId, lotId, transformations.flatMap((t) => [...t.inputs, ...t.outputs].map((x) => x.lotId)))),
    ...lineage.ancestorLotIds,
    ...lineage.descendantLotIds,
  ]);
  const operaciones = transformations.map((t) => recortarTransformacion(t, lotesVisibles));
  const operacionesRecortadas = new Set(operaciones.filter((t) => t.lotesOcultos > 0).map((t) => t.id));
  const hayLotesOcultos = lineage.ancestrosOcultos + lineage.derivadosOcultos > 0 || operacionesRecortadas.size > 0;

  // De las operaciones YA recortadas: la corrida de un lote que no se ve no se consulta, ni lo que cuelga de ella.
  const fermentationRunIds = [...new Set(operaciones.map((t) => t.fermentationRunId).filter((id): id is string => id != null))];
  const dryingRunIds = [...new Set(operaciones.map((t) => t.dryingRunId).filter((id): id is string => id != null))];

  // El proceso que cubre al lote: sus propias consultas, antes del lote que lee el historial.
  const delProceso = await sujetosDelProcesoQueCubre(userAccountId, lot.id);

  const [fermentationRuns, dryingRuns, sensoryLinkage, assets, labourEntries, materialConsumptionEntries, auditEvents] = await Promise.all([
    fermentationRunIds.length
      ? prisma.fermentationRun.findMany({ where: { id: { in: fermentationRunIds } }, include: { interventions: { orderBy: { occurredAt: "asc" } } } })
      : Promise.resolve([]),
    dryingRunIds.length
      ? prisma.dryingRun.findMany({ where: { id: { in: dryingRunIds } }, include: { turningEvents: { orderBy: { occurredAt: "asc" } } } })
      : Promise.resolve([]),
    getSensoryLinkageForSamples(samples.map((s) => s.id)),
    // T12.5: every Asset attached anywhere in this lot's chain, one query —
    // grouped by attachment point in the page component, not here, since
    // "how to render six kinds of attachment" is a UI concern, not a
    // service-layer one. No independent RBAC check inside this query: the
    // requireLotAccess("view", ...) call above already gates the whole
    // aggregation this belongs to, same as sensoryLinkage.
    prisma.asset.findMany({
      where: {
        OR: [
          { lotId },
          harvestEvent ? { harvestEventId: harvestEvent.id } : undefined,
          { measurementId: { in: measurements.map((m) => m.id) } },
          { fermentationRunId: { in: fermentationRunIds } },
          { dryingRunId: { in: dryingRunIds } },
          { sampleId: { in: samples.map((s) => s.id) } },
        ].filter((clause): clause is NonNullable<typeof clause> => clause != null),
      },
      orderBy: { createdAt: "desc" },
    }),
    // T12.6: every LabourEntry across this lot's four possible attachment
    // points — same "grouping is a UI concern" reasoning as assets above.
    prisma.labourEntry.findMany({
      where: {
        OR: [
          harvestEvent ? { harvestEventId: harvestEvent.id } : undefined,
          receivingEvent ? { receivingEventId: receivingEvent.id } : undefined,
          { fermentationRunId: { in: fermentationRunIds } },
          { dryingRunId: { in: dryingRunIds } },
        ].filter((clause): clause is NonNullable<typeof clause> => clause != null),
      },
      orderBy: { occurredAt: "desc" },
    }),
    // T12.6: every MaterialConsumptionEntry, scoped to fermentation/drying only.
    prisma.materialConsumptionEntry.findMany({
      where: { OR: [{ fermentationRunId: { in: fermentationRunIds } }, { dryingRunId: { in: dryingRunIds } }] },
      orderBy: { occurredAt: "desc" },
    }),
    // El «Historial» del lote. Vive en ESTE lote de consultas y no en el
    // primero por una razón que es el defecto que arregla: los `entityId` que
    // hay que preguntar son los ids de los HECHOS, y en el primer lote todavía
    // no existen. Preguntados allí sólo se tenía `lotId`, que es lo que ninguna
    // escritura guarda — ver la cabecera de la función.
    //
    // El sujeto por `lotId` es uno solo y es `"lot"`: la auditoría del lote en
    // sí (`lot.release`, `lot.assembled_from_receptions`,
    // `lot.flag_conflicting_quantity`). Los demás van por el id de su hecho.
    //
    // **Todos los sujetos salen de algo que esta función YA consultó**, salvo los
    // del proceso, que los trae `sujetosDelProcesoQueCubre`. Eso no es casualidad
    // ni pereza: es el límite declarado. Lo que queda fuera está nombrado abajo,
    // porque una omisión callada se lee como cobertura.
    leerEnmiendas([
      { entityType: "lot", entityId: lotId },
      ...transformations.map((t) => ({ entityType: "lot_transformation", entityId: t.id })),
      ...measurements.map((m) => ({ entityType: "measurement", entityId: m.id })),
      ...quantityEvents.map((q) => ({ entityType: "quantity_event", entityId: q.id })),
      ...samples.map((s) => ({ entityType: "sample", entityId: s.id })),
      ...(harvestEvent ? [{ entityType: "harvest_event", entityId: harvestEvent.id }] : []),
      ...(receivingEvent ? [{ entityType: "receiving_event", entityId: receivingEvent.id }] : []),
      ...(apiaryHarvestEvent ? [{ entityType: "apiary_harvest_event", entityId: apiaryHarvestEvent.id }] : []),
      ...(perfilDeTueste ? [{ entityType: "lot_roast_profile", entityId: perfilDeTueste.id }] : []),
      // El proceso que cubre al lote, con su cadena: `sujetosDelProcesoQueCubre`,
      // decisión de Daniel del 2026-10-12.
      ...delProceso.sujetos,
      // **Lo que NO entra, con su cifra, medido el 2026-10-05 sobre una copia
      // desechable de la base compartida (filas de auditoría que apuntan a una
      // entidad VIVA ligada a un lote). Lo encontró la revisión de Codex, no
      // una lectura nuestra — y su objeción era justa: presentar esto como «el
      // historial del lote» sin nombrar lo que falta es la omisión de siempre.**
      //
      // - `lot_process` estaba aquí hasta el 2026-10-12, con su pregunta abierta.
      //   Daniel la contestó ese día y entra arriba, por `sujetosDelProcesoQueCubre`.
      // - `treatment_batch` (**44 vivas**, la mayor de todas) y sus etapas,
      //   `processing_stage`: la historia de un ensayo NO va en el historial del
      //   lote, sino en la pantalla del ensayo (Daniel, 2026-10-14). Esa lista en
      //   la pantalla del ensayo no está construida.
      // - `asset` (0 vivas, 108 de audit): adjuntar evidencia no es un hecho
      //   del proceso. La ficha ya tiene su sección de medios.
      // - `store_allocation` y `drying_tray_weighing`: **0 filas de auditoría**
      //   de cualquier clase hoy, así que no hay nada que mostrar todavía.
      //
      // Las que quedan, con su medición, en `PENDING_IMPLEMENTATIONS/023`.
    ]),
  ]);

  // ADR-161 — de qué cosechas viene una MIEL, subiendo por la genealogía. Un frasco envasado
  // no es el lote de la cosecha: es su nieto, y sin esto su ficha no diría de qué colonia ni de
  // qué apiario salió. Varias si hubo fusión. Ya autorizado arriba: es la genealogía de ESTE lote.
  const origenApicola =
    lot.lotType === "honey"
      ? await prisma.apiaryHarvestEvent.findMany({
          where: { resultingLotId: { in: [lotId, ...lineage.ancestorLotIds] } },
          orderBy: { occurredAt: "asc" },
          select: {
            id: true,
            occurredAt: true,
            resultingLotId: true,
            colony: {
              select: {
                id: true,
                hive: { select: { id: true, identifier: true, location: { select: { id: true, name: true } } } },
              },
            },
          },
        })
      : [];

  return {
    lot,
    lineage,
    lotesVisibles,
    hayLotesOcultos,
    origenApicola,
    transformations: operaciones,
    quantityEvents,
    measurements,
    samples,
    puedeVerMuestras,
    fermentationRuns,
    dryingRuns,
    storageAssignments,
    tasks,
    // Del registro de una operación recortada queda qué se hizo y cuándo, no lo que decía.
    auditEvents: auditEvents.map((e) =>
      e.entityType === "lot_transformation" && operacionesRecortadas.has(e.entityId) ? { ...e, reason: null, before: null, after: null } : e,
    ),
    /** El historial no pudo leer el proceso que cubre al lote: linaje demasiado hondo. La página lo dice. */
    historialSinProceso: delProceso.procesoIlegible,
    /** Algún proceso que cubre al lote vive en un lote que quien mira no ve, y no entró. La página lo dice. */
    historialConProcesoOculto: delProceso.procesoOculto,
    sensoryLinkage,
    harvestEvent,
    receivingEvent,
    apiaryHarvestEvent,
    assets,
    labourEntries,
    materialConsumptionEntries,
  };
}

export interface SensoryLinkageEntry {
  roastSessionId: string | null;
  sessionId: string;
  sessionName: string;
  sessionStatus: string;
  revealed: boolean;
  overallResult: { meanValue: string; minValue: string; maxValue: string; responseCount: number } | null;
}

/**
 * T12 (§34): read-only join from Sample → SensoryBlindMapping →
 * SensoryBlindSample → (SensoryFlight → SensorySession) + PanelResult, so
 * Lot Detail can show "this lot's cupped sample scored X" without an
 * empty/error state for a Sample that was never cupped (§30 screen 10's
 * "renders when present, absent gracefully otherwise").
 *
 * Deliberately gated by `lot:view` alone (already enforced by the caller,
 * getLotDetail), not `blind_mapping:view`. RBAC.md §7's restriction exists
 * to keep a *judge* from learning which real sample a blind code maps to
 * before/while scoring — it is not a rule that final, computed results
 * must stay hidden from the operator of the lot that produced them
 * forever. This function only ever returns an aggregate `PanelResult`
 * (mean/min/max/responseCount) and the session's own name/status; it never
 * returns `blindCode`, the mapping row, or any individual
 * Assessment/evaluator identity — Farm Operator (the actual caller here)
 * holds neither `blind_mapping:view` nor any `sensory:*` permission, and
 * none is needed for this specific, narrow exposure.
 *
 * **La única excepción, y se nombra porque esta promesa ya fue falsa una vez:**
 * `roastSessionId` sí sale del mapping. Es una FK a una sesión de tueste —dato
 * del lado del lote, no del lado ciego— y existe porque una muestra puede ir dos
 * veces en la misma sesión con tuestes distintos: sin ella el informe no puede
 * decir qué resultado salió de qué tueste. El DETALLE del tueste no viaja aquí;
 * pasa por `getReportRoastPreparations`, que sí recibe usuario. La lista blanca
 * del guardia en `tests/traceability/lots.test.ts` la declara con su razón.
 *
 * Also deliberately does not apply a `classification:clear_*` check
 * against SensorySession (which defaults to `internal`) — the ticket's own
 * "shows its PanelResult; one without shows nothing" framing gates on
 * whether a result has been *computed*, not on the session's own
 * classification. If that turns out to be the wrong call, it is a
 * one-line fix (a `can()` check against `session.classification`), not a
 * schema change.
 */
export async function getSensoryLinkageForSamples(sampleIds: string[]): Promise<Record<string, SensoryLinkageEntry[]>> {
  if (sampleIds.length === 0) return {};

  const samples = await prisma.sample.findMany({
    where: { id: { in: sampleIds } },
    select: {
      id: true,
      blindMappings: {
        select: {
          revealedAt: true,
          roastSessionId: true,
          blindSample: {
            select: {
              flight: { select: { session: { select: { id: true, name: true, status: true } } } },
              panelResults: {
                where: { attributeId: null },
                select: { meanValue: true, minValue: true, maxValue: true, responseCount: true },
              },
            },
          },
        },
      },
    },
  });

  const result: Record<string, SensoryLinkageEntry[]> = {};
  for (const sample of samples) {
    if (sample.blindMappings.length === 0) continue;
    result[sample.id] = sample.blindMappings.map((mapping) => {
      const overall = mapping.blindSample.panelResults[0] ?? null;
      return {
        // ADR-043: el id del tueste de una cata abierta no sale (ver `tuesteVisible`).
        roastSessionId: tuesteVisible(mapping.revealedAt != null, mapping.blindSample.flight.session.status) ? mapping.roastSessionId : null,
        sessionId: mapping.blindSample.flight.session.id,
        sessionName: mapping.blindSample.flight.session.name,
        sessionStatus: mapping.blindSample.flight.session.status,
        revealed: mapping.revealedAt != null,
        overallResult: overall
          ? {
              meanValue: overall.meanValue.toString(),
              minValue: overall.minValue.toString(),
              maxValue: overall.maxValue.toString(),
              responseCount: overall.responseCount,
            }
          : null,
      };
    });
  }
  return result;
}

/**
 * What a user can actually pick from when creating a lot or moving one to
 * storage (§30 screens 4/8) — enough detail (organization, location
 * hierarchy) to render real dropdowns instead of asking an operator to
 * paste in a raw UUID.
 *
 * Both `projects` and `locations` are scoped to the user's actual
 * `lot:manage` Assignments — offering an option the write path will then
 * reject (`recordHarvestEvent`/`recordReceivingEvent`'s `requireLotAccess`
 * failing with "no_lot_access") is the same bug class already fixed once
 * in lib/partner/workspace.ts's `getPartnerProjects`: a list's own filter
 * and the write path's authorization check must agree, not just both
 * exist independently.
 *
 * Location has no direct Project FK (`Project.primaryLocationId` is one
 * nullable pointer, not the set of locations a project's work happens at),
 * so "which locations belong to project X" is computed via Organization
 * instead: a plot Location (e.g. "Lote 1") typically has `organizationId`
 * null and inherits it from its parent site Location ("Finca Las Nubes
 * Cerro Azul", which does carry `organizationId`) via `parentLocationId` —
 * confirmed against real data, every existing Lot tying a project to a
 * location does so through exactly this chain. A Location is reachable if
 * its own or an ancestor's `organizationId` matches one of the user's
 * accessible projects' `organizationId`, OR the Location itself is granted
 * directly via a location-scoped Assignment (`visibility.locationIds`).
 */
export async function getManageableContext(userAccountId: string) {
  const visibility = await resolveLotVisibility(userAccountId, "manage");

  const [projects, allLocations] = await Promise.all([
    visibility.mode === "none"
      ? Promise.resolve([])
      : visibility.mode === "all"
        ? prisma.project.findMany({ orderBy: { name: "asc" } })
        : prisma.project.findMany({ where: { id: { in: visibility.projectIds } }, orderBy: { name: "asc" } }),
    prisma.location.findMany({ include: { organization: true }, orderBy: { name: "asc" } }),
  ]);

  const locationsById = new Map(allLocations.map((l) => [l.id, l]));
  const effectiveOrgCache = new Map<string, string | null>();
  function effectiveOrganizationId(location: (typeof allLocations)[number]): string | null {
    if (effectiveOrgCache.has(location.id)) return effectiveOrgCache.get(location.id)!;
    let result: string | null = null;
    let current: typeof location | undefined = location;
    const visited = new Set<string>();
    while (current && !visited.has(current.id)) {
      if (current.organizationId) {
        result = current.organizationId;
        break;
      }
      visited.add(current.id);
      current = current.parentLocationId ? locationsById.get(current.parentLocationId) : undefined;
    }
    effectiveOrgCache.set(location.id, result);
    return result;
  }

  const locations =
    visibility.mode === "all"
      ? allLocations
      : visibility.mode === "none"
        ? []
        : (() => {
            const accessibleOrgIds = new Set(
              projects.map((p) => p.organizationId).filter((id): id is string => id != null),
            );
            return allLocations.filter((l) => {
              if (visibility.locationIds.includes(l.id)) return true;
              const orgId = effectiveOrganizationId(l);
              return orgId != null && accessibleOrgIds.has(orgId);
            });
          })();

  const organizations = [
    ...new Map(
      locations.filter((l) => l.organization != null).map((l) => [l.organization!.id, l.organization!]),
    ).values(),
  ];

  // A4 (revisión final del plan 2a): un estante de secado o una de sus
  // posiciones no es un destino de traslado — se excluyen de `locations` para
  // que el formulario de traslado de almacenamiento (`storage/new`) no los
  // ofrezca. `locations` sigue sin filtrar por TIPO más allá de esto: un
  // sitio o un beneficio siguen siendo un destino legítimo.
  const locationsSinPosicionesDeEstante = locations.filter(
    (l) => l.locationType !== "drying_rack" && !(l.locationType === "drying_bed" && l.rackSlot != null),
  );

  // Harvest/Receiving's own "which plot" dropdown must not offer
  // administrative geography (country/province/district/locality) or
  // processing-stage sites (Beneficio, Cuarto de secado) alongside actual
  // plots — those aren't valid harvest/receiving locations and picking one
  // by mistake is what produced the confusing "no lot access" reports.
  // Natural order, not the query's string order: `ORDER BY name` puts
  // "Lote 10" before "Lote 2" (ADR-078).
  const plotLocations = sortByName(
    locations.filter((l) => l.locationType === "plot"),
    (l) => l.name,
  );

  // `sinAmbito` distingue —igual que en `getLotList`— «no hay dónde registrar»
  // de «tu cuenta no puede registrar en ningún sitio». Las dos llegaban a la
  // pantalla como tres listas vacías, y un `<select required>` sin opciones no
  // se puede enviar ni dice por qué: el formulario ofrecía lo que el servicio
  // iba a negar. `mode === "none"` es la segunda, y es la única que la página
  // puede explicar.
  return { projects, locations: locationsSinPosicionesDeEstante, plotLocations, organizations, sinAmbito: visibility.mode === "none" };
}

/**
 * Quién puede figurar en «quién lo hizo» en un formulario anclado en `anclas` — el lote, la
 * parcela, el apiario o la finca de la página.
 *
 * Hasta el 2026-09-21 devolvía **toda persona activa de la plataforma**, con la fila entera
 * (correo y teléfono) camino del navegador, y su comentario decía que no era una frontera de
 * seguridad. Lo era: un operario veía los nombres de otras fincas y podía guardar a cualquiera.
 * Decisión P-G de Daniel: la regla vive en `lib/people/quienLoHizo.ts`, y el orden de ADR-080
 * —yo primero, porque la respuesta abrumadora a «quién tomó esta lectura» es «yo»— se conserva.
 */
export async function getObserverCandidates(userAccountId: string, anclas: readonly Ancla[]) {
  return personasPermitidas(userAccountId, anclas);
}

/** Lightweight lot fetch + view-access check for the simpler "record X" form pages, which don't need getLotDetail's full aggregation. */
export async function getLotSummary(userAccountId: string, lotId: string) {
  exigirFormaDeId(lotId);
  const lot = await prisma.lot.findUnique({ where: { id: lotId } });
  if (!lot) throw new TraceabilityAccessError("lot_not_found");
  await requireLotAccess(userAccountId, "view", [{ projectId: lot.projectId, locationId: lot.locationId, classification: lot.classification }]);
  return lot;
}

/**
 * Marca un lote como liberado para la venta.
 *
 * **No comprueba la edad de reposo, y es deliberado.** Liberar es una decisión
 * de quien negocia —«depende el arreglo»: un comprador puede aceptar menos
 * reposo, o el precio puede reflejarlo— y no una consecuencia del calendario.
 * El aviso de venta temprana sigue saliendo después de liberar: si el estado
 * callara la advertencia, liberar sería la manera de esquivar el sistema, que
 * es justo lo que la doctrina de avisar-y-no-bloquear existe para evitar.
 *
 * Idempotente: liberar un lote ya liberado no mueve la fecha ni el autor. Quién
 * y cuándo lo autorizó primero es el hecho que interesa.
 */
export async function liberarLote(userAccountId: string, lotId: string) {
  const lot = await prisma.lot.findUnique({
    where: { id: lotId },
    select: { id: true, projectId: true, locationId: true, classification: true, releasedAt: true },
  });
  if (!lot) throw new TraceabilityAccessError("no_lot_access");
  await requireLotAccess(userAccountId, "release", [lot]);
  if (lot.releasedAt) return prisma.lot.findUniqueOrThrow({ where: { id: lotId } });

  // La escritura y su auditoría van en la MISMA transacción: un lote liberado
  // sin su AuditEvent seria una autorizacion comercial sin rastro de quien la
  // dio. Ver la cabecera de `lib/audit.ts`.
  return prisma.$transaction(async (tx) => {
    const liberado = await tx.lot.update({
      where: { id: lotId },
      data: { releasedAt: new Date(), releasedBy: userAccountId },
    });
    await recordAuditEvent(
      {
        actorUserAccountId: userAccountId,
        operation: "lot.release",
        sourceInterface: "traceability.service",
        entityType: "lot",
        entityId: lotId,
        after: liberado,
      },
      tx,
    );
    return liberado;
  });
}
