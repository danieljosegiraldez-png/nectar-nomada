/**
 * El formulario de un paso de receta (`FormularioDePaso`, añadir y guardar) — Tanda 2 del arreglo «un formulario rechazado se vacía» (decisión de Daniel
 * del 2026-12-10; el defecto, en `CLAUDE.md`). Es el más largo de la tanda: tipo, ejes, horas, filas de adiciones, de fines y de metas, dos casillas y un
 * grupo de casillas (las capacidades). Un rechazo del servicio (un rango invertido, un mucílago fuera de tramo, la versión que ya no es borrador) lo
 * vaciaba entero, y al editar lo devolvía a lo GUARDADO, con lo que el operario había cambiado perdido sin aviso.
 *
 * Como el piloto (`tests/recetas/abrirProcesoConservaLoEscrito.test.ts`): la acción devuelve lo enviado —sin la receta, la versión, la posición ni el paso
 * ocultos, que los pone la página— y el formulario lo pinta (`pasoDeLoEnviado`) y se remonta con cada respuesta. Lo que este formulario añade:
 * - **el grupo de casillas** de las capacidades, que vuelve por `loEnviadoRepetido`;
 * - **lo que viaja y lo que no**: un eje que el tipo no muestra no se manda, y al volver se queda lo de siempre; pero una casilla desmarcada o una fila
 *   quitada TAMPOCO se mandan, y volver a lo guardado las resucitaría. La prueba «al editar» lo mide quitando filas y casillas que el paso guardado tiene.
 *
 * El envío no se escribe a mano: se pinta el formulario con el paso que el operario «escribió» y se arma lo que un navegador mandaría (`formDataDeHtml`).
 * Después se pinta OTRA VEZ, con el estado que devolvió la acción de verdad y con otro paso de partida (en blanco al añadir, el guardado al editar), y
 * tiene que mandar lo mismo. Hermética: el servicio está simulado; las clases de error son las reales.
 */
import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CatalogosDelEditor, ValorDeCatalogo } from "../../lib/recetas/catalogosDelEditor";
import type { PasoInicial } from "../../lib/recetas/formularioDePaso";
import { TIPOS_DE_PASO } from "../../lib/recetas/vocabulario";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  agregar: vi.fn(),
  actualizar: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/paso", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/recetas/pasos", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/pasos")>()),
  agregarPaso: dep.agregar,
  actualizarPaso: dep.actualizar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { agregarPasoAction, actualizarPasoAction } = await import("../../app/actions/traceability");
const { FormularioDePaso } = await import("../../app/components/traceability/FormularioDePaso");
const { pasoEnBlanco, pasoDeLoEnviado } = await import("../../lib/recetas/formularioDePaso");
const { RecipeError } = await import("../../lib/recetas/errorDeReceta");

type Props = ComponentProps<typeof FormularioDePaso>;
const valor = (id: string, value: string): ValorDeCatalogo => ({ id, value, definition: null });
const CATALOGOS: CatalogosDelEditor = {
  tipos: [],
  estadoFruto: [valor("ef-entera", "entera"), valor("ef-desp", "despulpada")],
  oxigeno: [valor("ox-aer", "aerobico"), valor("ox-ana", "anaerobico")],
  temperatura: [valor("te-amb", "ambiente"), valor("te-fria", "fria")],
  fuenteMicrobiana: [valor("fm-nativa", "nativa"), valor("fm-cultivo", "cultivo")],
  medio: [valor("me-agua", "agua_limpia")],
  fisico: [valor("fi-ninguno", "ninguno"), valor("fi-ozono", "ozono")],
  sustrato: [valor("su-mosto", "doble_mosto"), valor("su-miel", "miel")],
  levadura: [valor("le-mp72", "MP72")],
  capacidad: [valor("ca-sellable", "sellable"), valor("ca-oscuridad", "oscuridad"), valor("ca-frio", "frio")],
};
const BASE: Props = {
  modo: "agregar",
  recipeId: "r1",
  recipeVersionId: "v1",
  despuesDeSeq: 2,
  inicial: pasoEnBlanco(),
  tipos: TIPOS_DE_PASO.map((tipo) => ({ id: `tipo-${tipo}`, tipo, etiqueta: `Etiqueta ${tipo}` })),
  catalogos: CATALOGOS,
  modosDeSecado: [
    { valor: "open_patio", etiqueta: "Patio abierto" },
    { valor: "african_bed_outdoor", etiqueta: "Cama africana" },
  ],
  variables: [
    { variable: "ph", canonicalUnit: "pH", min: 0, max: 14 },
    { variable: "brix", canonicalUnit: "Bx", min: 0, max: 40 },
    { variable: "moisture", canonicalUnit: "%", min: 0, max: 100 },
  ],
  referencias: {},
  sinonimos: [],
};

