/**
 * Parte 2a, tarea 13 — la PÁGINA `/lots/[id]/process`, renderizada entera: lo que sólo vive en su JSX y en el orden en que carga.
 *
 * **Por qué existe.** Tres cosas de la tarea no las ve ninguna prueba de servicio: que quien sólo VE el lote no provoque la lectura de recetas (la página
 * llamaba a `listRecipeVersionsForLot`, que pide `manage`, fuera del `try` y sin mirar `puedeGestionar`: un `TraceabilityAccessError` sin atrapar,
 * reconocimiento u2 S10), que el desplegable de abrir ya no ofrezca «Sin receta» y sí «Libre» (y rotule cada receta por sus pasos o por sus objetivos),
 * y que los avisos de recepción —con la FORMA REAL que devuelve `avisosParaLaPagina`: los CINCO tipos de la tarea 12 (PE-77/78), la recepción nombrada o no, y la
 * forma REDUCIDA de una recepción que quien mira no ve—, la marca de desviación y el rótulo de un manejo que sólo tiene tipo se pinten. Sólo se simulan los
 * bordes que exigen sesión y base; todo lo demás es el código real, con `messages/es.json` y formato ICU REAL (un texto sin clave, o con un parámetro que
 * falta, REVIENTA la prueba en vez de pintar la clave cruda): los parámetros con que la página arma cada texto son el contrato de `pantallasDePaso.test.ts`.
 *
 * **Lo que la página hace con un linaje demasiado hondo al calcular los avisos** (Ruling T13A-2): `avisosParaLaPagina` PROPAGA `LotProcessError("lineage_too_deep")`
 * —un `[]` se leería «sin avisos», el cero que significa «no miré»— y esta página lo atrapa y lo dice con `processLineageTooDeep`.
 *
 * Hermética: sin base, así que NO va a `scripts/pruebas-por-compuerta.txt`. Cada prueba lleva su control, y el flip-test de la tarea anota la mutación que la
 * hace caer.
 */
import { renderToReadableStream } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";

const dep = vi.hoisted(() => ({
  resumen: vi.fn(),
  puedeGestionarLote: vi.fn(),
  cobertura: vi.fn(),
  opciones: vi.fn(),
  puedeAbrir: vi.fn(),
  puedeDevolver: vi.fn(),
  puedeGestionarProceso: vi.fn(),
  recetas: vi.fn(),
  pasos: vi.fn(),
  planear: vi.fn(),
  avisos: vi.fn(),
  bodega: vi.fn(),
  lecturas: vi.fn(),
  puedeConvertir: vi.fn(),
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
  puedeGestionarLote: dep.puedeGestionarLote,
}));
vi.mock("../../lib/traceability/lotProcess", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotProcess")>()),
  coberturaDelLote: dep.cobertura,
  opcionesParaProceso: dep.opciones,
  puedeAbrirProceso: dep.puedeAbrir,
  puedeDevolverASecado: dep.puedeDevolver,
  puedeGestionarProceso: dep.puedeGestionarProceso,
}));
vi.mock("../../lib/traceability/processTargets", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/processTargets")>()),
  listRecipeVersionsForLot: dep.recetas,
}));
vi.mock("../../lib/traceability/storage", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/storage")>()),
  getCurrentStorageAssignment: dep.bodega,
}));
vi.mock("../../lib/recetas/paraLasPantallas", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/paraLasPantallas")>()),
  pasosParaElegir: dep.pasos,
  opcionesParaPlanear: dep.planear,
  avisosParaLaPagina: dep.avisos,
  lecturasParaMarcar: dep.lecturas,
}));
vi.mock("../../lib/recetas/convertir", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/convertir")>()),
  puedeConvertirLibre: dep.puedeConvertir,
}));
vi.mock("../../app/actions/traceability", () => ({
  abrirProcesoAction: async () => ({}),
  cambiarIntencionAction: async () => ({}),
  cambiarObjetivoAction: async () => ({}),
  cerrarProcesoAction: async () => ({}),
  devolverASecadoAction: async () => ({}),
  registrarIntervencionAction: async () => ({}),
  convertirLibreAction: async () => ({}),
}));

const { default: ProcesoDeLotePage } = await import("../../app/lots/[id]/process/page");
const { TraceabilityAccessError } = await import("../../lib/traceability/lots");
const { LotProcessError } = await import("../../lib/traceability/errorDeProceso");
const { traductorDePrueba } = await import("../helpers/traductorDePrueba");

const T = es.Traceability as Record<string, string>;
const t = traductorDePrueba("Traceability");
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

