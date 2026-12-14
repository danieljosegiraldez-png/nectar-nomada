"use client";

import { CampoNumerico } from "../CampoNumerico";
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  abrirProcesoAction,
  cambiarIntencionAction,
  cambiarObjetivoAction,
  cerrarProcesoAction,
  devolverASecadoAction,
  registrarIntervencionAction,
  type TraceabilityActionState,
} from "../../actions/traceability";
import { OPCION_LIBRE, type OpcionesParaPlanear, type PasosParaElegir } from "../../../lib/recetas/pasosDelFormulario";
import { ElegirPaso } from "./ElegirPaso";
import { filasDeLoEnviado, PasosPlaneados, type FilaPlaneada } from "./PasosPlaneados";
import { LecturasDeCierre } from "./LecturasDeCierre";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";

const inicial: TraceabilityActionState = {};

export interface OpcionSimple {
  id: string;
  label: string;
}

/**
 * Lo que elegir «Libre» en el desplegable de receta despliega: los pasos planeados y, opcional, el motivo por el que no es una receta ya publicada (§5.2).
 *
 * Es un componente aparte y **sin estado propio** —recibe la elección y el motivo por props—: así una prueba lo pinta ya con «Libre» elegida
 * (`tests/recetas/pantallasDePaso.test.ts`). El primer render de `AbrirProcesoForm` empieza con el desplegable en blanco y no podía, así que ni el despliegue ni el
 * nombre del campo del motivo —el que lee `libreDelFormulario`— los veía nadie (ronda de arreglo de T13D, hallazgo 1). Que `AbrirProcesoForm` le dé SU elección y SU
 * motivo, y que su desplegable la mueva, lo ata `tests/arquitectura/pantallas-de-paso.test.ts`; el estado en sí no se prueba renderizando.
 */
export function PasosYMotivoDeLaLibre({
  seleccionada,
  libre,
  motivo,
  onMotivo,
  filas,
}: {
  /** El valor del desplegable de receta: «Libre» es `OPCION_LIBRE`; cualquier otro es una versión publicada o nada. */
  seleccionada: string;
  /** Los vocabularios de la Libre; `null` y la opción «Libre» no se ofrece, así que tampoco se despliega nada. */
  libre: OpcionesParaPlanear | null;
  motivo: string;
  onMotivo: (valor: string) => void;
  /** Las filas con las que nacen los pasos: las que un rechazo devolvió (`filasDeLoEnviado`); sin ellas, una fila vacía. */
  filas?: readonly FilaPlaneada[];
}) {
  const t = useTranslations("Traceability");
  return seleccionada === OPCION_LIBRE && libre !== null ? (
    <>
      <PasosPlaneados opciones={libre} iniciales={filas} />
      <div className="nn-field">
        <label htmlFor="p-libre-motivo">{t("libreMotivoLabel")}</label>
        <textarea id="p-libre-motivo" name="motivoDeLibre" rows={2} value={motivo} onChange={(e) => onMotivo(e.target.value)} />
        <p className="nn-muted">{t("libreMotivoHelp")}</p>
      </div>
    </>
  ) : null;
}

/**
 * Abrir el proceso de un lote.
 *
 * **Los dos campos obligatorios van primero y sin nada entre medias**: la
 * intención y el % H al que se almacenará. Son la decisión del dueño —«no se
 * abre un proceso sin decir a qué humedad se va a almacenar»— y en un teléfono,
 * en el campo, lo que está debajo del pliegue se rellena peor.
 */
