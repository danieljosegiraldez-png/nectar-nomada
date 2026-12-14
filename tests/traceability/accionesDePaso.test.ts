/**
 * Parte 2a, tarea 13 — las acciones de las pantallas operativas: qué mandan al servicio (el paso, el tipo, el motivo, las lecturas de
 * cierre, la Libre) y qué dicen cuando el servicio rechaza.
 *
 * Hermético (sin base), mismo patrón que `accionesQueNoCapturaban.test.ts`: los servicios que escriben están simulados para leer lo que
 * reciben; las clases de error NO, así que el `instanceof` de `friendlyError` es el real. `getTranslations` devuelve la clave, así que se
 * afirma sobre la clave.
 *
 * Dos de estas acciones eran `Promise<void>` sin `try` (`recordFermentationInterventionFormAction` y `endFermentationFormAction`): un
 * rechazo del servicio subía hasta el navegador como un 500 (`PENDING_IMPLEMENTATIONS/013`). Sus pruebas «sale como una frase» son
 * las que lo cierran. Y las tres acciones que TERMINAN un registro (la fermentación, el secado y la última bandeja) traducen lo que la 2a les
 * añade: lecturas de cierre ajenas o reemplazadas, errores de la receta. `abrirProcesoAction` nombra la receta publicada con la que coincide una Libre
 * (adjudicación I3) y dice con su frase los tres campos obligatorios en blanco (adjudicación I13).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";
import { revalidatePath } from "next/cache";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  empezarFermentacion: vi.fn(),
  manejo: vi.fn(),
  terminarFermentacion: vi.fn(),
  empezarSecado: vi.fn(),
  terminarSecado: vi.fn(),
  abrir: vi.fn(),
  intervencion: vi.fn(),
  bajar: vi.fn(),
  parecido: vi.fn(),
  convertir: vi.fn(),
}));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/fermentation", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/fermentation")>()),
  startFermentationRun: dep.empezarFermentacion,
  recordFermentationIntervention: dep.manejo,
  endFermentationRun: dep.terminarFermentacion,
}));
vi.mock("../../lib/traceability/drying", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/drying")>()),
  startDryingRun: dep.empezarSecado,
  endDryingRun: dep.terminarSecado,
}));
vi.mock("../../lib/traceability/lotProcess", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotProcess")>()),
  abrirProceso: dep.abrir,
  registrarIntervencion: dep.intervencion,
}));
vi.mock("../../lib/traceability/bandejasDelSecado", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/bandejasDelSecado")>()),
  bajarBandeja: dep.bajar,
}));
vi.mock("../../lib/recetas/libre", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/libre")>()),
  parecidoDeLaLibre: dep.parecido,
}));
vi.mock("../../lib/recetas/convertir", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/convertir")>()),
  convertirLibre: dep.convertir,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));
vi.mock("next-intl/server", () => ({
  getTranslations: () =>
    Promise.resolve((clave: string, params?: { detail?: string; receta?: string }) =>
      params?.detail ? `${clave}|${params.detail}` : params?.receta ? `${clave}|${params.receta}` : clave,
    ),
}));

import {
  abrirProcesoAction,
  convertirLibreAction,
  endDryingFormAction,
  endFermentationAction,
  recordFermentationInterventionAction,
  registrarIntervencionAction,
  startDryingAction,
  startFermentationAction,
} from "../../app/actions/traceability";
import { bajarBandejaAction } from "../../app/actions/bandejasDelSecado";
import { claveDeErrorDeSecado } from "../../app/beneficio/bandejas/errorDeSecado";
import { RecipeError } from "../../lib/recetas/errorDeReceta";
import { BandejaError } from "../../lib/traceability/bandejaError";
import { LotProcessError } from "../../lib/traceability/errorDeProceso";
import { TraceabilityAccessError } from "../../lib/traceability/lots";

function form(campos: Record<string, string | readonly string[]>): FormData {
  const f = new FormData();
  for (const [clave, valor] of Object.entries(campos)) {
    for (const v of typeof valor === "string" ? [valor] : valor) f.append(clave, v);
  }
  return f;
}
/** El segundo argumento de la primera llamada al servicio: lo que la acción le mandó (el primero es la cuenta). */
const entrada = (servicio: Mock): Record<string, unknown> => (servicio.mock.calls[0] as unknown[])[1] as Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  // `clearAllMocks` no vacía las respuestas que una prueba dejó puestas: sin esto, la que una prueba fija para `parecidoDeLaLibre` (con `mockResolvedValue`) le
  // llegaría a la siguiente. Arranca sin respuesta, y cada prueba que la necesita la pone.
  dep.parecido.mockReset();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  for (const m of [dep.empezarFermentacion, dep.manejo, dep.terminarFermentacion, dep.empezarSecado, dep.terminarSecado, dep.abrir, dep.intervencion, dep.bajar]) {
    m.mockResolvedValue({});
  }
  dep.convertir.mockResolvedValue({ recipeId: "receta-nueva", versionId: "version-nueva", pasos: 3, finesPropuestos: 0, sinDireccion: [] });
});

