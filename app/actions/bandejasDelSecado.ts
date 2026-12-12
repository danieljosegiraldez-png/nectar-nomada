"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth/session";
import { bajarBandeja, BandejaError, cargarBandeja, moverBandeja } from "../../lib/traceability/bandejasDelSecado";
import { TraceabilityAccessError } from "../../lib/traceability/lots";
import { DryingValidationError } from "../../lib/traceability/drying";
import { LotProcessError } from "../../lib/traceability/errorDeProceso";
import { RecipeError } from "../../lib/recetas/errorDeReceta";
import { lecturasDelFormulario } from "../../lib/recetas/pasosDelFormulario";
import { CODIGOS_DE_LECTURA_DE_CIERRE } from "../beneficio/bandejas/errorDeSecado";
import {
  CantidadDeSecadoInvalida,
  desenlaceDelSecado,
  DesenlaceDeSecadoRequerido,
  type DesenlaceDelSecado,
  numeroOpcionalDeSecado,
} from "../beneficio/bandejas/errorDeSecado";
import { loEnviado, loEnviadoRepetido, type LoEnviado, type LoEnviadoRepetido } from "../../lib/formularios/loEnviado";

/**
 * `enviado`: lo que el operario mandó en un formulario RECHAZADO, para pintarlo otra vez (`lib/formularios/loEnviado.ts`); lo devuelven las tres acciones de este
 * archivo. `enviadoRepetido`: lo mismo para el grupo de casillas de las lecturas de cierre, que `enviado` no puede llevar entero; lo devuelve SÓLO
 * `bajarBandejaAction` —cargar y mover no tienen ningún grupo de casillas—.
 */
type Estado = { error?: string; enviado?: LoEnviado; enviadoRepetido?: LoEnviadoRepetido };

/**
 * Los campos de mover una bandeja que un rechazo devuelve (`loEnviado`, el piloto del 2026-12-10): la posición elegida. No el equipo ni el lote, que
 * los pone la página. Lo pintan los dos formularios que comparten esta acción y mandan el mismo `posicionId`: `FormularioMoverBandeja`
 * (`/beneficio/bandejas`) y `MoverBandeja`, el de cada fila de la ficha del lote (`BandejasDelSecado.tsx`, Tanda 3).
 */
const CAMPOS_DE_MOVER_BANDEJA = ["posicionId"] as const;

/**
 * Los de cargar una bandeja (`BandejasDelSecado.tsx`, Tanda 3): la bandeja elegida en el desplegable. Aquí `equipmentId` lo ELIGE el operario; en mover es
 * un oculto que pone la página, y por eso allí no vuelve. No el lote ni la corrida, que los pone la página.
 */
const CAMPOS_DE_CARGAR_BANDEJA = ["equipmentId"] as const;

/**
 * Los de bajar la ÚLTIMA bandeja, que cierra el secado (`BandejasDelSecado.tsx`, Tanda 3): cómo terminó, el lote de salida, su tipo, la cantidad y la
 * unidad. Es el único formulario de bajar con campos: el de las demás bandejas sólo lleva la bandeja y el lote, y su rechazo devuelve lo enviado vacío. No
 * la bandeja, el lote ni `esUltima`, que pone la página.
 */
const CAMPOS_DE_BAJAR_BANDEJA = ["endedOutcome", "outputLotCode", "outputLotType", "quantity", "unit"] as const;
/** …y su grupo de casillas, que `loEnviado` no puede devolver entero (da el primero): las lecturas que motivaron el cierre (`loEnviadoRepetido`). */
const REPETIDOS_DE_BAJAR_BANDEJA = ["lecturasDeCierre"] as const;

// Sin `export`: de un archivo "use server" sólo salen funciones async.
function textoOVacio(v: FormDataEntryValue | null): string | null {
  const s = typeof v === "string" ? v.trim() : "";
  return s === "" ? null : s;
}

/**
 * Fix round 1 (Tarea 3, hallazgo 1): `Number("abc")` da `NaN`, y `NaN` pasado
 * tal cual a `bajarBandeja` se habría guardado como la cantidad del cierre —
 * un dato ilegible leído como un número (ADR-080). `CampoNumerico` protege el
 * formulario de la pantalla, pero no una llamada directa a esta acción (otro
 * formulario, un `fetch` a mano), así que la validación va aquí, no sólo en
 * el campo. Vacío sigue siendo `null`, nunca un error.
 */
