"use client";

/**
 * Los tres formularios de los nidos trampa (ADR-202): registrarlos, decir cuándo se pusieron y corregir el
 * sistema de una caja mal dada de alta. Un rechazo vuelve con lo escrito (`useVueltaDeLaAccion`).
 */
import { useActionState, useState } from "react";
import { useTranslations } from "next-intl";
import {
  altaDeNidosTrampaAction,
  corregirFechaDeNidoTrampaAction,
  corregirSistemaDeCajaAction,
  type EstadoDeNidosTrampa,
} from "../../actions/nidosTrampa";
import { AltaEnLoteInvalida, identificadoresDelLote, MAXIMO_POR_LOTE } from "../../../lib/apiary/identificadoresDeLote";
import type { LoEnviado } from "../../../lib/formularios/loEnviado";
import { CampoNumerico } from "../CampoNumerico";
import { useVueltaDeLaAccion } from "../useVueltaDeLaAccion";

const inicial: EstadoDeNidosTrampa = {};

/** Los números que se van a crear, con la MISMA función que valida el servidor. Aparte para renacer con lo enviado. */
function NumerosDelAlta({ enviado }: { enviado: LoEnviado | undefined }) {
  const t = useTranslations("Apiary");
  const [prefijo, setPrefijo] = useState(enviado?.prefijo ?? "");
  const [desde, setDesde] = useState(enviado?.desde ?? "1");
  const [cuantas, setCuantas] = useState(enviado?.cuantas ?? "1");

  let previa: string[] = [];
  let error: string | null = null;
  try {
    previa = identificadoresDelLote(prefijo, Number(desde), Number(cuantas));
  } catch (e) {
    error = e instanceof AltaEnLoteInvalida ? e.message : null;
  }

  return (
    <>
      <div className="nn-field">
        <label htmlFor="nido-prefijo">{t("lotePrefijoLabel")}</label>
        <input id="nido-prefijo" name="prefijo" type="text" value={prefijo} onChange={(e) => setPrefijo(e.target.value)} placeholder="NT-" required />
        <p className="nn-muted">{t("nidoTrampaPrefijoAyuda")}</p>
      </div>
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <div className="nn-field" style={{ flex: 1 }}>
          <label htmlFor="nido-desde">{t("loteDesdeLabel")}</label>
          <CampoNumerico id="nido-desde" name="desde" min="1" inputMode="numeric" value={desde} onChange={(e) => setDesde(e.target.value)} required />
        </div>
        <div className="nn-field" style={{ flex: 1 }}>
          <label htmlFor="nido-cuantas">{t("nidoTrampaCuantosLabel")}</label>
          <CampoNumerico id="nido-cuantas" name="cuantas" min="1" max={MAXIMO_POR_LOTE} inputMode="numeric" value={cuantas} onChange={(e) => setCuantas(e.target.value)} required />
        </div>
      </div>
      <p className="nn-muted">
        {previa.length > 0 ? (
          <>
            {t("lotePreviaLabel")} <strong>{previa.join(", ")}</strong>
          </>
        ) : error && prefijo ? (
          t(`nidoTrampaError_${error.split(":")[0]}` as "nidoTrampaError_prefijo_vacio")
        ) : null}
      </p>
    </>
  );
}

export function AltaDeNidosTrampaForm({ locationId, projects }: { locationId: string; projects: readonly { id: string; name: string }[] }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(altaDeNidosTrampaAction, inicial);
  const vuelta = useVueltaDeLaAccion(estado);
  const enviado = estado.enviado;
  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 480 }}>
      <input type="hidden" name="locationId" value={locationId} />
      <NumerosDelAlta enviado={enviado} />
      <div className="nn-field">
        <label htmlFor="nido-puesta">{t("nidoTrampaPuestaLabel")}</label>
        {/* Opcional y vacía: Daniel, 2026-12-26, «leave it blank, show date not recorded». */}
        <input id="nido-puesta" name="installedAt" type="date" defaultValue={enviado?.installedAt} />
        <p className="nn-muted">{t("nidoTrampaPuestaAyuda")}</p>
      </div>
      {projects.length > 0 ? (
        <div className="nn-field">
          <label htmlFor="nido-proyecto">{t("projectLabel")}</label>
          <select id="nido-proyecto" name="projectId" defaultValue={enviado?.projectId ?? ""}>
            <option value="">{t("noProjectOption")}</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      {estado.ok ? <p role="status">{t("nidoTrampaRegistrados", { cuales: estado.ok })}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("nidoTrampaAltaBoton")}</button>
    </form>
  );
}

/** `installedAt` como `YYYY-MM-DD`, o `null` si consta «fecha sin registrar». */
export function FechaDeNidoTrampaForm({ hiveId, installedAt }: { hiveId: string; installedAt: string | null }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(corregirFechaDeNidoTrampaAction, inicial);
  const vuelta = useVueltaDeLaAccion(estado);
  return (
    <form key={vuelta} action={accion} className="nn-form" style={{ maxWidth: 320 }}>
      <input type="hidden" name="hiveId" value={hiveId} />
      <div className="nn-field">
        <label htmlFor={`nido-fecha-${hiveId}`}>{t("nidoTrampaPuestaLabel")}</label>
        <input id={`nido-fecha-${hiveId}`} name="installedAt" type="date" required defaultValue={estado.enviado?.installedAt ?? installedAt ?? ""} />
      </div>
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      {estado.ok ? <p role="status">{t("nidoTrampaFechaGuardada")}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t("nidoTrampaFechaBoton")}</button>
    </form>
  );
}

/** `esTrampa`: lo que la caja es HOY. El botón propone lo contrario. */
export function CorregirSistemaForm({ hiveId, esTrampa }: { hiveId: string; esTrampa: boolean }) {
  const t = useTranslations("Apiary");
  const [estado, accion, pending] = useActionState(corregirSistemaDeCajaAction, inicial);
  return (
    <form action={accion} className="nn-form">
      <input type="hidden" name="hiveId" value={hiveId} />
      <input type="hidden" name="nidoTrampa" value={esTrampa ? "no" : "si"} />
      <p className="nn-muted">{t(esTrampa ? "sistemaAColmenaAyuda" : "sistemaANidoTrampaAyuda")}</p>
      {estado.error ? <p className="nn-error" role="alert">{estado.error}</p> : null}
      <button type="submit" className="nn-button" disabled={pending}>{t(esTrampa ? "sistemaAColmenaBoton" : "sistemaANidoTrampaBoton")}</button>
    </form>
  );
}
