"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CampoNumerico } from "../CampoNumerico";
import { AMBIENTES_DE_SECADO } from "../../../lib/traceability/secadoForm";
import { MAX_PASOS_PLANEADOS, type EjeDeCatalogo, type OpcionesParaPlanear } from "../../../lib/recetas/pasosDelFormulario";
import { EJES_POR_TIPO_DE_PASO, TRAMOS_DE_MUCILAGO } from "../../../lib/recetas/vocabulario";
import type { LoEnviado } from "../../../lib/formularios/loEnviado";

/**
 * Los pasos de la receta Libre, escritos al abrir el proceso — Parte 2a, tarea 13 (2026-10-03), diseño §5.2: «puedo escoger un proceso o
 * inventar un proceso, pero debo mantenerlo dentro de su receta; no se improvisa constante: se define y se ejecuta».
 *
 * **A grandes rasgos, y sólo lo esencial.** Por fila: el tipo de paso, qué busca, las horas sugeridas, si es opcional y, de los ejes, SÓLO los que el
 * vocabulario dice que aplican a ese tipo (`EJES_POR_TIPO_DE_PASO`, inferencia de la casa): estado del fruto, mucílago que queda, oxígeno, temperatura
 * (el manejo, no el rango), fuente microbiana, medio, físico y modo de secado. Las adiciones, los fines y las metas son del editor de recetas.
 * Los nombres de campo —`pasos[i][…]`— son los que lee `libreDelFormulario`, y `tests/arquitectura/pantallas-de-paso.test.ts` ata los dos lados (y que
 * `PasosPlaneados` dé a cada fila SU índice). **Cada fila es su propio componente, `FilaDeLaLibre`, y recibe su estado por props**: así una prueba la pinta ya con el
 * tipo elegido (`tests/recetas/pantallasDePaso.test.ts`) y mide qué ejes pide para cada tipo, con qué nombre de campo y qué hace su botón de quitar; un primer render de
 * `PasosPlaneados` empieza con una fila sin tipo y no podía.
 *
 * **Las filas son estado de React CONTROLADO.** React 19 reinicia los campos sin controlar cuando una acción termina, también cuando
 * devuelve un error: una Libre rechazada —porque se parece a una publicada y falta el motivo— no puede obligar a escribir otra vez cada paso.
 * **Corregido el 2026-12-10: controlado no bastaba** (leído en el código de `react-dom` 19.2.8 y **confirmado en el navegador** el mismo día: sobre
 * `main`, tras un rechazo, el desplegable de receta, el tipo de paso y el mucílago de la fila volvieron a «— Elige una receta —» / «— Elegir —» /
 * «— Sin declarar —» —ocho de los catorce campos de una Libre de una fila—, y con este arreglo no cambió ninguno de los 29 de una Libre de tres). El reinicio es un `form.reset()` nativo y devuelve también los `<select>` y las casillas
 * controlados a su primera opción (React nunca les pone `defaultSelected` ni, tras montar, `defaultChecked`), mientras el estado sigue diciendo otra
 * cosa. Lo que los salva es que el `<form>` de `AbrirProcesoForm` se remonta con cada respuesta (`useVueltaDeLaAccion`) y estas filas nacen de lo
 * enviado (`filasDeLoEnviado`, abajo).
 */
export interface FilaPlaneada {
  clave: number;
  tipo: string;
  intencion: string;
  horas: string;
  opcional: boolean;
  mucilago: string;
  modoSecado: string;
  estadoFruto: string;
  oxigeno: string;
  temperatura: string;
  fuenteMicrobiana: string;
  medio: string;
  fisico: string;
}

export const filaPlaneadaVacia = (clave: number): FilaPlaneada => ({
  clave, tipo: "", intencion: "", horas: "", opcional: false, mucilago: "", modoSecado: "",
  estadoFruto: "", oxigeno: "", temperatura: "", fuenteMicrobiana: "", medio: "", fisico: "",
});

