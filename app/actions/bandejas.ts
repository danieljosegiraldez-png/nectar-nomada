"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../lib/auth/session";
import { crearTipoDeBandeja, registrarBandejas } from "../../lib/equipos/bandejas";
import { registrarPesaje } from "../../lib/traceability/capacidadDeBandeja";
import { TZ_OFFSET_FIELD, parseLocalDateTime } from "../../lib/time/localDateTime";
import { leerProfundidades, mensajeDeBandeja } from "../beneficio/bandejas/utilidades";
import type { EstadoDeCarga } from "../../lib/traceability/capacidadDeBandeja";
import { loEnviado, type LoEnviado } from "../../lib/formularios/loEnviado";

/** `enviado`: lo que el operario mandó en un formulario RECHAZADO, para pintarlo otra vez en vez de vaciarlo (`lib/formularios/loEnviado.ts`). */
export type BandejaFormState = { error?: string; ok?: string; enviado?: LoEnviado };

// Lo que cada rechazo devuelve (`loEnviado`, el piloto del 2026-12-10): los campos que el operario escribe o elige en SU formulario de
// `app/beneficio/bandejas/Formularios.tsx`, y ninguno que ponga la página o el navegador.

/** `FormularioNuevoTipo`: nombre, medidas y unidad. No la organización oculta. */
const CAMPOS_DE_CREAR_TIPO = ["nombre", "ancho", "largo", "unidad"] as const;
/** `FormularioRegistrarBandejas`: sitio, tipo y cantidad. */
const CAMPOS_DE_REGISTRAR_BANDEJAS = ["siteId", "trayTypeId", "cantidad"] as const;
/**
 * `FormularioPesaje`: tipo, estado, lote, kilos, las cuatro profundidades y la hora. El `lotId` aquí es un DESPLEGABLE que el operario elige, no un id
 * oculto. El desfase horario no: lo escribe el navegador al montar el campo (`TimezoneOffsetField`), y el `<form>` remontado lo vuelve a escribir.
 */
const CAMPOS_DE_REGISTRAR_PESAJE = [
  "trayTypeId",
  "materialState",
  "lotId",
  "netKg",
  "profundidad1",
  "profundidad2",
  "profundidad3",
  "profundidad4",
  "occurredAt",
] as const;

/** Tarea 5 del plan 2a: tipos, registro numerado y pesaje de bandejas. */
export async function crearTipoAction(_prev: BandejaFormState, form: FormData): Promise<BandejaFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("Bandejas");
  try {
    await crearTipoDeBandeja(user.userAccountId, {
      organizationId: String(form.get("organizationId") ?? ""),
      nombre: String(form.get("nombre") ?? ""),
      ancho: Number(form.get("ancho")),
      largo: Number(form.get("largo")),
      unidad: String(form.get("unidad") ?? "ft") as "ft" | "cm",
    });
  } catch (error) {
    return { error: mensajeDeBandeja(error), enviado: loEnviado(form, CAMPOS_DE_CREAR_TIPO) };
  }
  revalidatePath("/beneficio/bandejas");
  return { ok: t("tipoCreado") };
}

export async function registrarBandejasAction(_prev: BandejaFormState, form: FormData): Promise<BandejaFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("Bandejas");
  let numeros: string[];
  try {
    ({ numeros } = await registrarBandejas(user.userAccountId, {
      siteId: String(form.get("siteId") ?? ""),
      trayTypeId: String(form.get("trayTypeId") ?? ""),
      cantidad: Number(form.get("cantidad")),
    }));
  } catch (error) {
    return { error: mensajeDeBandeja(error), enviado: loEnviado(form, CAMPOS_DE_REGISTRAR_BANDEJAS) };
  }
  revalidatePath("/beneficio/bandejas");
  return {
    ok:
      numeros.length === 1
        ? t("bandejaRegistrada", { numero: numeros[0]! })
        : t("bandejasRegistradas", { primero: numeros[0]!, ultimo: numeros[numeros.length - 1]! }),
  };
}

export async function registrarPesajeAction(_prev: BandejaFormState, form: FormData): Promise<BandejaFormState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("Bandejas");
  try {
    await registrarPesaje(user.userAccountId, {
      trayTypeId: String(form.get("trayTypeId") ?? ""),
      lotId: String(form.get("lotId") ?? ""),
      materialState: String(form.get("materialState") ?? "") as EstadoDeCarga,
      netKg: Number(form.get("netKg")),
      profundidadesCm: leerProfundidades(form),
      // El desfase del dispositivo, por si el pesaje se registra después de
      // haberse hecho (lib/time/localDateTime.ts).
      occurredAt: parseLocalDateTime(String(form.get("occurredAt") ?? ""), String(form.get(TZ_OFFSET_FIELD) ?? "")),
    });
  } catch (error) {
    return { error: mensajeDeBandeja(error), enviado: loEnviado(form, CAMPOS_DE_REGISTRAR_PESAJE) };
  }
  revalidatePath("/beneficio/bandejas");
  return { ok: t("pesajeRegistrado") };
}