async function pintar(): Promise<string> {
  const jsx = await ProcesoDeLotePage({ params: Promise.resolve({ id: "lote-1" }) });
  const flujo = await renderToReadableStream(jsx);
  await flujo.allReady;
  return await new Response(flujo).text();
}
/** La etiqueta de apertura de `<select name="…">` y su cuerpo, o `null`. */
function selector(html: string, nombre: string): { etiqueta: string; cuerpo: string } | null {
  const m = new RegExp(`(<select[^>]*name="${escapar(nombre)}"[^>]*>)([\\s\\S]*?)</select>`).exec(html);
  return m === null ? null : { etiqueta: m[1]!, cuerpo: m[2]! };
}
function opciones(cuerpo: string) {
  return [...cuerpo.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => ({
    valor: /value="([^"]*)"/.exec(m[1]!)?.[1] ?? "",
    elegida: /\bselected\b/.test(m[1]!),
    texto: m[2]!,
  }));
}

const decimal = (n: number) => ({ toNumber: () => n, toString: () => String(n) });
function proceso(extra: Record<string, unknown> = {}) {
  return {
    oculto: false as const,
    id: "proc-1",
    lotId: "lote-1",
    sequenceOrder: 1,
    lot: { id: "lote-1", lotCode: "L-1" },
    origen: "original" as const,
    profundidad: 0,
    processRecipeVersion: { recipe: { name: "Lavado" } },
    endedAt: null,
    startedAt: new Date("2026-03-01T12:00:00Z"),
    targetMoisturePct: decimal(11.5),
    processGradeValue: { value: "Washed" },
    cherryStateValue: { value: "despulpada" },
    intent: "probar el lavado",
    humedadDeCierre: null,
    diferenciaContraObjetivo: null,
    interventions: [] as unknown[],
    fermentationRuns: [],
    dryingRuns: [],
    recetaConVersion: "Lavado · v1",
    etiqueta: "Lavado",
    ...extra,
  };
}
const cobertura = (estado: "sin_proceso" | "abierto", vigente: unknown) => ({
  estado,
  vigente,
  cadena: vigente === null ? [] : [vigente],
  composicion: null,
  paraEntrada: [],
});
const opcionesBase = () => ({
  grados: [{ id: "g1", label: "Washed" }],
  estadosDeCereza: [{ id: "c1", label: "despulpada" }],
  motivosDeDevolucion: [],
  intervenciones: [{ id: "cat-1", label: "Medio de lavado · agua_limpia" }],
  tiposDePasoDeIntervencion: [{ id: "tipo-lavado", tipo: "washing" }],
  mediciones: [],
});
const paso = (extra: Record<string, unknown> = {}) => ({ stepId: "paso-1", seq: 1, tipo: "washing", intencion: null, opcional: false, hechos: 0, pendiente: true, ...extra });
const datosDePaso = (extra: Record<string, unknown> = {}) => ({ visible: true, recetaTienePasos: true, pasos: [paso()], tipos: [], ...extra });
const opcionesLibre = {
  tipos: [{ id: "t-pulping", tipo: "pulping" }, { id: "t-ferm", tipo: "fermentation" }],
  ejes: { estadoFruto: [], oxigeno: [], temperatura: [], fuenteMicrobiana: [], medio: [], fisico: [] },
};
/** Una versión tal como la devuelve `listRecipeVersionsForLot` (tarea 5): con cuántos pasos tiene y sólo las metas de la versión. */
const version = (id: string, nombre: string, pasos: number, metas = 0) => ({
  id,
  version: 1,
  recipe: { name: nombre },
  targets: Array.from({ length: metas }, () => ({})),
  _count: { steps: pasos },
});
/** La banda de Brix de un paso `reception`, como la deja `avisosDeRecepcion` (tarea 12). */
const banda = (min: number | null, max: number | null) => ({ stepId: "paso-r", seq: 1, min, max });
// Los avisos, con la FORMA REAL de `AvisoParaLaPagina` (`paraLasPantallas.ts`): el aviso entero de una recepción que quien mira ve (lleva `recepcionId`), el
// REDUCIDO de una que no ve (sólo tipo y banda: sin id, sin fecha, sin Brix, sin lado) y los tres que no nacen de una recepción.
const fueraDeLaBanda = (extra: Record<string, unknown> = {}) => ({
  tipo: "brix_fuera_de_la_banda" as const,
  recepcionId: "r1",
  recibidaAt: new Date("2026-03-02T09:00:00Z"),
  brix: 26,
  lado: "alto" as const,
  banda: banda(18, 24),
  ...extra,
});
const sinBrix = (extra: Record<string, unknown> = {}) => ({
  tipo: "recepcion_sin_brix" as const,
  recepcionId: "r2",
  recibidaAt: new Date("2026-03-03T09:00:00Z"),
  banda: banda(18, 24),
  ...extra,
});
const reducido = (tipo: "recepcion_sin_brix" | "brix_fuera_de_la_banda", b = banda(18, 24)) => ({ tipo, banda: b });