/** Los ejes que son un valor de catálogo: de qué eje es cada uno y cómo se llama su campo en el formulario. */
const EJES_DE_CATALOGO: readonly { eje: EjeDeCatalogo; campo: string }[] = [
  { eje: "estadoFruto", campo: "estadoFrutoValueId" },
  { eje: "oxigeno", campo: "oxigenoValueId" },
  { eje: "temperatura", campo: "temperaturaValueId" },
  { eje: "fuenteMicrobiana", campo: "fuenteMicrobianaValueId" },
  { eje: "medio", campo: "medioValueId" },
  { eje: "fisico", campo: "fisicoValueId" },
];

/**
 * El mucílago que QUEDA en el paso, de los seis tramos de `TRAMOS_DE_MUCILAGO` (decisión de Daniel, 2026-10-03; Ruling M): 0 es un lavado y 100 es un honey.
 * Se elige de una lista y no se teclea: el servicio rechaza cualquier otro valor (`mucilago_fuera_de_tramos`) y un campo libre invitaría a escribirlo.
 * «Sin declarar» no manda nada. Sale como `<select>` y no como número a propósito: es una escala de seis escalones de la casa, no una medida.
 */
export function SelectorDeMucilago({ id, name, value, onChange }: { id: string; name: string; value: string; onChange: (valor: string) => void }) {
  const t = useTranslations("Traceability");
  return (
    <select id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{t("pasoSinDeclarar")}</option>
      {TRAMOS_DE_MUCILAGO.map((tramo) => (
        <option key={tramo} value={tramo}>
          {t(`libreMucilagoTramo_${tramo}` as "libreMucilagoTramo_0")}
        </option>
      ))}
    </select>
  );
}

/** Cambia un campo de la fila con esa clave (el estado vive en `PasosPlaneados`; la fila sólo lo pide). */
type PonerEnLaFila = <K extends keyof FilaPlaneada>(clave: number, campo: K, valor: FilaPlaneada[K]) => void;

/**
 * Una fila de la Libre: el tipo de paso, los ejes que le aplican, las horas, qué busca y si es opcional. Recibe TODO por props —el estado, su índice, los
 * vocabularios y lo que hace al cambiar un campo o al quitarse—, sin estado propio, para poder pintarla ya con un tipo elegido.
 *
 * `indice` es la posición de la fila en la lista, y es lo que da el nombre `pasos[indice][campo]` que lee `libreDelFormulario`; `hayVarias` dice si hay
 * más de una fila (con una sola no hay nada que quitar: dejar la lista sin pasos no es una Libre).
 */