export function AbrirProcesoForm({
  lotId,
  recetas,
  grados,
  estadosDeCereza,
  libre,
}: {
  lotId: string;
  recetas: OpcionSimple[];
  grados: OpcionSimple[];
  estadosDeCereza: OpcionSimple[];
  /** Los vocabularios de la receta Libre; `null` y la opción «Libre» no se ofrece. */
  libre: OpcionesParaPlanear | null;
}) {
  const [estado, accion, pending] = useActionState(abrirProcesoAction, inicial);
  const t = useTranslations("Traceability");
  // El piloto del 2026-12-10 (`lib/formularios/loEnviado.ts`): un rechazo trae LO ENVIADO, y cada campo nace con ello en vez de en blanco. La `key` del
  // `<form>` cambia con cada respuesta y lo remonta: sin eso React lo reinicia al terminar la acción y deja los desplegables en su primera opción, también
  // los controlados (`useVueltaDeLaAccion` dice por qué). Sin rechazo, `enviado` no existe y todo nace como siempre.
  const vuelta = useVueltaDeLaAccion(estado);
  const enviado = estado.enviado;
  // Parte 2a, tarea 13 (§5.1 y §5.2): abrir exige receta, y «Libre» es una receta pequeña que se escribe aquí. La elección y el motivo son estado de
  // React porque despliegan la Libre; viven FUERA del `<form>`, así que el remonte no los toca, y nacen de lo enviado para que un primer render con un
  // rechazo (sin JavaScript, o en una prueba) también los traiga.
  const [receta, setReceta] = useState(enviado?.processRecipeVersionId ?? "");
  const [motivoDeLibre, setMotivoDeLibre] = useState(enviado?.motivoDeLibre ?? "");

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotId" value={lotId} />

      <div className="nn-field">
        <label htmlFor="p-intent">{t("processIntentLabel")}</label>
        <textarea id="p-intent" name="intent" rows={3} required placeholder={t("processIntentPlaceholder")} defaultValue={enviado?.intent} />
        <p className="nn-muted">{t("processIntentHelp")}</p>
      </div>

      <div className="nn-field">
        <label htmlFor="p-target">{t("processTargetMoistureLabel")}</label>
        <CampoNumerico
          id="p-target"
          name="targetMoisturePct"
          inputMode="decimal"
          step="0.1"
          min="0.1"
          max="100"
          required
          defaultValue={enviado?.targetMoisturePct}
        />
      </div>

      {/* Grado y estado de la cereza van JUNTO a la intención y antes de la
          receta: son lo que el reporte agrupa, y en un teléfono lo que está
          arriba se rellena. Obligatorios desde el 2026-09-08.

          La primera opción sigue vacía y `required` la rechaza: preseleccionar
          «Natural» pondría un grado que nadie declaró, que es justo lo que la
          columna obligatoria pretende impedir. */}
      <div className="nn-field">
        <label htmlFor="p-grade">{t("processGradeLabel")}</label>
        <select id="p-grade" name="processGradeValueId" defaultValue={enviado?.processGradeValueId ?? ""} required>
          <option value="">{t("processChoose")}</option>
          {grados.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
      </div>

      <div className="nn-field">
        <label htmlFor="p-cherry">{t("processCherryStateLabel")}</label>
        <select id="p-cherry" name="cherryStateValueId" defaultValue={enviado?.cherryStateValueId ?? ""} required>
          <option value="">{t("processChoose")}</option>
          {estadosDeCereza.map((e) => (
            <option key={e.id} value={e.id}>
              {e.label}
            </option>
          ))}
        </select>
      </div>

      <div className="nn-field">
        <label htmlFor="p-recipe">{t("processRecipeLabel")}</label>
        <select id="p-recipe" name="processRecipeVersionId" value={receta} onChange={(e) => setReceta(e.target.value)} required>
          <option value="">{t("processRecipeChoose")}</option>
          {recetas.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
          {libre !== null ? <option value={OPCION_LIBRE}>{t("processRecipeLibreOption")}</option> : null}
        </select>
        <p className="nn-muted">{t("processRecipeHelp")}</p>
      </div>

      <PasosYMotivoDeLaLibre seleccionada={receta} libre={libre} motivo={motivoDeLibre} onMotivo={setMotivoDeLibre} filas={filasDeLoEnviado(enviado)} />

      <div className="nn-field">
        <label htmlFor="p-notes">{t("notesLabel")}</label>
        <textarea id="p-notes" name="notes" rows={2} defaultValue={enviado?.notes} />
      </div>

      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("openProcessButton")}
      </button>
    </form>
  );
}

