"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../lib/auth/session";
import { COOKIE_BENEFICIO, beneficioDeLaPagina } from "../../lib/traceability/beneficioElegido";
import {
  RecepcionError,
  anotarMerma,
  anularMerma,
  anularRecepcion,
  confirmarFotoDeRecepcion,
  pedirSubidaDeFotoDeRecepcion,
  recibirCereza,
  type OrigenDeRecepcion,
} from "../../lib/traceability/recepcionesDeCereza";
import { PedidoError, cerrarPedido, crearPedido } from "../../lib/traceability/pedidosDeCereza";
import { LoteDeBeneficioError, armarLote } from "../../lib/traceability/lotesDeBeneficio";
import { ProveedorError, crearProveedorDeCereza } from "../../lib/traceability/proveedoresDeCereza";
import { TraceabilityAccessError } from "../../lib/traceability/lots";
import { FechaDeDiaInvalida, LocalDateTimeError, TZ_OFFSET_FIELD, fechaDeDia, parseLocalDateTime } from "../../lib/time/localDateTime";
import type { SamplePoint } from "../../lib/beneficio/brix";
import { loEnviado, type LoEnviado } from "../../lib/formularios/loEnviado";

/**
 * Spec recepción de cereza en el beneficio §4 — las acciones de `/beneficio/recepcion` y
 * `/beneficio/pedidos`. Toda la autorización está en los servicios; aquí sólo se lee el formulario
 * y se traducen los errores con nombre.
 */
export type RecepcionActionState = {
  error?: string;
  ok?: boolean;
  /**
   * Lo que el operario mandó en un formulario RECHAZADO, para pintarlo otra vez en vez de vaciarlo (`lib/formularios/loEnviado.ts`, el piloto del
   * 2026-12-10). Cada acción nombra los campos de SU formulario en una constante `CAMPOS_DE_…`, junto a ella; un éxito no lo devuelve.
   */
  enviado?: LoEnviado;
};

const CODIGOS = [
  "clave_de_envio_obligatoria", "fecha_invalida", "pesos_invalidos", "punto_de_muestreo_obligatorio", "motivo_obligatorio",
  "entrega_no_encontrada", "entrega_no_enviada", "otro_destino", "ya_recibida", "misma_persona", "proveedor_no_valido",
  "peso_declarado_invalido", "pedido_no_valido", "nota_obligatoria", "recepcion_no_encontrada", "ya_anulada",
  "clave_invalida", "tamano_invalido", "beneficio_no_valido", "kg_invalidos", "margen_invalido", "fuente_no_valida",
  "min_maduro_invalido", "max_verde_invalido", "max_flotes_invalido", "pedido_no_encontrado", "ya_cerrado",
  "sin_permiso", "nombre_invalido", "proveedor_repetido", "brix_invalido",
  // Pieza 3: la merma, el disponible y armar el lote.
  "merma_sobre_lo_disponible", "merma_no_encontrada", "ya_tiene_lotes", "recepcion_no_recibida",
  "sin_recepciones", "codigo_obligatorio", "codigo_repetido", "recepcion_repetida",
  "recepcion_de_otro_beneficio", "kg_sobre_lo_recibido", "beneficio_sin_organizacion",
] as const;

async function traducir(error: unknown): Promise<RecepcionActionState> {
  const t = await getTranslations("Recepcion");
  if (error instanceof RecepcionError || error instanceof PedidoError || error instanceof ProveedorError || error instanceof LoteDeBeneficioError) {
    const codigo = CODIGOS.find((c) => c === error.message);
    return { error: codigo ? t(`error_${codigo}`) : t("error_generico") };
  }
  if (error instanceof TraceabilityAccessError) return { error: t("error_sin_permiso") };
  if (error instanceof LocalDateTimeError || error instanceof FechaDeDiaInvalida) return { error: t("error_fecha_invalida") };
  throw error;
}

async function usuario() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user.userAccountId;
}