/** Lo que el operario «escribió» al añadir: una fermentación con sus cinco ejes de desplegable, dos adiciones, dos fines (uno con su lectura de cierre), dos metas y dos capacidades. */
const FERMENTACION: PasoInicial = {
  ...pasoEnBlanco(),
  stepTypeValueId: "tipo-fermentation",
  intencion: "fermentar sellado en frío",
  opcional: true,
  estadoFrutoValueId: "ef-desp",
  oxigenoValueId: "ox-ana",
  temperaturaValueId: "te-fria",
  temperaturaMinC: "18",
  temperaturaMaxC: "12",
  fuenteMicrobianaValueId: "fm-cultivo",
  // El físico sólo lo pinta una fermentación: en blanco, como estaba, nadie vigilaba que volviera (el control de las idas y vueltas lo dice).
  fisicoValueId: "fi-ozono",
  horasMin: "24",
  horasSugeridas: "36",
  horasMax: "",
  finPorTiempo: true,
  reglaDeFin: "all",
  adiciones: [
    { categoriaValueId: "su-mosto", cantidad: "2.5", unidad: "L", momento: "pre_green" },
    { categoriaValueId: "su-miel", cantidad: "", unidad: "", momento: "post_green" },
  ],
  fines: [
    { variable: "ph", operador: "lte", valor: "4.2", unidad: "pH", desdeLecturaId: "lectura-7" },
    { variable: "brix", operador: "gte", valor: "0", unidad: "Bx", desdeLecturaId: "" },
  ],
  capacidadesRequeridas: ["ca-oscuridad", "ca-sellable"],
  metas: [
    { variable: "ph", moment: "during", unit: "pH", targetValue: "4.5", minValue: "4", maxValue: "5", note: "cada mañana", everyHours: "12" },
    { variable: "brix", moment: "final", unit: "Bx", targetValue: "", minValue: "", maxValue: "8", note: "", everyHours: "" },
  ],
};
/** Al editar: el paso GUARDADO, con más de todo que lo que el operario deja… */
const SECADO_GUARDADO: PasoInicial = {
  ...pasoEnBlanco(),
  stepTypeValueId: "tipo-drying",
  intencion: "secar en cama",
  opcional: true,
  estadoFrutoValueId: "ef-entera",
  modoSecado: "open_patio",
  horasSugeridas: "240",
  volteoCadaHoras: "4",
  humedadMinPct: "10",
  humedadMaxPct: "12",
  finPorTiempo: true,
  fines: [{ variable: "moisture", operador: "lte", valor: "11", unidad: "%", desdeLecturaId: "lectura-3" }],
  capacidadesRequeridas: ["ca-sellable", "ca-frio"],
  metas: [{ variable: "moisture", moment: "final", unit: "%", targetValue: "11", minValue: "10", maxValue: "12", note: "", everyHours: "" }],
};
/** …y lo que el operario manda: otro modo, el volteo y la humedad cambiados, sin «opcional» ni «fin por tiempo», sin fines, sin metas y con UNA capacidad. */
const SECADO_EDITADO: PasoInicial = {
  ...SECADO_GUARDADO,
  intencion: "secar en cama africana",
  opcional: false,
  modoSecado: "african_bed_outdoor",
  // El volteo sólo lo pinta un secado, y heredado de lo guardado nadie vigilaba que volviera lo editado.
  volteoCadaHoras: "6",
  humedadMinPct: "11.5",
  humedadMaxPct: "10.5",
  finPorTiempo: false,
  fines: [],
  capacidadesRequeridas: ["ca-frio"],
  metas: [],
};
/**
 * Un lavado: con el desmucilaginado, el único tipo que pinta el mucílago objetivo, y el único que pinta el medio (`EJES_POR_TIPO_DE_PASO`). Sin él, una
 * regresión que hiciera perder esos dos campos tras un rechazo —justo el que la cabecera de `useVueltaDeLaAccion` cita como confirmado en el navegador—
 * pasaría todo en verde (revisión de la Tanda 2, H1). Esto es lo que el operario manda al añadir…
 */
