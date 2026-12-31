import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../../../lib/auth/session";
import { ApiaryAccessError, getApiaryDetail, getManageableApiaryProjects } from "../../../../lib/apiary/hives";
import { esNidoTrampa } from "../../../../lib/apiary/nidosTrampa";
import { admiteNidosTrampa } from "../../../../lib/apiary/sitioDeAbejas";
import { permissionKeysAnywhere } from "../../../../lib/rbac/service";
import { AltaDeNidosTrampaForm, FechaDeNidoTrampaForm } from "../../../components/apiary/NidosTrampaForms";

export const dynamic = "force-dynamic";

/**
 * Los nidos trampa de un meliponario (ADR-202): cuáles hay, desde cuándo, y registrar los que falten.
 *
 * Tienen página propia porque no son colmenas: en la ficha del sitio cuentan aparte, con su línea.
 */
export default async function NidosTrampaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const t = await getTranslations("Apiary");

  let sitio;
  try {
    sitio = await getApiaryDetail(user.userAccountId, id);
  } catch (error) {
    if (error instanceof ApiaryAccessError) notFound();
    throw error;
  }
  // En un apiario de Apis no hay nidos trampa, y el servicio los rechaza: la página no existe ahí.
  if (!admiteNidosTrampa(sitio.locationType)) notFound();

  const nidos = sitio.hives.filter(esNidoTrampa);
  const puedeGestionar = (await permissionKeysAnywhere(user.userAccountId)).has("apiary:manage");
  const projects = puedeGestionar ? await getManageableApiaryProjects(user.userAccountId) : [];

  return (
    <div className="nn-apiary-page">
      <header className="nn-apiary-header">
        <div>
          <Link href={`/apiaries/${sitio.id}`}>← {sitio.name}</Link>
          <span className="nn-badge">{t("badge")}</span>
          <h1>{t("nidosTrampaHeading")}</h1>
          <p>{t("nidosTrampaIntro")}</p>
        </div>
      </header>

      <section className="nn-section">
        <h2>{t("nidosTrampaCount", { count: nidos.length })}</h2>
        {nidos.length > 0 ? (
          <div className="nn-grid">
            {nidos.map((nido) => {
              const puesta = nido.installedAt?.toISOString().slice(0, 10) ?? null;
              return (
                <article key={nido.id} className="nn-card">
                  <h3>
                    <Link href={`/apiaries/${sitio.id}/hives/${nido.id}`}>{nido.identifier}</Link>
                  </h3>
                  <p className={puesta ? "nn-detail-meta" : "nn-vital-sin-registro"}>
                    {puesta ? t("nidoTrampaPuestaEl", { fecha: puesta }) : t("nidoTrampaSinFecha")}
                  </p>
                  {puedeGestionar ? (
                    <details>
                      <summary>{t(puesta ? "nidoTrampaCorregirFecha" : "nidoTrampaAnadirFecha")}</summary>
                      <FechaDeNidoTrampaForm hiveId={nido.id} installedAt={puesta} />
                    </details>
                  ) : null}
                </article>
              );
            })}
          </div>
        ) : null}
      </section>

      {puedeGestionar ? (
        <section className="nn-section">
          <h2>{t("nidoTrampaAltaHeading")}</h2>
          <AltaDeNidosTrampaForm locationId={sitio.id} projects={projects} />
        </section>
      ) : null}
    </div>
  );
}
