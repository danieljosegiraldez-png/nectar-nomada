"use client";

import { useTranslations } from "next-intl";

/**
 * Las lecturas que el operario marca como «las que motivaron el cierre» de una corrida — Parte 2a, tarea 13 (2026-10-03), diseño §5.3.
 *
 * Opcional, y por eso no se marca ninguna de antemano: «el borrador sólo propone como fin esas lecturas, y nunca deduce un umbral de una lectura
 * que nadie marcó». Una casilla por lectura, todas con el nombre `lecturasDeCierre`, que es el que leen las TRES puertas que terminan una
 * corrida (`endFermentationAction`, `endDryingFormAction` y `bajarBandejaAction`) y, desde la Parte E, el manejo del proceso (`registrarIntervencionAction`). Quien lo pinta decide QUÉ lecturas ofrece
 * (`lecturasParaMarcar`) y las trae con su etiqueta ya hecha, en la zona horaria del sitio.
 */
export function LecturasDeCierre({ idBase, lecturas }: { idBase: string; lecturas: readonly { id: string; etiqueta: string }[] }) {
  const t = useTranslations("Traceability");
  return (
    <fieldset className="nn-field">
      <legend>{t("lecturasDeCierreHeading")}</legend>
      {lecturas.length === 0 ? (
        <p className="nn-muted">{t("lecturasDeCierreNinguna")}</p>
      ) : (
        <>
          <p className="nn-muted">{t("lecturasDeCierreHelp")}</p>
          {lecturas.map((l) => (
            <label key={l.id} htmlFor={`${idBase}-lectura-${l.id}`} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <input id={`${idBase}-lectura-${l.id}`} type="checkbox" name="lecturasDeCierre" value={l.id} style={{ width: "auto" }} />
              {l.etiqueta}
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}
