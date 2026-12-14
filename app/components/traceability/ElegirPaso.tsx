"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { propuestoEntre, type PasoParaElegir, type PasosParaElegir } from "../../../lib/recetas/pasosDelFormulario";
import type { LoEnviado } from "../../../lib/formularios/loEnviado";

/**
 * Elegir el paso de la receta que cumple un registro del lote, o decir que está fuera de ella — Parte 2a, tarea 13 (2026-10-03).
 * Diseño §4.2 (con paso: es de la receta del proceso y su tipo lo cumple este registro), §4.3 (el avance propone el siguiente) y §4.4 (sin
 * paso, bajo una receta con pasos, es una DESVIACIÓN: pide su motivo y no bloquea).
 *
 * **Qué pinta, caso por caso** (cada uno tiene su prueba en `tests/recetas/pantallasDePaso.test.ts`):
 * - Receta con pasos de este tipo: el desplegable con ellos y «Ninguno». Viene elegido el que el avance propone (`propuestoEntre`); si nada
 *   queda pendiente viene «Ninguno», y entonces el motivo es obligatorio. Con paso elegido no se pide ni motivo ni tipo: el servicio toma el
 *   tipo del paso, y declarar otro se rechaza.
 * - Receta con pasos, ninguno de este tipo: sin desplegable, con la frase que dice que será una desviación, y el motivo obligatorio.
 * - Receta sin pasos (o proceso viejo sin receta): nada que elegir ni explicar. Si el formulario deja declarar el tipo (`declararTipo`), se
 *   ofrece, opcional.
 * - Proceso que vive en un lote que quien mira no puede ver (R7): sin pasos —no se enseñan—, sólo el motivo, y no obligatorio: la pantalla no
 *   sabe si hará falta, y si hace falta el servicio lo dice con su frase.
 *
 * El desplegable es CONTROLADO, y **eso solo no salvaba la elección tras un rechazo** (corregido el 2026-12-10; decía que sí): React 19 reinicia el `<form>`
 * al terminar la acción con un `form.reset()` nativo, que deja también un desplegable controlado en su primera opción mientras el estado dice otra cosa
 * (`useVueltaDeLaAccion` lo cuenta). Lo que la conserva es que el formulario que lo contiene se remonte con cada respuesta (`key={vuelta}`) y que el paso,
 * el acto y el motivo nazcan de `enviado`, lo que el operario mandó (`lib/formularios/loEnviado.ts`). **Eso lo pone quien lo pinta, no este componente:**
 * los cuatro formularios que lo usan lo hacen —el manejo del proceso (`IntervencionForm`, Tanda 2) y, desde la Tanda 3, `DryingForm`, `FermentationForm` y
 * `ManejoDeFermentacionForm`—; uno nuevo que no se remonte ni le pase `enviado` perdería la elección tras un rechazo (`git grep "<ElegirPaso"` dice quién lo
 * pasa, y `tests/arquitectura/formularios-conservan-lo-escrito.test.ts` exige lo primero). Tras un registro CORRECTO la propuesta cambia (el paso
 * recién cumplido deja de ser el que sigue), y el componente se remonta por su propia llave (`llaveDeLosPasos`, más abajo): la elección se conserva mientras
 * los datos no cambien y se rehace cuando sí.
 */
interface Props {
  idBase: string;
  datos: PasosParaElegir | null;
  declararTipo: boolean;
  /** Lo que el operario mandó en un envío RECHAZADO, si lo hubo: el paso, el acto declarado y el motivo nacen de ahí y no de la propuesta. Sin él, como siempre. */
  enviado?: LoEnviado;
}

/**
 * Lo que identifica «el mismo momento» de la receta: si el registro de antes ya cumplió un paso, esta llave cambia y el selector se remonta con la propuesta NUEVA.
 * Cada acción termina con un `redirect` a la MISMA página (o con un estado vacío), así que el componente de cliente no se desmonta: sin una llave nueva, su
 * `useState` se quedaría con el paso que se acaba de cumplir y el registro siguiente se uniría al paso equivocado, en silencio y sin desviación (revisión del
 * 2026-10-05, R12; contradice §4.3: «el formulario propone el siguiente pendiente»). Se deriva de la propuesta y de cuántas veces se cumplió cada paso —repetir un paso
 * no cambia la propuesta, pero sí lo cumplido—, y de nada más: un re-render con los mismos datos conserva lo que el operario eligió.
 */
