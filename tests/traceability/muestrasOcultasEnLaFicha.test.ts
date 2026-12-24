/**
 * La ficha del lote y su informe no le dicen «Aún no se han tomado muestras» a quien no puede verlas.
 *
 * **El defecto, hallado leyendo el código del PR que filtra las muestras por permiso
 * (`PENDING_IMPLEMENTATIONS/005`).** `getLotDetail` devuelve la lista filtrada, y la página pintaba
 * `t("noSamples")` ante cualquier lista vacía. Para el Project Viewer —`lot:view` y ningún permiso de
 * muestras— la lista llega vacía **aunque el lote tenga muestras**, así que la ficha le afirmaba que no
 * se había tomado ninguna. Ahora `getLotDetail` devuelve `puedeVerMuestras` (lo prueba
 * `permisoDeMuestras.test.ts`, con base) y las dos páginas no pintan la sección cuando es falso: la misma
 * convención que `harvestSources`, que tampoco se pinta sin su permiso.
 *
 * - **El informe** (`/lots/[id]/report`) se renderiza de verdad, con los bordes simulados como en
 *   `reporteLecturasCorregidas.test.ts`.
 * - **La ficha** (`/lots/[id]`) es una página de 1.700 líneas que llama a medio centenar de servicios:
 *   se prueba como el repositorio prueba sus condiciones de pantalla, con un guardia de fuente (ver
 *   `clasificacionVerdeEnLaFichaUI.test.ts`). Dice que la condición escrita es la correcta, no que la
 *   página se pinte bien.
 *
 * Hermética: sin base. Por eso no está en `scripts/pruebas-por-compuerta.txt`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const data = vi.hoisted(() => ({
  puedeVerMuestras: true,
  samples: [] as Array<{ id: string; sampleCode: string; sampleType: string }>,
}));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: "visor" }) }));
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => key }));
vi.mock("../../lib/traceability/reports", () => ({
  getLotReport: async () => ({
    lot: { id: "lot", lotCode: "L-1", lotType: "green", location: null, project: null, organization: null },
    origins: { harvestEvents: [], receivingEvents: [], apiaryHarvestEvents: [] },
    ancestorLots: [],
    descendantLots: [],
    lineage: { ancestrosOcultos: 0, derivadosOcultos: 0 },
    hayLotesOcultos: false,
    measurements: [],
    samples: data.samples,
    puedeVerMuestras: data.puedeVerMuestras,
    sensoryLinkage: {},
    roastPreparations: [],
    fermentationRuns: [],
    dryingRuns: [],
    storageAssignments: [],
    assets: [],
    generatedAt: new Date(),
  }),
}));
vi.mock("../../lib/traceability/quantity", () => ({ computeCurrentQuantity: async () => ({ quantity: 1, unit: "kg" }) }));
vi.mock("../../lib/traceability/media", () => ({ getSignedUrlForAsset: vi.fn() }));
vi.mock("../../lib/traceability/lots", () => ({ TraceabilityAccessError: class extends Error {} }));
vi.mock("../../app/components/traceability/PrintButton", () => ({ PrintButton: () => null }));

const { default: informe } = await import("../../app/lots/[id]/report/page");

beforeEach(() => {
  data.puedeVerMuestras = true;
  data.samples = [];
});

const pintar = async () => renderToStaticMarkup(await informe({ params: Promise.resolve({ id: "lot" }) }));

describe("el informe del lote", () => {
  it("control: a quien puede ver muestras y no hay ninguna, se le dice que no hay", async () => {
    // Sin este control, los dos `not.toContain` de abajo pasarían también con una página que no pintara
    // nunca esa sección: «no aparece» sólo vale si se ha visto dónde sí aparece.
    const html = await pintar();
    expect(html).toContain("samplesHeading");
    expect(html).toContain("noSamples");
  });

  it("control: a quien puede verlas se le enseñan", async () => {
    data.samples = [{ id: "s1", sampleCode: "S-1", sampleType: "green_coffee" }];
    const html = await pintar();
    expect(html).toContain("S-1 (green_coffee)");
    expect(html).not.toContain("noSamples");
  });

  it("a quien no puede verlas NO se le dice que no hay: la sección no se pinta", async () => {
    // Es el visor ante un lote que SÍ tiene muestras: `getLotDetail` le devuelve la lista vacía.
    data.puedeVerMuestras = false;
    const html = await pintar();
    expect(html).not.toContain("noSamples");
    expect(html).not.toContain("samplesHeading");
    // Y el resto del informe sigue ahí: se oculta la sección, no la página.
    expect(html).toContain("measurementsHeading");
    expect(html).toContain("reportTitle");
  });
});

describe("la ficha del lote (guardia de fuente)", () => {
  const ficha = readFileSync(join(new URL("../..", import.meta.url).pathname, "app/lots/[id]/page.tsx"), "utf8");
  const GUARDIA = "{puedeVerMuestras ? (";

  it("el archivo leído es el que creemos", () => {
    // Control positivo: sin esto, una ruta mal escrita haría pasar los `not` de abajo.
    expect(ficha.length).toBeGreaterThan(20000);
    expect(ficha).toContain('t("samplesHeading")');
    expect(ficha).toContain('t("noSamples")');
  });

  it("recibe `puedeVerMuestras` de getLotDetail", () => {
    expect(ficha).toMatch(/\n\s+samples,\n\s+puedeVerMuestras,\n/);
  });

  it("«no hay muestras» sólo se pinta dentro de la sección guardada por el permiso", () => {
    const abre = ficha.indexOf(GUARDIA);
    expect(abre).toBeGreaterThan(-1);
    const cierra = ficha.indexOf("\n      ) : null}\n", abre);
    expect(cierra).toBeGreaterThan(abre);
    const bloque = ficha.slice(abre, cierra);
    expect(bloque).toContain('<h2>{t("samplesHeading")}</h2>');
    expect(bloque).toContain('t("noSamples")');
    // Y en ningún otro sitio de la página: una segunda aparición fuera del guardia sería la misma mentira.
    expect(ficha.split('t("noSamples")').length - 1).toBe(1);
    expect(ficha.split('t("samplesHeading")').length - 1).toBe(1);
  });
});
