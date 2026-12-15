"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser } from "../../lib/auth/session";
import { BeneficioError, actualizarBeneficio, crearBeneficio } from "../../lib/traceability/beneficios";
import { concederEditarBeneficio, quitarEditarBeneficio } from "../../lib/traceability/concesiones";
import { LocationAccessError } from "../../lib/traceability/locations";
import { mensajeDeConcesion } from "../beneficio/ajustes/mensajes";
import { loEnviado, type LoEnviado } from "../../lib/formularios/loEnviado";

/** `enviado`: lo que el operario mandó en un formulario RECHAZADO, para pintarlo otra vez en vez de lo guardado (`lib/formularios/loEnviado.ts`). */
export type BeneficioFormState = { error?: string; enviado?: LoEnviado };

/**
 * Los campos de `FormularioBeneficio` que un rechazo devuelve (`loEnviado`): el sitio, la organización y el nombre. No el `locationId` oculto de la
 * edición. «Sin finca» no tiene campo propio —su desplegable pierde el `name`—, así que lo dice que falte `parentLocationId`, y el formulario lo deduce.
 */
const CAMPOS_DE_GUARDAR_BENEFICIO = ["parentLocationId", "organizationId", "name"] as const;

export async function guardarBeneficioFormAction(_state: BeneficioFormState, form: FormData): Promise<BeneficioFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  // Un beneficio sin finca (ADR-198) se confirma con otro aviso: dice lo que falta hacer.
  let ok = "guardado";
  try {
    const name = String(form.get("name") ?? "");
    const locationId = String(form.get("locationId") ?? "");
    if (locationId) {
      await actualizarBeneficio(user.userAccountId, { locationId, name });
    } else {
      const parentLocationId = String(form.get("parentLocationId") ?? "");
      if (!parentLocationId) ok = "creado_sin_finca";
      await crearBeneficio(user.userAccountId, {
        name, parentLocationId, organizationId: String(form.get("organizationId") ?? ""),
      });
    }
  } catch (error) {
    // Un rechazo devuelve lo enviado y `FormularioBeneficio` lo pinta en vez de vaciarlo (el piloto del 2026-12-10, `lib/formularios/loEnviado.ts`).
    const enviado = loEnviado(form, CAMPOS_DE_GUARDAR_BENEFICIO);
    if (error instanceof LocationAccessError) {
      // Un id que no existe no es una negativa de permiso: decirle a quien
      // guarda que la ubicación no está, en vez de que crea que le falta acceso.
      return { error: error.message === "location_not_found" ? "no_encontrado" : "sin_acceso", enviado };
    }
    if (error instanceof BeneficioError) return { error: error.message, enviado };
    throw error;
  }
  revalidatePath("/beneficio/ajustes");
  redirect(`/beneficio/ajustes?ok=${ok}`);
}

/** `enviado`: lo que el operario mandó en un formulario RECHAZADO, para pintarlo otra vez (`lib/formularios/loEnviado.ts`). Sólo lo devuelve conceder. */
export type ConcesionFormState = { error?: string; enviado?: LoEnviado };

/** Los campos de `FormularioConceder` que un rechazo devuelve (`loEnviado`): la razón, que es lo único que se escribe. No los dos ids ocultos. */
const CAMPOS_DE_CONCEDER_EDICION = ["reason"] as const;

export async function concederEdicionFormAction(_state: ConcesionFormState, form: FormData): Promise<ConcesionFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  try {
    const beneficioId = String(form.get("beneficioId") ?? "");
    const assignmentId = String(form.get("assignmentId") ?? "");
    const reason = String(form.get("reason") ?? "");
    await concederEditarBeneficio(user.userAccountId, { beneficioId, assignmentId, reason });
  } catch (error) {
    // Un rechazo devuelve la razón escrita y `FormularioConceder` la pinta en vez de vaciarla (el piloto del 2026-12-10, `lib/formularios/loEnviado.ts`).
    return { error: mensajeDeConcesion(error), enviado: loEnviado(form, CAMPOS_DE_CONCEDER_EDICION) };
  }
  revalidatePath("/beneficio/ajustes");
  redirect("/beneficio/ajustes?ok=concedido");
}

export async function quitarEdicionFormAction(_state: ConcesionFormState, form: FormData): Promise<ConcesionFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  try {
    const beneficioId = String(form.get("beneficioId") ?? "");
    const assignmentId = String(form.get("assignmentId") ?? "");
    await quitarEditarBeneficio(user.userAccountId, { beneficioId, assignmentId });
  } catch (error) {
    return { error: mensajeDeConcesion(error) };
  }
  revalidatePath("/beneficio/ajustes");
  redirect("/beneficio/ajustes?ok=retirado");
}
