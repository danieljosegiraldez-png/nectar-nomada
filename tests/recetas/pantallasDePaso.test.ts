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
import { createElement, type ComponentType, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi, type Mock } from "vitest";
import type { FilaPlaneada } from "../../app/components/traceability/PasosPlaneados";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { EJES_POR_TIPO_DE_PASO, TIPOS_DE_PASO, TIPOS_POR_REGISTRO, TRAMOS_DE_MUCILAGO, type TipoDePaso } from "../../lib/recetas/vocabulario";
import {
  camposDePaso,
  lecturasDelFormulario,
  libreDelFormulario,
  MAX_PASOS_PLANEADOS,
  OPCION_LIBRE,
  type OpcionesParaPlanear,
  type PasoParaElegir,
  type PasosParaElegir,
} from "../../lib/recetas/pasosDelFormulario";
import { aTexto, campos, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";
import { traductorDePrueba } from "../helpers/traductorDePrueba";

const deps = vi.hoisted(() => ({
  /** A qué acción quedó atado cada `<form>` del último render: `useActionState` la sustituye por una URL (`/__accion/N`) y la recuerda aquí. */
  ligadas: new Map<string, unknown>(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial, vacío). Lo fijan las pruebas del error y lo deshacen al terminar. */
  estado: undefined as { error?: string; enviado?: Record<string, string> } | undefined,
  /**
   * Las dos acciones de los formularios nuevos, DISTINGUIBLES por identidad y por nombre. Antes eran dos `async () => ({})` que nadie comparaba: intercambiar
   * la acción de un formulario con la del otro (misma firma, compila) dejaba las 24 pruebas en verde. Ahora cada formulario tiene que quedar atado a la suya.
   */
  manejo: async function recordFermentationInterventionAction() {
    return {};
  },
  termina: async function endFermentationAction() {
    return {};
  },
  /** La tercera, la de convertir la Libre (Parte E): distinguible de las otras dos por identidad y por nombre, por la misma razón. */
  convierte: async function convertirLibreAction() {
    return {};
  },
  /** La del manejo del proceso (`IntervencionForm`): sólo hace falta para que el formulario se pueda pintar (AUD-1, Parte E, A1); tiene su propio nombre por la misma razón que las otras. */
  registra: async function registrarIntervencionAction() {
    return {};
  },
  /**
   * Lo que `useState` devuelve cuando una prueba llama a un componente CON estado como función, fuera de un render (`conEstado`, abajo): en orden de llamada, el valor que
   * sustituye al inicial (`undefined` = el inicial) y el espía que recibe lo que el componente le pase. `null` = el `useState` real. Es lo que deja medir lo que un render
   * estático no alcanza —el filtro por tipo del manejo, el `onChange` del selector de paso, lo que `poner` escribe— sin jsdom (Tanda 2 de la auditoría del PR-B, A–C).
   */
  estadoManual: null as null | { valores: unknown[]; setters: ((valor: unknown) => void)[]; llamadas: number },
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // Lo único que cambia (como en `componentesHaciaAcciones.test.ts`): en vez de la función que React ata al formulario, una URL que dice a qué acción se ató; y,
    // si una prueba lo pide, el estado de error que esa acción devolvería.
    useActionState: (accion: unknown, inicial: unknown) => {
      const url = `/__accion/${deps.ligadas.size}`;
      deps.ligadas.set(url, accion);
      return [deps.estado ?? inicial, url, false];
    },
    useState: (inicial: unknown) => {
      const manual = deps.estadoManual;
      if (manual === null) return real.useState(inicial);
      const i = manual.llamadas++;
      const sustituto = manual.valores[i];
      const valor = sustituto !== undefined ? sustituto : typeof inicial === "function" ? (inicial as () => unknown)() : inicial;
      return [valor, manual.setters[i] ?? (() => {})];
    },
  };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("../../app/actions/traceability", () => ({
  recordFermentationInterventionAction: deps.manejo,
  endFermentationAction: deps.termina,
  convertirLibreAction: deps.convierte,
  registrarIntervencionAction: deps.registra,
}));

const { ElegirPaso } = await import("../../app/components/traceability/ElegirPaso");
const { LecturasDeCierre } = await import("../../app/components/traceability/LecturasDeCierre");
const { AnadirPasoDeLaLibre, FilaDeLaLibre, filaPlaneadaVacia, PasosPlaneados, SelectorDeMucilago } = await import("../../app/components/traceability/PasosPlaneados");
const { ManejoDeFermentacionForm } = await import("../../app/components/traceability/ManejoDeFermentacionForm");
const { TerminarFermentacionForm } = await import("../../app/components/traceability/TerminarFermentacionForm");
const { ConvertirLibreForm } = await import("../../app/components/traceability/ConvertirLibre");
const { IntervencionForm, PasosYMotivoDeLaLibre } = await import("../../app/components/traceability/ProcesoDelLote");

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

/** Las etiquetas (`<label for="…">`) de un HTML y los `id` de sus controles (`<input>`, `<select>`, `<textarea>`). */
function etiquetasYControles(html: string) {
  return {
    para: [...html.matchAll(/<label\b[^>]*?\sfor="([^"]*)"/g)].map((m) => m[1]!),
    ids: [...html.matchAll(/<(?:input|select|textarea)\b[^>]*?\sid="([^"]*)"/g)].map((m) => m[1]!),
  };
}
/**
 * Cada etiqueta de un HTML apunta al `id` de un control de ESE mismo HTML, y cada una a uno distinto (ronda de arreglo de T13C, hallazgo 4). En un formulario de campo, con el móvil, una
 * etiqueta desligada de su campo no lleva la pulsación al campo —y a un lector de pantalla no le dice qué es—, y nada lo delata: el campo se ve igual y el texto está ahí. `cuantas` es el
 * control del propio análisis: si las etiquetas dejaran de leerse (otro atributo, otro motor de render) el recuento daría cero y todo pasaría vacío.
 */
function exigirEtiquetasLigadas(html: string, cuantas: number) {
  const { para, ids } = etiquetasYControles(html);
  expect(para, `se esperaban ${cuantas} etiquetas`).toHaveLength(cuantas);
  for (const p of para) expect(ids, `la etiqueta for="${p}" no apunta al id de ningún control de su HTML`).toContain(p);
  expect(new Set(para).size, `dos etiquetas apuntan al mismo control: [${para.join(", ")}]`).toBe(para.length);
  expect(new Set(ids).size, `dos controles comparten id: [${ids.join(", ")}]`).toBe(ids.length);
}

/**
 * Cada elemento React del árbol que devuelve un componente al llamarlo COMO FUNCIÓN (sin renderizar a HTML): para alcanzar lo que un HTML no tiene, los manejadores
 * (`onClick`, `onChange`). Sólo vale para un componente que no use hooks de React (`FilaDeLaLibre` recibe su estado por props), o que los use a través de `conEstado`.
 */
function elementosDe(nodo: ReactNode): ReactElement[] {
  if (Array.isArray(nodo)) return nodo.flatMap(elementosDe);
  if (nodo === null || typeof nodo !== "object") return [];
  const elemento = nodo as ReactElement<{ children?: ReactNode }>;
  return [elemento, ...elementosDe(elemento.props?.children)];
}

/**
 * Llama a un componente CON `useState` como función, con el estado PUESTO: `valores[i]` es lo que su `useState` número `i` devuelve en vez del inicial (`undefined` lo deja), y
 * `setters[i]` el espía que recibe lo que el componente le pase. Devuelve el árbol (para `elementosDe`), los espías y cuántos `useState` se llamaron —la fila patrón: si el
 * componente ganara o perdiera un estado, los índices de `valores` dejarían de ser los que la prueba cree—. Sin jsdom ni testing-library: es la forma de medir lo que un
 * render estático no alcanza (Tanda 2 de la auditoría del PR-B: la rama del `<ElegirPaso>` del manejo nunca se pintaba, porque el estado inicial no cumple paso).
 */
function conEstado<P extends object>(componente: (props: P) => ReactNode, props: P, valores: readonly unknown[]) {
  const setters = valores.map(() => vi.fn<(valor: unknown) => void>());
  const manual = { valores: [...valores], setters, llamadas: 0 };
  deps.estadoManual = manual;
  try {
    const arbol = componente(props);
    return { arbol, setters, llamadas: manual.llamadas };
  } finally {
    deps.estadoManual = null;
  }
}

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

  it("un proceso que quien mira no ve no enseña sus pasos: sólo el motivo, y no obligatorio, tenga o no pasos su receta", () => {
    const html = pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ visible: false, recetaTienePasos: true, pasos: [] }) });
    expect(selector(html, "recipeStepId")).toBeNull();
    expect(html).toContain(T.pasoRecetaOculta);
    expect(motivo(html)).not.toBeNull();
    expect(motivo(html)?.[0]).not.toMatch(/\brequired\b/);
    // También cuando su receta no tiene pasos: la pantalla no sabe lo que el servicio hará con un lote que no ve, y deja el motivo (opcional). La primera versión de esta prueba
    // sólo miraba el caso con pasos, y quitar el `|| !visible` de la condición del motivo no la hacía caer (flip de la parte C).
    const sinPasos = pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ visible: false, recetaTienePasos: false, pasos: [] }) });
    expect(sinPasos).toContain(T.pasoRecetaOculta);
    expect(motivo(sinPasos)).not.toBeNull();
    expect(motivo(sinPasos)?.[0]).not.toMatch(/\brequired\b/);
    // Control: el mismo caso VISIBLE (una receta sin pasos que se ve) no pide nada.
    expect(motivo(pintar(ElegirPaso, { idBase: "t", declararTipo: false, datos: datos({ visible: true, recetaTienePasos: false, pasos: [] }) }))).toBeNull();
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

  it("ElegirPaso: elegir otro paso en el desplegable mueve el estado, y el estado es lo que el desplegable muestra —con «Ninguno», el motivo— (medido con el componente llamado con estado)", () => {
    // Ninguna prueba de arriba invoca el `onChange` del select `recipeStepId`: `onChange={() => {}}` —el operario no puede corregir la propuesta— dejaba las 92 en verde
    // (Tanda 2 de la auditoría del PR-B, B). El envoltorio `ElegirPaso` no tiene estado; el que lo tiene es el componente al que pone la llave, y es a ése al que se llama.
    const d = datos({ pasos: [paso(1, "washing"), paso(2, "washing")] });
    const envoltorio = ElegirPaso({ idBase: "t", declararTipo: false, datos: d });
    const ConEstado = envoltorio.type as (p: Parameters<typeof ElegirPaso>[0]) => ReactNode;
    const propsInternas = envoltorio.props as Parameters<typeof ElegirPaso>[0];
    const selectorDe = (arbol: ReactNode) => elementosDe(arbol).find((e) => (e.props as { name?: string }).name === "recipeStepId");
    const pideMotivo = (arbol: ReactNode) => elementosDe(arbol).some((e) => (e.props as { name?: string }).name === "motivoDesviacion");
    const { arbol, setters, llamadas } = conEstado(ConEstado, propsInternas, [undefined]);
    expect(llamadas, "control: el selector tiene exactamente un useState (el paso elegido)").toBe(1);
    const select = selectorDe(arbol);
    expect(select).toBeDefined();
    // Sin estado puesto, el valor es la propuesta: el primer pendiente.
    expect((select!.props as { value: string }).value).toBe("paso-1");
    (select!.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "paso-2" } });
    expect(setters[0]).toHaveBeenCalledTimes(1);
    expect(setters[0]).toHaveBeenCalledWith("paso-2");
    // Y lo que el estado diga es lo que se muestra: con "paso-2", ése y sin motivo; con "" («Ninguno»), ninguno y el motivo.
    const conOtro = conEstado(ConEstado, propsInternas, ["paso-2"]).arbol;
    expect((selectorDe(conOtro)!.props as { value: string }).value).toBe("paso-2");
    expect(pideMotivo(conOtro)).toBe(false);
    const conNinguno = conEstado(ConEstado, propsInternas, [""]).arbol;
    expect((selectorDe(conNinguno)!.props as { value: string }).value).toBe("");
    expect(pideMotivo(conNinguno)).toBe(true);
  });

  it("ElegirPaso: cada etiqueta apunta al id de un control de su mismo HTML (el paso, el tipo declarado y el motivo)", () => {
    // El caso con sus tres campos a la vez: una receta con pasos, ninguno pendiente («Ninguno»), el tipo declarable y con tipos que ofrecer.
    const html = pintar(ElegirPaso, {
      idBase: "t",
      declararTipo: true,
      datos: datos({ pasos: [paso(1, "drying", { pendiente: false, hechos: 1 })], tipos: [{ id: "tipo-secado", tipo: "drying" }] }),
    });
    expect(selector(html, "recipeStepId"), "control: el caso pinta el paso").not.toBeNull();
    expect(selector(html, "stepTypeValueId"), "control: el caso pinta el tipo").not.toBeNull();
    expect(motivo(html), "control: el caso pinta el motivo").not.toBeNull();
    exigirEtiquetasLigadas(html, 3);
  });

  it("ElegirPaso: declarar el tipo sin tipos que ofrecer no pinta el selector del tipo (ni una lista a la que sólo le queda «Sin declarar»)", () => {
    // Sin pasos en la receta y sin tipos: no queda nada que elegir ni que explicar.
    expect(pintar(ElegirPaso, { idBase: "t", declararTipo: true, datos: datos({ recetaTienePasos: false, pasos: [], tipos: [] }) })).toBe("");
    // Con los pasos ya cumplidos («Ninguno»): el motivo sí se pide, y el tipo no se ofrece porque no hay ninguno.
    const pasos = [paso(1, "drying", { pendiente: false, hechos: 1 })];
    const sinTipos = pintar(ElegirPaso, { idBase: "t", declararTipo: true, datos: datos({ pasos, tipos: [] }) });
    expect(motivo(sinTipos)).not.toBeNull();
    expect(selector(sinTipos, "stepTypeValueId")).toBeNull();
    expect(sinTipos).not.toContain('name="stepTypeValueId"');
    // Control: el mismo caso con un tipo que ofrecer sí pinta el selector.
    const conTipo = pintar(ElegirPaso, { idBase: "t", declararTipo: true, datos: datos({ pasos, tipos: [{ id: "tipo-secado", tipo: "drying" }] }) });
    expect(opciones(selector(conTipo, "stepTypeValueId")!).map((o) => o.valor)).toEqual(["", "tipo-secado"]);
  });
});