describe("startFermentationAction — el paso, el tipo y el motivo", () => {
  it("lleva el paso al servicio y no inventa tipo ni motivo", async () => {
    await expect(startFermentationAction({}, form({ lotId: "lote-1", recipeStepId: "paso-2" }))).rejects.toThrow("redirect:/lots/lote-1");
    expect(entrada(dep.empezarFermentacion)).toMatchObject({ lotId: "lote-1", recipeStepId: "paso-2", stepTypeValueId: null, motivoDesviacion: null });
  });

  it("una desviación lleva su tipo y su motivo, sin paso", async () => {
    const f = form({ lotId: "lote-1", recipeStepId: "", stepTypeValueId: "tipo-1", motivoDesviacion: " llovió y se cubrió " });
    await expect(startFermentationAction({}, f)).rejects.toThrow("redirect:/lots/lote-1");
    expect(entrada(dep.empezarFermentacion)).toMatchObject({ recipeStepId: null, stepTypeValueId: "tipo-1", motivoDesviacion: "llovió y se cubrió" });
  });

  it("un rechazo del guardián sale como una frase, no como un 500", async () => {
    // La FRASE (`toMatchObject`): desde la Tanda 3 el rechazo trae también lo enviado, y eso lo mide `fermentacionConservaLoEscrito.test.ts`.
    dep.empezarFermentacion.mockRejectedValueOnce(new LotProcessError("desviacion_sin_motivo"));
    await expect(startFermentationAction({}, form({ lotId: "lote-1" }))).resolves.toMatchObject({ error: "error_proceso_desviacion_sin_motivo" });
    dep.empezarFermentacion.mockRejectedValueOnce(new LotProcessError("paso_de_otra_receta"));
    await expect(startFermentationAction({}, form({ lotId: "lote-1", recipeStepId: "ajeno" }))).resolves.toMatchObject({ error: "error_proceso_paso_de_otra_receta" });
  });
});

describe("startDryingAction — el paso y el motivo", () => {
  it("lleva el paso y el motivo al servicio, y no declara tipo: un secado sólo cumple «drying»", async () => {
    const f = form({ lotId: "lote-1", recipeStepId: "paso-5", motivoDesviacion: "", stepTypeValueId: "tipo-que-no-debe-pasar" });
    await expect(startDryingAction({}, f)).rejects.toThrow("redirect:/lots/lote-1");
    expect(entrada(dep.empezarSecado)).toMatchObject({ lotId: "lote-1", recipeStepId: "paso-5", motivoDesviacion: null });
    expect(entrada(dep.empezarSecado)).not.toHaveProperty("stepTypeValueId");
  });

  it("una desviación sin paso lleva su motivo, recortado, al servicio (secado)", async () => {
    // La de arriba manda el motivo EN BLANCO y espera `null`: una acción que descartara el motivo pasaría igual. Con un motivo de verdad, y sin paso, lo que llega es el motivo
    // recortado. Si la acción lo tirara, toda desviación de un secado bajo una receta con pasos se rechazaría con `desviacion_sin_motivo` (§4.4), con el operario habiéndolo escrito.
    const f = form({ lotId: "lote-1", recipeStepId: "", motivoDesviacion: " llovió " });
    await expect(startDryingAction({}, f)).rejects.toThrow("redirect:/lots/lote-1");
    expect(entrada(dep.empezarSecado)).toMatchObject({ lotId: "lote-1", recipeStepId: null, motivoDesviacion: "llovió" });
  });

  it("un rechazo del guardián sale como una frase", async () => {
    // La FRASE (`toMatchObject`): desde la Tanda 3 el rechazo trae también lo enviado, y eso lo mide `secadoConservaLoEscrito.test.ts`.
    dep.empezarSecado.mockRejectedValueOnce(new LotProcessError("paso_no_corresponde"));
    await expect(startDryingAction({}, form({ lotId: "lote-1", recipeStepId: "paso-1" }))).resolves.toMatchObject({ error: "error_proceso_paso_no_corresponde" });
  });
});

describe("registrarIntervencionAction — el acto es el tipo de paso", () => {
  it("con el acto como tipo y sin valor de catálogo: el catálogo en blanco es null", async () => {
    const f = form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "", stepTypeValueId: "tipo-lavado", recipeStepId: "", motivoDesviacion: "no estaba en la receta" });
    await expect(registrarIntervencionAction({}, f)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({
      lotProcessId: "p1", catalogValueId: null, stepTypeValueId: "tipo-lavado", recipeStepId: null, motivoDesviacion: "no estaba en la receta",
    });
  });

  it("con un paso de la receta y un valor de catálogo, los dos llegan", async () => {
    const f = form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", recipeStepId: "paso-1" });
    await expect(registrarIntervencionAction({}, f)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ catalogValueId: "cat-1", recipeStepId: "paso-1", stepTypeValueId: null });
  });

  it("un manejo sin acto sale con su frase", async () => {
    dep.intervencion.mockRejectedValueOnce(new LotProcessError("intervencion_sin_acto"));
    await expect(registrarIntervencionAction({}, form({ lotProcessId: "p1", lotId: "lote-1" }))).resolves.toMatchObject({ error: "error_proceso_intervencion_sin_acto" });
  });

  it("lleva las lecturas marcadas, una vez cada una, y [] si no se marcó ninguna (la cuarta puerta de la tarea 11)", async () => {
    const marcadas = form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", lecturasDeCierre: ["m1", "m2", "m1"] });
    await expect(registrarIntervencionAction({}, marcadas)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ lecturasDeCierre: ["m1", "m2"] });
    dep.intervencion.mockClear();
    await expect(registrarIntervencionAction({}, form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1" }))).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ lecturasDeCierre: [] });
  });

  it("las lecturas marcadas llegan también cuando el acto es el tipo de paso o el paso de la receta y NO hay valor de catálogo (AUD-1, Parte E, C3)", async () => {
    // Desde la tarea 8 el acto de un manejo es el tipo del paso, y el «cómo» (el valor de catálogo) es opcional: un lavado registrado sin «cómo» es válido. Una acción que mandara las lecturas
    // sólo cuando hay «cómo» las perdería en silencio para esos manejos —el operario las marcó y no se guardan—, y las dos pruebas de arriba pasan siempre `catalogValueId`, así que no lo veían.
    const conTipo = form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "", stepTypeValueId: "tipo-lavado", recipeStepId: "", motivoDesviacion: "no estaba en la receta", lecturasDeCierre: ["m1", "m2"] });
    await expect(registrarIntervencionAction({}, conTipo)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ catalogValueId: null, stepTypeValueId: "tipo-lavado", recipeStepId: null, lecturasDeCierre: ["m1", "m2"] });
    // Con el paso de la receta como acto, y sin que el formulario mande siquiera el campo del «cómo».
    dep.intervencion.mockClear();
    const conPaso = form({ lotProcessId: "p1", lotId: "lote-1", recipeStepId: "paso-1", lecturasDeCierre: "m1" });
    await expect(registrarIntervencionAction({}, conPaso)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ catalogValueId: null, recipeStepId: "paso-1", stepTypeValueId: null, lecturasDeCierre: ["m1"] });
    // Control: con las dos cosas a la vez (el «cómo» y el paso) las mismas lecturas llegan igual, y sin marcar ninguna llega `[]` en los tres casos — la prueba no depende de que el caso traiga o no el «cómo».
    dep.intervencion.mockClear();
    const conTodo = form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", recipeStepId: "paso-1", lecturasDeCierre: "m1" });
    await expect(registrarIntervencionAction({}, conTodo)).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.intervencion)).toMatchObject({ catalogValueId: "cat-1", recipeStepId: "paso-1", lecturasDeCierre: ["m1"] });
    for (const sinMarcar of [
      form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "", stepTypeValueId: "tipo-lavado", motivoDesviacion: "x" }),
      form({ lotProcessId: "p1", lotId: "lote-1", recipeStepId: "paso-1" }),
      form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", recipeStepId: "paso-1" }),
    ]) {
      dep.intervencion.mockClear();
      await expect(registrarIntervencionAction({}, sinMarcar)).rejects.toThrow("redirect:/lots/lote-1/process");
      expect(entrada(dep.intervencion)).toMatchObject({ lecturasDeCierre: [] });
    }
  });

  it("una lectura que ya no vale sale con su frase: reemplazada por una corrección, o ajena", async () => {
    dep.intervencion.mockRejectedValueOnce(new LotProcessError("lectura_reemplazada"));
    await expect(registrarIntervencionAction({}, form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", lecturasDeCierre: "m1" }))).resolves.toMatchObject({
      error: "error_proceso_lectura_reemplazada",
    });
    dep.intervencion.mockRejectedValueOnce(new LotProcessError("lectura_de_cierre_ajena"));
    await expect(registrarIntervencionAction({}, form({ lotProcessId: "p1", lotId: "lote-1", catalogValueId: "cat-1", lecturasDeCierre: "m9" }))).resolves.toMatchObject({
      error: "error_proceso_lectura_de_cierre_ajena",
    });
  });
});

