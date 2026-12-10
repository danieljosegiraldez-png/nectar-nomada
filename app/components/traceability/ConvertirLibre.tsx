"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { convertirLibreAction, type TraceabilityActionState } from "../../actions/traceability";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";

const inicial: TraceabilityActionState = {};

/**
 * Convertir la receta Libre de un proceso terminado en una receta de la organización — Parte 2a, tarea 13 (commit 5), diseño §5.3.
 *
 * Pide sólo el nombre de la receta nueva: lo demás lo decide el servicio (`convertirLibre`, tarea 11), que copia los pasos planeados a un borrador y propone el fin de un paso
 * únicamente desde una lectura que el operario marcó al terminar una corrida o al registrar un manejo. Quien lo pinta —la página del proceso— lo hace sólo si `puedeConvertirLibre`
 * dice que sí —lo mismo que el servicio: ver el lote del proceso (no gestionarlo: C8) y la autoría de recetas, que es del Coffee Process Manager (V16)—, así que a quien no puede no se le
 * ofrece ni se le explica. Un rechazo (un nombre repetido, ya convertida) sale como frase en el propio formulario. Sus ids ocultos los ata `tests/arquitectura/pantallas-de-paso.test.ts`.
 */
export function ConvertirLibreForm({ lotProcessId, lotId }: { lotProcessId: string; lotId: string }) {
  const [estado, accion, pending] = useActionState(convertirLibreAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto, `lib/formularios/loEnviado.ts`): un rechazo trae el nombre escrito —el campo que se rechaza— y el `<form>` se
  // remonta con cada respuesta (`useVueltaDeLaAccion` dice por qué). Un éxito redirige a la receta nueva, como antes.
  const vuelta = useVueltaDeLaAccion(estado);

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <h3>{t("convertirLibreHeading")}</h3>
      <p className="nn-muted">{t("convertirLibreHelp")}</p>
      <input type="hidden" name="lotProcessId" value={lotProcessId} />
      <input type="hidden" name="lotId" value={lotId} />
      <div className="nn-field">
        <label htmlFor={`convertir-nombre-${lotProcessId}`}>{t("convertirLibreNombreLabel")}</label>
        <input id={`convertir-nombre-${lotProcessId}`} name="nombre" type="text" required defaultValue={estado.enviado?.nombre} />
      </div>
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("convertirLibreButton")}
      </button>
    </form>
  );
}