const LAVADO: PasoInicial = {
  ...pasoEnBlanco(),
  stepTypeValueId: "tipo-washing",
  intencion: "lavar en canal",
  estadoFrutoValueId: "ef-desp",
  mucilagoObjetivo: "25",
  medioValueId: "me-agua",
  horasMin: "1",
  horasSugeridas: "3",
  horasMax: "7",
};
/** …y al editar uno guardado: el operario cambia el mucílago y las horas máximas, y VACÍA el medio —un campo vaciado vuelve vacío, no con lo guardado—. */
const LAVADO_GUARDADO: PasoInicial = { ...LAVADO, mucilagoObjetivo: "0", horasMax: "9" };
const LAVADO_EDITADO: PasoInicial = { ...LAVADO, medioValueId: "" };

/** Una ida y vuelta: lo que el operario manda (`enviado`) y el paso sobre el que se vuelve a pintar tras el rechazo (`base`: en blanco al añadir, el guardado al editar). */
interface IdaYVuelta {
  modo: "agregar" | "editar";
  enviado: PasoInicial;
  base: PasoInicial;
}
/**
 * Las idas y vueltas de este archivo. Las pruebas de ida y vuelta salen de aquí, y el control de cobertura de abajo también: un campo suelto que ninguna
 * manda DISTINTO de su paso de partida es uno que nadie vigila —tomarlo de lo guardado en `pasoDeLoEnviado`, o quitarlo de `CAMPOS_DE_PASO`, volvería a
 * pintar lo mismo y la ida y vuelta seguiría cuadrando—. La revisión de la Tanda 2 lo midió así: el mucílago y el medio no se pintaban en ninguna, y
 * quitarlos de la lista blanca no tumbaba ninguna de las 549 pruebas relacionadas.
 */
const IDAS_Y_VUELTAS = {
  anadirFermentacion: { modo: "agregar", enviado: FERMENTACION, base: pasoEnBlanco() },
  guardarSecado: { modo: "editar", enviado: SECADO_EDITADO, base: SECADO_GUARDADO },
  anadirLavado: { modo: "agregar", enviado: LAVADO, base: pasoEnBlanco() },
  guardarLavado: { modo: "editar", enviado: LAVADO_EDITADO, base: LAVADO_GUARDADO },
} as const satisfies Record<string, IdaYVuelta>;

function pintar(props: Partial<Props>, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(FormularioDePaso, { ...BASE, ...props }));
  } finally {
    dep.estado = undefined;
  }
}
/** Lo que manda un navegador desde el formulario pintado con ese paso, sin tocar nada. */
const envioDe = (props: Partial<Props>): [string, string][] => [...formDataDeHtml(pintar(props)).entries()].map(([n, v]) => [n, String(v)]);
const form = (campos: readonly [string, string][]): FormData => {
  const f = new FormData();
  for (const [n, v] of campos) f.append(n, v);
  return f;
};
const OCULTOS = ["recipeId", "recipeVersionId", "despuesDeSeq", "stepId"];
/** Las unidades de fines y metas también viajan ocultas, pero las deriva el formulario de la variable: no vuelven, y no hace falta. */
const DERIVADOS = /^(fines\[\d+\]\[unidad\]|metas\[\d+\]\[unit\])$/;
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
/** Las props del formulario de un caso: al añadir, sólo el paso; al editar, además el paso oculto. */
const propsDe = (modo: IdaYVuelta["modo"], inicial: PasoInicial): Partial<Props> =>
  modo === "agregar" ? { inicial } : { modo: "editar", stepId: "p9", inicial };