function llaveDeLosPasos(datos: PasosParaElegir | null): string {
  if (datos === null) return "sin-datos";
  return [
    datos.visible ? "visible" : "oculto",
    datos.recetaTienePasos ? "con-pasos" : "sin-pasos",
    propuestoEntre(datos.pasos) ?? "ninguno",
    datos.pasos.map((p) => `${p.stepId}:${p.hechos}`).join(","),
  ].join("|");
}

/**
 * El envoltorio NO usa hooks —lo que lo hace una función que una prueba puede llamar para leer su `key`— y no hace más que poner la llave a quien sí tiene estado.
 * Quien lo use dentro de un formulario cuyos pasos dependen de otro campo le pone además su propia `key` para reiniciarlo (`ManejoDeFermentacionForm`).
 */
export function ElegirPaso(props: Props) {
  return <ElegirPasoConEstado key={llaveDeLosPasos(props.datos)} {...props} />;
}

function ElegirPasoConEstado({ idBase, datos, declararTipo, enviado }: Props) {
  const t = useTranslations("Traceability");
  // Lo enviado manda sobre la propuesta, también «Ninguno» (`""`); pero sólo un paso que el desplegable ofrece: uno que ya no está dejaría el estado
  // diciendo una cosa y el desplegable enseñando otra, que es el desfase que esto existe para quitar.
  const delEnvio = enviado?.recipeStepId;
  const [elegido, setElegido] = useState<string>(
    datos === null ? "" : delEnvio !== undefined && (delEnvio === "" || datos.pasos.some((p) => p.stepId === delEnvio)) ? delEnvio : (propuestoEntre(datos.pasos) ?? ""),
  );
  if (datos === null) return null;

  const { visible, recetaTienePasos, pasos, tipos } = datos;
  const conPaso = elegido !== "";
  const etiquetaDe = (p: PasoParaElegir) =>
    [
      `${p.seq}. ${t(`tipoPaso_${p.tipo}` as "tipoPaso_drying")}`,
      p.intencion,
      p.opcional ? t("pasoOpcionalMarca") : null,
      p.hechos > 0 ? t("pasoHechos", { n: p.hechos }) : null,
    ]
      .filter((x): x is string => x !== null && x !== "")
      .join(" · ");

  return (
    <>
      {visible && pasos.length > 0 ? (
        <div className="nn-field">
          <label htmlFor={`${idBase}-paso`}>{t("pasoDeLaRecetaLabel")}</label>
          <select id={`${idBase}-paso`} name="recipeStepId" value={elegido} onChange={(e) => setElegido(e.target.value)}>
            {pasos.map((p) => (
              <option key={p.stepId} value={p.stepId}>
                {etiquetaDe(p)}
              </option>
            ))}
            <option value="">{t("pasoNinguno")}</option>
          </select>
          <p className="nn-muted">{t("pasoAyuda")}</p>
        </div>
      ) : null}
      {visible && recetaTienePasos && pasos.length === 0 ? <p className="nn-muted">{t("pasoSinPasosDeEsteTipo")}</p> : null}
      {!visible ? <p className="nn-muted">{t("pasoRecetaOculta")}</p> : null}
      {!conPaso && declararTipo && tipos.length > 0 ? (
        <div className="nn-field">
          <label htmlFor={`${idBase}-tipo`}>{t("pasoTipoLabel")}</label>
          <select id={`${idBase}-tipo`} name="stepTypeValueId" defaultValue={enviado?.stepTypeValueId ?? ""}>
            <option value="">{t("pasoSinDeclarar")}</option>
            {tipos.map((x) => (
              <option key={x.id} value={x.id}>
                {t(`tipoPaso_${x.tipo}` as "tipoPaso_drying")}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {!conPaso && (recetaTienePasos || !visible) ? (
        <div className="nn-field">
          <label htmlFor={`${idBase}-motivo`}>{t("pasoMotivoLabel")}</label>
          <textarea id={`${idBase}-motivo`} name="motivoDesviacion" rows={2} required={visible} defaultValue={enviado?.motivoDesviacion} />
          <p className="nn-muted">{t("pasoMotivoAyuda")}</p>
        </div>
      ) : null}
    </>
  );
}
