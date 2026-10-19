/**
 * Parte 2a, tarea 13 — los componentes de cliente de las pantallas operativas: qué pintan en su primer render.
 * docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md §4.2–§4.4, §5.2 y §5.3.
 *
 * Hermética. `renderToStaticMarkup` da el HTML del primer render, que es donde se decide qué paso viene elegido (la propuesta del avance), qué
 * se pide (el motivo de una desviación es obligatorio, y sólo bajo una receta con pasos) y qué no se enseña (un proceso que quien mira no ve).
 * Cada prueba lleva su control al lado, y el flip-test del plan anota la mutación que la hace caer.
 *
 * **Los textos de los avisos de recepción también se miden aquí** (último `describe`): esta parte los entrega y la pantalla que los pinta es de la parte
 * siguiente. Son CINCO tipos (PE-77/78) y los dos que nacen de una recepción tienen además su forma reducida, la de una recepción que quien mira no ve
 * (`AvisoReducido`, de `paraLasPantallas.ts`: sin id, sin fecha, sin Brix y sin el lado por el que se salió). Lo que esa pantalla le pasa a cada texto
 * es un contrato, y está en la tabla `PARAMETROS` de abajo: la prueba arma cada texto con EXACTAMENTE esos parámetros, en los dos idiomas.
 */
import { readFileSync } from "node:fs";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { TIPOS_DE_PASO, TIPOS_POR_REGISTRO, TRAMOS_DE_MUCILAGO } from "../../lib/recetas/vocabulario";
import type { OpcionesParaPlanear, PasoParaElegir, PasosParaElegir } from "../../lib/recetas/pasosDelFormulario";
import { traductorDePrueba } from "../helpers/traductorDePrueba";

vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("../../app/actions/traceability", () => ({
  recordFermentationInterventionAction: async () => ({}),
  endFermentationAction: async () => ({}),
}));

const { ElegirPaso } = await import("../../app/components/traceability/ElegirPaso");
const { LecturasDeCierre } = await import("../../app/components/traceability/LecturasDeCierre");
const { PasosPlaneados, SelectorDeMucilago } = await import("../../app/components/traceability/PasosPlaneados");
const { ManejoDeFermentacionForm } = await import("../../app/components/traceability/ManejoDeFermentacionForm");
const { TerminarFermentacionForm } = await import("../../app/components/traceability/TerminarFermentacionForm");

const T = es.Traceability as Record<string, string>;

