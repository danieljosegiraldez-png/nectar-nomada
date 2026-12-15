"use client";

import { CampoNumerico } from "../CampoNumerico";
import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { startDryingAction, type TraceabilityActionState } from "../../actions/traceability";
import type { PasosParaElegir } from "../../../lib/recetas/pasosDelFormulario";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";
import { ElegirPaso } from "./ElegirPaso";

const initialState: TraceabilityActionState = {};

export function DryingForm({
  lotId,
  pasos,
}: {
  lotId: string;
  /** Los pasos de la receta del proceso que un secado puede cumplir (Parte 2a, tarea 13); `null` si no se leyeron. */
  pasos: PasosParaElegir | null;
}) {
  const [state, formAction, pending] = useActionState(startDryingAction, initialState);
  const t = useTranslations("Traceability");
  // Tanda 3 del arreglo «un formulario rechazado se vacía», como el piloto (`lib/formularios/loEnviado.ts`): un rechazo trae LO ENVIADO y el `<form>` se
  // remonta con cada respuesta (`useVueltaDeLaAccion` dice por qué). El paso y el motivo nacen de lo enviado dentro de `ElegirPaso`. Un éxito redirige.
  const vuelta = useVueltaDeLaAccion(state);
  const enviado = state.enviado;

  return (
    <form key={vuelta} action={formAction} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotId" value={lotId} />
      {/* Parte 2a, tarea 13 (§4.2–§4.4): el paso `drying` de la receta que cumple este secado, o la desviación con su motivo. Un secado no declara tipo. */}
      <ElegirPaso idBase="d" datos={pasos} declararTipo={false} enviado={enviado} />
      <div className="nn-field">
        <label htmlFor="d-method">{t("dryingMethodLabel")}</label>
        <input id="d-method" name="method" type="text" placeholder="raised_bed, patio, mechanical" defaultValue={enviado?.method} />
      </div>
      <div className="nn-field">
        <label htmlFor="d-layerDepthCm">{t("layerDepthLabel")}</label>
        <CampoNumerico id="d-layerDepthCm" name="layerDepthCm" inputMode="decimal" step="0.1" defaultValue={enviado?.layerDepthCm} />
      </div>
      <div className="nn-field">
        <label htmlFor="d-quantity">{t("quantityLabel")}</label>
        <CampoNumerico id="d-quantity" name="quantity" inputMode="decimal" step="0.001" defaultValue={enviado?.quantity} />
      </div>
      <div className="nn-field">
        <label htmlFor="d-unit">{t("unitLabel")}</label>
        <input id="d-unit" name="unit" type="text" placeholder="kg" defaultValue={enviado?.unit} />
      </div>
      {state.error ? <p className="nn-error" role="alert">{state.error}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("startDryingButton")}
      </button>
    </form>
  );
}