beforeEach(() => {
  vi.clearAllMocks();
  dep.resumen.mockImplementation(async (_cuenta: string, id: string) => ({ id, lotCode: "L-1" }));
  dep.puedeGestionarLote.mockResolvedValue(true);
  dep.cobertura.mockResolvedValue(cobertura("sin_proceso", null));
  dep.opciones.mockResolvedValue(opcionesBase());
  dep.puedeAbrir.mockResolvedValue({ puede: true });
  dep.puedeDevolver.mockResolvedValue({ puede: false, motivo: "process_not_found" });
  dep.puedeGestionarProceso.mockResolvedValue(true);
  dep.recetas.mockResolvedValue([version("v1", "Lavado", 3)]);
  dep.pasos.mockResolvedValue(datosDePaso());
  dep.planear.mockResolvedValue(opcionesLibre);
  dep.avisos.mockResolvedValue([]);
  dep.bodega.mockResolvedValue(null);
  dep.lecturas.mockResolvedValue([]);
  dep.puedeConvertir.mockResolvedValue(false);
});

describe("la página del proceso — abrir exige receta", () => {
  it("quien sólo VE el lote no provoca la lectura de recetas, que pide `manage` (antes: un TraceabilityAccessError sin atrapar)", async () => {
    dep.puedeGestionarLote.mockResolvedValue(false);
    // Como el servicio de verdad: quien no gestiona el lote recibe el rechazo de acceso.
    dep.recetas.mockRejectedValue(new TraceabilityAccessError("forbidden"));
    dep.planear.mockRejectedValue(new TraceabilityAccessError("forbidden"));
    const html = await pintar();
    expect(html).toContain(T.processHeading);
    expect(html).toContain(T.soloLecturaEnEsteLote);
    expect(dep.recetas).not.toHaveBeenCalled();
    expect(dep.planear).not.toHaveBeenCalled();
    expect(html).not.toContain('name="processRecipeVersionId"');
  });

  it("quien puede abrir ve las recetas publicadas y «Libre», exigida, y NO «Sin receta»", async () => {
    const html = await pintar();
    expect(dep.recetas).toHaveBeenCalledTimes(1);
    expect(dep.planear).toHaveBeenCalledTimes(1);
    const s = selector(html, "processRecipeVersionId")!;
    const ops = opciones(s.cuerpo);
    expect(ops.map((o) => o.valor)).toEqual(["", "v1", "libre"]);
    expect(ops[0]!.texto).toBe(T.processRecipeChoose);
    expect(ops[1]!.texto).toContain("Lavado · v1");
    expect(ops[2]!.texto).toBe(T.processRecipeLibreOption);
    expect(s.etiqueta).toMatch(/\brequired\b/);
    expect(html).not.toContain("Sin receta");
    // Los pasos de la Libre se pintan al ELEGIR «Libre»: en el primer render no hay ninguno.
    expect(html).not.toContain('name="pasos[0]');
  });

  it("cada receta se rotula por sus pasos si los tiene y por sus objetivos si no (adjudicación I5)", async () => {
    dep.recetas.mockResolvedValue([version("v1", "Lavado", 3), version("v2", "Antigua", 0, 2)]);
    const ops = opciones(selector(await pintar(), "processRecipeVersionId")!.cuerpo);
    expect(ops[1]!.texto).toBe("Lavado · v1 · 3 pasos");
    // Control: una versión de antes de la 2a, sin pasos, sigue diciendo sus objetivos.
    expect(ops[2]!.texto).toBe("Antigua · v1 · 2 objetivos");
  });

  it("quien no ve el lote recibe un 404 y la página no lee nada de lo nuevo (rechazo de quien NO debe, Ruling INV)", async () => {
    dep.resumen.mockRejectedValue(new TraceabilityAccessError("not_found"));
    await expect(pintar()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    for (const lectura of [dep.cobertura, dep.recetas, dep.planear, dep.pasos, dep.avisos, dep.lecturas, dep.puedeConvertir]) expect(lectura).not.toHaveBeenCalled();
    // Control, la respuesta contraria: quien sí ve el lote carga la página y la cobertura se lee.
    dep.resumen.mockImplementation(async (_cuenta: string, id: string) => ({ id, lotCode: "L-1" }));
    expect(await pintar()).toContain(T.processHeading);
    expect(dep.cobertura).toHaveBeenCalledTimes(1);
  });
});

describe("la página del proceso — los avisos de la recepción", () => {
  const vigente = () => cobertura("abierto", proceso());

  it("con avisos los dice, uno por línea, con su fecha, el origen de la recepción cuando viene nombrada y la banda; sin avisos no pinta la sección", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockResolvedValue([
      { aviso: fueraDeLaBanda(), recepcion: { origen: "Finca Vecina", detalle: "Ana · Bloque 2" } },
      { aviso: sinBrix(), recepcion: null },
    ]);
    const html = await pintar();
    expect(html).toContain(T.avisoRecepcionHeading);
    expect(html).toContain("La recepción del 2026-03-02 (Finca Vecina · Ana · Bloque 2) trae 26 °Brix, por encima del máximo que pide la receta (24).");
    // Sin nombre, el aviso sale con su fecha y sin paréntesis: no se inventa un origen.
    expect(html).toContain("La recepción del 2026-03-03 no tiene Brix medido, y la receta lo pide entre 18 y 24.");
    // Control: sin avisos, ni la sección.
    dep.avisos.mockResolvedValue([]);
    expect(await pintar()).not.toContain(T.avisoRecepcionHeading);
  });

  it("el aviso por debajo del mínimo dice el mínimo, y una banda con un solo límite dice el que hay", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockResolvedValue([
      { aviso: fueraDeLaBanda({ brix: 15, lado: "bajo", banda: banda(18, null) }), recepcion: null },
      { aviso: sinBrix({ banda: banda(18, null) }), recepcion: null },
      { aviso: sinBrix({ recepcionId: "r3", banda: banda(null, 24) }), recepcion: null },
    ]);
    const html = await pintar();
    expect(html).toContain("trae 15 °Brix, por debajo del mínimo que pide la receta (18).");
    expect(html).toContain("y la receta lo pide de 18 o más.");
    expect(html).toContain("y la receta lo pide de 24 o menos.");
    expect(html).not.toContain("entre ");
  });

  it("los tres avisos que no nacen de una recepción —lote sin recepción, receta sin paso de recepción, paso sin banda— dicen cada uno lo suyo", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockResolvedValue([
      { aviso: { tipo: "sin_recepcion" }, recepcion: null },
      { aviso: { tipo: "receta_sin_paso_de_recepcion" }, recepcion: null },
      { aviso: { tipo: "paso_de_recepcion_sin_banda", stepId: "paso-r", seq: 3 }, recepcion: null },
    ]);
    const html = await pintar();
    expect(html).toContain(T.avisoRecepcion_sin_recepcion);
    expect(html).toContain(T.avisoRecepcion_receta_sin_paso_de_recepcion);
    // El `seq` llega al texto: el aviso del paso sin banda dice QUÉ paso es, no uno cualquiera.
    expect(html).toContain(t("avisoRecepcion_paso_de_recepcion_sin_banda", { seq: 3 }));
    expect(html).toContain("El paso 3 (recepción)");
    // Control: con otro paso, otro número, y el de antes ya no está.
    dep.avisos.mockResolvedValue([{ aviso: { tipo: "paso_de_recepcion_sin_banda", stepId: "paso-q", seq: 7 }, recepcion: null }]);
    const otro = await pintar();
    expect(otro).toContain("El paso 7 (recepción)");
    expect(otro).not.toContain("El paso 3 (recepción)");
  });

  it("una recepción que quien mira NO ve sale reducida: dice la banda y no pinta ni fecha, ni Brix, ni origen (Ruling T12-INV)", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockResolvedValue([
      { aviso: reducido("brix_fuera_de_la_banda"), recepcion: null },
      { aviso: reducido("recepcion_sin_brix", banda(18, null)), recepcion: null },
    ]);
    const html = await pintar();
    expect(html).toContain(t("avisoRecepcionReducido_brix_fuera_de_la_banda", { forma: "entre", minimo: 18, maximo: 24 }));
    expect(html).toContain(t("avisoRecepcionReducido_recepcion_sin_brix", { forma: "minimo", minimo: 18, maximo: "" }));
    // Lo que la forma reducida no tiene no se inventa: ni «La recepción del …», ni un Brix, ni un paréntesis de origen.
    expect(html).not.toContain("La recepción del");
    expect(html).not.toContain("°Brix");
    // Control, la respuesta contraria: la MISMA recepción, entera y nombrada, sí lleva su fecha, su Brix y su origen.
    dep.avisos.mockResolvedValue([{ aviso: fueraDeLaBanda(), recepcion: { origen: "Finca Vecina", detalle: null } }]);
    const entera = await pintar();
    expect(entera).toContain("La recepción del 2026-03-02 (Finca Vecina)");
    expect(entera).toContain("26 °Brix");
  });

  it("un lote que no viene de ninguna recepción registrada tiene su aviso propio", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockResolvedValue([{ aviso: { tipo: "sin_recepcion" }, recepcion: null }]);
    expect(await pintar()).toContain(T.avisoRecepcion_sin_recepcion);
  });

  it("un proceso que vive en un lote que quien mira no ve no pide avisos", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", { oculto: true as const, abierto: true, bloqueadoAlEntrar: false }));
    await pintar();
    expect(dep.avisos).not.toHaveBeenCalled();
    // Control: con el proceso visible sí se piden.
    dep.cobertura.mockResolvedValue(vigente());
    await pintar();
    expect(dep.avisos).toHaveBeenCalledTimes(1);
  });

  it("un linaje demasiado hondo al calcular los avisos se dice con su texto: la página no se cae ni lo calla", async () => {
    dep.cobertura.mockResolvedValue(vigente());
    dep.avisos.mockRejectedValue(new LotProcessError("lineage_too_deep"));
    const html = await pintar();
    expect(html).toContain(T.processLineageTooDeep);
    // Control: con los avisos al día, la página es la de siempre y no dice nada del linaje.
    dep.avisos.mockResolvedValue([]);
    expect(await pintar()).not.toContain(T.processLineageTooDeep);
  });
});

