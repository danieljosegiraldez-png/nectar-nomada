import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "../../../../../lib/auth/session";
import { getLotSummary, TraceabilityAccessError } from "../../../../../lib/traceability/lots";
import { coberturaDelLote, puedeAbrirProceso, puedeEmpezarCorrida, LotProcessError } from "../../../../../lib/traceability/lotProcess";
import { recipientesParaFermentar } from "../../../../../lib/equipos/equipos";
import { FermentationForm } from "../../../../components/traceability/FermentationForm";
import { pasosParaElegir, type PasosParaElegir } from "../../../../../lib/recetas/paraLasPantallas";

export const dynamic = "force-dynamic";

export default async function NewFermentationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const t = await getTranslations("Traceability");

  let lot;
  try {
    lot = await getLotSummary(user.userAccountId, id);
  } catch (error) {
    if (error instanceof TraceabilityAccessError) notFound();
    throw error;
  }

  // Parte 1, R4 (tarea 9, 2026-10-02): la receta de la corrida es la del proceso que CUBRE al lote, y el formulario la
  // enseña sólo para leer. Antes se le pasaba siempre `null` y decía «el proceso de este lote no tiene receta» aunque la
  // tuviera. Ahora sólo lo dice cuando el proceso abierto de verdad no la tiene.
  //
  // Sin proceso abierto no se ofrece el formulario (R3: el servicio rechazaría con `sin_proceso_abierto`), y se dice por
  // qué, con las mismas frases que la ficha y la página del proceso. Un `LotProcessError` al cargar —un linaje de más de 64
  // generaciones— se dice también: no es un 404 ni un 500.
  //
  // Revisión final (ronda de arreglo 1, 2026-10-03): la decisión es la de `puedeEmpezarCorrida`, la MISMA función que corre el
  // servicio. Antes sólo miraba si el proceso que cubre al lote estaba abierto, y ofrecía el formulario en bodega, en un lote
  // dividido, con otra corrida abierta o sobre la cereza ya consumida.
  let aviso: string | null = null;
  let recetaDelProceso: string | null = null;
  // Parte 2a, tarea 13 (§4.2–§4.4): los pasos de la receta que una fermentación puede cumplir, para que el formulario ofrezca el que sigue. Sólo se leen
  // donde se va a ofrecer el formulario: con `puedeEmpezarCorrida` afirmativo.
  let pasos: PasosParaElegir | null = null;
  try {
    const empezar = await puedeEmpezarCorrida(user.userAccountId, lot.id);
    if (empezar.puede) {
      const cobertura = await coberturaDelLote(user.userAccountId, lot.id);
      // Un vigente `oculto` vive en un lote que quien mira no puede ver: su receta no se enseña (revisión final, ronda de arreglo 1).
      recetaDelProceso = cobertura.vigente?.oculto ? t("processRecipeHidden") : (cobertura.vigente?.recetaConVersion ?? null);
      pasos = await pasosParaElegir(user.userAccountId, lot.id, "fermentationRun");
    } else if (empezar.motivo === "sin_proceso_abierto") {
      const puede = await puedeAbrirProceso(user.userAccountId, lot.id);
      aviso = puede.puede ? t("startRunNeedsOpenProcess") : t(`processCannotOpen_${puede.motivo}`);
    } else {
      aviso = empezar.motivo === "lineage_too_deep" ? t("processLineageTooDeep") : t(`error_proceso_${empezar.motivo}`);
    }
  } catch (error) {
    if (!(error instanceof LotProcessError)) throw error;
    aviso = error.message === "lineage_too_deep" ? t("processLineageTooDeep") : t("processLoadFailed", { detail: error.message });
  }

  // Parte 2c, arreglos previos §4.1 (2026-10-04): los tanques que quien mira puede elegir, cargados AQUÍ y pasados por props (un
  // componente cliente no importa prisma). Sólo se piden si el formulario se va a ofrecer: sin proceso abierto no hay nada que elegir.
  const recipientes = aviso === null ? await recipientesParaFermentar(user.userAccountId, lot.id) : [];

  return (
    <div>
      <Link href={`/lots/${id}`} className="nn-back-link">
        {t("backToLot", { lotCode: lot.lotCode })}
      </Link>
      <h1>{t("startFermentationButton")}</h1>
      {aviso !== null ? (
        <p className="nn-muted">
          <Link href={`/lots/${id}/process`}>{aviso}</Link>
        </p>
      ) : (
        <FermentationForm lotId={lot.id} recetaDelProceso={recetaDelProceso} recipientes={recipientes} pasos={pasos} />
      )}
    </div>
  );
}
