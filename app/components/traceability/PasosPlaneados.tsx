"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { CampoNumerico } from "../CampoNumerico";
import { AMBIENTES_DE_SECADO } from "../../../lib/traceability/secadoForm";
import type { EjeDeCatalogo, OpcionesParaPlanear } from "../../../lib/recetas/pasosDelFormulario";
import { EJES_POR_TIPO_DE_PASO, TRAMOS_DE_MUCILAGO } from "../../../lib/recetas/vocabulario";

/**
 * Los pasos de la receta Libre, escritos al abrir el proceso — Parte 2a, tarea 13 (2026-10-03), diseño §5.2: «puedo escoger un proceso o
 * inventar un proceso, pero debo mantenerlo dentro de su receta; no se improvisa constante: se define y se ejecuta».
 *
 * **A grandes rasgos, y sólo lo esencial.** Por fila: el tipo de paso, qué busca, las horas sugeridas, si es opcional y, de los ejes, SÓLO los que el
 * vocabulario dice que aplican a ese tipo (`EJES_POR_TIPO_DE_PASO`, inferencia de la casa): estado del fruto, mucílago que queda, oxígeno, temperatura
 * (el manejo, no el rango), fuente microbiana, medio, físico y modo de secado. Las adiciones, los fines y las metas son del editor de recetas.
 * Los nombres de campo —`pasos[i][…]`— son los que lee `libreDelFormulario`, y `tests/arquitectura/pantallas-de-paso.test.ts` ata los dos lados.
 *
 * **Las filas son estado de React CONTROLADO.** React 19 reinicia los campos sin controlar cuando una acción termina, también cuando
 * devuelve un error: una Libre rechazada —porque se parece a una publicada y falta el motivo— no puede obligar a escribir otra vez cada paso.
 */
interface Fila {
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

const filaVacia = (clave: number): Fila => ({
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

export function PasosPlaneados({ opciones }: { opciones: OpcionesParaPlanear }) {
  const t = useTranslations("Traceability");
  const tSecado = useTranslations("Secado");
  const [filas, setFilas] = useState<Fila[]>([filaVacia(0)]);
  const [siguiente, setSiguiente] = useState(1);

  const poner = <K extends keyof Fila>(clave: number, campo: K, valor: Fila[K]) =>
    setFilas((fs) => fs.map((f) => (f.clave === clave ? { ...f, [campo]: valor } : f)));
  const anadir = () => {
    setFilas((fs) => [...fs, filaVacia(siguiente)]);
    setSiguiente((n) => n + 1);
  };
  const quitar = (clave: number) => setFilas((fs) => fs.filter((f) => f.clave !== clave));

  return (
    <section className="nn-field">
      <h3>{t("libreStepsHeading")}</h3>
      <p className="nn-muted">{t("libreStepsHelp")}</p>
      {filas.map((fila, i) => {
        const tipoActual = opciones.tipos.find((x) => x.id === fila.tipo)?.tipo ?? null;
        const ejes: readonly string[] = tipoActual === null ? [] : EJES_POR_TIPO_DE_PASO[tipoActual];
        const nombre = (campo: string) => `pasos[${i}][${campo}]`;
        const id = (campo: string) => `pl-${fila.clave}-${campo}`;
        return (
          <fieldset key={fila.clave} className="nn-card" style={{ maxWidth: "none", marginBottom: "0.75rem" }}>
            <legend>{t("libreStepNumber", { n: i + 1 })}</legend>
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
            {filas.length > 1 ? (
              <button type="button" className="nn-button nn-button-secondary" onClick={() => quitar(fila.clave)}>
                {t("libreRemoveStep")}
              </button>
            ) : null}
          </fieldset>
        );
      })}
      <button type="button" className="nn-button nn-button-secondary" onClick={anadir}>
        {t("libreAddStep")}
      </button>
    </section>
  );
}