/**
 * Registrar un manejo: despulpado, lavado, flotado, choque térmico, trasiego.
 *
 * Parte 2a, tarea 13 (§4.1, decisión de Daniel del 2026-10-03): **el acto es el tipo de paso.** El despulpado y el lavado no tenían con qué registrarse
 * —los catálogos de manejo son ejes, no actos—, así que ahora el formulario deja elegir el paso de la receta (que trae su tipo) o, sin paso, declarar el
 * acto; y el valor de catálogo pasa a ser el «cómo», opcional. Con paso, el servicio toma el tipo del paso; sin paso bajo una receta con pasos es una
 * desviación y pide su motivo (`ElegirPaso`). Y (commit 5, tarea 11 §5.3) deja marcar las lecturas que lo motivaron: la cuarta puerta de `lecturasDeCierre`.
 */
export function IntervencionForm({
  lotProcessId,
  lotId,
  opciones,
  paso,
  lecturas,
}: {
  lotProcessId: string;
  lotId: string;
  opciones: OpcionSimple[];
  /** Los pasos que un manejo puede cumplir y los actos que se pueden declarar (los tipos de la tarea 8); `null` si no se leyeron. */
  paso: PasosParaElegir | null;
  /** Las lecturas que se pueden marcar como las que motivaron el manejo (`lecturasParaMarcar`), con su etiqueta ya hecha. */
  lecturas: { id: string; etiqueta: string }[];
}) {
  const [estado, accion, pending] = useActionState(registrarIntervencionAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto): un rechazo trae lo enviado y el `<form>` se remonta con cada respuesta. Lo de `ElegirPaso` —el paso, que es un
  // desplegable controlado, el acto y el motivo— nace de lo enviado dentro de él, y las lecturas marcadas vuelven del grupo (`loEnviadoRepetido`).
  const vuelta = useVueltaDeLaAccion(estado);
  const enviado = estado.enviado;

  if (opciones.length === 0 && (paso?.tipos.length ?? 0) === 0) {
    return <p className="nn-muted">{t("processNoInterventionVocabulary")}</p>;
  }

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotProcessId" value={lotProcessId} />
      <input type="hidden" name="lotId" value={lotId} />
      <ElegirPaso idBase="i" datos={paso} declararTipo enviado={enviado} />
      {opciones.length > 0 ? (
        <div className="nn-field">
          <label htmlFor="i-kind">{t("processInterventionLabel")}</label>
          <select id="i-kind" name="catalogValueId" defaultValue={enviado?.catalogValueId ?? ""}>
            <option value="">{t("chooseOption")}</option>
            {opciones.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
          <p className="nn-muted">{t("processInterventionHowHelp")}</p>
        </div>
      ) : null}
      <div className="nn-field">
        <label htmlFor="i-notes">{t("notesLabel")}</label>
        <input id="i-notes" name="notes" type="text" defaultValue={enviado?.notes} />
      </div>
      <LecturasDeCierre idBase="i" lecturas={lecturas} ayuda="manejo" marcadas={estado.enviadoRepetido?.lecturasDeCierre} />
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("recordProcessInterventionButton")}
      </button>
    </form>
  );
}

/**
 * Cerrar el proceso eligiendo la medición de humedad que lo terminó.
 *
 * **Se elige de una lista, no se teclea un número.** El servicio guarda el
 * puntero a la medición, no una copia: si aquí se escribiera el valor a mano
 * habría dos verdades, y la de la pantalla no tendría ni fecha ni quién la tomó.
 */
export function CerrarProcesoForm({
  lotProcessId,
  lotId,
  mediciones,
}: {
  lotProcessId: string;
  lotId: string;
  mediciones: OpcionSimple[];
}) {
  const [estado, accion, pending] = useActionState(cerrarProcesoAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto): un rechazo trae la medición elegida, y el `<form>` se remonta con cada respuesta.
  const vuelta = useVueltaDeLaAccion(estado);

  if (mediciones.length === 0) {
    return <p className="nn-muted">{t("processNoMoistureYet")}</p>;
  }

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotProcessId" value={lotProcessId} />
      <input type="hidden" name="lotId" value={lotId} />
      <div className="nn-field">
        <label htmlFor="c-measurement">{t("processClosingMoistureLabel")}</label>
        <select id="c-measurement" name="closingMoistureMeasurementId" defaultValue={estado.enviado?.closingMoistureMeasurementId ?? ""} required>
          <option value="">{t("chooseOption")}</option>
          {mediciones.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
      </div>
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("closeProcessButton")}
      </button>
    </form>
  );
}

