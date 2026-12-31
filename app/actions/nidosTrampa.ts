"use server";

/**
 * Las acciones de los nidos trampa (ADR-202). Devuelven su error en vez de lanzarlo: una fecha de mañana o
 * un número repetido son equivocaciones normales, y un rechazo vuelve con lo que se escribió
 * (`lib/formularios/loEnviado.ts`).
 */
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../lib/auth/session";
import { ApiaryAccessError, getManageableApiaryProjects } from "../../lib/apiary/hives";
import { altaDeColmenasEnLote } from "../../lib/apiary/altaEnLote";
import { AltaEnLoteInvalida } from "../../lib/apiary/identificadoresDeLote";
import { corregirFechaDeNidoTrampa, corregirSistemaDeCaja } from "../../lib/apiary/manejoDeNidosTrampa";
import { NidoTrampaInvalido } from "../../lib/apiary/reglasDeNidosTrampa";
import { FechaDeDiaInvalida, fechaDeDia } from "../../lib/time/localDateTime";
import { loEnviado, type LoEnviado } from "../../lib/formularios/loEnviado";

export interface EstadoDeNidosTrampa {
  error?: string;
  ok?: string;
  enviado?: LoEnviado;
}

const texto = (formData: FormData, clave: string) => String(formData.get(clave) ?? "").trim();
/** Vacío da 0, que `identificadoresDelLote` rechaza igual que lo que no es un número. */
const entero = (formData: FormData, clave: string) => Number(texto(formData, clave));

/** La frase de un rechazo, o el error de vuelta si no es uno que la persona pueda corregir. */
async function rechazo(error: unknown, formData: FormData, campos: readonly string[]): Promise<EstadoDeNidosTrampa> {
  const t = await getTranslations("Apiary");
  const enviado = loEnviado(formData, campos);
  if (error instanceof NidoTrampaInvalido || error instanceof AltaEnLoteInvalida) {
    // `identificadores_ya_usados: NT-01, NT-02` trae cuáles detrás de los dos puntos.
    const [codigo, ...resto] = error.message.split(":");
    return { error: t(`nidoTrampaError_${codigo!.trim()}` as "nidoTrampaError_fecha_futura", { valor: resto.join(":").trim() }), enviado };
  }
  if (error instanceof FechaDeDiaInvalida) return { error: t("nidoTrampaError_fecha_invalida"), enviado };
  if (error instanceof ApiaryAccessError) return { error: t("nidoTrampaError_sin_permiso"), enviado };
  throw error;
}

function refrescar(locationId: string, hiveId?: string) {
  revalidatePath("/apiaries");
  revalidatePath(`/apiaries/${locationId}`);
  revalidatePath(`/apiaries/${locationId}/nidos-trampa`);
  if (hiveId) revalidatePath(`/apiaries/${locationId}/hives/${hiveId}`);
}

export async function altaDeNidosTrampaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const locationId = texto(formData, "locationId");
  let creados;
  try {
    creados = await altaDeColmenasEnLote(user.userAccountId, {
      locationId,
      system: "nido_trampa",
      prefijo: String(formData.get("prefijo") ?? ""),
      desde: entero(formData, "desde"),
      cuantas: entero(formData, "cuantas"),
      projectId: texto(formData, "projectId") || null,
      installedAt: fechaDeDia(texto(formData, "installedAt"), "installedAt"),
    });
  } catch (error) {
    const estado = await rechazo(error, formData, ["prefijo", "desde", "cuantas", "projectId", "installedAt"]);
    // «Ninguno» es la opción de partida, y con permiso sólo por proyecto se rechaza siempre: lo que falta es
    // elegirlo, no un permiso.
    if (error instanceof ApiaryAccessError && !texto(formData, "projectId") && (await getManageableApiaryProjects(user.userAccountId)).length > 0) {
      return { ...estado, error: (await getTranslations("Apiary"))("nidoTrampaError_falta_el_proyecto") };
    }
    return estado;
  }
  refrescar(locationId);
  return { ok: creados.map((h) => h.identifier).join(", ") };
}

export async function corregirFechaDeNidoTrampaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const hiveId = texto(formData, "hiveId");
  try {
    const installedAt = fechaDeDia(texto(formData, "installedAt"), "installedAt");
    if (!installedAt) throw new NidoTrampaInvalido("falta_la_fecha");
    const caja = await corregirFechaDeNidoTrampa(user.userAccountId, { hiveId, installedAt });
    refrescar(caja.locationId, hiveId);
  } catch (error) {
    return rechazo(error, formData, ["installedAt"]);
  }
  return { ok: "si" };
}

export async function corregirSistemaDeCajaAction(_prev: EstadoDeNidosTrampa, formData: FormData): Promise<EstadoDeNidosTrampa> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const hiveId = texto(formData, "hiveId");
  try {
    const caja = await corregirSistemaDeCaja(user.userAccountId, { hiveId, nidoTrampa: texto(formData, "nidoTrampa") === "si" });
    refrescar(caja.locationId, hiveId);
  } catch (error) {
    return rechazo(error, formData, []);
  }
  return { ok: "si" };
}
