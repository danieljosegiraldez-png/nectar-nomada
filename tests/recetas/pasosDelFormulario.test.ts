/**
 * Parte 2a, tarea 13 — lo que las pantallas operativas de la receta con pasos leen del formulario y entre sí.
 * docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md, §4.2–§4.4 (el paso de cada registro), §5.2 (la receta
 * Libre se define antes de ejecutarse) y §5.3 (las lecturas de cierre).
 *
 * Hermética: `lib/recetas/pasosDelFormulario.ts` es pura, así que no hay base ni mock que simular. Cada prueba lleva su CONTROL al
 * lado —el caso que sí se lee— para que un «no llega» no sea un «no miré». Y lleva anotada, en el flip-test del plan, la mutación
 * que la hace caer.
 */
import { describe, expect, it } from "vitest";
import {
  camposDePaso,
  lecturasDelFormulario,
  libreDelFormulario,
  MAX_PASOS_PLANEADOS,
  OPCION_LIBRE,
  pasosDelTipo,
  propuestoEntre,
  resumenDeVersion,
  type PasoParaElegir,
  type PasosParaElegir,
} from "../../lib/recetas/pasosDelFormulario";

function formulario(campos: Record<string, string | readonly string[]>): FormData {
  const f = new FormData();
  for (const [clave, valor] of Object.entries(campos)) {
    for (const v of typeof valor === "string" ? [valor] : valor) f.append(clave, v);
  }
  return f;
}

function paso(seq: number, tipo: PasoParaElegir["tipo"], extra: Partial<PasoParaElegir> = {}): PasoParaElegir {
  return { stepId: `paso-${seq}`, seq, tipo, intencion: null, opcional: false, hechos: 0, pendiente: true, ...extra };
}

describe("propuestoEntre — lo que el avance propone, diseño §4.3", () => {
  it("propone el primer paso PENDIENTE, no el primero de la lista", () => {
    const pasos = [paso(1, "pulping", { pendiente: false, hechos: 1 }), paso(2, "washing"), paso(3, "sanitation")];
    expect(propuestoEntre(pasos)).toBe("paso-2");
  });

  it("si nada queda pendiente no propone nada: hay que repetir un paso o declarar la desviación", () => {
    expect(propuestoEntre([paso(1, "drying", { pendiente: false, hechos: 2 })])).toBeNull();
    // Control: con un pendiente SÍ propone, y una lista vacía no inventa uno.
    expect(propuestoEntre([paso(1, "drying", { pendiente: false }), paso(2, "drying")])).toBe("paso-2");
    expect(propuestoEntre([])).toBeNull();
  });
});

describe("pasosDelTipo — un manejo de fermentación sólo cumple pasos de su propio tipo, diseño §4.1", () => {
  const datos: PasosParaElegir = {
    visible: true,
    recetaTienePasos: true,
    pasos: [paso(1, "inoculation"), paso(2, "addition"), paso(3, "addition", { pendiente: false, hechos: 1 })],
    tipos: [{ id: "t-inoc", tipo: "inoculation" }],
  };

  it("deja sólo los del tipo pedido, conserva lo demás y no ofrece declarar otro tipo", () => {
    const adicion = pasosDelTipo(datos, "addition");
    expect(adicion.pasos.map((p) => p.stepId)).toEqual(["paso-2", "paso-3"]);
    expect(adicion).toMatchObject({ visible: true, recetaTienePasos: true, tipos: [] });
    // Control: otro tipo da otra lista, y uno que la receta no tiene da una vacía (no se cae a «todos»).
    expect(pasosDelTipo(datos, "inoculation").pasos.map((p) => p.stepId)).toEqual(["paso-1"]);
    expect(pasosDelTipo(datos, "pulping").pasos).toEqual([]);
  });
});

describe("camposDePaso — el paso, el tipo y el motivo de un registro", () => {
  it("lleva el paso, el tipo y el motivo, recortados", () => {
    expect(camposDePaso(formulario({ recipeStepId: " paso-2 ", stepTypeValueId: "tipo-1", motivoDesviacion: "  llovió  " }))).toEqual({
      recipeStepId: "paso-2",
      stepTypeValueId: "tipo-1",
      motivoDesviacion: "llovió",
    });
  });

  it("en blanco, o ausente, es null y no una cadena vacía: el servicio distingue «no vino» de «vino vacío»", () => {
    const vacio = { recipeStepId: null, stepTypeValueId: null, motivoDesviacion: null };
    expect(camposDePaso(formulario({}))).toEqual(vacio);
    expect(camposDePaso(formulario({ recipeStepId: "", stepTypeValueId: "  ", motivoDesviacion: "\n" }))).toEqual(vacio);
  });
});

describe("lecturasDelFormulario — las lecturas que motivaron el cierre, diseño §5.3", () => {
  it("devuelve cada lectura marcada una vez, sin blancos, y [] si no se marcó ninguna", () => {
    expect(lecturasDelFormulario(formulario({ lecturasDeCierre: ["m1", " m2 ", "m1", ""] }))).toEqual(["m1", "m2"]);
    // Control: sin la casilla en el envío no hay lecturas, y el campo ajeno no se confunde con ellas.
    expect(lecturasDelFormulario(formulario({ lotId: "lote-1" }))).toEqual([]);
  });
});