const texto = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const numero = (fd: FormData, k: string) => {
  const v = texto(fd, k).replace(",", ".");
  return v === "" ? null : Number(v);
};

/** Elegir el beneficio: sólo guarda una cookie que acota; cada página la vuelve a resolver. */
export async function elegirBeneficioAction(formData: FormData): Promise<void> {
  await usuario();
  const store = await cookies();
  store.set(COOKIE_BENEFICIO, texto(formData, "beneficio"), { path: "/", sameSite: "lax", httpOnly: true });
  const volver = texto(formData, "volver");
  redirect(volver.startsWith("/") && !volver.startsWith("//") ? volver : "/beneficio/recepcion");
}

/**
 * Los campos de `RecibirCerezaForm` que un rechazo devuelve: el modo, el productor y su peso declarado, el pedido, los pesos, el Brix con su punto, el
 * motivo del rechazo, la nota y la hora. No el beneficio ni la entrega ocultos, y tampoco la clave de envío ni el desfase: los escribe el navegador al
 * montar el campo, y que la clave se RENUEVE tras cada respuesta es justo lo que la hace idempotente.
 */
const CAMPOS_DE_RECIBIR_CEREZA = [
  "modo",
  "proveedorId",
  "pesoDeclaradoKg",
  "pedidoId",
  "brutoKg",
  "recipientes",
  "taraPorRecipienteKg",
  "brix",
  "puntoDeMuestreo",
  "motivoRechazo",
  "nota",
  "recibidaAt",
] as const;

/** Recibir o rechazar: una entrega de la finca (`entregaId`) o cereza de fuera (`proveedorId`). */
export async function recibirCerezaAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    const entregaId = texto(formData, "entregaId");
    const origen: OrigenDeRecepcion = entregaId
      ? { entregaId }
      : { proveedorId: texto(formData, "proveedorId"), pesoDeclaradoKg: numero(formData, "pesoDeclaradoKg") };
    const bx = numero(formData, "brix");
    const rechazar = texto(formData, "modo") === "rechazar";
    await recibirCereza(yo, {
      claveDeEnvio: texto(formData, "claveDeEnvio"),
      beneficioId: texto(formData, "beneficioId"),
      origen,
      pedidoId: texto(formData, "pedidoId") || null,
      recibidaAt: parseLocalDateTime(texto(formData, "recibidaAt"), String(formData.get(TZ_OFFSET_FIELD) ?? "")),
      brutoKg: numero(formData, "brutoKg") ?? Number.NaN,
      recipientes: numero(formData, "recipientes") ?? 0,
      taraPorRecipienteKg: numero(formData, "taraPorRecipienteKg") ?? 0,
      brix: bx == null ? null : { valor: bx, puntoDeMuestreo: texto(formData, "puntoDeMuestreo") as SamplePoint },
      nota: texto(formData, "nota") || null,
      rechazo: rechazar ? { motivo: texto(formData, "motivoRechazo") } : null,
    });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_RECIBIR_CEREZA) };
  }
  revalidatePath("/beneficio/recepcion");
  return { ok: true };
}

/** Los campos de `AnularRecepcionForm` que un rechazo devuelve: el motivo. No la recepción oculta. */
const CAMPOS_DE_ANULAR_RECEPCION = ["motivo"] as const;

export async function anularRecepcionAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    await anularRecepcion(yo, { recepcionId: texto(formData, "recepcionId"), motivo: texto(formData, "motivo") });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_ANULAR_RECEPCION) };
  }
  revalidatePath("/beneficio/recepcion");
  return { ok: true };
}

/** Los campos de `ArmarLoteForm` que un rechazo devuelve: el código y los kilos de cada recepción (`kg.<recepcionId>`, los que lee abajo). No el beneficio oculto. */
const CAMPOS_DE_ARMAR_LOTE = ["codigo", /^kg\./] as const;

/**
 * Armar un lote con cereza de una o varias recepciones. Los kilos llegan como `kg.<recepcionId>`:
 * una fila por recepción, y las vacías no se mandan —quien no escribió un peso no tomó cero kilos,
 * no tomó nada—.
 */