describe("LecturasDeCierre — las lecturas que motivaron el cierre, diseño §5.3", () => {
  it("una casilla por lectura, con su id como valor y el nombre que leen las tres acciones de cierre", () => {
    const html = pintar(LecturasDeCierre, { idBase: "x", ayuda: "cierre", lecturas: [{ id: "m1", etiqueta: "moisture 12 % · 10 mar" }, { id: "m2", etiqueta: "moisture 11 % · 11 mar" }] });
    const casillas = [...html.matchAll(/<input[^>]*type="checkbox"[^>]*>/g)].map((m) => m[0]);
    expect(casillas).toHaveLength(2);
    for (const [i, id] of ["m1", "m2"].entries()) {
      expect(casillas[i]).toContain('name="lecturasDeCierre"');
      expect(casillas[i]).toContain(`value="${id}"`);
    }
    expect(html).toContain("moisture 12 % · 10 mar");
  });

  it("la ayuda dice la verdad de cada puerta: al terminar una corrida, que lo marcado se propone como fin; en un manejo, que no propone ningún fin (AUD-1, W1)", () => {
    // `lecturasDeCierreHelp` decía «al convertir una receta Libre sólo se proponen como fin las lecturas marcadas»; para un MANEJO eso engaña: la marca de un manejo nunca propone un
    // fin (`proponerFines` en `lib/recetas/convertir.ts`: un manejo no tiene serie propia, y su lectura vuelve en `sinDireccion`). El componente recibe qué ayuda pintar.
    const lecturas = [{ id: "m1", etiqueta: "moisture 12 % · 10 mar" }];
    const cierre = pintar(LecturasDeCierre, { idBase: "x", ayuda: "cierre", lecturas });
    const manejo = pintar(LecturasDeCierre, { idBase: "x", ayuda: "manejo", lecturas });
    // Cada variante pinta SU texto y no el de la otra.
    expect(cierre).toContain(T.lecturasDeCierreHelp);
    expect(cierre).not.toContain(T.lecturasDeCierreManejoHelp);
    expect(manejo).toContain(T.lecturasDeCierreManejoHelp);
    expect(manejo).not.toContain(T.lecturasDeCierreHelp);
    // Y lo que cada texto promete es cierto: las puertas que terminan una corrida conservan la suya; la del manejo dice que no propone fin.
    expect(T.lecturasDeCierreHelp).toMatch(/se proponen como fin/);
    expect(T.lecturasDeCierreManejoHelp).toMatch(/no proponen ning[uú]n fin/);
    expect(T.lecturasDeCierreManejoHelp, "la ayuda del manejo promete un fin").not.toMatch(/se proponen como fin/);
    const EN = en.Traceability as Record<string, string>;
    expect(EN.lecturasDeCierreHelp).toMatch(/proposed as an end condition/);
    expect(EN.lecturasDeCierreManejoHelp).toMatch(/do not propose any end/);
    expect(EN.lecturasDeCierreManejoHelp, "la ayuda del manejo promete un fin").not.toMatch(/proposed as an end condition/);
    // Las dos hablan de guardarse con el registro (lo que SÍ pasa con una lectura marcada en un manejo).
    expect(T.lecturasDeCierreManejoHelp).toMatch(/Quedan guardadas con el registro/);
    expect(EN.lecturasDeCierreManejoHelp).toMatch(/saved with the record/);
  });

  it("sin lecturas dice que no hay y no pinta casillas", () => {
    const html = pintar(LecturasDeCierre, { idBase: "x", ayuda: "cierre", lecturas: [] });
    expect(html).toContain(T.lecturasDeCierreNinguna);
    expect(html).not.toContain('type="checkbox"');
  });

  it("LecturasDeCierre: cada etiqueta apunta a la casilla de SU lectura y lleva su texto", () => {
    const lecturas = [{ id: "m1", etiqueta: "moisture 12 % · 10 mar" }, { id: "m2", etiqueta: "moisture 11 % · 11 mar" }];
    const html = pintar(LecturasDeCierre, { idBase: "x", ayuda: "cierre", lecturas });
    exigirEtiquetasLigadas(html, 2);
    // No basta con que apunten a ALGUNA casilla: la etiqueta de una lectura tiene que ser la de la casilla con su valor (dos lecturas con las etiquetas cruzadas se marcarían al revés).
    for (const l of lecturas) {
      const casilla = campos(html, "lecturasDeCierre").find((c) => c.includes(`value="${l.id}"`));
      expect(casilla, `no hay casilla para ${l.id}`).toBeDefined();
      const id = /\sid="([^"]*)"/.exec(casilla!)?.[1];
      expect(id, `la casilla de ${l.id} no lleva id`).toBeDefined();
      const etiqueta = new RegExp(`<label\\b[^>]*\\sfor="${escapar(id!)}"[^>]*>([\\s\\S]*?)</label>`).exec(html);
      expect(etiqueta, `ninguna etiqueta apunta a la casilla de ${l.id}`).not.toBeNull();
      expect(aTexto(etiqueta![1]!)).toBe(l.etiqueta);
    }
  });
});

const opcionesLibre: OpcionesParaPlanear = {
  tipos: TIPOS_DE_PASO.map((tipo) => ({ id: `id-${tipo}`, tipo })),
  ejes: { estadoFruto: [], oxigeno: [], temperatura: [], fuenteMicrobiana: [], medio: [], fisico: [] },
};

