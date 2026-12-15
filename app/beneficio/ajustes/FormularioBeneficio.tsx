"use client";

import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import { guardarBeneficioFormAction } from "../../actions/beneficios";
import { BotonDeEnvio } from "../../components/BotonDeEnvio";
import { useVueltaDeLaAccion } from "../../components/useVueltaDeLaAccion";

type Props = {
  padres?: { id: string; name: string }[];
  /** Organizaciones donde se puede crear un beneficio sin finca (ADR-198). Vacía = esa opción no se ofrece. */
  organizaciones?: { id: string; name: string }[];
  existente?: { id: string; name: string };
};
const SIN_FINCA = "__sin_finca__";
export function FormularioBeneficio({ padres, organizaciones = [], existente }: Props) {
  const t = useTranslations("AjustesDelBeneficio");
  const [state, action] = useActionState(guardarBeneficioFormAction, {});
  // Un rechazo trae lo ENVIADO y el `<form>` se remonta con cada respuesta para que React no lo reinicie: el piloto del 2026-12-10
  // (`lib/formularios/loEnviado.ts` y `useVueltaDeLaAccion`, que dicen por qué). Sin rechazo, `enviado` no existe y todo nace como siempre.
  const vuelta = useVueltaDeLaAccion(state);
  const enviado = state.enviado;
  const ofreceSinFinca = !existente && organizaciones.length > 0;
  // El padre es estado de React porque despliega la organización; vive FUERA del `<form>`, así que el remonte no lo toca, y nace de lo enviado para un
  // primer render con un rechazo. «Sin finca» no manda padre (su `<select>` pierde el `name`): lo enviado sin `parentLocationId`, donde se ofrecía, es eso.
  const [padre, setPadre] = useState(enviado?.parentLocationId ?? (enviado !== undefined && ofreceSinFinca ? SIN_FINCA : ""));
  const sinFinca = ofreceSinFinca && padre === SIN_FINCA;
  return <form key={vuelta} action={action}>
    {state.error && <p role="alert">{t(`error_${state.error}`)}</p>}
    {existente && <input type="hidden" name="locationId" value={existente.id} />}
    {(padres || ofreceSinFinca) && <label>{t("sitio")}
      {/* `name` solo cuando hay finca: la opción «sin finca» no manda padre y el servidor lo lee como tal. */}
      <select name={sinFinca ? undefined : "parentLocationId"} required value={padre} onChange={(e) => setPadre(e.target.value)}>
        <option value="" disabled>{t("sinSeleccion")}</option>
        {ofreceSinFinca && <option value={SIN_FINCA}>{t("sinFincaOpcion")}</option>}
        {(padres ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select></label>}
    {sinFinca && <label>{t("organizacion")}<select name="organizationId" required defaultValue={enviado?.organizationId ?? ""}>
      <option value="" disabled>{t("sinSeleccionOrganizacion")}</option>
      {organizaciones.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select></label>}
    <label>{t("nombre")}<input name="name" required maxLength={120} defaultValue={enviado?.name ?? existente?.name ?? ""} /></label>
    <BotonDeEnvio>{t(existente ? "guardar" : "crear")}</BotonDeEnvio>
  </form>;
}