describe("la página del proceso — el manejo con su paso", () => {
  it("el formulario de manejo trae elegido el paso que sigue, y el acto sale de los tipos que dio la tarea 8", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    const html = await pintar();
    expect(dep.pasos).toHaveBeenCalledWith("cuenta-de-prueba", "lote-1", "lotProcessIntervention");
    const elegido = opciones(selector(html, "recipeStepId")!.cuerpo).filter((o) => o.elegida).map((o) => o.valor);
    expect(elegido).toEqual(["paso-1"]);
    // El valor de catálogo ya no se exige: es el «cómo», opcional.
    expect(selector(html, "catalogValueId")!.etiqueta).not.toMatch(/\brequired\b/);

    // Con todo hecho no hay propuesta: viene «ninguno», el motivo es obligatorio y el acto se declara con los tipos de la tarea 8.
    dep.pasos.mockResolvedValue(datosDePaso({ pasos: [paso({ pendiente: false, hechos: 1 })] }));
    const sinPropuesta = await pintar();
    expect(opciones(selector(sinPropuesta, "recipeStepId")!.cuerpo).filter((o) => o.elegida).map((o) => o.valor)).toEqual([""]);
    expect(/<textarea([^>]*)name="motivoDesviacion"([^>]*)>/.exec(sinPropuesta)?.[0]).toMatch(/\brequired\b/);
    expect(opciones(selector(sinPropuesta, "stepTypeValueId")!.cuerpo).map((o) => o.valor)).toEqual(["", "tipo-lavado"]);
  });

  it("un acto declarado SIN ningún valor de catálogo para el «cómo» ofrece el formulario con el selector de acto y sin el desplegable del «cómo» (I15); con ambos vacíos, dice que no hay vocabulario", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    // Un proceso viejo, sin pasos que cumplir: el manejo se declara con los actos de la tarea 8 (`tiposDePasoDeIntervencion`) y el catálogo del «cómo» está vacío.
    dep.pasos.mockResolvedValue(datosDePaso({ recetaTienePasos: false, pasos: [] }));
    dep.opciones.mockResolvedValue({ ...opcionesBase(), intervenciones: [] });
    const soloElActo = await pintar();
    expect(opciones(selector(soloElActo, "stepTypeValueId")!.cuerpo).map((o) => o.valor), "el formulario no ofrece declarar el acto").toEqual(["", "tipo-lavado"]);
    expect(selector(soloElActo, "catalogValueId"), "el «cómo» se pinta sin ningún valor que elegir").toBeNull();
    expect(soloElActo).not.toContain('name="catalogValueId"');
    expect(soloElActo).not.toContain(T.processInterventionHowHelp);
    expect(soloElActo).not.toContain(T.processNoInterventionVocabulary);

    // Control, la respuesta contraria: con valores de catálogo para el «cómo», el MISMO formulario trae también su desplegable (con sus opciones).
    dep.opciones.mockResolvedValue(opcionesBase());
    const conComo = await pintar();
    expect(opciones(selector(conComo, "stepTypeValueId")!.cuerpo).map((o) => o.valor)).toEqual(["", "tipo-lavado"]);
    expect(opciones(selector(conComo, "catalogValueId")!.cuerpo).map((o) => o.valor)).toEqual(["", "cat-1"]);
    expect(conComo).toContain(T.processInterventionHowHelp);

    // Sin acto que declarar y sin «cómo» no hay formulario: la página dice que el vocabulario no está cargado.
    dep.opciones.mockResolvedValue({ ...opcionesBase(), intervenciones: [], tiposDePasoDeIntervencion: [] });
    const nada = await pintar();
    expect(nada).toContain(T.processNoInterventionVocabulary);
    expect(selector(nada, "stepTypeValueId")).toBeNull();
    expect(selector(nada, "catalogValueId")).toBeNull();
    // Control: el aviso no sale en los otros dos casos (arriba) y la página sigue siendo la del proceso.
    expect(nada).toContain(T.processHeading);
  });

  it("valores de catálogo para el «cómo» y NINGÚN acto que declarar ofrece el desplegable del «cómo», sin selector de acto y sin el aviso de «no hay vocabulario» (la otra mitad de I15)", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    // El cuadrante que el caso de arriba no pisa: el catálogo del «cómo» TIENE valores y `tiposDePasoDeIntervencion` está vacío (un proceso sin actos declarables). Es un
    // formulario de verdad —quien mira registra el «cómo»—, y el aviso de que el vocabulario no está cargado es el de quien no tiene NADA que elegir: aquí saldría mintiendo.
    dep.pasos.mockResolvedValue(datosDePaso({ recetaTienePasos: false, pasos: [] }));
    dep.opciones.mockResolvedValue({ ...opcionesBase(), tiposDePasoDeIntervencion: [] });
    const soloElComo = await pintar();
    expect(opciones(selector(soloElComo, "catalogValueId")?.cuerpo ?? "").map((o) => o.valor), "el «cómo» no se ofrece").toEqual(["", "cat-1"]);
    expect(soloElComo).toContain(T.processInterventionHowHelp);
    expect(selector(soloElComo, "stepTypeValueId"), "se ofrece declarar un acto de un vocabulario vacío").toBeNull();
    expect(soloElComo).not.toContain('name="stepTypeValueId"');
    expect(soloElComo).not.toContain(T.processNoInterventionVocabulary);

    // Control, la respuesta contraria: con actos que declarar, el MISMO formulario sí trae el selector de acto (así que el `null` de arriba es por el vocabulario
    // vacío y no porque el patrón no sepa leerlo), y sigue trayendo el «cómo».
    dep.opciones.mockResolvedValue(opcionesBase());
    const conActos = await pintar();
    expect(opciones(selector(conActos, "stepTypeValueId")?.cuerpo ?? "").map((o) => o.valor)).toEqual(["", "tipo-lavado"]);
    expect(opciones(selector(conActos, "catalogValueId")?.cuerpo ?? "").map((o) => o.valor)).toEqual(["", "cat-1"]);
    expect(conActos).not.toContain(T.processNoInterventionVocabulary);
  });

  it("los pasos se leen sólo para quien puede usar el formulario", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    dep.puedeGestionarProceso.mockResolvedValue(false);
    const html = await pintar();
    expect(dep.pasos).not.toHaveBeenCalled();
    expect(selector(html, "recipeStepId")).toBeNull();
    // Control: quien sí puede los lee (la prueba de arriba) — y la página sigue mostrando el proceso.
    expect(html).toContain("Lavado");
  });

  it("un manejo registrado como desviación lo dice en la lista, y el que cumplió un paso no", async () => {
    const fecha = new Date("2026-03-02T10:00:00Z");
    dep.cobertura.mockResolvedValue(
      cobertura("abierto", proceso({
        interventions: [
          { id: "i1", occurredAt: fecha, catalogValue: { value: "agua_limpia" }, stepTypeValue: null, notes: null, motivoDesviacion: "llovió" },
          { id: "i2", occurredAt: fecha, catalogValue: { value: "mosto_propio" }, stepTypeValue: null, notes: null, motivoDesviacion: null },
        ],
      })),
    );
    const html = await pintar();
    expect(html).toContain("desviación: llovió");
    // Control: las dos filas salen, y sólo UNA lleva la marca.
    expect(html).toContain("agua_limpia");
    expect(html).toContain("mosto_propio");
    expect(html.split("desviación:").length - 1).toBe(1);
  });

  it("un manejo que sólo tiene el acto se rotula con el tipo de paso, no con su id crudo (adjudicación I15)", async () => {
    const fecha = new Date("2026-03-02T10:00:00Z");
    dep.cobertura.mockResolvedValue(
      cobertura("abierto", proceso({
        interventions: [
          { id: "i1", occurredAt: fecha, catalogValue: null, stepTypeValue: { value: "demucilage" }, notes: null, motivoDesviacion: null },
          { id: "i2", occurredAt: fecha, catalogValue: { value: "agua_limpia" }, stepTypeValue: { value: "washing" }, notes: null, motivoDesviacion: null },
        ],
      })),
    );
    // React separa con `<!-- -->` los nodos de texto contiguos de una misma línea: se quitan para leer la línea como la lee quien mira.
    const html = (await pintar()).replaceAll("<!-- -->", "");
    expect(html).toContain("2026-03-02 · " + T.tipoPaso_demucilage);
    expect(html).not.toContain("demucilage");
    // Control: con el «cómo» declarado, la línea dice el «cómo» —como hasta ahora—.
    expect(html).toContain("2026-03-02 · agua_limpia");
  });
});