function codigo(error: unknown): string {
  if (error instanceof CantidadDeSecadoInvalida) return "cantidad_invalida";
  if (error instanceof DesenlaceDeSecadoRequerido) return "desenlace_requerido";
  if (error instanceof DryingValidationError) return "estado_salida_invalido";
  if (error instanceof BandejaError) return error.codigo;
  if (error instanceof TraceabilityAccessError) return "sin_acceso";
  // Parte 2a, tarea 13 (§5.3): las lecturas de cierre las valida el servicio (tarea 11) y rechaza con dos códigos de `LotProcessError`. Esos DOS tienen su propia
  // frase en este espacio de mensajes (`error_lectura_reemplazada`, `error_lectura_de_cierre_ajena`): reintentar con las mismas casillas falla igual, y decir
  // «vuelve a intentarlo» dejaría al operario sin saber qué marcar (revisión del 2026-10-05, R11).
  if (error instanceof LotProcessError && (CODIGOS_DE_LECTURA_DE_CIERRE as readonly string[]).includes(error.message)) return error.message;
  // Cualquier otro rechazo del proceso o de la receta no tiene texto en este espacio: sale como «no se pudo completar» (`error_desconocido`, que ya existe) y no como un 500.
  if (error instanceof LotProcessError || error instanceof RecipeError) return "desconocido";
  throw error;
}

export async function cargarBandejaAction(_prev: Estado, formData: FormData): Promise<Estado> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const lotId = String(formData.get("lotId") ?? "");
  try {
    await cargarBandeja(user.userAccountId, {
      dryingRunId: String(formData.get("dryingRunId") ?? ""),
      equipmentId: String(formData.get("equipmentId") ?? ""),
      desde: new Date(),
    });
  } catch (error) {
    return { error: codigo(error), enviado: loEnviado(formData, CAMPOS_DE_CARGAR_BANDEJA) };
  }
  revalidatePath(`/lots/${lotId}`);
  return {};
}

export async function bajarBandejaAction(_prev: Estado, formData: FormData): Promise<Estado> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const lotId = String(formData.get("lotId") ?? "");
  // Bajar la última cierra el secado: su formulario trae los mismos datos que el
  // cierre de siempre (`endDryingFormAction`). En las demás no vienen.
  const esUltima = formData.get("esUltima") === "1";
  // Un rechazo devuelve lo enviado (como `moverBandejaAction`), por sus DOS caminos: el de leer el formulario, aquí abajo, y el del servicio.
  const rechazo = (error: unknown): Estado => ({
    error: codigo(error),
    enviado: loEnviado(formData, CAMPOS_DE_BAJAR_BANDEJA),
    enviadoRepetido: loEnviadoRepetido(formData, REPETIDOS_DE_BAJAR_BANDEJA),
  });
  // Se parsea ANTES de llamar al servicio: "abc" nunca debe llegar a
  // `bajarBandeja` convertido en `NaN` (fix round 1, hallazgo 1).
  let cantidad: number | null;
  // Cómo terminó: sólo la última bandeja cierra el secado, así que sólo ella lo pide
  // (auditoría farm-to-green R10, 2026-10-04).
  let endedOutcome: DesenlaceDelSecado | null = null;
  try {
    cantidad = numeroOpcionalDeSecado(formData.get("quantity"));
    if (esUltima) endedOutcome = desenlaceDelSecado(formData.get("endedOutcome"));
  } catch (error) {
    return rechazo(error);
  }
  try {
    await bajarBandeja(user.userAccountId, {
      dryingRunTrayId: String(formData.get("dryingRunTrayId") ?? ""),
      hasta: new Date(),
      cierre: esUltima ? {
        outputLotCode: String(formData.get("outputLotCode") ?? ""),
        // Mismo tratamiento que `endDryingFormAction`: el servicio valida los
        // dos únicos estados materiales que realmente pueden salir del secado.
        outputLotType: String(formData.get("outputLotType") ?? "") as never,
        quantity: cantidad,
        unit: textoOVacio(formData.get("unit")),
        provenanceClass: "original_record",
        endedOutcome,
        // Parte 2a, tarea 13 (§5.3): sólo la última bandeja cierra el secado, y sólo entonces hay lecturas de cierre que marcar.
        lecturasDeCierre: lecturasDelFormulario(formData),
      } : null,
    });
  } catch (error) {
    return rechazo(error);
  }
  revalidatePath(`/lots/${lotId}`);
  return {};
}

export async function moverBandejaAction(_prev: Estado, formData: FormData): Promise<Estado> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // `lotId` sólo llega desde la ficha del lote; desde /beneficio/bandejas
  // (quien configura moviendo una bandeja vacía) no hay lote que revalidar.
  const lotId = textoOVacio(formData.get("lotId"));
  try {
    await moverBandeja(user.userAccountId, {
      equipmentId: String(formData.get("equipmentId") ?? ""),
      posicionId: String(formData.get("posicionId") ?? ""),
      occurredAt: new Date(),
    });
  } catch (error) {
    return { error: codigo(error), enviado: loEnviado(formData, CAMPOS_DE_MOVER_BANDEJA) };
  }
  if (lotId) revalidatePath(`/lots/${lotId}`);
  revalidatePath("/beneficio/bandejas");
  return {};
}