describe("recordFermentationInterventionAction — antes un Promise<void> sin try", () => {
  const manejo = (extra: Record<string, string> = {}) =>
    form({ lotId: "lote-1", fermentationRunId: "f1", interventionType: "addition", recipeStepId: "paso-3", ...extra });

  it("lleva el paso y el motivo, y devuelve el estado vacío", async () => {
    await expect(recordFermentationInterventionAction({}, manejo({ motivoDesviacion: "" }))).resolves.toEqual({});
    expect(entrada(dep.manejo)).toMatchObject({ fermentationRunId: "f1", interventionType: "addition", recipeStepId: "paso-3", motivoDesviacion: null });
  });

  it("una desviación sin paso lleva su motivo, recortado, al servicio (manejo de fermentación)", async () => {
    // Misma razón que la del secado: la de arriba manda el motivo en blanco y espera `null`. Aquí el operario escribió por qué se sale de la receta, y eso es lo que llega.
    await expect(recordFermentationInterventionAction({}, manejo({ recipeStepId: "", motivoDesviacion: " llovió " }))).resolves.toEqual({});
    expect(entrada(dep.manejo)).toMatchObject({ fermentationRunId: "f1", recipeStepId: null, motivoDesviacion: "llovió" });
  });

  it("un rechazo del guardián sale como una frase y no como un 500", async () => {
    // La FRASE (`toMatchObject`): desde la Tanda 3 el rechazo trae también lo enviado, y eso lo mide `fermentacionConservaLoEscrito.test.ts`.
    dep.manejo.mockRejectedValueOnce(new LotProcessError("paso_no_corresponde"));
    await expect(recordFermentationInterventionAction({}, manejo())).resolves.toMatchObject({ error: "error_proceso_paso_no_corresponde" });
  });

  it("una fermentación ya terminada sale con SU frase —no como «acceso denegado» a quien sí tiene acceso—; un rechazo de acceso de verdad sigue saliendo como acceso (AUD-1, hallazgo 7)", async () => {
    // El servicio lanza `fermentation_run_already_ended` como un `TraceabilityAccessError` (herencia de `endFermentationRun`; la clase de error de lib/ no se toca), y
    // `friendlyError` lo pintaba «Acceso denegado (fermentation_run_already_ended)». Es un problema de estado, no de permiso.
    dep.manejo.mockRejectedValueOnce(new TraceabilityAccessError("fermentation_run_already_ended"));
    await expect(recordFermentationInterventionAction({}, manejo())).resolves.toMatchObject({ error: "error_fermentacion_ya_terminada" });
    // Control: otro rechazo de acceso, con la misma clase, sigue siendo de acceso y lleva su código.
    dep.manejo.mockRejectedValueOnce(new TraceabilityAccessError("no_lot_access"));
    await expect(recordFermentationInterventionAction({}, manejo())).resolves.toMatchObject({ error: "error_access|no_lot_access" });
  });

  it("lo que no tiene frase propia sigue subiendo: la acción no se traga errores ajenos", async () => {
    dep.manejo.mockRejectedValueOnce(new Error("boom"));
    await expect(recordFermentationInterventionAction({}, manejo())).rejects.toThrow("boom");
  });
});