describe("PasosPlaneados — los pasos de la receta Libre", () => {
  it("empieza con UN paso, ofrece los 24 tipos con su rótulo, exige el tipo, y sin tipo elegido no hay ejes que pedir", () => {
    const html = pintar(PasosPlaneados, { opciones: opcionesLibre });
    const cuerpo = selector(html, "pasos[0][stepTypeValueId]")!;
    const ops = opciones(cuerpo);
    expect(ops).toHaveLength(TIPOS_DE_PASO.length + 1);
    expect(ops[0]!.valor).toBe("");
    expect(ops.map((o) => o.texto)).toContain("Fermentación");
    expect(new RegExp(`<select[^>]*name="${escapar("pasos[0][stepTypeValueId]")}"[^>]*>`).exec(html)![0]).toMatch(/\brequired\b/);
    expect(html).toContain(T.libreAddStep);
    expect(html).not.toContain('name="pasos[1]'); // un solo paso
    // Con un solo paso no hay nada que quitar: dejar la lista sin pasos no es una Libre.
    expect(html).not.toContain(T.libreRemoveStep);
    // Sin tipo elegido no hay ejes que pedir: ni siquiera el del oxígeno de una fermentación o el mucílago de un lavado. **Lo que ocurre AL elegir el tipo es de React y un
    // render estático no lo alcanza** (no hay forma de elegirlo antes del primer render): que cada eje tenga su campo y su rótulo lo ata `tests/arquitectura/pantallas-de-paso.test.ts`.
    expect(html).not.toContain('name="pasos[0][oxigenoValueId]"');
    expect(html).not.toContain('name="pasos[0][mucilagoObjetivo]"');
    // Los tres campos que NO dependen del tipo sí están, con el nombre de fila que lee `libreDelFormulario` (la ida y vuelta de abajo los ata a su lector).
    for (const campo of ["horasSugeridas", "intencion", "opcional"]) expect(html).toContain(`name="pasos[0][${campo}]"`);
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

  it("el botón «Añadir paso» se desactiva al llegar a MAX_PASOS_PLANEADOS y dice por qué, en los dos idiomas (AUD-1, hallazgo 4)", () => {
    // La pantalla añadía filas sin tope y el servidor cortaba: la fila 101 desaparecía sin aviso. El tope es el mismo número que el del servicio (se importa, no se copia).
    const botonDe = (html: string) => /<button\b[^>]*>/.exec(html)?.[0] ?? "";
    // Control: con una fila menos que el tope el botón sirve y no hay frase.
    const casiLleno = pintar(AnadirPasoDeLaLibre, { cuantas: MAX_PASOS_PLANEADOS - 1, anadir: () => {} });
    expect(botonDe(casiLleno), "control: no hay botón").toContain("type=\"button\"");
    expect(botonDe(casiLleno), "el botón está desactivado con una fila de margen").not.toMatch(/\bdisabled\b/);
    expect(casiLleno).toContain(T.libreAddStep);
    expect(casiLleno).not.toContain(traductorDePrueba("Traceability")("libreAddStepMax", { max: MAX_PASOS_PLANEADOS }));
    // En el tope: desactivado, y la frase con el número que el servicio hace cumplir.
    const lleno = pintar(AnadirPasoDeLaLibre, { cuantas: MAX_PASOS_PLANEADOS, anadir: () => {} });
    expect(botonDe(lleno), "el botón sigue activo en el tope").toMatch(/\bdisabled\b/);
    expect(lleno).toContain(traductorDePrueba("Traceability")("libreAddStepMax", { max: MAX_PASOS_PLANEADOS }));
    expect(traductorDePrueba("Traceability")("libreAddStepMax", { max: MAX_PASOS_PLANEADOS })).toContain(String(MAX_PASOS_PLANEADOS));
    // Los dos idiomas traen la frase (la misma clave y el mismo parámetro).
    expect(traductorDePrueba("Traceability", "en")("libreAddStepMax", { max: MAX_PASOS_PLANEADOS })).toContain(String(MAX_PASOS_PLANEADOS));
    // Por encima del tope (un estado imposible, pero la pantalla no debe fiarse): también desactivado.
    expect(botonDe(pintar(AnadirPasoDeLaLibre, { cuantas: MAX_PASOS_PLANEADOS + 1, anadir: () => {} }))).toMatch(/\bdisabled\b/);
    // Y el primer render de la pantalla (una fila) lo tiene activo.
    const primero = pintar(PasosPlaneados, { opciones: opcionesLibre });
    expect(botonDe(primero.slice(primero.lastIndexOf("<button"))), "control: el primer render no trae el botón de añadir al final").toContain(T.libreAddStep === "" ? "" : "type=\"button\"");
    expect(botonDe(primero.slice(primero.lastIndexOf("<button")))).not.toMatch(/\bdisabled\b/);
  });

  it("PasosPlaneados le pasa al botón cuántas filas hay, y el tope es el que se importa (no hay un 100 escrito en la pantalla)", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/PasosPlaneados.tsx", "utf8"));
    expect(fuente, "el botón no recibe filas.length").toMatch(/<AnadirPasoDeLaLibre[^>]*cuantas=\{filas\.length\}/);
    expect(fuente, "la pantalla no importa MAX_PASOS_PLANEADOS").toMatch(/import\s*\{[^}]*\bMAX_PASOS_PLANEADOS\b[^}]*\}\s*from\s*"[^"]*pasosDelFormulario"/);
    expect(fuente, "la pantalla declara su propio tope").not.toMatch(/\bconst\s+MAX_PASOS_PLANEADOS\s*=/);
    expect(fuente, "la pantalla lleva un tope escrito a mano").not.toMatch(/length\s*>=?\s*\d{2,}/);
  });

  it("PasosPlaneados: cada etiqueta de la fila apunta al id de un control de su mismo HTML (tipo, horas, intención y «opcional»)", () => {
    // Las etiquetas de los ejes (oxígeno, mucílago…) sólo existen tras elegir el tipo de la fila, y un primer render no puede elegirlo (límite dicho arriba): estas cuatro son las
    // que hay antes de tocar nada.
    exigirEtiquetasLigadas(pintar(PasosPlaneados, { opciones: opcionesLibre }), 4);
  });
});

/**
 * `FilaDeLaLibre` — una fila de la receta Libre YA con su tipo elegido (Parte 2a, tarea 13, commit 4; RULING T13C-1 (2)).
 *
 * **Por qué existe esta sección.** Un primer render de `PasosPlaneados` empieza con una fila sin tipo, y no hay forma de elegirlo antes de pintar: lo que la fila pide
 * AL elegir el tipo —qué ejes salen, con qué nombre de campo, con qué etiqueta, y qué hace su botón de quitar— no lo veía nadie (el límite que dice la sección de arriba).
 * La fila se sacó a su propio componente, que recibe su estado por props, y aquí se pinta con el tipo ya elegido. El cableado entre `PasosPlaneados` y cada fila (que le dé
 * SU índice) lo ata el guardia de fuente `tests/arquitectura/pantallas-de-paso.test.ts`.
 *
 * El nombre de campo de cada eje se escribe aquí a mano (`CAMPO_DEL_EJE`) y no se lee del componente: si se leyera de él, una fila que mandara el eje de oxígeno con el
 * nombre del medio coincidiría consigo misma.
 */