/**
 * **Decisión de Daniel, 2026-09-27.** Armar el lote lleva a la ficha del lote, porque lo que
 * sigue a recibir es **seleccionar** —flotación primero, luego manual o con máquina— y la
 * selección vive en esa ficha. Antes esto devolvía `{ ok: true }` y pintaba «Lote armado.»: el
 * operador se quedaba en recepción sin el id, y para seleccionar tenía que ir a `/lots`, buscar
 * el lote y bajar por una ficha de 28 secciones. `armarLote` ya devolvía el lote; se tiraba.
 *
 * **El `redirect` va FUERA del `try` a propósito.** Next lo implementa lanzando, así que dentro
 * lo atraparía el `catch` de abajo y `traducir` lo convertiría en un mensaje de error del
 * formulario: el salto se leería como un fallo al armar. Las siete acciones que ya redirigen lo
 * hacen así. Lo fija `tests/beneficio/armarLoteRedirige.test.ts`.
 */
export async function armarLoteAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  let loteId: string;
  try {
    const recepciones: Array<{ recepcionId: string; kg: number }> = [];
    for (const [clave, valor] of formData.entries()) {
      if (!clave.startsWith("kg.") || typeof valor !== "string") continue;
      const kg = valor.trim().replace(",", ".");
      if (kg === "") continue;
      recepciones.push({ recepcionId: clave.slice(3), kg: Number(kg) });
    }
    const lote = await armarLote(yo, { beneficioId: texto(formData, "beneficioId"), codigo: texto(formData, "codigo"), recepciones });
    loteId = lote.id;
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_ARMAR_LOTE) };
  }
  revalidatePath("/beneficio/recepcion");
  redirect(`/lots/${loteId}`);
}

/** Los campos de `MermaForm` que un rechazo devuelve: kilos, motivo y hora. No la recepción oculta, ni el desfase que escribe el navegador. */
const CAMPOS_DE_ANOTAR_MERMA = ["kg", "motivo", "anotadaAt"] as const;

export async function anotarMermaAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    await anotarMerma(yo, {
      recepcionId: texto(formData, "recepcionId"),
      kg: numero(formData, "kg") ?? Number.NaN,
      motivo: texto(formData, "motivo"),
      anotadaAt: parseLocalDateTime(texto(formData, "anotadaAt"), String(formData.get(TZ_OFFSET_FIELD) ?? "")),
    });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_ANOTAR_MERMA) };
  }
  revalidatePath("/beneficio/recepcion");
  return { ok: true };
}

/** Los campos de `AnularMermaForm` que un rechazo devuelve: el motivo. No la merma oculta. */
const CAMPOS_DE_ANULAR_MERMA = ["motivo"] as const;

export async function anularMermaAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    await anularMerma(yo, { mermaId: texto(formData, "mermaId"), motivo: texto(formData, "motivo") });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_ANULAR_MERMA) };
  }
  revalidatePath("/beneficio/recepcion");
  return { ok: true };
}

/** Los campos de `NuevoProveedorForm` que un rechazo devuelve: nombre y lugar, que es todo lo que lleva. */
const CAMPOS_DE_CREAR_PROVEEDOR = ["nombre", "lugar"] as const;

export async function crearProveedorAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    // El alta ocurre EN un beneficio y ahí se juzga el permiso (decisión de Daniel, 2026-09-29).
    // Se resuelve con `beneficioDeLaPagina`, que vuelve a comprobar la cookie contra los beneficios
    // que esta cuenta alcanza: la cookie acota, no autoriza.
    const { elegido } = await beneficioDeLaPagina(yo, (await cookies()).get(COOKIE_BENEFICIO)?.value);
    // Sin beneficio elegido se rechaza antes de llegar al servicio, y lo escrito vuelve igual que en el rechazo de abajo.
    if (!elegido) {
      return { error: (await getTranslations("Recepcion"))("error_beneficio_no_valido"), enviado: loEnviado(formData, CAMPOS_DE_CREAR_PROVEEDOR) };
    }
    await crearProveedorDeCereza(yo, elegido.id, { nombre: texto(formData, "nombre"), lugar: texto(formData, "lugar") || null });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_CREAR_PROVEEDOR) };
  }
  revalidatePath("/beneficio/recepcion");
  revalidatePath("/beneficio/pedidos");
  return { ok: true };
}