describe("endFermentationAction — antes un Promise<void> sin try", () => {
  const terminar = (extra: Record<string, string | readonly string[]> = {}) =>
    form({ lotId: "lote-1", fermentationRunId: "f1", outputLotCode: "L-2", outputLotType: "drying", quantity: "", unit: "", ...extra });

  it("lleva las lecturas marcadas, una vez cada una, y [] si no se marcó ninguna", async () => {
    await expect(endFermentationAction({}, terminar({ lecturasDeCierre: ["m1", "m2", "m1"] }))).resolves.toEqual({});
    expect(entrada(dep.terminarFermentacion)).toMatchObject({ fermentationRunId: "f1", outputLotCode: "L-2", lecturasDeCierre: ["m1", "m2"] });
    dep.terminarFermentacion.mockClear();
    await expect(endFermentationAction({}, terminar())).resolves.toEqual({});
    expect(entrada(dep.terminarFermentacion)).toMatchObject({ lecturasDeCierre: [] });
  });

  it("un rechazo del servicio sale como una frase y no como un 500; terminar una fermentación ya terminada comparte la frase del manejo (AUD-1, hallazgo 7)", async () => {
    // `endFermentationRun` lanza el mismo código con la misma clase (`fermentation.ts`): el defecto era de las DOS acciones y se arregla en `friendlyError`.
    dep.terminarFermentacion.mockRejectedValueOnce(new TraceabilityAccessError("fermentation_run_already_ended"));
    // La FRASE (`toMatchObject`): desde la Tanda 3 el rechazo trae también lo enviado, y eso lo mide `fermentacionConservaLoEscrito.test.ts`.
    await expect(endFermentationAction({}, terminar())).resolves.toMatchObject({ error: "error_fermentacion_ya_terminada" });
    // Control: otro rechazo de acceso sigue siendo de acceso.
    dep.terminarFermentacion.mockRejectedValueOnce(new TraceabilityAccessError("no_lot_access"));
    await expect(endFermentationAction({}, terminar())).resolves.toMatchObject({ error: "error_access|no_lot_access" });
  });

  it("la frase de una fermentación ya terminada existe en los dos idiomas y dice eso, no «acceso» (AUD-1, hallazgo 7)", () => {
    const textos = (idioma: string) => (JSON.parse(readFileSync(`messages/${idioma}.json`, "utf8")).Traceability as Record<string, string>).error_fermentacion_ya_terminada;
    expect(textos("es")).toMatch(/ya terminó/);
    expect(textos("en")).toMatch(/already ended/);
    for (const t of [textos("es"), textos("en")]) expect(t).not.toMatch(/acceso|access/i);
  });
});

describe("endDryingFormAction — la puerta que ya redirigía con ?error=", () => {
  // `endedOutcome` es el «cómo terminó» que pide #646 (desenlace del secado); donde #646 no está, la acción no lo lee y sobra. Con él, sin él la acción redirige a
  // `?error=desenlace_requerido` antes de llegar al servicio y estas pruebas no probarían lo suyo.
  const terminar = (extra: Record<string, string | readonly string[]> = {}) =>
    form({ lotId: "lote-1", dryingRunId: "s1", outputLotCode: "L-3", outputLotType: "parchment", quantity: "", unit: "", endedOutcome: "target_reached", ...extra });

  it("lleva las lecturas marcadas", async () => {
    await expect(endDryingFormAction(terminar({ lecturasDeCierre: ["m1"] }))).resolves.toBeUndefined();
    expect(entrada(dep.terminarSecado)).toMatchObject({ dryingRunId: "s1", lecturasDeCierre: ["m1"] });
  });

  it("un error de la receta con texto propio vuelve a la ficha, a la sección del proceso, con su clave", async () => {
    dep.terminarSecado.mockRejectedValueOnce(new RecipeError("lectura_no_marcada"));
    await expect(endDryingFormAction(terminar())).rejects.toThrow("redirect:/lots/lote-1?error=error_receta_lectura_no_marcada#procesamiento");
    // La ficha se revalida ANTES de volver a ella: el `redirect` lanza, así que si `revalidatePath` fuera detrás no correría nunca. Es lo que hace cada rama de esta acción antes de
    // redirigir (la de la bandeja, de siempre, también), y lo que la distingue de las siete acciones con estado del bloque «Ruling INV»: aquéllas devuelven su frase y no redirigen
    // a ninguna página, ésta sí.
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith("/lots/lote-1");
  });

  it("lo de siempre sigue igual: una bandeja sin bajar vuelve con su código", async () => {
    dep.terminarSecado.mockRejectedValueOnce(new BandejaError("bandejas_sin_bajar"));
    await expect(endDryingFormAction(terminar())).rejects.toThrow("redirect:/lots/lote-1?error=bandejas_sin_bajar");
  });

  it("un rechazo de acceso vuelve a la ficha con ?error=sin_acceso, el código que la ficha ya sabe decir, y no es un 500 (revisión del 2026-10-05, R11)", async () => {
    dep.terminarSecado.mockRejectedValueOnce(new TraceabilityAccessError("forbidden"));
    await expect(endDryingFormAction(terminar())).rejects.toThrow("redirect:/lots/lote-1?error=sin_acceso");
    // Y la ficha se revalida antes de volver a ella, como en la prueba de arriba.
    expect(revalidatePath).toHaveBeenCalledTimes(1);
    expect(revalidatePath).toHaveBeenCalledWith("/lots/lote-1");
    // Control: ese código tiene frase en el espacio de mensajes que la ficha lee (`BandejasDelSecado.error_sin_acceso`), no cae en el genérico.
    expect(claveDeErrorDeSecado("sin_acceso")).toBe("error_sin_acceso");
    // Control: sin rechazo no se redirige a ningún error.
    await expect(endDryingFormAction(terminar())).resolves.toBeUndefined();
  });

  it("lo que no tiene texto propio sigue subiendo", async () => {
    dep.terminarSecado.mockRejectedValueOnce(new Error("boom"));
    await expect(endDryingFormAction(terminar())).rejects.toThrow("boom");
  });
});