describe("la página del proceso — las lecturas que motivaron un manejo (tarea 11, §5.3)", () => {
  /** Una lectura tal como la ofrece `lecturasParaMarcar`: el valor ya es un número. */
  const lectura = (extra: Record<string, unknown> = {}) => ({
    id: "m1",
    variable: "moisture",
    valor: 12.3,
    unidad: "%",
    occurredAt: new Date("2026-03-02T15:30:00Z"),
    ...extra,
  });

  it("el formulario de manejo ofrece, como casillas, las lecturas que `lecturasParaMarcar` dice —en su orden: las más recientes primero—", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    dep.lecturas.mockResolvedValue([lectura({ id: "m2", valor: 11.8, occurredAt: new Date("2026-03-03T09:00:00Z") }), lectura()]);
    const html = await pintar();
    expect(dep.lecturas).toHaveBeenCalledWith("cuenta-de-prueba", "lote-1", { registro: "lotProcessIntervention" });
    const casillas = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(casillas).toHaveLength(2);
    expect(casillas.every((c) => c.includes('name="lecturasDeCierre"'))).toBe(true);
    expect(casillas.map((c) => /value="([^"]*)"/.exec(c)?.[1])).toEqual(["m2", "m1"]);
    // La etiqueta entera, con su fecha: dos lecturas con la misma variable y el mismo valor sólo se distinguen por cuándo se tomaron (en la zona de siempre: `mostrarInstante` sin zona).
    expect(html).toContain("moisture 12.3 % · 2026-03-02 10:30");
    expect(html).toContain("moisture 11.8 % · 2026-03-03 04:00");
  });

  it("no se leen para quien no puede usar el formulario, ni con un proceso que quien mira no ve", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    dep.puedeGestionarProceso.mockResolvedValue(false);
    const sinPermiso = await pintar();
    expect(dep.lecturas).not.toHaveBeenCalled();
    expect(sinPermiso).not.toContain('name="lecturasDeCierre"');
    dep.puedeGestionarProceso.mockResolvedValue(true);
    dep.cobertura.mockResolvedValue(cobertura("abierto", { oculto: true as const, abierto: true, bloqueadoAlEntrar: false }));
    await pintar();
    expect(dep.lecturas).not.toHaveBeenCalled();
    // Control: con permiso y el proceso a la vista, sí se leen, una vez.
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    await pintar();
    expect(dep.lecturas).toHaveBeenCalledTimes(1);
  });

  it("sin lecturas dice que no hay y no pinta casillas", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    const html = await pintar();
    expect(html).toContain(T.lecturasDeCierreNinguna);
    expect(html).not.toContain('name="lecturasDeCierre"');
  });
});