describe("FilaDeLaLibre — lo que una fila de la Libre pide según el tipo que eligió, y con el nombre de SU fila", () => {
  /** Eje del vocabulario → el campo con que se escribe en el formulario (los que lee `libreDelFormulario`) y la clave de estado de la fila que lo guarda. */
  const CAMPO_DEL_EJE = {
    estadoFruto: { campo: "estadoFrutoValueId", estado: "estadoFruto" },
    mucilagoObjetivo: { campo: "mucilagoObjetivo", estado: "mucilago" },
    oxigeno: { campo: "oxigenoValueId", estado: "oxigeno" },
    temperatura: { campo: "temperaturaValueId", estado: "temperatura" },
    fuenteMicrobiana: { campo: "fuenteMicrobianaValueId", estado: "fuenteMicrobiana" },
    medio: { campo: "medioValueId", estado: "medio" },
    fisico: { campo: "fisicoValueId", estado: "fisico" },
    modoSecado: { campo: "modoSecado", estado: "modoSecado" },
  } as const;
  type EjeConCampo = keyof typeof CAMPO_DEL_EJE;
  const EJES = Object.keys(CAMPO_DEL_EJE) as EjeConCampo[];

  type PropsDeLaFila = Parameters<typeof FilaDeLaLibre>[0];
  const sinPoner = () => {};
  const filaDe = (tipo: TipoDePaso | "", extra: Record<string, unknown> = {}) => ({ ...filaPlaneadaVacia(7), tipo: tipo === "" ? "" : `id-${tipo}`, ...extra });
  const propsDe = (tipo: TipoDePaso | "", { indice = 0, hayVarias = false, extra = {} }: { indice?: number; hayVarias?: boolean; extra?: Record<string, unknown> } = {}): PropsDeLaFila => ({
    fila: filaDe(tipo, extra),
    indice,
    opciones: opcionesLibre,
    hayVarias,
    poner: sinPoner,
    quitar: sinPoner,
  });
  const pintarFila = (tipo: TipoDePaso | "", opciones: Parameters<typeof propsDe>[1] = {}) => pintar(FilaDeLaLibre, propsDe(tipo, opciones));
  /** Los ejes cuyo campo, con el índice de ESA fila, aparece en el HTML. */
  const ejesPintados = (html: string, indice = 0) => EJES.filter((e) => html.includes(`name="pasos[${indice}][${CAMPO_DEL_EJE[e].campo}]"`)).sort();
  const esperados = (tipo: TipoDePaso) => EJES_POR_TIPO_DE_PASO[tipo].filter((e): e is EjeConCampo => e !== "adiciones").sort();

  it("cada tipo de paso pide exactamente los ejes que el vocabulario dice que le aplican, y ninguno de los de otro tipo", () => {
    const conjuntos = new Set<string>();
    for (const tipo of TIPOS_DE_PASO) {
      const pintados = ejesPintados(pintarFila(tipo));
      expect(pintados, `el tipo ${tipo} pide otros ejes que los suyos`).toEqual(esperados(tipo));
      conjuntos.add(pintados.join(","));
    }
    // Control del propio análisis: la comparación no pasa porque todos los tipos den lo mismo (ni todos nada) — hay varios conjuntos distintos.
    expect(conjuntos.size).toBeGreaterThanOrEqual(6);
    // Las cuatro filas que más importan, escritas a mano y no leídas de la tabla que usa el componente.
    expect(ejesPintados(pintarFila("fermentation"))).toEqual(["estadoFruto", "fisico", "fuenteMicrobiana", "oxigeno", "temperatura"]);
    expect(ejesPintados(pintarFila("washing"))).toEqual(["estadoFruto", "medio", "mucilagoObjetivo"]);
    expect(ejesPintados(pintarFila("drying"))).toEqual(["estadoFruto", "modoSecado"]);
    expect(ejesPintados(pintarFila("reception"))).toEqual([]);
    // Y una fila sin tipo elegido no pide ningún eje.
    expect(ejesPintados(pintarFila(""))).toEqual([]);
  });

  it("el mucílago de un lavado se elige de los seis tramos, y un secado ofrece los modos de secado: los dos ejes que no son de catálogo", () => {
    const lavado = pintarFila("washing");
    expect(opciones(selector(lavado, "pasos[0][mucilagoObjetivo]")!).map((o) => o.valor)).toEqual(["", ...TRAMOS_DE_MUCILAGO.map(String)]);
    const secado = pintarFila("drying");
    const modos = opciones(selector(secado, "pasos[0][modoSecado]")!);
    expect(modos[0]!.valor).toBe("");
    expect(modos.length).toBeGreaterThan(2);
    // Control: la fermentación no pide ni uno ni otro.
    const fermentacion = pintarFila("fermentation");
    expect(selector(fermentacion, "pasos[0][mucilagoObjetivo]")).toBeNull();
    expect(selector(fermentacion, "pasos[0][modoSecado]")).toBeNull();
  });

  it("todos los campos de la fila llevan el ÍNDICE de la fila que la pinta: la tercera fila es pasos[2][…] y no pasos[0][…]", () => {
    const nombres = (html: string) => [...html.matchAll(/\sname="([^"]*)"/g)].map((m) => m[1]!);
    const deLaTercera = nombres(pintarFila("fermentation", { indice: 2 }));
    expect(deLaTercera.length).toBeGreaterThanOrEqual(8);
    for (const n of deLaTercera) expect(n, `un campo de la tercera fila no lleva su índice: ${n}`).toMatch(/^pasos\[2\]\[\w+\]$/);
    // Control: la primera fila usa el 0, y el nombre de cada campo es el MISMO salvo el índice.
    const dePrimera = nombres(pintarFila("fermentation", { indice: 0 }));
    expect(dePrimera.map((n) => n.replace("pasos[0]", "pasos[2]"))).toEqual(deLaTercera);
  });

  it("cada etiqueta de un eje apunta al control de SU eje —el oxígeno al del oxígeno, no al del medio—, y todas las etiquetas de la fila apuntan a un control de su HTML", () => {
    for (const tipo of ["fermentation", "washing", "drying"] as const) {
      const html = pintarFila(tipo);
      exigirEtiquetasLigadas(html, 4 + esperados(tipo).length);
      for (const eje of esperados(tipo)) {
        const rotulo = T[`libreEje_${eje}`]!;
        const etiqueta = new RegExp(`<label\\b[^>]*\\sfor="([^"]*)"[^>]*>${escapar(rotulo)}</label>`).exec(html);
        expect(etiqueta, `no hay etiqueta «${rotulo}» para el eje ${eje} del tipo ${tipo}`).not.toBeNull();
        const control = new RegExp(`<(?:input|select)\\b[^>]*\\sid="${escapar(etiqueta![1]!)}"[^>]*>`).exec(html);
        expect(control, `la etiqueta «${rotulo}» no apunta a ningún control`).not.toBeNull();
        expect(control![0], `la etiqueta «${rotulo}» apunta al control de otro eje`).toContain(`name="pasos[0][${CAMPO_DEL_EJE[eje].campo}]"`);
      }
    }
  });

  it("el botón de quitar sólo está si hay más de una fila, y quita ESA fila (por su clave)", () => {
    // Con una sola fila no hay nada que quitar: dejar la lista sin pasos no es una Libre.
    expect(pintarFila("fermentation", { hayVarias: false })).not.toContain(T.libreRemoveStep);
    expect(pintarFila("fermentation", { hayVarias: true })).toContain(T.libreRemoveStep);
    // El botón llama a `quitar` con la clave de SU fila. Se llama al componente como la función que es y se recorre el árbol que devuelve.
    const quitar = vi.fn();
    const arbol = FilaDeLaLibre({ ...propsDe("fermentation", { indice: 4, hayVarias: true }), quitar });
    const boton = elementosDe(arbol).find((e) => e.type === "button");
    expect(boton, "la fila no tiene botón de quitar").toBeDefined();
    (boton!.props as { onClick: () => void }).onClick();
    expect(quitar).toHaveBeenCalledTimes(1);
    expect(quitar).toHaveBeenCalledWith(7);
    // Control: sin más filas, el árbol no tiene ese botón.
    expect(elementosDe(FilaDeLaLibre({ ...propsDe("fermentation"), quitar })).find((e) => e.type === "button")).toBeUndefined();
  });

  it("cada control escribe la clave de estado de SU eje y muestra el valor de esa clave: ni el oxígeno guarda en el medio ni el medio muestra el oxígeno", () => {
    const poner = vi.fn();
    const props: PropsDeLaFila = { ...propsDe("fermentation", { indice: 1 }), poner };
    const arbol = elementosDe(FilaDeLaLibre(props));
    const porNombre = (nombre: string) => arbol.find((e) => (e.props as { name?: string }).name === nombre);
    // Cada eje de la fermentación (y los tres campos que no dependen del tipo): al cambiar, llama a `poner(clave, SU clave de estado, el valor)`.
    for (const eje of esperados("fermentation")) {
      const { campo, estado } = CAMPO_DEL_EJE[eje];
      const control = porNombre(`pasos[1][${campo}]`);
      expect(control, `no hay control para ${campo}`).toBeDefined();
      poner.mockClear();
      (control!.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "valor-x" } });
      expect(poner, `el control de ${campo} no escribió en ${estado}`).toHaveBeenCalledWith(7, estado, "valor-x");
    }
    for (const [campo, estado] of [["stepTypeValueId", "tipo"], ["horasSugeridas", "horas"], ["intencion", "intencion"]] as const) {
      const control = porNombre(`pasos[1][${campo}]`);
      expect(control, `no hay control para ${campo}`).toBeDefined();
      poner.mockClear();
      (control!.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "valor-y" } });
      expect(poner, `el control de ${campo} no escribió en ${estado}`).toHaveBeenCalledWith(7, estado, "valor-y");
    }
    // «Opcional» es una casilla: escribe el booleano marcado.
    poner.mockClear();
    (porNombre("pasos[1][opcional]")!.props as { onChange: (e: { target: { checked: boolean } }) => void }).onChange({ target: { checked: true } });
    expect(poner).toHaveBeenCalledWith(7, "opcional", true);
    // Los dos ejes que no son de catálogo: el mucílago de un lavado (su selector entrega el valor, no un evento) y el modo de un secado.
    const lavado = elementosDe(FilaDeLaLibre({ ...propsDe("washing", { indice: 1 }), poner }));
    poner.mockClear();
    (lavado.find((e) => (e.props as { name?: string }).name === "pasos[1][mucilagoObjetivo]")!.props as { onChange: (v: string) => void }).onChange("25");
    expect(poner).toHaveBeenCalledWith(7, "mucilago", "25");
    const secado = elementosDe(FilaDeLaLibre({ ...propsDe("drying", { indice: 1 }), poner }));
    poner.mockClear();
    (secado.find((e) => (e.props as { name?: string }).name === "pasos[1][modoSecado]")!.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "open_patio" } });
    expect(poner).toHaveBeenCalledWith(7, "modoSecado", "open_patio");

    // Lo que se muestra sale de la MISMA clave: cada eje, con un valor distinto en su clave, trae elegido el suyo en su control.
    const valores = { estadoFruto: "ef", oxigeno: "ox", temperatura: "te", fuenteMicrobiana: "fm", fisico: "fi" } as const;
    const opcionesConValores: OpcionesParaPlanear = {
      tipos: opcionesLibre.tipos,
      ejes: {
        estadoFruto: [{ id: "ef", label: "A" }],
        oxigeno: [{ id: "ox", label: "B" }],
        temperatura: [{ id: "te", label: "C" }],
        fuenteMicrobiana: [{ id: "fm", label: "D" }],
        medio: [{ id: "me", label: "E" }],
        fisico: [{ id: "fi", label: "F" }],
      },
    };
    const html = pintar(FilaDeLaLibre, { ...propsDe("fermentation", { extra: valores }), opciones: opcionesConValores });
    for (const [eje, id] of Object.entries(valores)) {
      const { campo } = CAMPO_DEL_EJE[eje as EjeConCampo];
      expect(opciones(selector(html, `pasos[0][${campo}]`)!).filter((o) => o.elegida).map((o) => o.valor), `el control de ${campo} no muestra su valor`).toEqual([id]);
    }
  });
});

/**
 * `PasosPlaneados` — el ESTADO de las filas de la Libre, medido llamando al componente como función con `conEstado` (Tanda 2 de la auditoría del PR-B, C). El guardia de
 * fuente (`tests/arquitectura/pantallas-de-paso.test.ts`) ata que `quitar` filtre por clave y que `poner` y `quitar` se PASEN a cada fila; lo que `poner` escribe —en qué fila
 * y en qué campo— y lo que `anadir` añade no lo ataba nadie: `f.clave === clave` → `!==` en `poner` (escribir en todas las filas MENOS la editada) dejaba las 92 pruebas en verde.
 * Los setters reciben funciones de actualización; la prueba las aplica a las filas que puso y mira lo que devuelven.
 */