describe("abrirProcesoAction — receta o Libre, nunca «sin receta»", () => {
  // Aquí se mira la FRASE de cada rechazo (`toMatchObject`): desde el piloto del 2026-12-10 el rechazo trae también lo enviado, y eso lo mide entero
  // `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`.
  const abrir = (extra: Record<string, string> = {}) =>
    form({ lotId: "lote-1", intent: "probar", targetMoisturePct: "11.5", processGradeValueId: "g1", cherryStateValueId: "c1", ...extra });

  it("con una receta publicada lleva su versión y ninguna Libre", async () => {
    await expect(abrirProcesoAction({}, abrir({ processRecipeVersionId: "v1" }))).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(entrada(dep.abrir)).toMatchObject({ lotId: "lote-1", processRecipeVersionId: "v1", libre: null });
  });

  it("con «libre» lleva los pasos planeados y el motivo, y NO manda «libre» como si fuera una versión", async () => {
    const f = abrir({
      processRecipeVersionId: "libre",
      "pasos[0][stepTypeValueId]": "t1",
      "pasos[0][horasSugeridas]": "12",
      motivoDeLibre: "no es un lavado",
    });
    await expect(abrirProcesoAction({}, f)).rejects.toThrow("redirect:/lots/lote-1/process");
    const e = entrada(dep.abrir);
    expect(e).toMatchObject({ processRecipeVersionId: null });
    expect(e.libre).toMatchObject({
      pasos: [expect.objectContaining({ stepTypeValueId: "t1", horasSugeridas: 12, opcional: false })],
      motivoDeLibre: "no es un lavado",
    });
  });

  it("una Libre parecida a una publicada dice CUÁL —su nombre y su versión—, preguntándole a parecidoDeLaLibre con los mismos pasos", async () => {
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    dep.parecido.mockResolvedValueOnce({ recipeId: "r1", recipeVersionId: "v3", version: 2, nombre: "Lavado de la finca", deLaOrganizacion: true });
    const f = abrir({ processRecipeVersionId: "libre", "pasos[0][stepTypeValueId]": "t1" });
    await expect(abrirProcesoAction({}, f)).resolves.toMatchObject({ error: "error_receta_libre_parecida_con|Lavado de la finca · v2" });
    expect(dep.parecido).toHaveBeenCalledWith("actor", { lotId: "lote-1", pasos: [expect.objectContaining({ stepTypeValueId: "t1" })] });
  });

  it("sin coincidencia, o si la pregunta misma falla, queda la frase de siempre; con una receta publicada no se pregunta nada", async () => {
    const libre = abrir({ processRecipeVersionId: "libre", "pasos[0][stepTypeValueId]": "t1" });
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    dep.parecido.mockResolvedValueOnce(null);
    await expect(abrirProcesoAction({}, libre)).resolves.toMatchObject({ error: "error_receta_libre_parecida" });
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    dep.parecido.mockRejectedValueOnce(new Error("boom"));
    await expect(abrirProcesoAction({}, libre)).resolves.toMatchObject({ error: "error_receta_libre_parecida" });
    // Control: con una receta publicada no hay Libre que comparar, y `parecidoDeLaLibre` ni se llama.
    dep.parecido.mockClear();
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    await expect(abrirProcesoAction({}, abrir({ processRecipeVersionId: "v1" }))).resolves.toMatchObject({ error: "error_receta_libre_parecida" });
    expect(dep.parecido).not.toHaveBeenCalled();
  });

  it("una Libre rechazada por otro código de la receta no pregunta por el parecido ni nombra una receta que no es la causa", async () => {
    // La condición de la acción es «es una Libre Y el rechazo es `libre_parecida`». Las pruebas de arriba cubren la primera mitad (con una receta publicada no se pregunta);
    // ésta cubre la segunda: con una Libre y OTRO código de la receta, `parecidoDeLaLibre` ni se llama, aunque tuviera una receta que devolver, y sale la frase de ese código.
    // Sin la comparación del código, una Libre repetida o sin pasos diría «ya es la receta X» de una receta que no es la causa.
    const libre = abrir({ processRecipeVersionId: "libre", "pasos[0][stepTypeValueId]": "t1" });
    const parecida = { recipeId: "r1", recipeVersionId: "v3", version: 2, nombre: "Lavado de la finca", deLaOrganizacion: true };
    dep.parecido.mockResolvedValue(parecida);
    for (const codigo of ["libre_repetida", "libre_sin_pasos", "libre_demasiados_pasos"]) {
      dep.abrir.mockRejectedValueOnce(new RecipeError(codigo));
      await expect(abrirProcesoAction({}, libre), codigo).resolves.toMatchObject({ error: `error_receta_${codigo}` });
    }
    expect(dep.parecido, "preguntó por el parecido ante un código que no es `libre_parecida`").not.toHaveBeenCalled();
    // Control: la MISMA Libre y la MISMA respuesta resuelta, ante `libre_parecida`, sí preguntan y sí nombran la receta. Sin esto, el «no preguntó» de arriba no distinguiría una
    // acción que compara el código de una que nunca pregunta.
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    await expect(abrirProcesoAction({}, libre)).resolves.toMatchObject({ error: "error_receta_libre_parecida_con|Lavado de la finca · v2" });
    expect(dep.parecido).toHaveBeenCalledTimes(1);
  });

  it("una intención, un grado o un estado de cereza en blanco salen con su frase y no con el código crudo (I13)", async () => {
    for (const codigo of ["intent_required", "process_grade_required", "cherry_state_required"]) {
      dep.abrir.mockRejectedValueOnce(new LotProcessError(codigo));
      await expect(abrirProcesoAction({}, abrir({ processRecipeVersionId: "v1" }))).resolves.toMatchObject({ error: `error_proceso_${codigo}` });
    }
    // Control: un código sin texto propio sigue por el genérico, con su detalle.
    dep.abrir.mockRejectedValueOnce(new LotProcessError("process_not_found"));
    await expect(abrirProcesoAction({}, abrir({ processRecipeVersionId: "v1" }))).resolves.toMatchObject({ error: "error_lot_process|process_not_found" });
  });

  it("sin elegir nada no inventa una receta: el servicio contesta sin_receta y sale su frase", async () => {
    dep.abrir.mockRejectedValueOnce(new LotProcessError("sin_receta"));
    await expect(abrirProcesoAction({}, abrir({ processRecipeVersionId: "" }))).resolves.toMatchObject({ error: "error_proceso_sin_receta" });
    expect(entrada(dep.abrir)).toMatchObject({ processRecipeVersionId: null, libre: null });
  });
});

