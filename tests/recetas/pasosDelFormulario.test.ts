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
    // Los seis ejes de catálogo con un valor DISTINTO cada uno: si uno se leyera del campo de al lado, su valor no sería el que se espera. Con
    // `null` en cuatro de ellos (como estaba) tres de esas lecturas cruzadas eran invisibles: null leído de null.
    "pasos[0][estadoFrutoValueId]": "ef-1",
    "pasos[0][oxigenoValueId]": "ox-1",
    "pasos[0][temperaturaValueId]": "tem-1",
    "pasos[0][fuenteMicrobianaValueId]": "fm-1",
    "pasos[0][medioValueId]": "me-1",
    "pasos[0][fisicoValueId]": "fi-1",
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
        stepTypeValueId: "t-ferm", intencion: "fiebre", opcional: true, horasSugeridas: 18, estadoFrutoValueId: "ef-1", mucilagoObjetivo: 0,
        oxigenoValueId: "ox-1", temperaturaValueId: "tem-1", fuenteMicrobianaValueId: "fm-1", medioValueId: "me-1", fisicoValueId: "fi-1", modoSecado: null,
      },
      {
        stepTypeValueId: "t-dry", intencion: null, opcional: false, horasSugeridas: null, estadoFrutoValueId: null, mucilagoObjetivo: null,
        oxigenoValueId: null, temperaturaValueId: null, fuenteMicrobianaValueId: null, medioValueId: null, fisicoValueId: null, modoSecado: "open_patio",
      },
    ]);
    expect(libre?.motivoDeLibre).toBe("no es un lavado");
  });

  it("una fila VACÍA del todo se salta y la que viene después SÍ se lee (AUD-1, hallazgo 4: antes la primera fila sin tipo cortaba el recorrido y lo que seguía desaparecía)", () => {
    const libre = libreDelFormulario(
      formulario({
        processRecipeVersionId: OPCION_LIBRE,
        "pasos[0][stepTypeValueId]": "t-1",
        "pasos[1][stepTypeValueId]": "",
        "pasos[2][stepTypeValueId]": "t-3",
      }),
    );
    expect(libre?.pasos.map((p) => p.stepTypeValueId)).toEqual(["t-1", "t-3"]);
    // Control: «vacía del todo» es TODO en blanco, también lo que no es el tipo (espacios sueltos incluidos).
    const conEspacios = libreDelFormulario(
      formulario({
        processRecipeVersionId: OPCION_LIBRE,
        "pasos[0][stepTypeValueId]": "t-1",
        "pasos[1][stepTypeValueId]": "  ",
        "pasos[1][intencion]": "   ",
        "pasos[1][horasSugeridas]": " ",
        "pasos[1][mucilagoObjetivo]": "",
        "pasos[2][stepTypeValueId]": "t-3",
      }),
    );
    expect(conEspacios?.pasos.map((p) => p.stepTypeValueId)).toEqual(["t-1", "t-3"]);
  });

  it("una fila con ALGO escrito y sin tipo no es vacía: llega al servicio con el tipo en blanco —para que caiga por tipo_de_paso_desconocido— y no desaparece", () => {
    // Un campo cada vez: ninguno cuenta como «vacío». El `0` del mucílago es un valor (un lavado), y la casilla «opcional» marcada también.
    const solos: readonly (readonly [string, string])[] = [
      ["intencion", "fiebre"], ["horasSugeridas", "18"], ["opcional", "on"], ["mucilagoObjetivo", "0"], ["modoSecado", "open_patio"],
      ["estadoFrutoValueId", "ef-1"], ["oxigenoValueId", "ox-1"], ["temperaturaValueId", "tem-1"], ["fuenteMicrobianaValueId", "fm-1"],
      ["medioValueId", "me-1"], ["fisicoValueId", "fi-1"],
    ];
    for (const [campo, valor] of solos) {
      const libre = libreDelFormulario(
        formulario({
          processRecipeVersionId: OPCION_LIBRE,
          "pasos[0][stepTypeValueId]": "t-1",
          "pasos[1][stepTypeValueId]": "",
          [`pasos[1][${campo}]`]: valor,
          "pasos[2][stepTypeValueId]": "t-3",
        }),
      );
      expect(libre?.pasos.map((p) => p.stepTypeValueId), `una fila con sólo «${campo}» y sin tipo desapareció`).toEqual(["t-1", "", "t-3"]);
    }
    // Y la fila sin tipo conserva lo que sí escribió (es lo que el mensaje de error del servicio tendrá delante).
    const conIntencion = libreDelFormulario(formulario({ processRecipeVersionId: OPCION_LIBRE, "pasos[0][intencion]": "sólo esto" }));
    expect(conIntencion?.pasos).toMatchObject([{ stepTypeValueId: "", intencion: "sólo esto" }]);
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

  it("lo que pasa de MAX_PASOS_PLANEADOS llega hasta UNO más, para que el servicio lo rechace con libre_demasiados_pasos: no se corta en silencio (AUD-1, hallazgo 4)", () => {
    const filas = (n: number) => {
      const campos: Record<string, string> = { processRecipeVersionId: OPCION_LIBRE };
      for (let i = 0; i < n; i++) campos[`pasos[${i}][stepTypeValueId]`] = `t-${i}`;
      return campos;
    };
    // Control: exactamente el tope entra entero.
    expect(libreDelFormulario(formulario(filas(MAX_PASOS_PLANEADOS)))?.pasos).toHaveLength(MAX_PASOS_PLANEADOS);
    // La fila siguiente LLEGA (antes desaparecía sin aviso): el servicio es quien dice que son demasiadas.
    expect(libreDelFormulario(formulario(filas(MAX_PASOS_PLANEADOS + 1)))?.pasos).toHaveLength(MAX_PASOS_PLANEADOS + 1);
    // Y no se lee sin fin: con cincuenta de más, el recorrido para en la que pasa el tope.
    expect(libreDelFormulario(formulario(filas(MAX_PASOS_PLANEADOS + 50)))?.pasos).toHaveLength(MAX_PASOS_PLANEADOS + 1);
    // La fila vacía de en medio no gasta el tope (la pantalla puede dejar una): 100 con una vacía entre medias siguen siendo 100.
    const conHueco = filas(MAX_PASOS_PLANEADOS + 1);
    delete conHueco["pasos[3][stepTypeValueId]"];
    expect(libreDelFormulario(formulario(conHueco))?.pasos).toHaveLength(MAX_PASOS_PLANEADOS);
  });

  it("un envío forjado no cuesta lo que no debe: se recorre hasta una cota de índices y de filas, no hasta donde llegue lo que traiga", () => {
    /** El mismo formulario, pero contando cuántas veces se le pregunta por un campo: lo que el análisis le cuesta. */
    const contando = (f: FormData) => {
      const cuenta = { lecturas: 0 };
      const get = f.get.bind(f);
      f.get = (nombre: string) => {
        cuenta.lecturas += 1;
        return get(nombre);
      };
      return cuenta;
    };
    // Doce campos por fila y, como mucho, el doble del tope de índices, más las dos lecturas que no son de una fila (la opción «libre» y el motivo): nada que crezca con
    // lo que traiga el envío.
    const COTA = 12 * 2 * MAX_PASOS_PLANEADOS + 2;

    // (a) Miles de filas llenas: el recorrido para en la que pasa el tope de filas.
    const muchas = formulario({ processRecipeVersionId: OPCION_LIBRE });
    for (let i = 0; i < 5000; i++) muchas.append(`pasos[${i}][stepTypeValueId]`, `t-${i}`);
    const cuentaMuchas = contando(muchas);
    const libreMuchas = libreDelFormulario(muchas);
    // Control: el análisis ve las filas de verdad (si `get` no se llamara, la cota se cumpliría con cero).
    expect(libreMuchas?.pasos, "control: no se leyó el tope más uno").toHaveLength(MAX_PASOS_PLANEADOS + 1);
    expect(cuentaMuchas.lecturas, "control: no se llamó a get").toBeGreaterThan(0);
    expect(cuentaMuchas.lecturas, "miles de filas se leyeron una a una").toBeLessThanOrEqual(COTA);

    // (b) Una fila buena y otra en el índice 10 000 000, casi nada en medio: el recorrido para en la cota de índices, no en la fila lejana (que no se lee).
    const lejos = formulario({ processRecipeVersionId: OPCION_LIBRE, "pasos[0][stepTypeValueId]": "t-0", "pasos[10000000][stepTypeValueId]": "lejos" });
    const cuentaLejos = contando(lejos);
    const libreLejos = libreDelFormulario(lejos);
    expect(libreLejos?.pasos.map((p) => p.stepTypeValueId), "control: la fila buena no se leyó").toEqual(["t-0"]);
    expect(cuentaLejos.lecturas, "el recorrido llegó hasta el índice de la fila lejana").toBeLessThanOrEqual(COTA);
    expect(cuentaLejos.lecturas, "control: no se llamó a get").toBeGreaterThan(0);
  });
});