export function FilaDeLaLibre({
  fila,
  indice,
  opciones,
  hayVarias,
  poner,
  quitar,
}: {
  fila: FilaPlaneada;
  indice: number;
  opciones: OpcionesParaPlanear;
  hayVarias: boolean;
  poner: PonerEnLaFila;
  quitar: (clave: number) => void;
}) {
  const t = useTranslations("Traceability");
  const tSecado = useTranslations("Secado");
  const tipoActual = opciones.tipos.find((x) => x.id === fila.tipo)?.tipo ?? null;
  const ejes: readonly string[] = tipoActual === null ? [] : EJES_POR_TIPO_DE_PASO[tipoActual];
  const nombre = (campo: string) => `pasos[${indice}][${campo}]`;
  const id = (campo: string) => `pl-${fila.clave}-${campo}`;
  return (
    <fieldset className="nn-card" style={{ maxWidth: "none", marginBottom: "0.75rem" }}>
      <legend>{t("libreStepNumber", { n: indice + 1 })}</legend>
      <div className="nn-field">
        <label htmlFor={id("tipo")}>{t("libreStepTypeLabel")}</label>
        <select
          id={id("tipo")}
          name={nombre("stepTypeValueId")}
          value={fila.tipo}
          onChange={(e) => poner(fila.clave, "tipo", e.target.value)}
          required
        >
          <option value="">{t("processChoose")}</option>
          {opciones.tipos.map((x) => (
            <option key={x.id} value={x.id}>
              {t(`tipoPaso_${x.tipo}` as "tipoPaso_drying")}
            </option>
          ))}
        </select>
      </div>
      {EJES_DE_CATALOGO.filter((e) => ejes.includes(e.eje)).map(({ eje, campo }) => (
        <div className="nn-field" key={eje}>
          <label htmlFor={id(eje)}>{t(`libreEje_${eje}` as "libreEje_oxigeno")}</label>
          <select id={id(eje)} name={nombre(campo)} value={fila[eje]} onChange={(e) => poner(fila.clave, eje, e.target.value)}>
            <option value="">{t("pasoSinDeclarar")}</option>
            {opciones.ejes[eje].map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      {ejes.includes("mucilagoObjetivo") ? (
        <div className="nn-field">
          <label htmlFor={id("mucilago")}>{t("libreEje_mucilagoObjetivo")}</label>
          <SelectorDeMucilago id={id("mucilago")} name={nombre("mucilagoObjetivo")} value={fila.mucilago} onChange={(v) => poner(fila.clave, "mucilago", v)} />
        </div>
      ) : null}
      {ejes.includes("modoSecado") ? (
        <div className="nn-field">
          <label htmlFor={id("modoSecado")}>{t("libreEje_modoSecado")}</label>
          <select id={id("modoSecado")} name={nombre("modoSecado")} value={fila.modoSecado} onChange={(e) => poner(fila.clave, "modoSecado", e.target.value)}>
            <option value="">{t("pasoSinDeclarar")}</option>
            {AMBIENTES_DE_SECADO.map((a) => (
              <option key={a} value={a}>
                {tSecado(`ambiente_${a}` as "ambiente_open_patio")}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="nn-field">
        <label htmlFor={id("horas")}>{t("libreStepHoursLabel")}</label>
        <CampoNumerico
          id={id("horas")}
          name={nombre("horasSugeridas")}
          inputMode="numeric"
          step="1"
          min="1"
          value={fila.horas}
          onChange={(e) => poner(fila.clave, "horas", e.target.value)}
        />
      </div>
      <div className="nn-field">
        <label htmlFor={id("intencion")}>{t("libreStepIntentLabel")}</label>
        <input id={id("intencion")} name={nombre("intencion")} type="text" value={fila.intencion} onChange={(e) => poner(fila.clave, "intencion", e.target.value)} />
      </div>
      <div className="nn-field" style={{ flexDirection: "row", alignItems: "center", gap: "0.5rem" }}>
        <input
          id={id("opcional")}
          name={nombre("opcional")}
          type="checkbox"
          style={{ width: "auto" }}
          checked={fila.opcional}
          onChange={(e) => poner(fila.clave, "opcional", e.target.checked)}
        />
        <label htmlFor={id("opcional")} style={{ margin: 0 }}>
          {t("libreStepOptionalLabel")}
        </label>
      </div>
      {hayVarias ? (
        <button type="button" className="nn-button nn-button-secondary" onClick={() => quitar(fila.clave)}>
          {t("libreRemoveStep")}
        </button>
      ) : null}
    </fieldset>
  );
}

/**
 * El botón «Añadir paso», con su tope (AUD-1, hallazgo 4): a `MAX_PASOS_PLANEADOS` filas se desactiva y dice por qué. Antes la pantalla añadía filas sin tope y el servidor cortaba en
 * silencio, así que la fila 101 desaparecía y `libre_demasiados_pasos` era inalcanzable desde aquí. El número es el que importa `lib/recetas/pasosDelFormulario` (el mismo con el que
 * el servicio rechaza), no una copia. Recibe cuántas filas hay por props, sin estado propio, para poder pintarlo en el tope sin hacer cien clics.
 */
export function AnadirPasoDeLaLibre({ cuantas, anadir }: { cuantas: number; anadir: () => void }) {
  const t = useTranslations("Traceability");
  const lleno = cuantas >= MAX_PASOS_PLANEADOS;
  return (
    <>
      <button type="button" className="nn-button nn-button-secondary" onClick={anadir} disabled={lleno}>
        {t("libreAddStep")}
      </button>
      {lleno ? (
        <p className="nn-muted" role="status">
          {t("libreAddStepMax", { max: MAX_PASOS_PLANEADOS })}
        </p>
      ) : null}
    </>
  );
}

/**
 * Las filas que un rechazo devolvió (`estado.enviado` de `abrirProcesoAction`, `lib/formularios/loEnviado.ts`), para que la Libre vuelva con lo que el
 * operario había escrito y no con una fila en blanco — el piloto del 2026-12-10. Lee los mismos nombres de campo que `FilaDeLaLibre` escribe (`pasos[i][…]`,
 * con `EJES_DE_CATALOGO` para los ejes), en el orden de su índice y con claves 0..n-1. Sin ninguna fila —no hubo rechazo, o el rechazado no era una
 * Libre—, una fila vacía: el primer render de siempre.
 */
export function filasDeLoEnviado(enviado: LoEnviado | undefined): FilaPlaneada[] {
  const indices = [...new Set(Object.keys(enviado ?? {}).flatMap((nombre) => /^pasos\[(\d+)\]\[\w+\]$/.exec(nombre)?.[1] ?? []))].map(Number).sort((a, b) => a - b);
  if (enviado === undefined || indices.length === 0) return [filaPlaneadaVacia(0)];
  return indices.map((indice, clave) => {
    const valor = (campo: string) => enviado[`pasos[${indice}][${campo}]`] ?? "";
    const fila: FilaPlaneada = {
      ...filaPlaneadaVacia(clave),
      tipo: valor("stepTypeValueId"),
      intencion: valor("intencion"),
      horas: valor("horasSugeridas"),
      // Una casilla sin marcar no se manda; marcada, sin `value`, manda «on».
      opcional: valor("opcional") === "on",
      mucilago: valor("mucilagoObjetivo"),
      modoSecado: valor("modoSecado"),
    };
    for (const { eje, campo } of EJES_DE_CATALOGO) fila[eje] = valor(campo);
    return fila;
  });
}

/**
 * La clave de la PRIMERA fila que se añada: una más que la mayor de las que ya hay (0 si no hay ninguna). Con las filas de un rechazo —claves 0..n-1— la
 * siguiente tiene que ser n; si arrancara en 1 como antes del piloto, «Añadir paso» tras un rechazo de dos o más filas repetiría clave, y con ella el
 * `key` de React y los `id` `pl-<clave>-…`, y `poner`/`quitar` actuarían sobre dos filas.
 */
export function siguienteClaveDeFila(filas: readonly FilaPlaneada[]): number {
  return Math.max(-1, ...filas.map((f) => f.clave)) + 1;
}

export function PasosPlaneados({ opciones, iniciales = [filaPlaneadaVacia(0)] }: { opciones: OpcionesParaPlanear; iniciales?: readonly FilaPlaneada[] }) {
  const t = useTranslations("Traceability");
  // `iniciales`: las filas con las que nace —las de un rechazo (`filasDeLoEnviado`) o, por omisión, una vacía—. Sólo cuentan al montar, como todo
  // valor inicial de `useState`; tras un rechazo el `<form>` de `AbrirProcesoForm` se remonta entero (`useVueltaDeLaAccion`) y por eso llegan.
  const [filas, setFilas] = useState<FilaPlaneada[]>([...iniciales]);
  const [siguiente, setSiguiente] = useState(() => siguienteClaveDeFila(iniciales));

  const poner: PonerEnLaFila = (clave, campo, valor) => setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, [campo]: valor } : f)));
  const anadir = () => {
    setFilas((fs) => [...fs, filaPlaneadaVacia(siguiente)]);
    setSiguiente((n) => n + 1);
  };
  const quitar = (clave: number) => setFilas((fs) => fs.filter((f) => f.clave !== clave));

  return (
    <section className="nn-field">
      <h3>{t("libreStepsHeading")}</h3>
      <p className="nn-muted">{t("libreStepsHelp")}</p>
      {filas.map((fila, i) => (
        <FilaDeLaLibre key={fila.clave} indice={i} fila={fila} opciones={opciones} hayVarias={filas.length > 1} poner={poner} quitar={quitar} />
      ))}
      <AnadirPasoDeLaLibre cuantas={filas.length} anadir={anadir} />
    </section>
  );
}