function pintar<P extends object>(componente: ComponentType<P>, props: P): string {
  return renderToStaticMarkup(createElement(componente, props));
}
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** El cuerpo del `<select name="…">`, o `null` si no hay ninguno. */
function selector(html: string, nombre: string): string | null {
  return new RegExp(`<select[^>]*name="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1] ?? null;
}
/** Las opciones de un `<select>`, con su valor, su texto y si viene elegida. */
function opciones(cuerpo: string) {
  return [...cuerpo.matchAll(/<option([^>]*)>([^<]*)<\/option>/g)].map((m) => ({
    valor: /value="([^"]*)"/.exec(m[1]!)?.[1] ?? "",
    elegida: /\bselected\b/.test(m[1]!),
    texto: m[2]!,
  }));
}
/** Los atributos de la etiqueta `<textarea … name="motivoDesviacion">`, o `null`. */
const motivo = (html: string) => /<textarea([^>]*)name="motivoDesviacion"([^>]*)>/.exec(html);

function paso(seq: number, tipo: PasoParaElegir["tipo"], extra: Partial<PasoParaElegir> = {}): PasoParaElegir {
  return { stepId: `paso-${seq}`, seq, tipo, intencion: null, opcional: false, hechos: 0, pendiente: true, ...extra };
}
function datos(extra: Partial<PasosParaElegir> = {}): PasosParaElegir {
  return { visible: true, recetaTienePasos: true, pasos: [], tipos: [{ id: "tipo-lavado", tipo: "washing" }], ...extra };
}

describe("ElegirPaso — el paso de la receta que cumple un registro, o ninguno", () => {
  it("el primer paso pendiente viene elegido, «Ninguno» va al final, y con paso no se pide ni motivo ni tipo", () => {
    const html = pintar(ElegirPaso, {
      idBase: "t",
      declararTipo: true,
      datos: datos({ pasos: [paso(1, "pulping", { pendiente: false, hechos: 1 }), paso(2, "washing", { intencion: "lavar bien", opcional: true })] }),
    });
    const ops = opciones(selector(html, "recipeStepId")!);
    expect(ops.map((o) => o.valor)).toEqual(["paso-1", "paso-2", ""]);
    expect(ops.filter((o) => o.elegida).map((o) => o.valor)).toEqual(["paso-2"]);
    expect(ops[0]!.texto).toContain("1. Despulpado");
    expect(ops[0]!.texto).toContain("ya registrado 1 vez");
    expect(ops[1]!.texto).toContain("2. Lavado · lavar bien · opcional");
    // Con paso elegido, el servicio toma el tipo del paso: ni se ofrece declarar otro ni se pide el motivo de una desviación.
    expect(html).not.toContain('name="stepTypeValueId"');
    expect(motivo(html)).toBeNull();
  });

  it("sin paso pendiente viene «ninguno»: el motivo es obligatorio y se puede declarar el tipo", () => {
    const html = pintar(ElegirPaso, {
      idBase: "t",
      declararTipo: true,
      datos: datos({ pasos: [paso(1, "drying", { pendiente: false, hechos: 2 })], tipos: [{ id: "tipo-secado", tipo: "drying" }] }),
    });
    const ops = opciones(selector(html, "recipeStepId")!);
    expect(ops.filter((o) => o.elegida).map((o) => o.valor)).toEqual([""]);
    expect(motivo(html)?.[0]).toMatch(/\brequired\b/);
    expect(opciones(selector(html, "stepTypeValueId")!).map((o) => o.valor)).toEqual(["", "tipo-secado"]);
  });

  it("una receta con pasos pero ninguno de este tipo: sin selector, con su frase y con el motivo obligatorio", () => {
    const html = pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ recetaTienePasos: true, pasos: [] }) });
    expect(selector(html, "recipeStepId")).toBeNull();
    expect(html).toContain(T.pasoSinPasosDeEsteTipo);
    expect(motivo(html)?.[0]).toMatch(/\brequired\b/);
  });

  it("sin pasos en la receta no se pide nada, y el tipo se puede declarar si el formulario lo ofrece (D6: un proceso viejo sin receta)", () => {
    const conTipo = pintar(ElegirPaso, { idBase: "t", declararTipo: true, datos: datos({ recetaTienePasos: false, pasos: [] }) });
    expect(motivo(conTipo)).toBeNull();
    expect(selector(conTipo, "recipeStepId")).toBeNull();
    expect(opciones(selector(conTipo, "stepTypeValueId")!).map((o) => o.valor)).toEqual(["", "tipo-lavado"]);
    // Control: sin ofrecer el tipo, no queda nada que pintar.
    expect(pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ recetaTienePasos: false, pasos: [] }) })).toBe("");
  });

  it("un proceso que quien mira no ve no enseña sus pasos: sólo el motivo, y no obligatorio", () => {
    const html = pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ visible: false, recetaTienePasos: true, pasos: [] }) });
    expect(selector(html, "recipeStepId")).toBeNull();
    expect(html).toContain(T.pasoRecetaOculta);
    expect(motivo(html)).not.toBeNull();
    expect(motivo(html)?.[0]).not.toMatch(/\brequired\b/);
  });

  it("sin datos no pinta nada", () => {
    expect(pintar(ElegirPaso, { idBase: "t", declararTipo: true, datos: null })).toBe("");
  });

  it("tras un registro correcto vuelve a proponer el SIGUIENTE paso: dos renders seguidos del mismo sitio, y una llave que remonta el selector (revisión del 2026-10-05, R12)", () => {
    // Antes del registro: el 1 está pendiente. Después (la acción redirige a la MISMA página y el componente de cliente no se desmonta): el 1 ya se cumplió una vez y
    // el que sigue es el 2.
    const antes = datos({ pasos: [paso(1, "inoculation"), paso(2, "addition")] });
    const despues = datos({ pasos: [paso(1, "inoculation", { pendiente: false, hechos: 1 }), paso(2, "addition")] });
    const props = (d: PasosParaElegir) => ({ idBase: "t", declararTipo: false, datos: d });
    const elegidos = (d: PasosParaElegir) => opciones(selector(pintar(ElegirPaso, props(d)), "recipeStepId")!).filter((o) => o.elegida).map((o) => o.valor);
    expect(elegidos(antes)).toEqual(["paso-1"]);
    expect(elegidos(despues)).toEqual(["paso-2"]);
    // Un render estático no conserva estado: lo que hace que React REMONTE el selector (y con él su `useState` con la propuesta nueva) es la `key` que el envoltorio, sin
    // hooks, le pone al hijo. Cambia con la propuesta...
    expect(ElegirPaso(props(antes)).key).not.toBe(ElegirPaso(props(despues)).key);
    // ...y con sólo repetir un paso (la propuesta no cambia, lo cumplido sí)...
    const repetido = datos({ pasos: [paso(1, "inoculation", { pendiente: false, hechos: 2 }), paso(2, "addition")] });
    expect(ElegirPaso(props(despues)).key).not.toBe(ElegirPaso(props(repetido)).key);
    // ...y NO cambia con los mismos datos: un re-render que no trae nada nuevo no le quita al operario lo que eligió.
    expect(ElegirPaso(props(antes)).key).toBe(ElegirPaso(props(datos({ pasos: [paso(1, "inoculation"), paso(2, "addition")] }))).key);
  });
});

describe("LecturasDeCierre — las lecturas que motivaron el cierre, diseño §5.3", () => {
  it("una casilla por lectura, con su id como valor y el nombre que leen las tres acciones de cierre", () => {
    const html = pintar(LecturasDeCierre, { idBase: "x", lecturas: [{ id: "m1", etiqueta: "moisture 12 % · 10 mar" }, { id: "m2", etiqueta: "moisture 11 % · 11 mar" }] });
    const casillas = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(casillas).toHaveLength(2);
    for (const [i, id] of ["m1", "m2"].entries()) {
      expect(casillas[i]).toContain('name="lecturasDeCierre"');
      expect(casillas[i]).toContain(`value="${id}"`);
    }
    expect(html).toContain("moisture 12 % · 10 mar");
  });

  it("sin lecturas dice que no hay y no pinta casillas", () => {
    const html = pintar(LecturasDeCierre, { idBase: "x", lecturas: [] });
    expect(html).toContain(T.lecturasDeCierreNinguna);
    expect(html).not.toContain('type="checkbox"');
  });
});

describe("PasosPlaneados — los pasos de la receta Libre", () => {
  const opcionesLibre: OpcionesParaPlanear = {
    tipos: TIPOS_DE_PASO.map((tipo) => ({ id: `id-${tipo}`, tipo })),
    ejes: { estadoFruto: [], oxigeno: [], temperatura: [], fuenteMicrobiana: [], medio: [], fisico: [] },
  };

  it("empieza con UN paso, ofrece los 24 tipos con su rótulo, exige el tipo, y los ejes aparecen al elegirlo", () => {
    const html = pintar(PasosPlaneados, { opciones: opcionesLibre });
    const cuerpo = selector(html, "pasos[0][stepTypeValueId]")!;
    const ops = opciones(cuerpo);
    expect(ops).toHaveLength(TIPOS_DE_PASO.length + 1);
    expect(ops[0]!.valor).toBe("");
    expect(ops.map((o) => o.texto)).toContain("Fermentación");
    expect(new RegExp(`<select[^>]*name="${escapar("pasos[0][stepTypeValueId]")}"[^>]*>`).exec(html)![0]).toMatch(/\brequired\b/);
    expect(html).toContain(T.libreAddStep);
    expect(html).not.toContain('name="pasos[1]'); // un solo paso
    // Sin tipo elegido no hay ejes que pedir: ni siquiera el del oxígeno de una fermentación.
    expect(html).not.toContain('name="pasos[0][oxigenoValueId]"');
  });

  it("el mucílago que queda se elige de seis tramos —no se teclea—: sin declarar, 0 (un lavado), 10, 25, 50, 75 y 100 (un honey)", () => {
    const html = pintar(SelectorDeMucilago, { id: "m", name: "pasos[0][mucilagoObjetivo]", value: "", onChange: () => {} });
    const ops = opciones(selector(html, "pasos[0][mucilagoObjetivo]")!);
    expect(ops.map((o) => o.valor)).toEqual(["", "0", "10", "25", "50", "75", "100"]);
    expect(ops[0]!.texto).toBe(T.pasoSinDeclarar);
    expect(ops[1]!.texto).toBe(T.libreMucilagoTramo_0);
    expect(ops[6]!.texto).toBe(T.libreMucilagoTramo_100);
    expect(ops.filter((o) => o.elegida).map((o) => o.valor)).toEqual([""]);
    // Control: con un tramo elegido, viene elegido ese y sólo ese.
    const conTramo = pintar(SelectorDeMucilago, { id: "m", name: "pasos[0][mucilagoObjetivo]", value: "75", onChange: () => {} });
    expect(opciones(selector(conTramo, "pasos[0][mucilagoObjetivo]")!).filter((o) => o.elegida).map((o) => o.valor)).toEqual(["75"]);
    // Los seis tramos también tienen su texto en inglés (el selector los pide por su clave: sin ella saldría el nombre crudo).
    for (const tramo of TRAMOS_DE_MUCILAGO) {
      expect((en.Traceability as Record<string, string>)[`libreMucilagoTramo_${tramo}`], `falta libreMucilagoTramo_${tramo} en en.json`).toBeTruthy();
    }
  });
});

describe("ManejoDeFermentacionForm — el manejo de una fermentación abierta", () => {
  it("empieza en «Agitación», que no cumple ningún paso: ocho manejos, ni selector de paso ni motivo", () => {
    const html = pintar(ManejoDeFermentacionForm, {
      lotId: "lote-1",
      fermentationRunId: "f1",
      pasos: datos({ pasos: [paso(3, "addition")], tipos: [] }),
    });
    const ops = opciones(selector(html, "interventionType")!);
    expect(ops.map((o) => o.valor)).toEqual(["inoculation", "agitation", "purge", "addition", "sample", "transfer", "termination", "other"]);
    expect(ops.filter((o) => o.elegida).map((o) => o.valor)).toEqual(["agitation"]);
    expect(selector(html, "recipeStepId")).toBeNull();
    expect(motivo(html)).toBeNull();
    // Control: el formulario existe y lleva sus dos ocultos.
    expect(html).toContain('name="fermentationRunId"');
    expect(html).toContain('name="lotId"');
    // Y los dos tipos que sí cumplen un paso son exactamente los de la tabla del diseño.
    expect([...TIPOS_POR_REGISTRO.fermentationIntervention]).toEqual(["inoculation", "addition"]);
  });
});

describe("TerminarFermentacionForm — terminar una fermentación", () => {
  it("lleva las lecturas como casillas, y el lote nuevo viene en «Secado»", () => {
    const html = pintar(TerminarFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", lecturas: [{ id: "m9", etiqueta: "ph 3.9 · 10 mar" }] });
    expect(html).toContain('name="lecturasDeCierre"');
    expect(html).toContain('value="m9"');
    const tipos = opciones(selector(html, "outputLotType")!);
    expect(tipos).toHaveLength(9);
    expect(tipos.filter((o) => o.elegida).map((o) => o.valor)).toEqual(["drying"]);
    expect(html).toContain('name="outputLotCode"');
  });
});

/**
 * Los textos de los avisos de recepción (diseño §4.5; PE-77/78). **El contrato de parámetros** es lo que la pantalla de la parte siguiente le pasa a cada
 * clave; la prueba arma cada texto con esos y sólo esos, en los dos idiomas, porque `intl-messageformat` revienta ante un parámetro que falta: un texto que
 * pidiera `{fecha}` en su forma reducida, o un parámetro con otro nombre en inglés que en español, cae aquí y no en la pantalla de quien mira.
 */
describe("los textos de los avisos de recepción — cinco tipos, y los reducidos no nombran lo que no pueden", () => {
  /** Los tipos, leídos de la fuente del módulo (importarlo traería la base a una prueba hermética: `textosDeLaRecepcion.test.ts` hace lo mismo). */
  const fuente = readFileSync("lib/recetas/recepcion.ts", "utf8");
  const lista = /export const TIPOS_DE_AVISO_DE_RECEPCION = \[([^\]]*)\] as const/.exec(fuente)?.[1] ?? "";
  const TIPOS = [...lista.matchAll(/"(\w+)"/g)].map((m) => m[1]!);

  /** La banda como la arma la pantalla: `forma` dice cuáles de los dos límites existen, y el que no existe viaja en blanco. */
  const BANDA_ENTRE = { forma: "entre", minimo: 18, maximo: 24 };
  const BANDA_SOLO_MINIMO = { forma: "minimo", minimo: 18, maximo: "" };
  const BANDA_SOLO_MAXIMO = { forma: "maximo", minimo: "", maximo: 24 };
  const RECEPCION = "La recepción del 2026-10-03";

  /** Lo que la pantalla le pasa a cada clave. Una clave por tipo (`avisoRecepcion_<tipo>`) y una más por cada reducido (`avisoRecepcionReducido_<tipo>`). */
  const PARAMETROS: Record<string, Record<string, unknown>> = {
    avisoRecepcion_sin_recepcion: {},
    avisoRecepcion_recepcion_sin_brix: { recepcion: RECEPCION, ...BANDA_ENTRE },
    avisoRecepcion_brix_fuera_de_la_banda: { recepcion: RECEPCION, brix: 15.2, lado: "bajo", limite: 18 },
    avisoRecepcion_receta_sin_paso_de_recepcion: {},
    avisoRecepcion_paso_de_recepcion_sin_banda: { seq: 3 },
    avisoRecepcionReducido_recepcion_sin_brix: { ...BANDA_ENTRE },
    avisoRecepcionReducido_brix_fuera_de_la_banda: { ...BANDA_ENTRE },
  };
  const idiomas = [
    ["es", es, traductorDePrueba("Traceability", "es")],
    ["en", en, traductorDePrueba("Traceability", "en")],
  ] as const;

  it("control: la lista de tipos se leyó de la fuente, y son los cinco de PE-77/78", () => {
    expect(TIPOS).toEqual([
      "sin_recepcion",
      "recepcion_sin_brix",
      "brix_fuera_de_la_banda",
      "receta_sin_paso_de_recepcion",
      "paso_de_recepcion_sin_banda",
    ]);
  });

  it("cada tipo de aviso tiene su texto en los dos idiomas, sin enseñar su código, y arma con los parámetros del contrato", () => {
    for (const tipo of TIPOS) {
      const clave = `avisoRecepcion_${tipo}`;
      expect(PARAMETROS, `el contrato de parámetros no dice qué recibe ${clave}`).toHaveProperty(clave);
      for (const [idioma, mensajes, t] of idiomas) {
        const crudo = (mensajes.Traceability as Record<string, string>)[clave];
        expect(crudo, `falta Traceability.${clave} en ${idioma}.json`).toBeTruthy();
        const texto = t(clave, PARAMETROS[clave]);
        expect(texto, `${idioma}: ${clave} enseña el código crudo`).not.toContain(tipo);
        expect(texto, `${idioma}: ${clave} dejó un parámetro sin sustituir`).not.toMatch(/[{}]/);
        expect(texto.length, `${idioma}: ${clave} está vacío`).toBeGreaterThan(20);
      }
    }
  });

  it("recepcion_sin_brix dice la recepción y la banda que la receta pide, sea entre dos límites, de un mínimo o de un máximo", () => {
    for (const [idioma, , t] of idiomas) {
      const entre = t("avisoRecepcion_recepcion_sin_brix", { recepcion: RECEPCION, ...BANDA_ENTRE });
      expect(entre, idioma).toContain(RECEPCION);
      expect(entre, idioma).toContain("18");
      expect(entre, idioma).toContain("24");
      const soloMinimo = t("avisoRecepcion_recepcion_sin_brix", { recepcion: RECEPCION, ...BANDA_SOLO_MINIMO });
      expect(soloMinimo, idioma).toContain("18");
      expect(soloMinimo, idioma).not.toContain("24");
      const soloMaximo = t("avisoRecepcion_recepcion_sin_brix", { recepcion: RECEPCION, ...BANDA_SOLO_MAXIMO });
      expect(soloMaximo, idioma).toContain("24");
      expect(soloMaximo, idioma).not.toContain("18");
    }
  });

  it("brix_fuera_de_la_banda dice el Brix, por qué lado se salió y el límite que cruzó", () => {
    const [, , tEs] = idiomas[0];
    const [, , tEn] = idiomas[1];
    const bajo = { recepcion: RECEPCION, brix: 15.2, lado: "bajo", limite: 18 };
    const alto = { recepcion: RECEPCION, brix: 26.4, lado: "alto", limite: 24 };
    expect(tEs("avisoRecepcion_brix_fuera_de_la_banda", bajo)).toMatch(/15\.2.*mínimo.*18|15,2.*mínimo.*18/);
    expect(tEs("avisoRecepcion_brix_fuera_de_la_banda", alto)).toMatch(/26\.4.*máximo.*24|26,4.*máximo.*24/);
    expect(tEn("avisoRecepcion_brix_fuera_de_la_banda", bajo)).toMatch(/15\.2.*minimum.*18/);
    expect(tEn("avisoRecepcion_brix_fuera_de_la_banda", alto)).toMatch(/26\.4.*maximum.*24/);
    // Control: los dos lados no dicen lo mismo.
    expect(tEs("avisoRecepcion_brix_fuera_de_la_banda", bajo)).not.toBe(tEs("avisoRecepcion_brix_fuera_de_la_banda", alto));
  });

  it("los dos avisos de la receta dicen cuál es el hueco: sin paso de recepción, y qué paso de recepción no trae banda", () => {
    for (const [idioma, , t] of idiomas) {
      const sinPaso = t("avisoRecepcion_receta_sin_paso_de_recepcion");
      const sinBanda = t("avisoRecepcion_paso_de_recepcion_sin_banda", { seq: 3 });
      expect(sinPaso, idioma).not.toBe(sinBanda);
      expect(sinBanda, `${idioma}: el aviso del paso sin banda no dice qué paso es`).toContain("3");
      // Con otro paso, otro número: el `seq` llega al texto y no está escrito a fuego.
      expect(t("avisoRecepcion_paso_de_recepcion_sin_banda", { seq: 7 }), idioma).toContain("7");
      expect(t("avisoRecepcion_paso_de_recepcion_sin_banda", { seq: 7 }), idioma).not.toContain("3");
    }
  });

  it("la forma reducida (una recepción que quien mira no ve) se arma SÓLO con la banda: sin recepción, sin fecha, sin Brix y sin lado", () => {
    for (const tipo of ["recepcion_sin_brix", "brix_fuera_de_la_banda"]) {
      const reducida = `avisoRecepcionReducido_${tipo}`;
      const completa = `avisoRecepcion_${tipo}`;
      for (const [idioma, mensajes, t] of idiomas) {
        expect((mensajes.Traceability as Record<string, string>)[reducida], `falta Traceability.${reducida} en ${idioma}.json`).toBeTruthy();
        // Armada con la banda y nada más: si el texto pidiera otro parámetro, `intl-messageformat` lanzaría.
        const texto = t(reducida, BANDA_ENTRE);
        expect(texto, `${idioma}: ${reducida}`).toContain("18");
        expect(texto, `${idioma}: ${reducida}`).toContain("24");
        expect(texto, `${idioma}: ${reducida} dejó un parámetro sin sustituir`).not.toMatch(/[{}]/);
        // Control: la forma COMPLETA sí pide más que la banda, así que armada igual lanza. Sin esto, «no lanza» no distinguiría una reducida de una completa.
        expect(() => t(completa, BANDA_ENTRE), `${idioma}: ${completa} debería pedir la recepción`).toThrow();
      }
    }
    // Cada forma reducida, además, usa los tres modos de la banda, como la completa.
    for (const [idioma, , t] of idiomas) {
      expect(t("avisoRecepcionReducido_recepcion_sin_brix", BANDA_SOLO_MINIMO), idioma).not.toContain("24");
      expect(t("avisoRecepcionReducido_brix_fuera_de_la_banda", BANDA_SOLO_MAXIMO), idioma).not.toContain("18");
    }
  });

  it("el encabezado y las dos maneras de nombrar la recepción existen y llevan su fecha y su origen", () => {
    for (const [idioma, , t] of idiomas) {
      expect(t("avisoRecepcionHeading"), idioma).toBeTruthy();
      expect(t("avisoRecepcionDeFecha", { fecha: "2026-10-03" }), idioma).toContain("2026-10-03");
      const conOrigen = t("avisoRecepcionDeOrigen", { fecha: "2026-10-03", origen: "Finca Rosina" });
      expect(conOrigen, idioma).toContain("2026-10-03");
      expect(conOrigen, idioma).toContain("Finca Rosina");
    }
  });
});
