"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  anularRecepcionAction,
  confirmarFotoDeRecepcionAction,
  crearProveedorAction,
  pedirSubidaDeFotoDeRecepcionAction,
  recibirCerezaAction,
  type RecepcionActionState,
} from "../../actions/recepcionDeCereza";
import { TimezoneOffsetField } from "../TimezoneOffsetField";
import { CampoNumerico } from "../CampoNumerico";
import { ahoraEnElCampo } from "../traceability/AnotarEntregaForm";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";

const inicial: RecepcionActionState = {};
const PUNTOS = ["CHERRY_PULP", "MUCILAGE_PRESSED", "TANK_LIQUID_MID", "TANK_LIQUID_SURFACE", "PARCHMENT_BED"] as const;

export interface PedidoElegible {
  id: string;
  etiqueta: string;
  /** «F:<sitio>» o «P:<organización>», la misma forma que lee la acción de pedidos. */
  fuente: string;
}

/**
 * Recibir o rechazar cereza (spec recepción §3.4): una entrega de la finca (`entregaId`) o cereza de
 * fuera (`proveedores`). La clave de envío la genera el navegador al montar el formulario y se
 * renueva tras cada recepción guardada: un doble envío del mismo formulario guarda una sola.
 */
export function RecibirCerezaForm({
  beneficioId,
  entregaId,
  fuenteDeLaEntrega,
  proveedores,
  pedidos,
}: {
  beneficioId: string;
  entregaId?: string;
  fuenteDeLaEntrega?: string;
  proveedores?: { id: string; name: string }[];
  pedidos: PedidoElegible[];
}) {
  const t = useTranslations("Recepcion");
  const [state, formAction, pending] = useActionState(recibirCerezaAction, inicial);
  // Un rechazo trae lo ENVIADO y el `<form>` se remonta con cada respuesta para que React no lo reinicie: el piloto del 2026-12-10
  // (`lib/formularios/loEnviado.ts` y `useVueltaDeLaAccion`, que dicen por qué). Sin rechazo —también tras un éxito— todo nace como al cargar la página.
  const vuelta = useVueltaDeLaAccion(state);
  const enviado = state.enviado;
  // El modo y el productor son estado de React porque deciden qué se muestra —el motivo del rechazo, los pedidos que se ofrecen— y viven FUERA del
  // `<form>`: el remonte no los toca. Por eso se reponen de la respuesta en CADA vuelta, no sólo al montar: tras un rechazo, de lo enviado (lo que el
  // operario tenía elegido); tras un éxito, «recibir» y sin productor, como al cargar. Recibir no redirige —el formulario de fuera sigue montado para la
  // cereza siguiente—, y si sobrevivieran al éxito esa cereza se atribuiría al productor de la anterior sin que nadie lo eligiera; antes del piloto el
  // reinicio del DOM los devolvía a la primera opción, con el estado de React desfasado (revisión de la Tanda 1, H1). Es el mismo `setState` durante el
  // render que usa `useVueltaDeLaAccion`.
  const modoEnviado = enviado?.modo === "rechazar" ? "rechazar" : "recibir";
  const proveedorEnviado = enviado?.proveedorId ?? "";
  const [modo, setModo] = useState<"recibir" | "rechazar">(modoEnviado);
  const [proveedor, setProveedor] = useState(proveedorEnviado);
  const [vueltaElegida, setVueltaElegida] = useState(vuelta);
  if (vueltaElegida !== vuelta) {
    setVueltaElegida(vuelta);
    setModo(modoEnviado);
    setProveedor(proveedorEnviado);
  }
  const fuente = fuenteDeLaEntrega ?? (proveedor ? `P:${proveedor}` : "");
  const elegibles = pedidos.filter((p) => p.fuente === fuente);
  const id = (c: string) => `recibir-${c}-${entregaId ?? "fuera"}`;

  return (
    <form key={vuelta} action={formAction} className="nn-form">
      <input type="hidden" name="beneficioId" value={beneficioId} />
      {/* La clave la escribe el navegador al montar el campo. El `key` cambia con cada resultado
          (guardada o rechazada), así que tras cada uno nace un campo vacío con clave nueva; si la
          respuesta se pierde, el estado no cambia, la clave tampoco, y el reintento es idempotente.
          Desde el 2026-12-10 el `<form>` entero se remonta con cada respuesta (`key={vuelta}`), y eso
          renueva la clave también tras dos respuestas IGUALES seguidas —dos recepciones guardadas,
          `{ ok: true }` y `{ ok: true }`—, donde este `key` no cambia. Sin eso (leído en el código, no
          medido en el navegador) la tercera reusaba la clave de la segunda, y el servidor devolvía la
          recepción ya guardada en vez de guardar otra. */}
      <input
        key={JSON.stringify(state)}
        type="hidden"
        name="claveDeEnvio"
        ref={(el) => {
          if (el && !el.value) el.value = crypto.randomUUID();
        }}
      />
      {entregaId ? <input type="hidden" name="entregaId" value={entregaId} /> : null}
      <TimezoneOffsetField />
      <fieldset className="nn-field">
        <legend>{t("queHaces")}</legend>
        <label style={{ display: "inline-block", marginRight: "1rem" }}>
          <input type="radio" name="modo" value="recibir" checked={modo === "recibir"} onChange={() => setModo("recibir")} /> {t("recibir")}
        </label>
        <label style={{ display: "inline-block" }}>
          <input type="radio" name="modo" value="rechazar" checked={modo === "rechazar"} onChange={() => setModo("rechazar")} /> {t("rechazar")}
        </label>
      </fieldset>
      {proveedores ? (
        <>
          <div className="nn-field">
            <label htmlFor={id("proveedor")}>{t("proveedor")}</label>
            <select id={id("proveedor")} name="proveedorId" required value={proveedor} onChange={(e) => setProveedor(e.target.value)}>
              <option value="" disabled>{t("elegir")}</option>
              {proveedores.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          <div className="nn-field">
            <label htmlFor={id("declarado")}>{t("pesoDeclarado")}</label>
            <input id={id("declarado")} name="pesoDeclaradoKg" type="text" inputMode="decimal" defaultValue={enviado?.pesoDeclaradoKg} />
          </div>
        </>
      ) : null}
      {elegibles.length ? (
        <div className="nn-field">
          <label htmlFor={id("pedido")}>{t("pedido")}</label>
          <select id={id("pedido")} name="pedidoId" defaultValue={enviado?.pedidoId ?? ""} key={fuente}>
            <option value="">{t("sinPedido")}</option>
            {elegibles.map((p) => (
              <option key={p.id} value={p.id}>{p.etiqueta}</option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="nn-field">
        <label htmlFor={id("bruto")}>{t("bruto")}</label>
        <input id={id("bruto")} name="brutoKg" type="text" inputMode="decimal" required defaultValue={enviado?.brutoKg} />
      </div>
      <div className="nn-field">
        <label htmlFor={id("recipientes")}>{t("recipientes")}</label>
        <CampoNumerico id={id("recipientes")} name="recipientes" min={0} step={1} inputMode="numeric" defaultValue={enviado?.recipientes ?? 0} />
      </div>
      <div className="nn-field">
        <label htmlFor={id("tara")}>{t("tara")}</label>
        <input id={id("tara")} name="taraPorRecipienteKg" type="text" inputMode="decimal" defaultValue={enviado?.taraPorRecipienteKg ?? "0"} />
      </div>
      <div className="nn-field">
        <label htmlFor={id("brix")}>{t("brix")}</label>
        <input id={id("brix")} name="brix" type="text" inputMode="decimal" defaultValue={enviado?.brix} />
      </div>
      <div className="nn-field">
        <label htmlFor={id("punto")}>{t("puntoDeMuestreo")}</label>
        <select id={id("punto")} name="puntoDeMuestreo" defaultValue={enviado?.puntoDeMuestreo ?? "CHERRY_PULP"}>
          {PUNTOS.map((p) => (
            <option key={p} value={p}>{t(`punto_${p}`)}</option>
          ))}
        </select>
      </div>
      {modo === "rechazar" ? (
        <div className="nn-field">
          <label htmlFor={id("motivo")}>{t("motivoRechazo")}</label>
          <input id={id("motivo")} name="motivoRechazo" type="text" required maxLength={500} defaultValue={enviado?.motivoRechazo} />
        </div>
      ) : null}
      <div className="nn-field">
        <label htmlFor={id("nota")}>{t("nota")}</label>
        <input id={id("nota")} name="nota" type="text" maxLength={1000} defaultValue={enviado?.nota} />
        <span className="nn-muted">{t("notaAyuda")}</span>
      </div>
      <div className="nn-field">
        <label htmlFor={id("hora")}>{t("recibidaAt")}</label>
        <input id={id("hora")} name="recibidaAt" type="datetime-local" required ref={ahoraEnElCampo} defaultValue={enviado?.recibidaAt} />
      </div>
      {state.error ? <p className="nn-error" role="alert">{state.error}</p> : null}
      {state.ok ? <p role="status">{t("guardada")}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {modo === "rechazar" ? t("rechazarBoton") : t("recibirBoton")}
      </button>
    </form>
  );
}

/** Anular una recepción con motivo: la entrega vuelve a pendiente. */
export function AnularRecepcionForm({ recepcionId }: { recepcionId: string }) {
  const t = useTranslations("Recepcion");
  const [state, formAction, pending] = useActionState(anularRecepcionAction, inicial);
  // Como `RecibirCerezaForm`: un rechazo devuelve el motivo escrito, y el `<form>` se remonta con cada respuesta.
  const vuelta = useVueltaDeLaAccion(state);
  return (
    <form key={vuelta} action={formAction} className="nn-form">
      <input type="hidden" name="recepcionId" value={recepcionId} />
      <div className="nn-field">
        <label htmlFor={`anular-rec-${recepcionId}`}>{t("motivoAnulacion")}</label>
        <input id={`anular-rec-${recepcionId}`} name="motivo" type="text" required maxLength={500} defaultValue={state.enviado?.motivo} />
      </div>
      {state.error ? <p className="nn-error" role="alert">{state.error}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("anularBoton")}</button>
    </form>
  );
}

/** Dar de alta un productor de fuera, ahí mismo. */
export function NuevoProveedorForm() {
  const t = useTranslations("Recepcion");
  const [state, formAction, pending] = useActionState(crearProveedorAction, inicial);
  // Como `RecibirCerezaForm`: un rechazo —un productor repetido, un beneficio que no vale— devuelve nombre y lugar, y el `<form>` se remonta.
  const vuelta = useVueltaDeLaAccion(state);
  return (
    <form key={vuelta} action={formAction} className="nn-form">
      <div className="nn-field">
        <label htmlFor="proveedor-nombre">{t("proveedorNombre")}</label>
        <input id="proveedor-nombre" name="nombre" type="text" required maxLength={120} defaultValue={state.enviado?.nombre} />
      </div>
      <div className="nn-field">
        <label htmlFor="proveedor-lugar">{t("proveedorLugar")}</label>
        <input id="proveedor-lugar" name="lugar" type="text" maxLength={200} defaultValue={state.enviado?.lugar} />
      </div>
      {state.error ? <p className="nn-error" role="alert">{state.error}</p> : null}
      {state.ok ? <p role="status">{t("proveedorCreado")}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("proveedorBoton")}</button>
    </form>
  );
}

/** La foto de una recepción: sube directo al almacenamiento y sólo entonces se crea el `Asset`. */
export function FotoDeRecepcionForm({ recepcionId }: { recepcionId: string }) {
  const t = useTranslations("Recepcion");
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function subir() {
    const file = inputRef.current?.files?.[0];
    if (!file) return;
    setSubiendo(true);
    setError(null);
    const contentType = file.type || "application/octet-stream";
    const pedido = await pedirSubidaDeFotoDeRecepcionAction(recepcionId, file.name, contentType);
    if ("error" in pedido) {
      setSubiendo(false);
      setError(pedido.error);
      return;
    }
    const put = await fetch(pedido.uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: file });
    if (!put.ok) {
      setSubiendo(false);
      setError(t("error_subida"));
      return;
    }
    const hecho = await confirmarFotoDeRecepcionAction(recepcionId, pedido.storageKey, contentType, file.size, file.name);
    setSubiendo(false);
    if ("error" in hecho) {
      setError(hecho.error);
      return;
    }
    if (inputRef.current) inputRef.current.value = "";
    router.refresh();
  }

  return (
    <div className="nn-form">
      <input ref={inputRef} type="file" accept="image/*" capture="environment" aria-label={t("foto")} />
      {error ? <p className="nn-error" role="alert">{error}</p> : null}
      <button type="button" className="nn-button" disabled={subiendo} onClick={subir}>
        {subiendo ? t("subiendo") : t("subirFoto")}
      </button>
    </div>
  );
}