describe("PasosPlaneados — lo que sus manejadores hacen con el estado: poner escribe en la fila de SU clave, anadir añade con la clave siguiente, quitar quita por clave", () => {
  const filas = [filaPlaneadaVacia(0), filaPlaneadaVacia(1), filaPlaneadaVacia(2)];
  /** El árbol de `PasosPlaneados` con TRES filas y el contador en 3, y sus dos setters espiados (`setFilas`, `setSiguiente`). */
  function tresFilas() {
    const { arbol, setters, llamadas } = conEstado(PasosPlaneados, { opciones: opcionesLibre }, [filas, 3]);
    expect(llamadas, "control: PasosPlaneados tiene exactamente dos useState (las filas y el contador)").toBe(2);
    const pintadas = elementosDe(arbol).filter((e) => e.type === FilaDeLaLibre);
    expect(pintadas.map((e) => e.key)).toEqual(["0", "1", "2"]);
    const anadir = elementosDe(arbol).find((e) => e.type === AnadirPasoDeLaLibre);
    expect(anadir, "no hay <AnadirPasoDeLaLibre>").toBeDefined();
    return { pintadas, setFilas: setters[0]!, setSiguiente: setters[1]!, anadir: anadir!.props as { anadir: () => void; cuantas: number } };
  }
  /** La ÚLTIMA función de actualización que recibió un setter (un setter que recibiera un valor y no una función también cae aquí). */
  function ultimoActualizador<F>(setter: Mock<(valor: unknown) => void>): F {
    const llamada = setter.mock.calls.at(-1);
    expect(llamada, "el setter no se llamó").toBeDefined();
    expect(typeof llamada![0], "el setter recibe una función de actualización, no un valor").toBe("function");
    return llamada![0] as F;
  }
  type Actualizador = (fs: FilaPlaneada[]) => FilaPlaneada[];

  it("poner(clave, campo, valor) escribe ESE campo en la fila de ESA clave y devuelve las demás filas intactas (los mismos objetos); una clave que no existe no cambia nada", () => {
    const { pintadas, setFilas } = tresFilas();
    const { poner } = pintadas[1]!.props as { poner: (clave: number, campo: "intencion", valor: string) => void };
    poner(1, "intencion", "lavar bien");
    expect(setFilas).toHaveBeenCalledTimes(1);
    const despues = ultimoActualizador<Actualizador>(setFilas)(filas);
    expect(despues.map((f) => f.intencion)).toEqual(["", "lavar bien", ""]);
    expect(despues[1]).toEqual({ ...filas[1]!, intencion: "lavar bien" });
    expect(despues[0]).toBe(filas[0]);
    expect(despues[2]).toBe(filas[2]);
    // Control: se escribe por CLAVE, no por índice —la clave 7 no es de ninguna fila—.
    poner(7, "intencion", "nadie");
    expect(ultimoActualizador<Actualizador>(setFilas)(filas)).toEqual(filas);
  });

  it("quitar(clave) quita la fila de ESA clave y ninguna otra; anadir añade UNA fila vacía con la clave del contador, conserva las demás y avanza el contador", () => {
    const { pintadas, setFilas, setSiguiente, anadir } = tresFilas();
    const { quitar } = pintadas[1]!.props as { quitar: (clave: number) => void };
    quitar(1);
    expect(ultimoActualizador<Actualizador>(setFilas)(filas).map((f) => f.clave)).toEqual([0, 2]);
    expect(anadir.cuantas).toBe(3);
    anadir.anadir();
    const conUnaMas = ultimoActualizador<Actualizador>(setFilas)(filas);
    expect(conUnaMas.map((f) => f.clave)).toEqual([0, 1, 2, 3]);
    expect(conUnaMas[3]).toEqual(filaPlaneadaVacia(3));
    expect(conUnaMas.slice(0, 3)).toEqual(filas);
    expect(ultimoActualizador<(n: number) => number>(setSiguiente)(3)).toBe(4);
  });
});

/**
 * `PasosYMotivoDeLaLibre` — lo que elegir «Libre» en el formulario de abrir un proceso despliega (diseño §5.2; ronda de arreglo de T13D, hallazgo 1).
 *
 * **Por qué existe esta sección.** El primer render de `AbrirProcesoForm` empieza con el desplegable de receta en blanco, y no hay forma de elegir «Libre» antes de pintar: lo
 * que la elección despliega —los pasos planeados y el motivo— no lo veía ninguna prueba, y renombrar el campo del motivo (`motivoDeLibre`, el que lee `libreDelFormulario`) o
 * apagar la condición del despliegue dejaba las 3.779 pruebas en verde. Lo que se despliega salió a su propio componente, sin estado propio (recibe la elección y el motivo por
 * props), y aquí se pinta ya con «Libre» elegida. Que `AbrirProcesoForm` le dé SU elección y SU motivo y que su desplegable la mueva es cableado, y lo ata el guardia de fuente
 * `tests/arquitectura/pantallas-de-paso.test.ts`: **el estado en sí (elegir, escribir) no se prueba renderizando; no hay jsdom ni testing-library.**
 */