describe("bajarBandejaAction — la tercera puerta de cierre", () => {
  const bajar = (extra: Record<string, string | readonly string[]> = {}) => form({ lotId: "lote-1", dryingRunTrayId: "t1", ...extra });
  // `endedOutcome`: lo pide #646 a la última bandeja (se ignora donde #646 no está); sin él, la acción contesta `desenlace_requerido` y no llega al servicio.
  const ultima = { esUltima: "1", outputLotCode: "L-4", outputLotType: "parchment", endedOutcome: "target_reached" };

  it("al bajar la última lleva las lecturas marcadas dentro del cierre", async () => {
    await expect(bajarBandejaAction({}, bajar({ ...ultima, lecturasDeCierre: ["m1", "m2"] }))).resolves.toEqual({});
    expect(entrada(dep.bajar)).toMatchObject({ dryingRunTrayId: "t1", cierre: expect.objectContaining({ outputLotCode: "L-4", lecturasDeCierre: ["m1", "m2"] }) });
  });

  it("si no es la última no hay cierre, aunque lleguen lecturas", async () => {
    await expect(bajarBandejaAction({}, bajar({ lecturasDeCierre: ["m1"] }))).resolves.toEqual({});
    expect(entrada(dep.bajar)).toMatchObject({ dryingRunTrayId: "t1", cierre: null });
  });

  // Aquí se mira el CÓDIGO de cada rechazo (`toMatchObject`): desde la Tanda 3 trae también lo enviado, y eso lo mide `secadoConservaLoEscrito.test.ts`.
  it("las lecturas de cierre rechazadas salen con su propio código y su frase —no con «no se pudo completar», que reintentar no arregla— (revisión del 2026-10-05, R11)", async () => {
    for (const codigo of ["lectura_reemplazada", "lectura_de_cierre_ajena"]) {
      dep.bajar.mockRejectedValueOnce(new LotProcessError(codigo));
      const r = await bajarBandejaAction({}, bajar({ ...ultima, lecturasDeCierre: "m1" }));
      expect(r).toMatchObject({ error: codigo });
      expect(r.error).not.toBe("desconocido");
      // Y el código tiene su frase en el espacio de la bandeja, en los dos idiomas (`erroresDeSecado.test.ts` lo recorre): la clave que pinta el componente no es la genérica.
      expect(claveDeErrorDeSecado(r.error!)).toBe(`error_${codigo}`);
    }
    // Control: sin rechazo, la misma entrada no devuelve ningún error (la acción no inventa uno).
    await expect(bajarBandejaAction({}, bajar({ ...ultima, lecturasDeCierre: "m1" }))).resolves.toEqual({});
  });

  it("un rechazo de la receta o del proceso SIN frase propia sale como «no se pudo completar»; el de una bandeja, con su código", async () => {
    dep.bajar.mockRejectedValueOnce(new RecipeError("lectura_no_marcada"));
    await expect(bajarBandejaAction({}, bajar(ultima))).resolves.toMatchObject({ error: "desconocido" });
    dep.bajar.mockRejectedValueOnce(new LotProcessError("process_not_found"));
    await expect(bajarBandejaAction({}, bajar(ultima))).resolves.toMatchObject({ error: "desconocido" });
    // Control: una bandeja sigue diciendo SU código.
    dep.bajar.mockRejectedValueOnce(new BandejaError("ya_bajada"));
    await expect(bajarBandejaAction({}, bajar(ultima))).resolves.toMatchObject({ error: "ya_bajada" });
  });
});