describe("la página del proceso — la oferta de convertir la Libre en receta (tarea 11, §5.3)", () => {
  const terminado = () => ({
    ...cobertura("abierto", proceso({ endedAt: new Date("2026-03-20T12:00:00Z"), humedadDeCierre: decimal(11), diferenciaContraObjetivo: -0.5 })),
    estado: "cerrado" as const,
  });

  it("con un proceso terminado que `puedeConvertirLibre` acepta, ofrece pedir el nombre de la receta nueva", async () => {
    dep.cobertura.mockResolvedValue(terminado());
    dep.puedeConvertir.mockResolvedValue(true);
    const html = await pintar();
    expect(dep.puedeConvertir).toHaveBeenCalledWith("cuenta-de-prueba", "proc-1");
    expect(html).toContain(T.convertirLibreHeading);
    expect(/<input([^>]*)name="nombre"([^>]*)>/.exec(html)?.[0]).toMatch(/\brequired\b/);
    expect(html).toContain('value="proc-1"');
    // Control: si no puede (no es Libre, ya se convirtió, no tiene el permiso de autoría, no ve el lote del proceso), no se pinta ni se explica.
    dep.puedeConvertir.mockResolvedValue(false);
    const sin = await pintar();
    expect(sin).not.toContain(T.convertirLibreHeading);
    expect(sin).not.toContain('name="nombre"');
  });

  it("no se pregunta por un proceso abierto ni por uno que vive en un lote que quien mira no ve", async () => {
    dep.cobertura.mockResolvedValue(cobertura("abierto", proceso()));
    await pintar();
    expect(dep.puedeConvertir).not.toHaveBeenCalled();
    dep.cobertura.mockResolvedValue({ ...cobertura("abierto", { oculto: true as const, abierto: false, bloqueadoAlEntrar: false }), estado: "cerrado" as const });
    await pintar();
    expect(dep.puedeConvertir).not.toHaveBeenCalled();
    // Control: con uno terminado y a la vista sí se pregunta, una vez.
    dep.cobertura.mockResolvedValue(terminado());
    await pintar();
    expect(dep.puedeConvertir).toHaveBeenCalledTimes(1);
  });

  it("la oferta no depende de gestionar el lote (C8): quien escribe recetas y sólo lo VE la recibe, y sigue sin ningún otro formulario", async () => {
    dep.cobertura.mockResolvedValue(terminado());
    dep.puedeGestionarLote.mockResolvedValue(false);
    dep.puedeConvertir.mockResolvedValue(true);
    const html = await pintar();
    expect(dep.puedeConvertir).toHaveBeenCalledWith("cuenta-de-prueba", "proc-1");
    expect(html).toContain(T.convertirLibreHeading);
    expect(/<input([^>]*)name="nombre"([^>]*)>/.exec(html)?.[0]).toMatch(/\brequired\b/);
    // Control: la cuenta de este render NO gestiona el lote (la página lo dice) y no recibe el formulario de abrir un proceso.
    expect(html).toContain(T.soloLecturaEnEsteLote);
    expect(html).not.toContain('name="processRecipeVersionId"');
    // Control: si el servicio no se lo acepta, no se le pinta.
    dep.puedeConvertir.mockResolvedValue(false);
    expect(await pintar()).not.toContain(T.convertirLibreHeading);
  });

  it("con dos procesos en la cadena, la oferta sale UNA vez y para el que cubre al lote —el último—, no para su antecesor", async () => {
    const cerrado = (extra: Record<string, unknown>) => proceso({ endedAt: new Date("2026-03-20T12:00:00Z"), humedadDeCierre: decimal(11), diferenciaContraObjetivo: -0.5, ...extra });
    const antecesor = cerrado({ id: "proc-0", sequenceOrder: 1 });
    const vigente = cerrado({ id: "proc-1", sequenceOrder: 2 });
    dep.cobertura.mockResolvedValue({ ...cobertura("abierto", vigente), estado: "cerrado" as const, cadena: [antecesor, vigente] });
    dep.puedeConvertir.mockResolvedValue(true);
    const html = await pintar();
    // Se pregunta por el vigente y por ningún otro.
    expect(dep.puedeConvertir).toHaveBeenCalledTimes(1);
    expect(dep.puedeConvertir).toHaveBeenCalledWith("cuenta-de-prueba", "proc-1");
    expect(html.split(T.convertirLibreHeading!).length - 1, "la oferta salió más de una vez").toBe(1);
    expect(html).toMatch(/name="lotProcessId" value="proc-1"/);
    expect(html).not.toMatch(/name="lotProcessId" value="proc-0"/);
    // Control: la cadena se pintó entera —los dos procesos están en la página—, así que el «una vez» no es una página con uno solo.
    expect(html).toContain("Proceso 1");
    expect(html).toContain("Proceso 2");
  });
});
