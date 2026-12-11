"use client";

import { useTranslations } from "next-intl";

/**
 * Las lecturas que el operario marca como «las que motivaron el cierre» de una corrida — Parte 2a, tarea 13 (2026-10-03), diseño §5.3.
 *
 * Opcional, y por eso no se marca ninguna de antemano: «el borrador sólo propone como fin esas lecturas, y nunca deduce un umbral de una lectura
 * que nadie marcó». Una casilla por lectura, todas con el nombre `lecturasDeCierre`, que es el que leen las TRES puertas que terminan una
 * corrida (`endFermentationAction`, `endDryingFormAction` y `bajarBandejaAction`) y, desde la Parte E, el manejo del proceso (`registrarIntervencionAction`). Quien lo pinta decide QUÉ lecturas ofrece
 * (`lecturasParaMarcar`) y las trae con su etiqueta ya hecha, en la zona horaria del sitio. Tras un envío RECHAZADO vuelven marcadas las que el operario
 * había marcado, y sólo ésas, **si quien la pinta le pasa `marcadas`** (de `loEnviadoRepetido`): sigue sin marcarse nada que nadie marcó. Lo pasan el manejo
 * del proceso (`IntervencionForm`, Tanda 2) y, desde la Tanda 3, dos de las tres puertas que terminan una corrida: terminar una fermentación
 * (`TerminarFermentacionForm`) y bajar la última bandeja (`BandejasDelSecado`). La tercera, terminar el secado desde la ficha del lote, no es un formulario con
 * estado: redirige con `?error=` y la página se vuelve a pintar entera, así que no recibe nada y sus casillas siguen perdiéndose como antes del arreglo. Quién lo
 * pasa lo dice `git grep "<LecturasDeCierre"`, no esta frase.
 */
export function LecturasDeCierre({
  idBase,
  lecturas,
  ayuda,
  marcadas,
}: {
  idBase: string;
  lecturas: readonly { id: string; etiqueta: string }[];
  /** Las que el operario había marcado en un envío RECHAZADO (`loEnviadoRepetido`); sin él, ninguna, como siempre. */
  marcadas?: readonly string[];
  /**
   * Qué ayuda pintar (AUD-1, W1). `cierre`: las puertas que TERMINAN una corrida, donde lo marcado se propone como fin al convertir la Libre cuando se sabe hacia dónde iba la medida.
   * `manejo`: el manejo del proceso, donde la marca se guarda con el registro pero nunca propone un fin (`proponerFines`: un manejo no tiene serie propia). Obligatoria: con un valor por
   * omisión, una puerta nueva heredaría en silencio el texto de la otra.
   */
  ayuda: "cierre" | "manejo";
}) {
  const t = useTranslations("Traceability");
  return (
    <fieldset className="nn-field">
      <legend>{t("lecturasDeCierreHeading")}</legend>
      {lecturas.length === 0 ? (
        <p className="nn-muted">{t("lecturasDeCierreNinguna")}</p>
      ) : (
        <>
          <p className="nn-muted">{ayuda === "manejo" ? t("lecturasDeCierreManejoHelp") : t("lecturasDeCierreHelp")}</p>
          {lecturas.map((l) => (
            <label key={l.id} htmlFor={`${idBase}-lectura-${l.id}`} style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
              <input
                id={`${idBase}-lectura-${l.id}`}
                type="checkbox"
                name="lecturasDeCierre"
                value={l.id}
                defaultChecked={marcadas?.includes(l.id)}
                style={{ width: "auto" }}
              />
              {l.etiqueta}
            </label>
          ))}
        </>
      )}
    </fieldset>
  );
}
