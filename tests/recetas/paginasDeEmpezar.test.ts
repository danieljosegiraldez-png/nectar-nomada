/**
 * Parte 2a, tarea 13 — las páginas de empezar una fermentación y un secado, renderizadas enteras: el formulario recibe los pasos de SU registro, con el
 * que sigue ya elegido, y sin proceso abierto no se piden ni se ofrece el formulario.
 *
 * Hermética, con el patrón de `paginaDelProceso.test.ts`: sólo se simulan la sesión, los permisos, la cobertura, los pasos, los tanques y las acciones.
 *
 * **La página de fermentación lleva DOS cosas a la vez**, y las dos se miden aquí: el paso de la receta (esta tarea) y la elección de tanque que la 2c
 * («tanques», #717) puso en el mismo formulario —`vesselEquipmentId` con los recipientes que la página carga en el servidor—. Fusionar una no puede quitar la otra.
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";

const dep = vi.hoisted(() => ({
  resumen: vi.fn(),
  puedeEmpezar: vi.fn(),
  cobertura: vi.fn(),
  puedeAbrir: vi.fn(),
  pasos: vi.fn(),
  recipientes: vi.fn(),
}));

vi.mock("next-intl/server", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { getTranslations: async (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: async () => ({ userAccountId: "cuenta-de-prueba" }) }));
vi.mock("../../lib/traceability/lots", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lots")>()),
  getLotSummary: dep.resumen,
}));
vi.mock("../../lib/traceability/lotProcess", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotProcess")>()),
  puedeEmpezarCorrida: dep.puedeEmpezar,
  coberturaDelLote: dep.cobertura,
  puedeAbrirProceso: dep.puedeAbrir,
}));
vi.mock("../../lib/equipos/equipos", async (original) => ({
  ...(await original<typeof import("../../lib/equipos/equipos")>()),
  recipientesParaFermentar: dep.recipientes,
}));
vi.mock("../../lib/recetas/paraLasPantallas", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/paraLasPantallas")>()),
  pasosParaElegir: dep.pasos,
}));
vi.mock("../../app/actions/traceability", () => ({
  startFermentationAction: async () => ({}),
  startDryingAction: async () => ({}),
}));

const { default: NewFermentationPage } = await import("../../app/lots/[id]/fermentation/new/page");
const { default: NewDryingPage } = await import("../../app/lots/[id]/drying/new/page");
const { TraceabilityAccessError } = await import("../../lib/traceability/lots");
const { traductorDePrueba } = await import("../helpers/traductorDePrueba");

const T = es.Traceability as Record<string, string>;
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function pintar(pagina: (p: { params: Promise<{ id: string }> }) => Promise<unknown>): Promise<string> {
  const jsx = await pagina({ params: Promise.resolve({ id: "lote-1" }) });
  const flujo = await renderToReadableStream(jsx as never);
  await flujo.allReady;
  return await new Response(flujo).text();
}
function elegido(html: string, nombre: string): string[] {
  const m = new RegExp(`<select[^>]*name="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</select>`).exec(html);
  if (m === null) return [];
  return [...m[1]!.matchAll(/<option([^>]*)>/g)].filter((o) => /\bselected\b/.test(o[1]!)).map((o) => /value="([^"]*)"/.exec(o[1]!)?.[1] ?? "");
}
/** Los textos de las opciones de un `<select name="…">`. */
function textosDe(html: string, nombre: string): string[] {
  const m = new RegExp(`<select[^>]*name="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</select>`).exec(html);
  return m === null ? [] : [...m[1]!.matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map((o) => o[1]!);
}

const datos = (tipo: string) => ({
  visible: true,
  recetaTienePasos: true,
  pasos: [{ stepId: "paso-9", seq: 3, tipo, intencion: null, opcional: false, hechos: 0, pendiente: true }],
  tipos: [{ id: "tipo-1", tipo }],
});
/** Un recipiente tal como lo devuelve `recipientesParaFermentar` (2c): el tanque que la 2c ya ofrece al fermentar. */
const RECIPIENTES = [{ id: "tanque-1", label: "Tanque libre", libreYSano: true, motivos: [] }];

beforeEach(() => {
  vi.clearAllMocks();
  dep.resumen.mockImplementation(async (_cuenta: string, id: string) => ({ id, lotCode: "L-1" }));
  dep.puedeEmpezar.mockResolvedValue({ puede: true });
  dep.cobertura.mockResolvedValue({ vigente: { oculto: false, recetaConVersion: "Lavado · v1" } });
  dep.puedeAbrir.mockResolvedValue({ puede: true });
  dep.recipientes.mockResolvedValue(RECIPIENTES);
});

describe("las páginas de empezar una corrida — el paso de su registro", () => {
  it("la de fermentación lee los pasos de una FERMENTACIÓN y el formulario trae elegido el que sigue", async () => {
    dep.pasos.mockResolvedValue(datos("fermentation"));
    const html = await pintar(NewFermentationPage);
    expect(dep.pasos).toHaveBeenCalledWith("cuenta-de-prueba", "lote-1", "fermentationRun");
    expect(elegido(html, "recipeStepId")).toEqual(["paso-9"]);
    expect(html).toContain('name="vesselNote"');
  });

  it("la de fermentación conserva la elección de tanque de la 2c junto al paso: los dos campos, y los recipientes que cargó la página", async () => {
    dep.pasos.mockResolvedValue(datos("fermentation"));
    const html = await pintar(NewFermentationPage);
    expect(dep.recipientes).toHaveBeenCalledWith("cuenta-de-prueba", "lote-1");
    // El tanque se ELIGE (`vesselEquipmentId`) y el nombre escrito queda aparte; el paso se elige al lado. Quitar uno no puede dejar sólo el otro.
    expect(textosDe(html, "vesselEquipmentId")).toEqual([T.vesselNoneOption, "Tanque libre"]);
    expect(html).toContain('name="vesselNote"');
    expect(elegido(html, "recipeStepId")).toEqual(["paso-9"]);
    // Y la receta del proceso se sigue leyendo.
    expect(html).toContain(traductorDePrueba("Traceability")("fermentationRecipeFromProcess", { recipe: "Lavado · v1" }));
  });

  it("bajo un proceso viejo sin receta la fermentación ofrece declarar el tipo, sin pedir motivo (D6); con una receta con pasos pide el motivo", async () => {
    dep.pasos.mockResolvedValue({
      visible: true,
      recetaTienePasos: false,
      pasos: [],
      tipos: [{ id: "tipo-ferm", tipo: "fermentation" }, { id: "tipo-pre", tipo: "prefermentacion" }],
    });
    const sinReceta = await pintar(NewFermentationPage);
    const tipos = new RegExp(`<select[^>]*name="stepTypeValueId"[^>]*>([\\s\\S]*?)</select>`).exec(sinReceta)?.[1] ?? "";
    expect([...tipos.matchAll(/<option[^>]*value="([^"]*)"/g)].map((m) => m[1])).toEqual(["", "tipo-ferm", "tipo-pre"]);
    expect(sinReceta).not.toContain('name="motivoDesviacion"');
    // Control, la respuesta contraria: con una receta que SÍ tiene pasos y ninguno que esta corrida cumpla, el motivo se pide.
    dep.pasos.mockResolvedValue({ ...datos("fermentation"), recetaTienePasos: true, pasos: [] });
    expect(await pintar(NewFermentationPage)).toContain('name="motivoDesviacion"');
  });

  it("sin proceso abierto no se piden los pasos ni se ofrece el formulario: se dice por qué", async () => {
    dep.puedeEmpezar.mockResolvedValue({ puede: false, motivo: "sin_proceso_abierto" });
    const html = await pintar(NewFermentationPage);
    expect(dep.pasos).not.toHaveBeenCalled();
    // Ni los pasos, ni los tanques (2c): lo que sólo se lee para ofrecer el formulario no se lee si no se ofrece.
    expect(dep.recipientes).not.toHaveBeenCalled();
    expect(html).not.toContain('name="vesselNote"');
    expect(html).toContain(T.startRunNeedsOpenProcess);
  });

  it("la de secado lee los pasos de un SECADO y el formulario trae elegido el que sigue", async () => {
    dep.pasos.mockResolvedValue(datos("drying"));
    const html = await pintar(NewDryingPage);
    expect(dep.pasos).toHaveBeenCalledWith("cuenta-de-prueba", "lote-1", "dryingRun");
    expect(elegido(html, "recipeStepId")).toEqual(["paso-9"]);
    expect(html).toContain('name="method"');
  });

  it("la de secado no ofrece declarar el tipo aunque no haya paso que elegir —un secado sólo cumple «drying»—; la de fermentación, con los MISMOS datos, sí lo ofrece", async () => {
    // `declararTipo={false}` → `declararTipo` en `DryingForm` dejaba las 99 pruebas en verde: el secado pintaría un selector de tipo que su acción descarta
    // (`accionesDePaso.test.ts`: `startDryingAction` no manda `stepTypeValueId`), y el operario elegiría algo que no llega a ninguna parte (Tanda 2 de la auditoría del PR-B, E).
    // El selector de tipo sólo se pinta sin paso elegido y con tipos que ofrecer: por eso una receta SIN pasos, con dos tipos.
    const sinPasos = { visible: true, recetaTienePasos: false, pasos: [], tipos: [{ id: "tipo-sec", tipo: "drying" }, { id: "tipo-ferm", tipo: "fermentation" }] };
    dep.pasos.mockResolvedValue(sinPasos);
    const secado = await pintar(NewDryingPage);
    expect(secado).toContain('name="method"');
    expect(secado).not.toContain('name="stepTypeValueId"');
    expect(secado).not.toContain('name="motivoDesviacion"');
    // Control, la respuesta contraria: la de fermentación sí deja declarar el tipo (D6), con los mismos datos.
    dep.pasos.mockResolvedValue(sinPasos);
    const fermentacion = await pintar(NewFermentationPage);
    expect(fermentacion).toContain('name="stepTypeValueId"');
    expect(fermentacion).not.toContain('name="motivoDesviacion"');
  });

  it("la de secado sin proceso abierto tampoco lee los pasos, y dice por qué", async () => {
    dep.puedeEmpezar.mockResolvedValue({ puede: false, motivo: "sin_proceso_abierto" });
    const html = await pintar(NewDryingPage);
    expect(dep.pasos).not.toHaveBeenCalled();
    expect(html).not.toContain('name="method"');
    expect(html).toContain(T.startRunNeedsOpenProcess);
    // Control: con el proceso abierto sí se leen.
    dep.puedeEmpezar.mockResolvedValue({ puede: true });
    dep.pasos.mockResolvedValue(datos("drying"));
    await pintar(NewDryingPage);
    expect(dep.pasos).toHaveBeenCalledTimes(1);
  });

  it("quien no ve el lote recibe un 404 y ninguna de las dos páginas lee los pasos (rechazo de quien NO debe, Ruling INV)", async () => {
    dep.resumen.mockRejectedValue(new TraceabilityAccessError("not_found"));
    for (const pagina of [NewFermentationPage, NewDryingPage]) {
      await expect(pintar(pagina)).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    }
    for (const lectura of [dep.puedeEmpezar, dep.cobertura, dep.pasos, dep.recipientes]) expect(lectura).not.toHaveBeenCalled();
    // Control, la respuesta contraria: quien sí ve el lote llega a leer los pasos.
    dep.resumen.mockImplementation(async (_cuenta: string, id: string) => ({ id, lotCode: "L-1" }));
    dep.pasos.mockResolvedValue(datos("drying"));
    await pintar(NewDryingPage);
    expect(dep.pasos).toHaveBeenCalledTimes(1);
  });
});