/** Cambiar el % H objetivo o la intención. Los dos dejan rastro en el servidor. */
export function CambiarObjetivoForm({ lotProcessId, lotId, actual }: { lotProcessId: string; lotId: string; actual: number }) {
  const [estado, accion, pending] = useActionState(cambiarObjetivoAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto): un rechazo trae el % H y la razón que se escribieron, no el objetivo guardado, y el `<form>` se remonta.
  const vuelta = useVueltaDeLaAccion(estado);

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotProcessId" value={lotProcessId} />
      <input type="hidden" name="lotId" value={lotId} />
      <div className="nn-field">
        <label htmlFor="o-target">{t("processNewTargetLabel")}</label>
        <CampoNumerico
          id="o-target"
          name="targetMoisturePct"
          inputMode="decimal"
          step="0.1"
          min="0.1"
          max="100"
          defaultValue={estado.enviado?.targetMoisturePct ?? actual}
          required
        />
      </div>
      <div className="nn-field">
        <label htmlFor="o-reason">{t("processChangeReasonLabel")}</label>
        <input id="o-reason" name="razon" type="text" defaultValue={estado.enviado?.razon} />
      </div>
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button nn-button-secondary" disabled={pending}>
        {t("processChangeTargetButton")}
      </button>
    </form>
  );
}

export function CambiarIntencionForm({
  lotProcessId,
  lotId,
  actual,
}: {
  lotProcessId: string;
  lotId: string;
  actual: string;
}) {
  const [estado, accion, pending] = useActionState(cambiarIntencionAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto): un rechazo trae la intención y la razón que se escribieron, no la intención guardada, y el `<form>` se remonta.
  const vuelta = useVueltaDeLaAccion(estado);

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotProcessId" value={lotProcessId} />
      <input type="hidden" name="lotId" value={lotId} />
      <div className="nn-field">
        <label htmlFor="n-intent">{t("processNewIntentLabel")}</label>
        <textarea id="n-intent" name="intent" rows={3} defaultValue={estado.enviado?.intent ?? actual} required />
        <p className="nn-muted">{t("processIntentChangeHelp")}</p>
      </div>
      <div className="nn-field">
        <label htmlFor="n-reason">{t("processChangeReasonLabel")}</label>
        <input id="n-reason" name="razon" type="text" defaultValue={estado.enviado?.razon} />
      </div>
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button nn-button-secondary" disabled={pending}>
        {t("processChangeIntentButton")}
      </button>
    </form>
  );
}

/**
 * Devolver el lote a secado — Parte 1, R7. Sólo por un defecto de humedad: el motivo sale de una
 * lista (para poder contar cuántas veces pasa y por qué), y «otro» exige nota. Abre una continuación
 * del proceso cerrado; el cierre anterior queda como lo que fue.
 */
export function DevolverASecadoForm({ lotId, motivos }: { lotId: string; motivos: OpcionSimple[] }) {
  const [estado, accion, pending] = useActionState(devolverASecadoAction, inicial);
  const t = useTranslations("Traceability");
  // Como `AbrirProcesoForm` (el piloto): un rechazo —«otro» sin nota, típicamente— trae el motivo y la nota, y el `<form>` se remonta.
  const vuelta = useVueltaDeLaAccion(estado);

  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="lotId" value={lotId} />
      <div className="nn-field">
        <label htmlFor="s-reason">{t("processBackToDryingReasonLabel")}</label>
        <select id="s-reason" name="motivoValueId" defaultValue={estado.enviado?.motivoValueId ?? ""} required>
          <option value="">{t("chooseOption")}</option>
          {motivos.map((m) => (
            <option key={m.id} value={m.id}>
              {t(`motivoDevolucion_${m.label}` as "motivoDevolucion_otro")}
            </option>
          ))}
        </select>
      </div>
      <div className="nn-field">
        <label htmlFor="s-note">{t("processBackToDryingNoteLabel")}</label>
        <input id="s-note" name="nota" type="text" placeholder={t("processBackToDryingPlaceholder")} defaultValue={estado.enviado?.nota} />
      </div>
      {estado.error ? (
        <p className="nn-error" role="alert">
          {estado.error}
        </p>
      ) : null}
      <button type="submit" className="nn-button" disabled={pending}>
        {t("processBackToDryingButton")}
      </button>
    </form>
  );
}