describe("convertirLibreAction — la oferta de convertir la Libre de un proceso terminado en receta (diseño §5.3)", () => {
  const convertir = (extra: Record<string, string> = {}) => form({ lotProcessId: "p1", lotId: "lote-1", nombre: "  Lavado de la finca  ", ...extra });

  it("lleva el proceso y el nombre, y vuelve a la receta nueva —un borrador: es donde se edita— con `?ok=convertida`, que su editor lee", async () => {
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
    // El servicio recorta el nombre y lo decide (`nombre_requerido`, `nombre_repetido`): la acción no lo toca.
    expect(entrada(dep.convertir)).toMatchObject({ lotProcessId: "p1", nombre: "  Lavado de la finca  " });
  });

  it("lleva a la receta nueva cuántos PASOS quedaron con una lectura marcada sin dirección, para que el editor lo diga; sin ninguno no añade nada (AUD-1, hallazgo 5)", async () => {
    // El servicio calcula `sinDireccion` y lo prueba, pero la acción se quedaba con el id de la receta y lo tiraba: el operario no sabía qué fin completar a mano.
    const resultado = (sinDireccion: { stepId: string; measurementId: string }[]) => ({ recipeId: "receta-nueva", versionId: "version-nueva", pasos: 3, finesPropuestos: 0, sinDireccion });
    // Tres lecturas en DOS pasos: se cuentan pasos (lo que hay que completar), no lecturas.
    dep.convertir.mockResolvedValueOnce(resultado([
      { stepId: "s1", measurementId: "m1" },
      { stepId: "s1", measurementId: "m2" },
      { stepId: "s2", measurementId: "m3" },
    ]));
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow(new Error("redirect:/recipes/receta-nueva?ok=convertida&sinDireccion=2"));
    // Un solo paso.
    dep.convertir.mockResolvedValueOnce(resultado([{ stepId: "s1", measurementId: "m1" }]));
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow(new Error("redirect:/recipes/receta-nueva?ok=convertida&sinDireccion=1"));
    // Control: sin ninguna lectura sin dirección, la redirección de siempre, SIN parámetro (la comparación es de igualdad, no de «contiene»).
    dep.convertir.mockResolvedValueOnce(resultado([]));
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow(new Error("redirect:/recipes/receta-nueva?ok=convertida"));
  });

  it("un rechazo de la receta sale como una frase y no como un 500; sin el permiso de autoría sale la suya", async () => {
    dep.convertir.mockRejectedValueOnce(new RecipeError("nombre_repetido"));
    await expect(convertirLibreAction({}, convertir())).resolves.toMatchObject({ error: "error_receta_nombre_repetido" });
    dep.convertir.mockRejectedValueOnce(new RecipeError("ya_convertida"));
    await expect(convertirLibreAction({}, convertir())).resolves.toMatchObject({ error: "error_receta_ya_convertida" });
    dep.convertir.mockRejectedValueOnce(new RecipeError("sin_permiso_de_autoria"));
    await expect(convertirLibreAction({}, convertir())).resolves.toMatchObject({ error: "error_receta_sin_permiso_de_autoria" });
  });

  it("quien no ve el lote del proceso recibe la frase del acceso y la acción no sigue: ni revalida ni redirige (el servicio pide `view` sobre el lote del proceso)", async () => {
    dep.convertir.mockRejectedValueOnce(new TraceabilityAccessError("not_found"));
    vi.mocked(revalidatePath).mockClear();
    await expect(convertirLibreAction({}, convertir())).resolves.toMatchObject({ error: "error_access|not_found" });
    expect(revalidatePath).not.toHaveBeenCalled();
    // Control, la respuesta contraria: sin rechazo la misma entrada sigue hasta el final —revalida y redirige a la receta nueva.
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("sin sesión manda a entrar sin llamar al servicio, y lo que no tiene frase propia sigue subiendo", async () => {
    dep.user.mockResolvedValueOnce(null);
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("redirect:/login");
    expect(dep.convertir).not.toHaveBeenCalled();
    dep.convertir.mockRejectedValueOnce(new Error("boom"));
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("boom");
  });

  it("convertirLibreAction: el servicio recibe la cuenta de la sesión, aunque el formulario traiga otra", async () => {
    // La cuenta que decide el permiso (`view` sobre el lote del proceso y la autoría de recetas) es la de `getCurrentUser`: un campo del formulario no la sustituye.
    await expect(convertirLibreAction({}, convertir({ userAccountId: "intruso" }))).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
    expect((dep.convertir.mock.calls[0] as unknown[])[0]).toBe("actor");
    // Control: con otra sesión el servicio recibe ESA cuenta, así que la aserción de arriba no compara contra una constante.
    dep.convertir.mockClear();
    dep.user.mockResolvedValueOnce({ userAccountId: "otra-cuenta" });
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
    expect((dep.convertir.mock.calls[0] as unknown[])[0]).toBe("otra-cuenta");
  });

  it("convertirLibreAction: revalida el proceso y la lista de recetas antes de volver a la receta nueva", async () => {
    vi.mocked(revalidatePath).mockClear();
    await expect(convertirLibreAction({}, convertir())).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
    // `redirect` lanza: lo que se revalida tiene que estar ANTES de él. El proceso, porque su oferta ya no debe salir (`ya_convertida`); la lista, porque ahí nace el borrador.
    expect(vi.mocked(revalidatePath).mock.calls.map((c) => c[0])).toEqual(["/lots/lote-1/process", "/recipes"]);
  });
});

// ── Ruling INV (registro, 2026-10-04): la protección no es un comentario ──────────────────────────────────────────────────────────────────────────────────────────
// Cada acción que esta tarea escribe o cambia toca datos de un lote o de una receta, y por eso lleva su prueba de rechazo de quien NO debe, con su control. La autorización
// es del SERVICIO (`requireLotAccess`, `exigePasoCoherente`…: sus pruebas con base viven en las tareas 7, 8, 10 y 11); lo que ESTA capa puede hacer mal, y aquí se fija, son dos
// cosas: dejar pasar a quien no tiene sesión hasta el servicio, y volver un rechazo de acceso —quien perdió el permiso entre que se pintó la pantalla y se envió el
// formulario— un 500 o un éxito. Los servicios están simulados, así que la prueba lee QUÉ le llegó a cada uno: nada, si quien llama no entró.
describe("quien no puede, no consigue nada (Ruling INV)", () => {
  type Llamada = { nombre: string; llamar: () => Promise<unknown>; servicio: Mock; error: unknown };
  const lote = { lotId: "lote-1" };
  const llamadas = (): Llamada[] => [
    // Desde la Tanda 3 (2026-12-11), el secado, la bandeja y las tres de la fermentación traen lo que se mandó sin los ocultos —vacío aquí, salvo el código de
    // salida de terminar— y las que tienen un grupo de casillas (la bandeja y terminar), éste aparte: `secadoConservaLoEscrito.test.ts` y `fermentacionConservaLoEscrito.test.ts`.
    { nombre: "startFermentationAction", llamar: () => startFermentationAction({}, form(lote)), servicio: dep.empezarFermentacion, error: { error: "error_access|forbidden", enviado: {} } },
    { nombre: "startDryingAction", llamar: () => startDryingAction({}, form(lote)), servicio: dep.empezarSecado, error: { error: "error_access|forbidden", enviado: {} } },
    // Desde la Tanda 2 (2026-12-10) su rechazo trae lo que se mandó sin los ocultos, y el grupo de lecturas aparte —vacío aquí—: `procesoDelLoteConservaLoEscrito.test.ts`.
    { nombre: "registrarIntervencionAction", llamar: () => registrarIntervencionAction({}, form({ ...lote, lotProcessId: "p1", stepTypeValueId: "t1" })), servicio: dep.intervencion, error: { error: "error_access|forbidden", enviado: { stepTypeValueId: "t1" }, enviadoRepetido: { lecturasDeCierre: [] } } },
    { nombre: "recordFermentationInterventionAction", llamar: () => recordFermentationInterventionAction({}, form({ ...lote, fermentationRunId: "f1" })), servicio: dep.manejo, error: { error: "error_access|forbidden", enviado: {} } },
    { nombre: "endFermentationAction", llamar: () => endFermentationAction({}, form({ ...lote, fermentationRunId: "f1", outputLotCode: "L-2" })), servicio: dep.terminarFermentacion, error: { error: "error_access|forbidden", enviado: { outputLotCode: "L-2" }, enviadoRepetido: { lecturasDeCierre: [] } } },
    // Desde el piloto del 2026-12-10 su rechazo trae además lo que se mandó (`loEnviado`), sin el lote oculto: `abrirProcesoConservaLoEscrito.test.ts`.
    { nombre: "abrirProcesoAction", llamar: () => abrirProcesoAction({}, form({ ...lote, intent: "probar", targetMoisturePct: "11.5", processRecipeVersionId: "v1" })), servicio: dep.abrir, error: { error: "error_access|forbidden", enviado: { intent: "probar", targetMoisturePct: "11.5", processRecipeVersionId: "v1" } } },
    { nombre: "bajarBandejaAction", llamar: () => bajarBandejaAction({}, form({ ...lote, dryingRunTrayId: "t1" })), servicio: dep.bajar, error: { error: "sin_acceso", enviado: {}, enviadoRepetido: { lecturasDeCierre: [] } } },
    // Desde la Tanda 2 su rechazo trae el nombre escrito, sin el proceso ni el lote ocultos: `convertirLibreConservaLoEscrito.test.ts`.
    { nombre: "convertirLibreAction", llamar: () => convertirLibreAction({}, form({ ...lote, lotProcessId: "p1", nombre: "Lavado de la finca" })), servicio: dep.convertir, error: { error: "error_access|forbidden", enviado: { nombre: "Lavado de la finca" } } },
  ];
  // El resultado de una acción que SÍ llegó al final: unas redirigen (el redirect simulado lanza) y otras devuelven su estado. Para el control sólo importa que el servicio fue llamado.
  const hastaElFinal = (llamar: () => Promise<unknown>) => llamar().then(() => undefined, () => undefined);

  it("sin sesión ninguna llega a su servicio: vuelven al login", async () => {
    for (const { nombre, llamar, servicio } of llamadas()) {
      dep.user.mockResolvedValueOnce(null);
      await expect(llamar(), nombre).rejects.toThrow("redirect:/login");
      expect(servicio, `${nombre} llamó a su servicio sin sesión`).not.toHaveBeenCalled();
    }
    // `endDryingFormAction` no tiene estado: su única salida sin sesión es el redirect.
    dep.user.mockResolvedValueOnce(null);
    await expect(endDryingFormAction(form({ ...lote, dryingRunId: "s1", endedOutcome: "target_reached" }))).rejects.toThrow("redirect:/login");
    expect(dep.terminarSecado, "endDryingFormAction llamó a su servicio sin sesión").not.toHaveBeenCalled();
  });

  it("control: con sesión cada una de esas mismas llamadas SÍ llega a su servicio (si no, el «no llega» de arriba no probaba nada)", async () => {
    for (const { nombre, llamar, servicio } of llamadas()) {
      await hastaElFinal(llamar);
      expect(servicio, `${nombre} no llegó a su servicio con sesión`).toHaveBeenCalledTimes(1);
    }
    await hastaElFinal(() => endDryingFormAction(form({ ...lote, dryingRunId: "s1", endedOutcome: "target_reached" })));
    expect(dep.terminarSecado).toHaveBeenCalledTimes(1);
  });

  it("con sesión pero sin permiso: el servicio rechaza, la acción lo dice con su frase y no deja nada hecho (ni revalida, ni sigue)", async () => {
    for (const { nombre, llamar, servicio, error } of llamadas()) {
      servicio.mockRejectedValueOnce(new TraceabilityAccessError("forbidden"));
      vi.mocked(revalidatePath).mockClear();
      await expect(llamar(), `${nombre}: un rechazo de acceso tiene que salir como su frase, no como un 500 ni como un éxito`).resolves.toEqual(error);
      expect(revalidatePath, `${nombre} revalidó la ficha tras un rechazo`).not.toHaveBeenCalled();
    }
  });

  it("control: sin rechazo, esas mismas llamadas terminan —revalidan o redirigen—: la frase de arriba es del rechazo, no de la acción", async () => {
    for (const { nombre, llamar } of llamadas()) {
      vi.mocked(revalidatePath).mockClear();
      const sale = await llamar().then(
        (estado) => ({ estado }),
        (redireccion: Error) => ({ redireccion: redireccion.message }),
      );
      const termino = "redireccion" in sale ? /^redirect:\/(lots\/lote-1|recipes\/)/.test(sale.redireccion) : JSON.stringify(sale.estado) === "{}";
      expect(termino, `${nombre} no terminó con el servicio en verde: ${JSON.stringify(sale)}`).toBe(true);
      expect(revalidatePath, `${nombre} no revalidó tras un éxito`).toHaveBeenCalled();
    }
  });
});
