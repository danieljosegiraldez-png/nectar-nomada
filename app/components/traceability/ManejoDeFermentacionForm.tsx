"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { recordFermentationInterventionAction, type TraceabilityActionState } from "../../actions/traceability";
import { pasosDelTipo, type PasosParaElegir } from "../../../lib/recetas/pasosDelFormulario";
import { TIPOS_POR_REGISTRO } from "../../../lib/recetas/vocabulario";
import { BotonDeEnvio } from "../BotonDeEnvio";
import { ElegirPaso } from "./ElegirPaso";

const TIPOS_DE_MANEJO = ["inoculation", "agitation", "purge", "addition", "sample", "transfer", "termination", "other"] as const;
const inicial: TraceabilityActionState = {};

/**
 * Registrar un manejo DENTRO de una fermentación abierta — Parte 2a, tarea 13 (2026-10-03). Era un formulario de servidor dentro de la ficha, sin estado
 * de error: un rechazo del servicio era un 500. Ahora lleva `useActionState` y pasa por `friendlyError`.
 *
 * Sólo una inoculación o una adición cumple un paso de la receta (§4.1), y cumple uno de SU tipo: una adición no cumple un paso de inoculación. Por eso
 * el selector de paso aparece sólo con esos dos tipos y se filtra por el elegido (`pasosDelTipo`); con cualquier otro manejo —agitar, purgar, tomar una
 * muestra— no hay paso que elegir y nunca es una desviación. `key={tipo}` reinicia el selector (y su propuesta) al cambiar de tipo.
 */
export function ManejoDeFermentacionForm({
  lotId,
  fermentationRunId,
  pasos,
}: {
  lotId: string;
  fermentationRunId: string;
  pasos: PasosParaElegir | null;
}) {
  const [estado, accion] = useActionState(recordFermentationInterventionAction, inicial);
  const t = useTranslations("Traceability");
  const [tipo, setTipo] = useState<string>("agitation");
  const cumpleUnPaso = (TIPOS_POR_REGISTRO.fermentationIntervention as readonly string[]).includes(tipo);
  const delTipo = pasos === null ? null : pasosDelTipo(pasos, tipo);

  return (
    <form action={accion} className="nn-form" style={{ maxWidth: 420, marginTop: "1rem" }}>
      <input type="hidden" name="lotId" value={lotId} />
      <input type="hidden" name="fermentationRunId" value={fermentationRunId} />
      <div className="nn-field">
        <label htmlFor="mf-tipo">{t("manejoTipoLabel")}</label>
        <select id="mf-tipo" name="interventionType" value={tipo} onChange={(e) => setTipo(e.target.value)}>
          {TIPOS_DE_MANEJO.map((x) => (
            <option key={x} value={x}>
              {t(`interventionType_${x}` as "interventionType_agitation")}
            </option>
          ))}
        </select>
      </div>
      {cumpleUnPaso ? <ElegirPaso key={tipo} idBase="mf" datos={delTipo} declararTipo={false} /> : null}
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <BotonDeEnvio className="nn-button">{t("recordInterventionButton")}</BotonDeEnvio>
    </form>
  );
}