/** Manda `caso.enviado`, el servicio lo rechaza con `codigo`, y se vuelve a pintar sobre `caso.base` con lo que devolvió la acción DE VERDAD. */
async function idaYVuelta(caso: IdaYVuelta, codigo: string): Promise<{ envio: [string, string][]; html: string }> {
  const envio = envioDe(propsDe(caso.modo, caso.enviado));
  const [servicio, accion] = caso.modo === "agregar" ? [dep.agregar, agregarPasoAction] : [dep.actualizar, actualizarPasoAction];
  servicio.mockRejectedValueOnce(new RecipeError(codigo));
  const estado = await accion({}, form(envio));
  return { envio, html: pintar(propsDe(caso.modo, caso.base), estado) };
}

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.agregar.mockResolvedValue({});
  dep.actualizar.mockResolvedValue({});
  dep.estado = undefined;
});

describe("agregarPasoAction y actualizarPasoAction — un rechazo devuelve lo enviado; un éxito redirige como hoy", () => {
  it("agregarPasoAction: un rechazo devuelve su frase, lo enviado sin los ocultos ni los derivados, y las capacidades marcadas aparte", async () => {
    const envio = envioDe({ inicial: FERMENTACION });
    expect(envio.filter(([n]) => n === "capacidadesRequeridas").length, "control: el envío lleva las dos capacidades").toBe(2);
    dep.agregar.mockRejectedValueOnce(new RecipeError("rango_invalido"));
    const estado = await agregarPasoAction({}, form([...envio, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]));
    const esperado = Object.fromEntries(envio.filter(([n]) => !OCULTOS.includes(n) && !DERIVADOS.test(n) && n !== "capacidadesRequeridas"));
    expect(estado).toEqual({ error: "error_receta_rango_invalido", enviado: esperado, enviadoRepetido: { capacidadesRequeridas: ["ca-sellable", "ca-oscuridad"] } });
    // La lectura de cierre de un fin SÍ vuelve: es un dato del paso que el formulario reenvía (sin ella, guardar tras un rechazo se la llevaría).
    expect((estado as { enviado: Record<string, string> }).enviado["fines[0][desdeLecturaId]"]).toBe("lectura-7");
    expect(dep.agregar, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("actualizarPasoAction: un rechazo devuelve lo enviado igual, sin el paso oculto", async () => {
    const envio = envioDe({ modo: "editar", stepId: "p9", inicial: SECADO_EDITADO });
    expect(envio.some(([n]) => n === "stepId"), "control: el envío lleva el paso oculto").toBe(true);
    dep.actualizar.mockRejectedValueOnce(new RecipeError("porcentaje_fuera_de_rango"));
    const esperado = Object.fromEntries(envio.filter(([n]) => !OCULTOS.includes(n) && !DERIVADOS.test(n) && n !== "capacidadesRequeridas"));
    expect(esperado.humedadMinPct, "control: lo esperado lleva lo editado").toBe("11.5");
    await expect(actualizarPasoAction({}, form(envio))).resolves.toEqual({
      error: "error_receta_porcentaje_fuera_de_rango",
      enviado: esperado,
      enviadoRepetido: { capacidadesRequeridas: ["ca-frio"] },
    });
  });

  it("un éxito no devuelve nada: redirige al editor, como hoy (añadir y guardar)", async () => {
    await expect(agregarPasoAction({}, form(envioDe({ inicial: FERMENTACION })))).rejects.toThrow("redirect:/recipes/r1?ok=paso_agregado");
    await expect(actualizarPasoAction({}, form(envioDe({ modo: "editar", stepId: "p9", inicial: SECADO_EDITADO })))).rejects.toThrow("redirect:/recipes/r1?ok=paso_guardado");
  });
});

describe("FormularioDePaso — tras un rechazo pinta lo que el operario mandó, no lo guardado", () => {
  it("ida y vuelta — añadir: el formulario en blanco, pintado con lo que devolvió agregarPasoAction, manda LO MISMO que se envió", async () => {
    const { envio, html } = await idaYVuelta(IDAS_Y_VUELTAS.anadirFermentacion, "rango_invalido");
    expect([...formDataDeHtml(html).entries()]).toEqual(envio);
    expect(alerta(html)).toBe("error_receta_rango_invalido");
  });

  it("ida y vuelta — guardar: pintado sobre el paso GUARDADO con lo que devolvió actualizarPasoAction, manda lo editado, sin resucitar filas ni casillas quitadas", async () => {
    // Control: lo editado de verdad difiere de lo guardado en lo que esta prueba vigila —si no, la ida y vuelta pasaría pintando lo guardado—.
    const guardado = envioDe(propsDe("editar", SECADO_GUARDADO));
    const editado = envioDe(propsDe("editar", SECADO_EDITADO));
    for (const n of ["opcional", "finPorTiempo", "fines[0][variable]", "metas[0][variable]"]) {
      expect(guardado.some(([m]) => m === n) && !editado.some(([m]) => m === n), `control: «${n}» está en lo guardado y no en lo editado`).toBe(true);
    }
    expect(guardado.filter(([n]) => n === "capacidadesRequeridas").length).toBe(2);
    const { envio, html } = await idaYVuelta(IDAS_Y_VUELTAS.guardarSecado, "porcentaje_fuera_de_rango");
    expect([...formDataDeHtml(html).entries()]).toEqual(envio);
  });

  it("ida y vuelta — añadir un lavado: vuelven el mucílago objetivo, el medio y las horas, que ningún otro tipo de esta prueba pinta", async () => {
    const { envio, html } = await idaYVuelta(IDAS_Y_VUELTAS.anadirLavado, "mucilago_fuera_de_tramos");
    expect(envio, "control: el lavado pinta y manda los dos ejes que sólo él tiene").toEqual(
      expect.arrayContaining([
        ["mucilagoObjetivo", "25"],
        ["medioValueId", "me-agua"],
      ]),
    );
    expect([...formDataDeHtml(html).entries()]).toEqual(envio);
    expect(alerta(html)).toBe("error_receta_mucilago_fuera_de_tramos");
  });

  it("ida y vuelta — guardar un lavado: pintado sobre el GUARDADO, vuelve el mucílago y las horas editados, y el medio vaciado sigue vacío", async () => {
    const { envio, html } = await idaYVuelta(IDAS_Y_VUELTAS.guardarLavado, "mucilago_fuera_de_tramos");
    expect(envio, "control: lo editado manda el medio VACÍO, y lo guardado lo tenía").toEqual(expect.arrayContaining([["medioValueId", ""]]));
    expect(LAVADO_GUARDADO.medioValueId).toBe("me-agua");
    expect([...formDataDeHtml(html).entries()]).toEqual(envio);
  });

  it("control de las idas y vueltas: cada campo suelto del paso se manda, en alguna, DISTINTO del paso sobre el que se vuelve a pintar", () => {
    const blanco = pasoEnBlanco();
    const sueltos = (Object.keys(blanco) as (keyof PasoInicial)[]).filter((campo) => !Array.isArray(blanco[campo]));
    // Los mismos 21 que `CAMPOS_DE_PASO` nombra sin patrón: 18 de texto, la regla de fin y las dos casillas. Un campo nuevo de `PasoInicial` entra aquí
    // solo —`pasoEnBlanco` no compila sin él— y esta prueba cae hasta que alguna ida y vuelta lo mande distinto.
    expect(sueltos, "control: los sueltos de PasoInicial").toHaveLength(21);
    const vigilado = (campo: keyof PasoInicial): boolean =>
      Object.values(IDAS_Y_VUELTAS).some(({ modo, enviado, base }: IdaYVuelta) => {
        const envio = new Map(envioDe(propsDe(modo, enviado)));
        const deBase = base[campo];
        // Una casilla viaja si está marcada; un texto, si se pinta (un eje que el tipo no muestra no viaja, y entonces no prueba nada).
        return typeof deBase === "boolean" ? envio.has(campo) !== deBase : envio.has(campo) && envio.get(campo) !== deBase;
      });
    expect(sueltos.filter((campo) => !vigilado(campo)), "sueltos que ninguna ida y vuelta manda distinto de su paso de partida").toEqual([]);
  });

  it("control: sin rechazo, y con un error sin lo enviado, pinta lo de hoy —al añadir, en blanco; al editar, lo guardado—", () => {
    for (const estado of [undefined, { error: "algo falló" }]) {
      expect(envioDe({ inicial: pasoEnBlanco() }), "añadir").toEqual([...formDataDeHtml(pintar({ inicial: pasoEnBlanco() }, estado)).entries()]);
      const html = pintar({ modo: "editar", stepId: "p9", inicial: SECADO_GUARDADO }, estado);
      expect([...formDataDeHtml(html).entries()], "editar").toEqual(envioDe({ modo: "editar", stepId: "p9", inicial: SECADO_GUARDADO }));
    }
    // Y lo de hoy al añadir es de verdad «en blanco»: sin tipo, el formulario no manda más que los ocultos.
    expect(envioDe({ inicial: pasoEnBlanco() }).map(([n]) => n)).toEqual(["recipeId", "recipeVersionId", "despuesDeSeq"]);
    expect(alerta(pintar({}))).toBeNull();
  });
});

describe("pasoDeLoEnviado — de lo enviado al paso que se pinta", () => {
  it("un campo suelto que no vino (un eje que el tipo no muestra) se queda con el de partida; las casillas, las capacidades y las filas salen SÓLO de lo enviado", () => {
    const base: PasoInicial = { ...SECADO_GUARDADO, medioValueId: "me-agua" };
    const paso = pasoDeLoEnviado(base, { stepTypeValueId: "tipo-drying", intencion: "x", "fines[0][variable]": "ph", "fines[0][valor]": "4" }, { capacidadesRequeridas: [] });
    expect(paso.medioValueId, "no vino: el de partida").toBe("me-agua");
    expect(paso.intencion).toBe("x");
    expect(paso.opcional, "una casilla que no vino es una casilla desmarcada").toBe(false);
    expect(paso.finPorTiempo).toBe(false);
    expect(paso.capacidadesRequeridas).toEqual([]);
    expect(paso.metas, "una fila que no vino es una fila quitada").toEqual([]);
    expect(paso.fines).toEqual([{ variable: "ph", operador: "lte", valor: "4", unidad: "", desdeLecturaId: "" }]);
    // Control: con el grupo y las casillas en lo enviado, vuelven marcadas.
    const marcado = pasoDeLoEnviado(base, { opcional: "on", finPorTiempo: "on" }, { capacidadesRequeridas: ["ca-frio"] });
    expect([marcado.opcional, marcado.finPorTiempo, marcado.capacidadesRequeridas]).toEqual([true, true, ["ca-frio"]]);
  });
});

describe("el <form> se remonta con cada respuesta (key={vuelta}): sin eso React 19 lo reinicia al terminar, y el tipo y las filas controladas quedan en blanco", () => {
  it("fuente — FormularioDePaso: llama a useVueltaDeLaAccion(state) y su <form> lleva key={vuelta}", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/FormularioDePaso.tsx", "utf8"));
    expect(fuente).toContain("function CuerpoDelFormulario(");
    expect(fuente).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(fuente).toMatch(/<form key=\{vuelta\} className="nn-form" action=\{formAction\}/);
  });
});