describe("libreDelFormulario — la receta Libre se define antes de ejecutarse, diseño §5.2", () => {
  const dosFilas = {
    processRecipeVersionId: OPCION_LIBRE,
    "pasos[0][stepTypeValueId]": "t-ferm",
    "pasos[0][intencion]": " fiebre ",
    "pasos[0][opcional]": "on",
    "pasos[0][horasSugeridas]": "18",
    "pasos[0][oxigenoValueId]": "ox-1",
    "pasos[0][temperaturaValueId]": "tem-1",
    "pasos[0][mucilagoObjetivo]": "0",
    "pasos[1][stepTypeValueId]": "t-dry",
    "pasos[1][modoSecado]": "open_patio",
    "pasos[1][horasSugeridas]": "",
    motivoDeLibre: "  no es un lavado  ",
  };

  it("sin la opción «libre» no hay receta libre, lleguen las filas que lleguen", () => {
    expect(libreDelFormulario(formulario({ ...dosFilas, processRecipeVersionId: "5f1c9a3e-0000-4000-8000-000000000001" }))).toBeNull();
    expect(libreDelFormulario(formulario({ ...dosFilas, processRecipeVersionId: "" }))).toBeNull();
    // Control: con la opción sí.
    expect(libreDelFormulario(formulario(dosFilas))).not.toBeNull();
  });

  it("lee las filas en orden, con sus ejes y sus números (y un 0 de mucílago que queda es un 0 —un lavado—, no una ausencia)", () => {
    const libre = libreDelFormulario(formulario(dosFilas));
    expect(libre?.pasos).toEqual([
      {
        stepTypeValueId: "t-ferm", intencion: "fiebre", opcional: true, horasSugeridas: 18, estadoFrutoValueId: null, mucilagoObjetivo: 0,
        oxigenoValueId: "ox-1", temperaturaValueId: "tem-1", fuenteMicrobianaValueId: null, medioValueId: null, fisicoValueId: null, modoSecado: null,
      },
      {
        stepTypeValueId: "t-dry", intencion: null, opcional: false, horasSugeridas: null, estadoFrutoValueId: null, mucilagoObjetivo: null,
        oxigenoValueId: null, temperaturaValueId: null, fuenteMicrobianaValueId: null, medioValueId: null, fisicoValueId: null, modoSecado: "open_patio",
      },
    ]);
    expect(libre?.motivoDeLibre).toBe("no es un lavado");
  });

  it("se detiene en la primera fila sin tipo: lo que venga después no entra", () => {
    const libre = libreDelFormulario(
      formulario({
        processRecipeVersionId: OPCION_LIBRE,
        "pasos[0][stepTypeValueId]": "t-1",
        "pasos[1][stepTypeValueId]": "",
        "pasos[2][stepTypeValueId]": "t-3",
      }),
    );
    expect(libre?.pasos.map((p) => p.stepTypeValueId)).toEqual(["t-1"]);
  });

  it("un número ilegible llega como NaN, no como null: el servicio lo rechaza en vez de leerlo como «no lo declaró»", () => {
    const libre = libreDelFormulario(
      formulario({
        processRecipeVersionId: OPCION_LIBRE,
        "pasos[0][stepTypeValueId]": "t-1",
        "pasos[0][horasSugeridas]": "abc",
        "pasos[0][mucilagoObjetivo]": "100",
      }),
    );
    expect(Number.isNaN(libre?.pasos[0]?.horasSugeridas)).toBe(true);
    // Control: uno legible llega como número (el 100 es un honey: todo el mucílago queda).
    expect(libre?.pasos[0]?.mucilagoObjetivo).toBe(100);
  });

  it("«opcional» sólo si la casilla vino marcada", () => {
    const libre = libreDelFormulario(
      formulario({
        processRecipeVersionId: OPCION_LIBRE,
        "pasos[0][stepTypeValueId]": "t-1",
        "pasos[0][opcional]": "on",
        "pasos[1][stepTypeValueId]": "t-2",
      }),
    );
    expect(libre?.pasos.map((p) => p.opcional)).toEqual([true, false]);
  });

  it("sin filas la lista queda vacía y sin motivo es null (quien exige pasos planeados es el servicio)", () => {
    expect(libreDelFormulario(formulario({ processRecipeVersionId: OPCION_LIBRE }))).toEqual({ pasos: [], motivoDeLibre: null });
  });

  it("no lee más de MAX_PASOS_PLANEADOS filas aunque el envío traiga más", () => {
    const campos: Record<string, string> = { processRecipeVersionId: OPCION_LIBRE };
    for (let i = 0; i < MAX_PASOS_PLANEADOS + 5; i++) campos[`pasos[${i}][stepTypeValueId]`] = `t-${i}`;
    expect(libreDelFormulario(formulario(campos))?.pasos).toHaveLength(MAX_PASOS_PLANEADOS);
  });
});

describe("resumenDeVersion — lo que un selector de recetas dice de cada versión, tarea 5 (adjudicación I5)", () => {
  it("con pasos dice cuántos pasos tiene, y sin pasos dice cuántos objetivos", () => {
    expect(resumenDeVersion({ _count: { steps: 3 }, targets: [] })).toEqual({ n: 3, sufijo: "stepsCountSuffix" });
    // Control: la misma función, con la respuesta contraria, para una versión de antes de la 2a.
    expect(resumenDeVersion({ _count: { steps: 0 }, targets: [{}, {}] })).toEqual({ n: 2, sufijo: "targetsCountSuffix" });
  });

  it("con pasos las metas no se cuentan —son de sus pasos—, y sin nada dice «0 objetivos», nunca «0 pasos»", () => {
    expect(resumenDeVersion({ _count: { steps: 1 }, targets: [{}, {}, {}] })).toEqual({ n: 1, sufijo: "stepsCountSuffix" });
    expect(resumenDeVersion({ _count: { steps: 0 }, targets: [] })).toEqual({ n: 0, sufijo: "targetsCountSuffix" });
  });
});
