"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { CampoNumerico } from "../CampoNumerico";
import { endFermentationAction, type TraceabilityActionState } from "../../actions/traceability";
import { BotonDeEnvio } from "../BotonDeEnvio";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";
import { LecturasDeCierre } from "./LecturasDeCierre";

const TIPOS_DE_LOTE = ["cherry", "processing", "drying", "parchment", "dry_cherry", "green", "roast", "sample", "other"] as const;
const inicial: TraceabilityActionState = {};

/**
 * Terminar una fermentación — Parte 2a, tarea 13 (2026-10-03). Era un formulario de servidor dentro de la ficha sin estado de error (terminar puede fallar
 * de verdad: el balance de masas, una cantidad, la fermentación ya terminada). Lleva las lecturas que el operario marca como las que motivaron el cierre
 * (§5.3), una de las tres puertas que terminan una corrida.
 */
export function TerminarFermentacionForm({
  lotId,
  fermentationRunId,
  lecturas,
}: {
  lotId: string;
  fermentationRunId: string;
  lecturas: readonly { id: string; etiqueta: string }[];
}) {
  const [estado, accion] = useActionState(endFermentationAction, inicial);
  const t = useTranslations("Traceability");
  // Tanda 3 del arreglo «un formulario rechazado se vacía», como el piloto (`lib/formularios/loEnviado.ts`): un rechazo trae LO ENVIADO —el lote de salida, su
  // tipo, la cantidad, la unidad y las lecturas marcadas, que son un grupo de casillas con un mismo `name` (`loEnviadoRepetido`)— y el `<form>` se remonta con
  // cada respuesta (`useVueltaDeLaAccion` dice por qué).
  const vuelta = useVueltaDeLaAccion(estado);
  const enviado = estado.enviado;

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 420, marginTop: "1rem" }}>
      <input type="hidden" name="lotId" value={lotId} />
      <input type="hidden" name="fermentationRunId" value={fermentationRunId} />
      <div className="nn-field">
        <label htmlFor="ferm-output-code">{t("outputLotCodeLabel")}</label>
        <input id="ferm-output-code" name="outputLotCode" type="text" required defaultValue={enviado?.outputLotCode} />
      </div>
      <div className="nn-field">
        <label htmlFor="ferm-output-type">{t("outputLotTypeLabel")}</label>
        <select id="ferm-output-type" name="outputLotType" defaultValue={enviado?.outputLotType ?? "drying"}>
          {TIPOS_DE_LOTE.map((x) => (
            <option key={x} value={x}>
              {t(`lotType_${x}` as "lotType_cherry")}
            </option>
          ))}
        </select>
      </div>
      <div className="nn-field">
        <label htmlFor="ferm-output-quantity">{t("quantityLabel")}</label>
        <CampoNumerico id="ferm-output-quantity" name="quantity" inputMode="decimal" step="0.001" defaultValue={enviado?.quantity} />
      </div>
      <div className="nn-field">
        <label htmlFor="ferm-output-unit">{t("unitLabel")}</label>
        <input id="ferm-output-unit" name="unit" type="text" placeholder="kg" defaultValue={enviado?.unit} />
      </div>
      <LecturasDeCierre idBase="ferm" lecturas={lecturas} ayuda="cierre" marcadas={estado.enviadoRepetido?.lecturasDeCierre} />
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <BotonDeEnvio className="nn-button">{t("endFermentationButton")}</BotonDeEnvio>
    </form>
  );
}
