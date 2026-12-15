import Link from "next/link";
import { redirect } from "next/navigation";
import { AvisosDeBotiquin } from "../components/inventario/AvisosDeBotiquin";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../lib/auth/session";
import { getActiveOperations, getLotList, type LotListFilters } from "../../lib/traceability/lots";
import { permissionKeysAnywhere } from "../../lib/rbac/service";

export const dynamic = "force-dynamic";

const LOT_TYPES: NonNullable<LotListFilters["lotType"]>[] = [
  "cherry",
  "processing",
  "drying",
  "parchment",
  "dry_cherry",
  "green",
  "roast",
  "sample",
  // **Sólo etapas de CAFÉ. Decisión de Daniel, 2026-09-27.** El beneficio se vincula a café, así
  // que `honey` y `other` se quitaron del filtro: no acotaban nada y confundían. Medido ese día
  // sobre la base restaurada del último backup verificado — de 45 lotes, 35 `cherry` y 10
  // `processing`, CERO de esos dos.
  //
  // `honey` había entrado por A5 (`22_APIARY_V1_SCOPING_REPORT.md`) como el cableado de UI que
  // faltaba tras ensanchar `CreateLotInput["lotType"]` en A3/A4. Esa nota ya no describe el
  // mundo y por eso no se deja puesta: la miel es un `Lot` (ADR-161) y su ficha sigue
  // etiquetándola —`lotType_honey` se queda en los mensajes—, pero se cosecha en el apiario y no
  // se filtra desde la pantalla del beneficio.
  //
  // Esto encoge los CHIPS, no el servicio: `LotListFilters["lotType"]` sigue ancho, así que una
  // URL `?lotType=honey` escrita a mano deja de filtrar y enseña todo en vez de dar error. Y un
  // lote de miel seguiría apareciendo en la lista sin filtrar: quitar el chip no lo saca de ahí.
];