describe("PasosYMotivoDeLaLibre — lo que «Libre» despliega al abrir un proceso: los pasos planeados y el motivo, y nada con otra receta", () => {
  type PropsDeLaLibre = Parameters<typeof PasosYMotivoDeLaLibre>[0];
  const sinMotivo = () => {};
  const propsDeLaLibre = (extra: Partial<PropsDeLaLibre> = {}): PropsDeLaLibre => ({ seleccionada: OPCION_LIBRE, libre: opcionesLibre, motivo: "", onMotivo: sinMotivo, ...extra });
  /** El `<textarea … name="motivoDeLibre">` y su contenido, o `null`. */
  const textareaDelMotivo = (html: string) => /<textarea([^>]*)name="motivoDeLibre"([^>]*)>([\s\S]*?)<\/textarea>/.exec(html);

  it("con «Libre» elegida despliega los pasos planeados (su primera fila) y el motivo, opcional y con su etiqueta apuntando a él", () => {
    const html = pintar(PasosYMotivoDeLaLibre, propsDeLaLibre());
    expect(html).toContain(T.libreStepsHeading);
    expect(html).toContain('name="pasos[0][stepTypeValueId]"');
    expect(html).toContain(T.libreAddStep);
    const motivoDeLibre = textareaDelMotivo(html);
    expect(motivoDeLibre, "no hay un campo name=\"motivoDeLibre\"").not.toBeNull();
    // Opcional: sólo lo pide el servicio, y sólo si la Libre se parece a una publicada (su rechazo dice cuál).
    expect(motivoDeLibre![0]).not.toMatch(/\brequired\b/);
    expect(html).toContain(T.libreMotivoLabel);
    expect(html).toContain(T.libreMotivoHelp);
    // 4 etiquetas de la primera fila (tipo, horas, intención, «opcional») + la del motivo: cada una apunta al id de un control de ESTE html.
    exigirEtiquetasLigadas(html, 5);
  });

  it("con cualquier otra receta elegida —ninguna, una publicada— o sin la opción «Libre», no despliega nada", () => {
    for (const [caso, props] of [
      ["ninguna elegida", propsDeLaLibre({ seleccionada: "" })],
      ["una receta publicada", propsDeLaLibre({ seleccionada: "version-1" })],
      ["la opción «Libre» no se ofrece (libre es null)", propsDeLaLibre({ libre: null })],
    ] as const) {
      const html = pintar(PasosYMotivoDeLaLibre, props);
      expect(html, caso).toBe("");
      expect(textareaDelMotivo(html), caso).toBeNull();
    }
    // Control, la respuesta contraria: el mismo componente con «Libre» elegida sí despliega ambas cosas.
    const conLibre = pintar(PasosYMotivoDeLaLibre, propsDeLaLibre());
    expect(conLibre).not.toBe("");
    expect(textareaDelMotivo(conLibre)).not.toBeNull();
  });

  it("el motivo es un campo CONTROLADO: muestra el que recibe por props y, al escribir, lo entrega a quien lo guarda", () => {
    const html = pintar(PasosYMotivoDeLaLibre, propsDeLaLibre({ motivo: "fermenta en saco, no en tanque" }));
    expect(textareaDelMotivo(html)![3]).toBe("fermenta en saco, no en tanque");
    // Control: sin motivo, el campo viene vacío.
    expect(textareaDelMotivo(pintar(PasosYMotivoDeLaLibre, propsDeLaLibre()))![3]).toBe("");
    // El manejador: se llama al componente como la función que es (no usa hooks propios) y se recorre el árbol que devuelve.
    const onMotivo = vi.fn();
    const campo = elementosDe(PasosYMotivoDeLaLibre(propsDeLaLibre({ onMotivo }))).find((e) => (e.props as { name?: string }).name === "motivoDeLibre");
    expect(campo, "el árbol de la Libre no tiene el campo del motivo").toBeDefined();
    (campo!.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "otro motivo" } });
    expect(onMotivo).toHaveBeenCalledTimes(1);
    expect(onMotivo).toHaveBeenCalledWith("otro motivo");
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

  it("con «Inoculación» o «Adición» elegidas aparece el selector de paso, filtrado a los pasos de ESE tipo, sin declarar tipo y con la llave del tipo; con «Agitación» no aparece (medido con el estado puesto, no con el inicial)", () => {
    // La prueba de arriba renderiza con el estado inicial —`agitation`, que no cumple paso— y la rama del `<ElegirPaso>` nunca se pintaba: `.includes(tipo + "x")` (ningún
    // manejo ofrece paso; todo cae en desviación) y `datos={pasos}` (el selector enseña pasos de otro tipo) dejaban las 92 pruebas en verde (Tanda 2 de la auditoría del PR-B, A).
    const pasos = datos({ pasos: [paso(1, "inoculation"), paso(2, "addition"), paso(3, "inoculation")], tipos: [] });
    const props = { lotId: "lote-1", fermentationRunId: "f1", pasos };
    const conElTipo = (tipo: string) => {
      // Los `useState` en orden de llamada: los dos de `useVueltaDeLaAccion` (lo visto y la vuelta), el del tipo y el de la vuelta con la que se repuso el tipo
      // (Tanda 3 del arreglo «un formulario rechazado se vacía»: `fermentacionConservaLoEscrito.test.ts`). Sólo se pone el tipo.
      const { arbol, setters, llamadas } = conEstado(ManejoDeFermentacionForm, props, [undefined, undefined, tipo]);
      expect(llamadas, "control: el formulario tiene exactamente cuatro useState (la vuelta, que son dos; el tipo; la vuelta del tipo)").toBe(4);
      const elegir = elementosDe(arbol).find((e) => e.type === ElegirPaso);
      const tipoSelect = elementosDe(arbol).find((e) => (e.props as { name?: string }).name === "interventionType");
      expect(tipoSelect, "no hay selector de tipo").toBeDefined();
      return { elegir, setTipo: setters[2]!, tipoSelect: tipoSelect! };
    };
    for (const [tipo, suyos] of [["inoculation", ["paso-1", "paso-3"]], ["addition", ["paso-2"]]] as const) {
      const { elegir } = conElTipo(tipo);
      expect(elegir, `con ${tipo} no hay <ElegirPaso>`).toBeDefined();
      expect(elegir!.key).toBe(tipo);
      const p = elegir!.props as { idBase: string; datos: PasosParaElegir | null; declararTipo: boolean };
      expect(p.idBase).toBe("mf");
      expect(p.declararTipo).toBe(false);
      expect(p.datos?.pasos.map((x) => x.stepId), `con ${tipo} el selector no enseña sólo los pasos de ${tipo}`).toEqual([...suyos]);
      expect(p.datos?.recetaTienePasos).toBe(true);
    }
    // Control, la respuesta contraria: agitar no cumple paso y no pinta el selector.
    expect(conElTipo("agitation").elegir).toBeUndefined();
    // Y el desplegable de tipo mueve el estado: elegir «Adición» llama al setter con "addition".
    const { setTipo, tipoSelect } = conElTipo("agitation");
    (tipoSelect.props as { onChange: (e: { target: { value: string } }) => void }).onChange({ target: { value: "addition" } });
    expect(setTipo).toHaveBeenCalledWith("addition");
  });

  it("tras un rechazo, lo enviado sólo llega al selector de paso mientras el tipo sigue siendo el que se envió: si el operario cambia de tipo, el selector nace como si no hubiera rechazo", () => {
    // Una adición «sin paso» con su motivo, rechazada; el operario cambia entonces el desplegable a «Inoculación». El tipo es estado de React FUERA del `<form>` y un render
    // estático no lo cambia: se pone, como en la prueba de arriba. `ElegirPaso` se remonta por su `key={tipo}`; con lo enviado nacería en «Ninguno» y con el motivo de la otra
    // desviación (§4.4), y registraría una desviación donde el avance propone el paso pendiente de inoculación (§4.3). Revisión independiente de la Tanda 3, hallazgo 3.
    const pasos = datos({ pasos: [paso(1, "inoculation"), paso(2, "addition"), paso(3, "addition")], tipos: [] });
    const props = { lotId: "lote-1", fermentationRunId: "f1", pasos };
    const rechazo = { error: "x", enviado: { interventionType: "addition", recipeStepId: "", motivoDesviacion: "se añadió antes de tiempo" } };
    /** El selector de paso que el formulario pinta con ese tipo puesto y ese estado de la acción, tal cual lo ve el operario: se pinta el `<ElegirPaso>` con las props que recibe. */
    const selectorCon = (tipo: string, estado: typeof deps.estado): string => {
      deps.estado = estado;
      try {
        const { arbol, llamadas } = conEstado(ManejoDeFermentacionForm, props, [undefined, undefined, tipo]);
        expect(llamadas, "control: el formulario tiene exactamente cuatro useState (el tipo es el tercero)").toBe(4);
        const elegir = elementosDe(arbol).find((e) => e.type === ElegirPaso);
        expect(elegir, `con ${tipo} no hay <ElegirPaso>`).toBeDefined();
        return pintar(ElegirPaso, elegir!.props as Parameters<typeof ElegirPaso>[0]);
      } finally {
        deps.estado = undefined;
      }
    };
    const elegidas = (html: string) => opciones(selector(html, "recipeStepId")!).filter((o) => o.elegida).map((o) => o.valor);
    const textoDelMotivo = (html: string) => /<textarea\b[^>]*name="motivoDesviacion"[^>]*>([\s\S]*?)<\/textarea>/.exec(html)?.[1] ?? null;

    // Control, la respuesta contraria: con el tipo que se envió, lo enviado SÍ llega —«Ninguno» elegido y su motivo—. Sin esto «no llega nada» pasaría por un arreglo.
    const delMismoTipo = selectorCon("addition", rechazo);
    expect(elegidas(delMismoTipo)).toEqual([""]);
    expect(textoDelMotivo(delMismoTipo)).toBe("se añadió antes de tiempo");
    // Con otro tipo, no: el paso pendiente de inoculación viene elegido y no hay motivo que pedir.
    const delOtroTipo = selectorCon("inoculation", rechazo);
    expect(elegidas(delOtroTipo)).toEqual(["paso-1"]);
    expect(textoDelMotivo(delOtroTipo)).toBeNull();
    // Y es EXACTAMENTE lo que pinta ese tipo cuando no hubo ningún rechazo.
    expect(delOtroTipo).toBe(selectorCon("inoculation", undefined));
  });

  it("ManejoDeFermentacionForm: su etiqueta apunta al id de su control", () => {
    exigirEtiquetasLigadas(pintar(ManejoDeFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", pasos: datos({ pasos: [paso(3, "addition")], tipos: [] }) }), 1);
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

  it("TerminarFermentacionForm: cada etiqueta apunta al id de un control de su mismo HTML (los cuatro campos y la casilla de la lectura)", () => {
    exigirEtiquetasLigadas(pintar(TerminarFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", lecturas: [{ id: "m9", etiqueta: "ph 3.9 · 10 mar" }] }), 5);
  });
});

describe("ConvertirLibreForm — convertir la Libre de un proceso terminado en una receta, diseño §5.3", () => {
  it("pide el nombre de la receta nueva —obligatorio— y lleva el proceso y el lote ocultos", () => {
    const html = pintar(ConvertirLibreForm, { lotProcessId: "proc-9", lotId: "lote-1" });
    const nombre = /<input([^>]*)name="nombre"([^>]*)>/.exec(html);
    expect(nombre?.[0]).toMatch(/\brequired\b/);
    expect(html).toContain('name="lotProcessId"');
    expect(html).toContain('value="proc-9"');
    expect(html).toContain('name="lotId"');
    expect(html).toContain(T.convertirLibreHeading);
    expect(html).toContain(T.convertirLibreHelp);
    expect(html).toContain(T.convertirLibreNombreLabel);
    expect(html).toContain(T.convertirLibreButton);
    // Control: es un formulario con su botón de envío, y en el primer render no pinta ningún error.
    expect(html).toMatch(/<button[^>]*type="submit"/);
    expect(html).not.toContain('role="alert"');
  });

  it("ConvertirLibreForm: la etiqueta del nombre apunta al id de su control, y cada proceso tiene el suyo", () => {
    exigirEtiquetasLigadas(pintar(ConvertirLibreForm, { lotProcessId: "proc-9", lotId: "lote-1" }), 1);
    // El id del campo lleva el del proceso: dos formularios en una página (una cadena con dos procesos) no repetirían id.
    const idDelNombre = (proceso: string) => /<input[^>]*\bid="([^"]*)"[^>]*name="nombre"/.exec(pintar(ConvertirLibreForm, { lotProcessId: proceso, lotId: "lote-1" }))?.[1];
    expect(idDelNombre("proc-9"), "el campo del nombre no lleva id").toBeTruthy();
    expect(idDelNombre("proc-9")).not.toBe(idDelNombre("proc-10"));
  });

  it("la ayuda no promete un fin para lo que se marcó en un manejo: sólo las lecturas de una corrida lo proponen, en es y en en", () => {
    // `convertirLibre` mide la dirección de una lectura contra la serie de su CORRIDA; un manejo del proceso no tiene serie propia, así que su lectura marcada NUNCA se vuelve un fin
    // (sale en `sinDireccion`: `tests/recetas/convertir.test.ts`, «Sin serie propia no hay dirección»). Una ayuda que dijera lo contrario le enseñaría al operario a marcar para nada.
    const ayudas = [
      ["es", (es.Traceability as Record<string, string>).convertirLibreHelp, /manejo/i, /no proponen ningún fin/i],
      ["en", (en.Traceability as Record<string, string>).convertirLibreHelp, /handling/i, /propose no end/i],
    ] as const;
    for (const [idioma, texto, manejo, sinFin] of ayudas) {
      expect(texto, `${idioma}: la ayuda no nombra el manejo`).toMatch(manejo);
      expect(texto, `${idioma}: la ayuda no dice que lo marcado en un manejo no propone ningún fin`).toMatch(sinFin);
    }
  });
});

/**
 * **Ida y vuelta.** Las pruebas de arriba miran lo que cada componente pinta; ésta, que lo que MANDA es lo que sus lectores del `FormData` entienden. Se pinta el componente, se arma el
 * `FormData` de su HTML como lo haría un navegador (`formDataDeHtml`, con sus propias pruebas) y se le da a `camposDePaso`, `lecturasDelFormulario` o `libreDelFormulario`, o se compara
 * con los `formData.get(…)` de la acción. Un campo que el componente mande con otro nombre que el que su lector lee cae aquí; mirar el nombre en el HTML, escrito a mano en la prueba,
 * no lo vería. (Es lo que `componentesDelEditor.test.ts` hace para el editor, con el mismo ayudante.)
 */
describe("ida y vuelta — lo que cada formulario manda es lo que sus lectores del FormData leen", () => {
  const dentroDeUnFormulario = <P extends object>(componente: ComponentType<P>, props: P) =>
    renderToStaticMarkup(createElement("form", null, createElement(componente, props)));
  const delSitio = (ruta: string) => readFileSync(ruta, "utf8");
  /** La función de la acción, de su firma al cierre de su llave (`}` a la izquierda). */
  const cuerpoDe = (fuente: string, firma: string): string => {
    const i = fuente.indexOf(firma);
    if (i < 0) throw new Error(`no encuentro «${firma}»: la prueba quedó ciega`);
    return fuente.slice(i, fuente.indexOf("\n}\n", i));
  };

  it("ElegirPaso: el paso propuesto llega como recipeStepId; sin paso llegan el motivo y el tipo declarado, con los nombres que lee camposDePaso", () => {
    const conPropuesta = dentroDeUnFormulario(ElegirPaso, {
      idBase: "t",
      declararTipo: true,
      datos: datos({ pasos: [paso(1, "pulping", { pendiente: false, hechos: 1 }), paso(2, "washing")] }),
    });
    expect(camposDePaso(formDataDeHtml(conPropuesta))).toEqual({ recipeStepId: "paso-2", stepTypeValueId: null, motivoDesviacion: null });

    const sinPropuesta = dentroDeUnFormulario(ElegirPaso, {
      idBase: "t",
      declararTipo: true,
      datos: datos({ pasos: [paso(1, "drying", { pendiente: false, hechos: 2 })], tipos: [{ id: "tipo-secado", tipo: "drying" }] }),
    });
    expect(camposDePaso(formDataDeHtml(sinPropuesta, 0, { motivoDesviacion: "se acabó el agua", stepTypeValueId: "Secado" }))).toEqual({
      recipeStepId: null,
      stepTypeValueId: "tipo-secado",
      motivoDesviacion: "se acabó el agua",
    });
    // Control: sin tocar nada, «ninguno» llega como ausencia y no como un texto vacío que el servicio leería como un valor.
    expect(camposDePaso(formDataDeHtml(sinPropuesta))).toEqual({ recipeStepId: null, stepTypeValueId: null, motivoDesviacion: null });
  });

  it("LecturasDeCierre: ninguna casilla viene marcada, y el nombre de cada una es el que lee lecturasDelFormulario", () => {
    const html = dentroDeUnFormulario(LecturasDeCierre, { idBase: "x", ayuda: "cierre", lecturas: [{ id: "m1", etiqueta: "a" }, { id: "m2", etiqueta: "b" }] });
    // Un navegador no manda una casilla sin marcar: si algo viniera marcado de antemano, saldría aquí (§5.3: nunca se deduce nada de una lectura que nadie marcó).
    expect([...formDataDeHtml(html).keys()]).toEqual([]);
    const nombres = [...new Set(campos(html).map((c) => /name="([^"]*)"/.exec(c)![1]!))];
    expect(nombres).toHaveLength(1);
    const marcadas = new FormData();
    for (const id of ["m1", "m2", "m1"]) marcadas.append(nombres[0]!, id);
    expect(lecturasDelFormulario(marcadas)).toEqual(["m1", "m2"]);
    // Control: con otro nombre no llega nada.
    const otro = new FormData();
    otro.append("lecturas", "m1");
    expect(lecturasDelFormulario(otro)).toEqual([]);
  });

  it("PasosPlaneados: la fila que se manda es la que lee libreDelFormulario, y sin elegir el tipo no hay fila", () => {
    const html = dentroDeUnFormulario(PasosPlaneados, { opciones: opcionesLibre });
    const mandado = formDataDeHtml(html, 0, { "pasos[0][stepTypeValueId]": "Fermentación", "pasos[0][intencion]": "dejar fermentar", "pasos[0][horasSugeridas]": "18" });
    mandado.set("processRecipeVersionId", OPCION_LIBRE);
    expect(libreDelFormulario(mandado)).toEqual({
      pasos: [expect.objectContaining({ stepTypeValueId: "id-fermentation", intencion: "dejar fermentar", horasSugeridas: 18, opcional: false })],
      motivoDeLibre: null,
    });
    // Controles: sin tipo la fila no cuenta, y sin «Libre» elegida en el desplegable de receta no hay Libre.
    const sinTipo = formDataDeHtml(html);
    sinTipo.set("processRecipeVersionId", OPCION_LIBRE);
    expect(libreDelFormulario(sinTipo)?.pasos).toEqual([]);
    expect(libreDelFormulario(formDataDeHtml(html, 0, { "pasos[0][stepTypeValueId]": "Fermentación" }))).toBeNull();
  });

  it("PasosYMotivoDeLaLibre: el motivo que se escribe llega con el nombre que lee libreDelFormulario, junto a los pasos, y sólo si «Libre» está elegida en el desplegable de receta", () => {
    const html = dentroDeUnFormulario(PasosYMotivoDeLaLibre, { seleccionada: OPCION_LIBRE, libre: opcionesLibre, motivo: "fermenta en saco, no en tanque", onMotivo: () => {} });
    const mandado = formDataDeHtml(html, 0, { "pasos[0][stepTypeValueId]": "Fermentación" });
    mandado.set("processRecipeVersionId", OPCION_LIBRE);
    expect(libreDelFormulario(mandado)).toEqual({
      pasos: [expect.objectContaining({ stepTypeValueId: "id-fermentation" })],
      motivoDeLibre: "fermenta en saco, no en tanque",
    });
    // Control: con otra receta elegida en el desplegable no hay Libre aunque se haya escrito un motivo (el parser sólo la lee con «libre»).
    const otraReceta = formDataDeHtml(html, 0, { "pasos[0][stepTypeValueId]": "Fermentación" });
    otraReceta.set("processRecipeVersionId", "version-1");
    expect(libreDelFormulario(otraReceta)).toBeNull();
  });

  it("TerminarFermentacionForm manda justo los campos que endFermentationAction lee, y ManejoDeFermentacionForm los de recordFermentationInterventionAction", () => {
    const acciones = delSitio("app/actions/traceability.ts");
    const termina = formDataDeHtml(pintar(TerminarFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", lecturas: [] }), 0, {
      outputLotCode: "F1-S",
      quantity: "10",
      unit: "kg",
    });
    expect(Object.fromEntries(termina)).toEqual({ lotId: "lote-1", fermentationRunId: "f1", outputLotCode: "F1-S", outputLotType: "drying", quantity: "10", unit: "kg" });
    const lee = cuerpoDe(acciones, "export async function endFermentationAction(");
    for (const campo of termina.keys()) expect(lee, `endFermentationAction no lee «${campo}»`).toContain(`formData.get("${campo}")`);

    const maneja = formDataDeHtml(pintar(ManejoDeFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", pasos: datos({ pasos: [], tipos: [] }) }));
    expect(Object.fromEntries(maneja)).toEqual({ lotId: "lote-1", fermentationRunId: "f1", interventionType: "agitation" });
    const leeManejo = cuerpoDe(acciones, "export async function recordFermentationInterventionAction(");
    for (const campo of maneja.keys()) expect(leeManejo, `recordFermentationInterventionAction no lee «${campo}»`).toContain(`formData.get("${campo}")`);
    // Control del análisis: un campo que ninguna de las dos acciones lee no aparece en su cuerpo.
    expect(lee).not.toContain('formData.get("noExiste")');
  });

  /**
   * Tilda una casilla como lo haría el operario: `renderToStaticMarkup` no marca ninguna, y `formDataDeHtml` no sabe «elegir» una casilla. Se pone `checked` en la etiqueta de ESA casilla,
   * donde esté en el html, y es `formDataDeHtml` quien decide si queda dentro del `<form>` que se envía. Lanza si no hay exactamente una casilla con ese nombre y valor: una prueba que
   * «marca» lo que no existe pasaría con la casilla en cualquier sitio. Va por `split`/`join`, sin interpretar el reemplazo.
   */
  const tildar = (html: string, nombre: string, valor: string): string => {
    const casillas = [...html.matchAll(/<input\b[^>]*\btype="checkbox"[^>]*>/g)].map((m) => m[0]).filter((c) => c.includes(`name="${nombre}"`) && c.includes(`value="${valor}"`));
    if (casillas.length !== 1) throw new Error(`hay ${casillas.length} casillas «${nombre}»=«${valor}» y se esperaba una: la prueba quedó ciega`);
    return html.split(casillas[0]!).join(casillas[0]!.replace(/\s*\/?>$/, ' checked=""/>'));
  };

  it("control del análisis: tildar pone la marca en la casilla pedida y en ninguna otra, y lanza ante una casilla que no existe o que se repite", () => {
    const html = dentroDeUnFormulario(LecturasDeCierre, { idBase: "x", ayuda: "manejo", lecturas: [{ id: "m1", etiqueta: "a" }, { id: "m2", etiqueta: "b" }] });
    expect(lecturasDelFormulario(formDataDeHtml(html))).toEqual([]);
    expect(lecturasDelFormulario(formDataDeHtml(tildar(html, "lecturasDeCierre", "m2")))).toEqual(["m2"]);
    expect(lecturasDelFormulario(formDataDeHtml(tildar(tildar(html, "lecturasDeCierre", "m1"), "lecturasDeCierre", "m2")))).toEqual(["m1", "m2"]);
    expect(() => tildar(html, "lecturasDeCierre", "m9")).toThrow(/ciega/);
    expect(() => tildar(html, "otroNombre", "m1")).toThrow(/ciega/);
    expect(() => tildar(html + html, "lecturasDeCierre", "m1")).toThrow(/ciega/);
  });

  it("IntervencionForm (el manejo del proceso): las casillas de las lecturas viajan DENTRO del formulario —lo que se tilda llega a lecturasDelFormulario—, junto al proceso, el lote y el «cómo» (AUD-1, Parte E, A1)", () => {
    // Sin esta prueba, sacar `<LecturasDeCierre>` del `<form>` (antes o después de su cierre) dejaba toda la suite en verde (revisión de la Parte E, mutante A1): ninguna pintaba este formulario a un `FormData`, y la de la
    // página busca las casillas en TODO su html. Las lecturas marcadas no viajarían con el envío y no habría ningún error: la acción leería `[]`.
    const lecturas = [
      { id: "m1", etiqueta: "temperature 27 C · 2026-03-02 10:30" },
      { id: "m2", etiqueta: "temperature 24 C · 2026-03-01 09:00" },
    ];
    const html = pintar(IntervencionForm, { lotProcessId: "proc-9", lotId: "lote-1", opciones: [{ id: "cat-1", label: "Lavado" }], paso: null, lecturas });
    // Control: las dos casillas están pintadas y ninguna viene marcada de antemano (§5.3: nunca se deduce nada de una lectura que nadie marcó).
    expect([...html.matchAll(/type="checkbox"/g)]).toHaveLength(2);
    expect(lecturasDelFormulario(formDataDeHtml(html, 0, { catalogValueId: "Lavado" }))).toEqual([]);
    // El operario tilda la primera: llega, y sólo ella.
    const una = formDataDeHtml(tildar(html, "lecturasDeCierre", "m1"), 0, { catalogValueId: "Lavado" });
    expect(lecturasDelFormulario(una), "la casilla tildada no viaja con el envío del formulario del manejo").toEqual(["m1"]);
    // Tilda las dos: llegan las dos, en el orden en que se pintan.
    const dos = formDataDeHtml(tildar(tildar(html, "lecturasDeCierre", "m2"), "lecturasDeCierre", "m1"), 0, { catalogValueId: "Lavado" });
    expect(lecturasDelFormulario(dos)).toEqual(["m1", "m2"]);
    // Y con ellas viaja lo demás que lee la acción: el proceso, el lote y el «cómo» elegido (por su rótulo).
    expect(una.get("lotProcessId")).toBe("proc-9");
    expect(una.get("lotId")).toBe("lote-1");
    expect(una.get("catalogValueId")).toBe("cat-1");
    const lee = cuerpoDe(delSitio("app/actions/traceability.ts"), "export async function registrarIntervencionAction(");
    for (const campo of una.keys()) expect(lee, `registrarIntervencionAction no lee «${campo}»`).toContain(campo === "lecturasDeCierre" ? "lecturasDelFormulario(formData)" : `formData.get("${campo}")`);
    // La ayuda que acompaña a esas casillas es la del manejo —la marca se guarda con el registro pero no propone ningún fin al convertir—, y no la de cierre, que lo promete (AUD-1, W1).
    expect(html).toContain(T.lecturasDeCierreManejoHelp);
    expect(html).not.toContain(T.lecturasDeCierreHelp);
    expect(T.lecturasDeCierreManejoHelp).not.toMatch(/se proponen como fin/);
  });

  it("ConvertirLibreForm: el proceso, el lote y el nombre viajan DENTRO del formulario, con los nombres que lee convertirLibreAction (AUD-1, Parte E, A2 y A3)", () => {
    // Sacar el oculto `lotProcessId` (o el campo del nombre) del `<form>` no lo veía nada: las pruebas de arriba buscan `name="lotProcessId"` en cualquier parte del html, y el servidor
    // devolvería `proceso_no_encontrado` o `nombre_requerido` ante un operario que sí rellenó el nombre.
    const html = pintar(ConvertirLibreForm, { lotProcessId: "proc-9", lotId: "lote-1" });
    const mandado = formDataDeHtml(html, 0, { nombre: "Lavado de la finca, 2026" });
    expect(Object.fromEntries(mandado)).toEqual({ lotProcessId: "proc-9", lotId: "lote-1", nombre: "Lavado de la finca, 2026" });
    const lee = cuerpoDe(delSitio("app/actions/traceability.ts"), "export async function convertirLibreAction(");
    for (const campo of mandado.keys()) expect(lee, `convertirLibreAction no lee «${campo}»`).toContain(`formData.get("${campo}")`);
    // Control: el id del oculto sale del proceso que recibe el componente, no de un valor fijo.
    expect(formDataDeHtml(pintar(ConvertirLibreForm, { lotProcessId: "proc-10", lotId: "lote-2" }), 0, { nombre: "x" }).get("lotProcessId")).toBe("proc-10");
    // Control: sin teclear nada, el nombre llega vacío (no ausente) y el proceso y el lote siguen llegando.
    expect(Object.fromEntries(formDataDeHtml(html))).toEqual({ lotProcessId: "proc-9", lotId: "lote-1", nombre: "" });
  });
});

/**
 * **Cada formulario, atado a SU acción, y el error que ella devuelve, a la vista** (ronda de arreglo de T13C, hallazgos 1 y 2 de la revisión).
 *
 * La «ida y vuelta» de arriba lee el texto de cada acción por su NOMBRE y compara los campos, pero nunca miraba cuál es la función que el componente le entrega a
 * `useActionState`: con `TerminarFermentacionForm` y `ManejoDeFermentacionForm` intercambiando sus acciones (misma firma, compila) las 24 pruebas seguían en verde, porque las
 * dos acciones simuladas eran `async () => ({})` indistinguibles. Y el estado de error —lo que antes era un 500 y ahora es una frase— tampoco tenía prueba: quitarle el
 * pintado al formulario no hacía caer nada, aunque `accionesDePaso.test.ts` mida que la ACCIÓN devuelve `{ error }`. Aquí `useActionState` (simulado arriba, como en
 * `componentesHaciaAcciones.test.ts`) devuelve una URL que recuerda la función que recibió, y el estado que cada prueba le pida.
 */
describe("los formularios nuevos — atados a su acción, y con el error que ella devuelve a la vista", () => {
  /** Pinta el componente con el estado de acción que se pida y devuelve su HTML y la función a la que quedó atado su `<form>` (la de su atributo `action`). */
  function pintarYLigar<P extends object>(componente: ComponentType<P>, props: P, estado?: { error?: string }) {
    deps.ligadas.clear();
    deps.estado = estado;
    try {
      const html = renderToStaticMarkup(createElement(componente, props));
      const url = /<form\b[^>]*\saction="([^"]*)"/.exec(html)?.[1];
      return { html, url, accion: url === undefined ? undefined : deps.ligadas.get(url), llamadasAUseActionState: deps.ligadas.size };
    } finally {
      deps.estado = undefined;
    }
  }
  /** El texto del `<p role="alert">`, o `null` si no hay ninguno. */
  const alerta = (html: string): string | null => {
    const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
    return m === null ? null : aTexto(m[1]!);
  };
  const PROPS_TERMINAR = { lotId: "lote-1", fermentationRunId: "f1", lecturas: [] };
  const PROPS_MANEJO = { lotId: "lote-1", fermentationRunId: "f1", pasos: datos({ pasos: [], tipos: [] }) };
  const PROPS_CONVERTIR = { lotProcessId: "proc-9", lotId: "lote-1" };

  it("control del análisis: las dos acciones simuladas son distintas, y el <form> de cada componente lleva el action de su useActionState", () => {
    expect(deps.manejo).not.toBe(deps.termina);
    expect(deps.convierte).not.toBe(deps.termina);
    expect(deps.convierte).not.toBe(deps.manejo);
    expect(deps.manejo.name).toBe("recordFermentationInterventionAction");
    expect(deps.termina.name).toBe("endFermentationAction");
    expect(deps.convierte.name).toBe("convertirLibreAction");
    for (const [nombre, r] of [
      ["TerminarFermentacionForm", pintarYLigar(TerminarFermentacionForm, PROPS_TERMINAR)],
      ["ManejoDeFermentacionForm", pintarYLigar(ManejoDeFermentacionForm, PROPS_MANEJO)],
      ["ConvertirLibreForm", pintarYLigar(ConvertirLibreForm, PROPS_CONVERTIR)],
    ] as const) {
      expect(r.llamadasAUseActionState, `${nombre}: una llamada a useActionState`).toBe(1);
      expect(r.url, `${nombre}: el <form> no lleva el action que le da useActionState`).toMatch(/^\/__accion\/\d+$/);
      expect(typeof r.accion, `${nombre}: la URL no corresponde a ninguna acción recordada`).toBe("function");
    }
  });

  it("TerminarFermentacionForm queda atado a endFermentationAction, y no a la acción del manejo", () => {
    const { accion } = pintarYLigar(TerminarFermentacionForm, PROPS_TERMINAR);
    expect(accion).toBe(deps.termina);
    expect(accion).not.toBe(deps.manejo);
  });

  it("ManejoDeFermentacionForm queda atado a recordFermentationInterventionAction, y no a la acción de terminar", () => {
    const { accion } = pintarYLigar(ManejoDeFermentacionForm, PROPS_MANEJO);
    expect(accion).toBe(deps.manejo);
    expect(accion).not.toBe(deps.termina);
  });

  it("ConvertirLibreForm queda atado a convertirLibreAction, y no a la de terminar ni a la del manejo", () => {
    const { accion } = pintarYLigar(ConvertirLibreForm, PROPS_CONVERTIR);
    expect(accion).toBe(deps.convierte);
    expect(accion).not.toBe(deps.termina);
    expect(accion).not.toBe(deps.manejo);
  });

  it("ConvertirLibreForm pinta el error que devuelve su acción, con role=alert y su frase (un nombre repetido, ya convertida); sin error no pinta ninguna alerta", () => {
    const frase = "Ya hay una receta con ese nombre en la organización.";
    expect(alerta(pintarYLigar(ConvertirLibreForm, PROPS_CONVERTIR, { error: frase }).html)).toBe(frase);
    // Control: con el estado vacío (el inicial) o sin texto de error no hay alerta que enseñar.
    expect(pintarYLigar(ConvertirLibreForm, PROPS_CONVERTIR).html).not.toContain('role="alert"');
    expect(pintarYLigar(ConvertirLibreForm, PROPS_CONVERTIR, {}).html).not.toContain('role="alert"');
  });

  it("TerminarFermentacionForm pinta el error que devuelve su acción, con role=alert y su frase; sin error no pinta ninguna alerta", () => {
    const frase = "No se pudo terminar la fermentación: ya estaba terminada.";
    expect(alerta(pintarYLigar(TerminarFermentacionForm, PROPS_TERMINAR, { error: frase }).html)).toBe(frase);
    // Control: con el estado vacío (el inicial) o sin texto de error no hay alerta que enseñar.
    expect(pintarYLigar(TerminarFermentacionForm, PROPS_TERMINAR).html).not.toContain('role="alert"');
    expect(pintarYLigar(TerminarFermentacionForm, PROPS_TERMINAR, {}).html).not.toContain('role="alert"');
  });

  it("ManejoDeFermentacionForm pinta el error que devuelve su acción, con role=alert y su frase; sin error no pinta ninguna alerta", () => {
    const frase = "No se pudo registrar el manejo: la fermentación ya estaba terminada.";
    expect(alerta(pintarYLigar(ManejoDeFermentacionForm, PROPS_MANEJO, { error: frase }).html)).toBe(frase);
    // Control: con el estado vacío (el inicial) o sin texto de error no hay alerta que enseñar.
    expect(pintarYLigar(ManejoDeFermentacionForm, PROPS_MANEJO).html).not.toContain('role="alert"');
    expect(pintarYLigar(ManejoDeFermentacionForm, PROPS_MANEJO, {}).html).not.toContain('role="alert"');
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

  it("sin_recepcion sólo dice que no hay recepción registrada: no promete comparar con lo que la receta pide a la llegada (AUD-1, hallazgo 8)", () => {
    // `avisosDeRecepcion` emite `sin_recepcion` también cuando la receta TIENE un paso de recepción sin banda (junto a `paso_de_recepcion_sin_banda`), es decir, cuando la receta no
    // pide nada a la llegada. El texto antiguo decía «no hay recepción que revisar contra lo que la receta pide a la llegada»: falso en ese caso. La lógica de la tarea 12 no cambia.
    const LO_QUE_LA_RECETA_PIDE = /receta|recipe|pide|asks|llegada|arrival/i;
    for (const [idioma, , t] of idiomas) {
      const texto = t("avisoRecepcion_sin_recepcion", PARAMETROS.avisoRecepcion_sin_recepcion);
      expect(texto, `${idioma}: sin_recepcion menciona lo que la receta pide`).not.toMatch(LO_QUE_LA_RECETA_PIDE);
      expect(texto, `${idioma}: sin_recepcion no dice que no hay recepción registrada`).toMatch(idioma === "es" ? /no se registr[oó]/i : /no reception.*(been )?recorded/i);
    }
    // Control: los avisos que SÍ comparan con la receta lo dicen, así que la expresión de arriba distingue unos de otros.
    for (const [idioma, , t] of idiomas) {
      expect(t("avisoRecepcion_recepcion_sin_brix", { recepcion: RECEPCION, ...BANDA_ENTRE }), `${idioma}: control de la expresión`).toMatch(LO_QUE_LA_RECETA_PIDE);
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