/** Los campos de `PedidoForm` que un rechazo devuelve: fuente, fecha, kilos, margen y la calidad pedida. No el beneficio oculto. */
const CAMPOS_DE_CREAR_PEDIDO = ["fuente", "fecha", "kgPedidos", "margenCantidadPct", "minMaduroPct", "maxVerdePct", "maxFlotesPct"] as const;

/** La fuente llega como «F:<sitio>» (finca propia) o «P:<organización>» (productor de fuera). */
export async function crearPedidoAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    const [tipo, id] = texto(formData, "fuente").split(":");
    if (!id || (tipo !== "F" && tipo !== "P")) throw new PedidoError("fuente_no_valida");
    const fecha = fechaDeDia(texto(formData, "fecha"), "fecha");
    if (!fecha) throw new PedidoError("fecha_invalida");
    await crearPedido(yo, {
      beneficioId: texto(formData, "beneficioId"),
      fuente: tipo === "F" ? { fincaSiteId: id } : { proveedorId: id },
      fecha,
      kgPedidos: numero(formData, "kgPedidos") ?? Number.NaN,
      margenCantidadPct: numero(formData, "margenCantidadPct") ?? 0,
      minMaduroPct: numero(formData, "minMaduroPct"),
      maxVerdePct: numero(formData, "maxVerdePct"),
      maxFlotesPct: numero(formData, "maxFlotesPct"),
    });
  } catch (error) {
    // Tanto el rechazo del servicio como el de la fuente o la fecha de arriba: los dos pasan por aquí, y los dos devuelven lo enviado.
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_CREAR_PEDIDO) };
  }
  revalidatePath("/beneficio/pedidos");
  return { ok: true };
}

/** Los campos de `CerrarPedidoForm` que un rechazo devuelve: la nota de cierre. No el pedido oculto. */
const CAMPOS_DE_CERRAR_PEDIDO = ["nota"] as const;

export async function cerrarPedidoAction(_prev: RecepcionActionState, formData: FormData): Promise<RecepcionActionState> {
  const yo = await usuario();
  try {
    await cerrarPedido(yo, { pedidoId: texto(formData, "pedidoId"), nota: texto(formData, "nota") || null });
  } catch (error) {
    return { ...(await traducir(error)), enviado: loEnviado(formData, CAMPOS_DE_CERRAR_PEDIDO) };
  }
  revalidatePath("/beneficio/pedidos");
  return { ok: true };
}

export async function pedirSubidaDeFotoDeRecepcionAction(
  recepcionId: string,
  originalFilename: string,
  contentType: string,
): Promise<{ uploadUrl: string; storageKey: string } | { error: string }> {
  const yo = await usuario();
  try {
    return await pedirSubidaDeFotoDeRecepcion(yo, { recepcionId, originalFilename, contentType });
  } catch (error) {
    return { error: (await traducir(error)).error ?? "" };
  }
}

export async function confirmarFotoDeRecepcionAction(
  recepcionId: string,
  storageKey: string,
  mimeType: string,
  sizeBytes: number,
  originalFilename: string,
): Promise<{ ok: true } | { error: string }> {
  const yo = await usuario();
  try {
    await confirmarFotoDeRecepcion(yo, { recepcionId, storageKey, mimeType, sizeBytes, originalFilename });
  } catch (error) {
    return { error: (await traducir(error)).error ?? "" };
  }
  revalidatePath("/beneficio/recepcion");
  return { ok: true };
}