export default async function LotsPage({ searchParams }: { searchParams: Promise<{ lotType?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const { lotType } = await searchParams;
  const filter = LOT_TYPES.includes(lotType as never) ? (lotType as LotListFilters["lotType"]) : undefined;

  const t = await getTranslations("Traceability");
  const secado = await getTranslations("Secado");
  const [operations, lots, granted] = await Promise.all([
    getActiveOperations(user.userAccountId),
    getLotList(user.userAccountId, { lotType: filter }),
    permissionKeysAnywhere(user.userAccountId),
  ]);
  const { items: lotItems, truncated: lotsTruncated, limit: lotLimit } = lots;
  // Una cuenta sin asignaciones ve las mismas listas vacías que una finca sin
  // nada. Decirle «nada en curso ahora mismo» es afirmar algo sobre la finca
  // que puede ser falso — y es la primera pantalla de quien acaba de recibir
  // acceso. Mismo trato que `Partner.noProjects` ya daba: se nombra la causa y
  // se dice a quién pedirle el acceso.
  const sinAmbito = lots.sinAmbito && operations.sinAmbito;
  const canExport = granted.has("lot:export");
  const canManageLots = granted.has("lot:manage");

  return (
    <div>
      <span className="nn-badge">{t("badge")}</span>
      <h1>{t("lotsTitle")}</h1>
      <p className="nn-muted">{t("lotsIntro")}</p>
      <AvisosDeBotiquin userAccountId={user.userAccountId} />
      <p style={{ marginTop: "1rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        {/* Crear un lote exige `lot:manage` —lo pide el servicio de cosecha—, y
            este botón se pintaba a todo el mundo mientras el enlace a Recetas,
            tres líneas más abajo, ya consultaba ese mismo permiso, calculado
            aquí al lado. Ocultarlo es lo que SECURITY.md §2 llama esconder por
            UX: la escritura se sigue re-comprobando en el servidor pase lo que
            pase. */}
        {/* El botón «crear lote» se retiró el 2026-09-19 con la pieza 3: un lote de cereza nace
            de una recepción, en /beneficio/recepcion, y no de un formulario que pedía su
            organización y su ubicación a mano. Ver la cabecera de `recordHarvestEvent`. */}
        {/* El reporte transversal vive aquí y NO en la barra de navegación. Se
            dejó fuera por el objetivo de S2 de una barra de ocho entradas que
            quepa en un teléfono, el mismo que ADR-100 dio para las recetas. Ese
            objetivo sigue sin cumplirse y ningún test lo vigila: el visor más
            privilegiado ve más de ocho entradas, y `tests/navigation.test.ts`
            fija cuántas —el número vive allí—, no un techo de ocho. Y las
            recetas ya no son el ejemplo: desde el 2026-12-10, por decisión de
            Daniel, tienen entrada en la barra para quien puede escribirlas. Es
            de lectura, así que no se esconde a quien no puede gestionar. */}
        <Link href="/reports/proceso" className="nn-button nn-button-secondary">
          {t("viewProcessReportButton")}
        </Link>
        {/* ADR-100. Recipes live here rather than in the top navigation: they
            are process configuration used from the batch flow, and S2
            consolidated that bar from ten entries precisely so it would fit a
            phone. A test then asserted it stayed at eight or fewer; it no longer
            does — `tests/navigation.test.ts` fixes how many the most privileged
            viewer sees, and that is more than eight.
            Ya no es del todo así: desde el 2026-12-10, por decisión de Daniel, «Recetas» SÍ está en el menú para quien puede escribir recetas (`lib/navigation.ts`); este botón sigue siendo la puerta de quien opera lotes. */}
        {canManageLots ? (
          <Link href="/recipes" className="nn-button-quiet">
            {t("recipesTitle")}
          </Link>
        ) : null}
        {granted.has("sample:manage") && <Link href="/inspecciones/nueva">{secado("inspeccionTitulo")}</Link>}
        {/* **Instalaciones de secado y ajustes del beneficio ya NO están aquí. Decisión de
            Daniel, 2026-09-27.** Esta pantalla es el trabajo diario del operario —gestionar y
            ver lotes en sus procesos y estados—; editar, agregar, registrar, activar y dar de
            baja son configuración, y viven bajo el índice de `/beneficio`.

            No se pierde nada, y se midió antes de quitarlo: `destinosDelBeneficio`
            (`app/beneficio/destinos.ts`) ya ofrece los dos, con los MISMOS permisos
            —`location:manage_attributes` para instalaciones, y ése más `location:create_site`
            para ajustes—. Lo de aquí eran duplicados que quedaron atrás; el comentario de ese
            archivo lo dice de las recetas: «estaban en la barra de Lotes antes del #383, y el
            índice lo perdió». Lo pinta `tests/traceability/lotesSoloOperacion.test.ts`. */}
        {canExport ? (
          // A plain anchor, not next/link: this is a file download, and
          // client-side navigation to a route handler would fetch the zip and
          // then have nowhere to put it.
          <a href="/api/export" className="nn-button-quiet">
            {t("exportButton")}
          </a>
        ) : null}
      </p>

      {/* Only live work earns a card. Rendering all four buckets regardless of
          contents opened the page with four boxes reading "nothing here",
          pushing the batches that do exist below the fold — the emptiest part
          of the screen was the most prominent. When nothing is running, one
          line says so. */}
      {(() => {
        const buckets = [
          {
            key: "fermentation",
            heading: t("activeFermentationHeading"),
            items: operations.activeFermentationRuns.map((entry) => ({
              id: entry.run.id,
              label: (entry.lot as { lotCode: string }).lotCode,
              href: `/lots/${(entry.lot as { id: string }).id}`,
            })),
          },
          {
            key: "drying",
            heading: t("activeDryingHeading"),
            items: operations.activeDryingRuns.map((entry) => ({
              id: entry.run.id,
              label: (entry.lot as { lotCode: string }).lotCode,
              href: `/lots/${(entry.lot as { id: string }).id}`,
            })),
          },
          {
            key: "measurement",
            heading: t("needsMeasurementHeading"),
            items: operations.lotsNeedingMeasurement.map((lot) => ({
              id: lot.id,
              label: lot.lotCode,
              href: `/lots/${lot.id}`,
            })),
          },
          {
            key: "sensory",
            heading: t("awaitingSensoryHeading"),
            items: operations.samplesAwaitingSensory.map((sample) => ({
              id: sample.id,
              label: sample.sampleCode,
              // A sample taken from a lot links back to it; one without a
              // source lot has nowhere to go, so it stays plain text.
              href: sample.sourceLotId ? `/lots/${sample.sourceLotId}` : null,
            })),
          },
        ].filter((bucket) => bucket.items.length > 0);

        return (
          <section className="nn-section">
            <h2>{t("activeOperationsHeading")}</h2>
            {buckets.length === 0 ? (
              <p className="nn-muted">{sinAmbito ? t("sinAmbitoBody") : t("noActiveOperations")}</p>
            ) : (
              <div className="nn-grid">
                {buckets.map((bucket) => (
                  <div key={bucket.key} className="nn-card-link" style={{ cursor: "default" }}>
                    <h3>
                      {bucket.heading} <span className="nn-chip">{bucket.items.length}</span>
                    </h3>
                    {bucket.items.map((item) => (
                      <p key={item.id}>
                        {item.href ? (
                          <Link href={item.href} className="nn-code">
                            {item.label}
                          </Link>
                        ) : (
                          <span className="nn-code">{item.label}</span>
                        )}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </section>
        );
      })()}

      <section className="nn-section">
        <h2>{t("lotListHeading")}</h2>
        <div className="nn-chips">
          <Link
            href="/lots"
            className={filter ? "nn-chip" : "nn-chip nn-chip-active"}
            aria-current={filter ? undefined : "page"}
          >
            {t("filterAll")}
          </Link>
          {LOT_TYPES.map((type) => (
            <Link
              key={type}
              href={`/lots?lotType=${type}`}
              className={filter === type ? "nn-chip nn-chip-active" : "nn-chip"}
              aria-current={filter === type ? "page" : undefined}
            >
              {t(`lotType_${type}`)}
            </Link>
          ))}
        </div>

        {/* Said out loud rather than left to inference — ADR-087. A list that
            has been cut off and does not say so presents part of the data as
            all of it. */}
        {lotsTruncated ? <p className="nn-muted">{t("listTruncated", { limit: lotLimit })}</p> : null}

        {lotItems.length === 0 ? (
          <p className="nn-muted">{sinAmbito ? t("sinAmbitoHeading") : t("noLots")}</p>
        ) : (
          <div className="nn-grid">
            {lotItems.map((lot) => (
              <Link key={lot.id} href={`/lots/${lot.id}`} className="nn-card-link">
                <h3 className="nn-code">{lot.lotCode}</h3>
                <p className="nn-muted">
                  {t(`lotType_${lot.lotType}` as "lotType_cherry")}
                  {/* P3 §3 — a rejection stream keeps its physical lotType, so
                      without this a floater batch is indistinguishable from
                      accepted coffee in this list. */}
                  {lot.rejectionCategoryValue ? (
                    <> · <span className="nn-badge">{t("rejectBadge", { category: lot.rejectionCategoryValue.value })}</span></>
                  ) : null}
                </p>
                <p className="nn-detail-meta">
                  {lot.project ? <span>{lot.project.name}</span> : null}
                  {lot.location ? <span>{lot.location.name}</span> : null}
                </p>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
