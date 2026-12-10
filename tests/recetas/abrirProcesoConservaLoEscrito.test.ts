/**
 * Abrir un proceso — el piloto de «un formulario rechazado se vacía» (decisión de Daniel del 2026-12-10: arreglar primero los formularios de receta y
 * beneficio, empezando por UNO que se prueba en el navegador antes de seguir con los otros 15).
 *
 * **El defecto** (`CLAUDE.md`, «Un formulario rechazado se vacía, y hay que teclearlo todo otra vez»): `useActionState` con `<form action={…}>` y campos
 * no controlados cuyo `defaultValue` sale de lo guardado. React 19 reinicia el `<form>` al terminar la acción —también cuando devuelve un error— y cada
 * campo vuelve a su valor por omisión: en un alta, vacío. Ninguna prueba lo veía, porque las que hay afirman que el servicio rechaza, que sí ocurre.
 *
 * **El arreglo, en dos mitades, y las dos se miden aquí:**
 * 1. la acción devuelve, junto al error, LO ENVIADO (`loEnviado`, sólo los campos del formulario, como cadenas): no el lote oculto, que lo pone la página;
 * 2. el formulario pinta lo enviado en vez de lo guardado, también la receta «Libre» con sus filas, y se remonta con cada respuesta (`key={vuelta}`).
 *
 * La segunda mitad se mide renderizando a HTML con el estado de un rechazo (`useActionState` simulado, como en `pantallasDePaso.test.ts`) y armando el
 * `FormData` que un navegador mandaría al reenviar sin tocar nada (`formDataDeHtml`): **la ida y vuelta** —enviar, ser rechazado, reenviar— tiene que
 * mandar lo mismo. Lo que NO se puede medir sin navegador es el reinicio en sí (no hay jsdom): que el `<form>` lleve la `key` lo ata la última prueba, por
 * la fuente, y el porqué está en la cabecera de `useVueltaDeLaAccion`. La prueba en el navegador la hace el controlador.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales (el `instanceof` de `friendlyError` es el de verdad).
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import { TIPOS_DE_PASO } from "../../lib/recetas/vocabulario";
import { OPCION_LIBRE, type OpcionesParaPlanear } from "../../lib/recetas/pasosDelFormulario";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  abrir: vi.fn(),
  parecido: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  // Lo único que cambia: `useActionState` devuelve el estado que la prueba pida (el de un rechazo) y una URL en vez de la función que React ataría.
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/abrir", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({
  getTranslations: () => Promise.resolve((clave: string, params?: { detail?: string; receta?: string }) => (params?.receta ? `${clave}|${params.receta}` : clave)),
}));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/lotProcess", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotProcess")>()),
  abrirProceso: dep.abrir,
}));
vi.mock("../../lib/recetas/libre", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/libre")>()),
  parecidoDeLaLibre: dep.parecido,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { abrirProcesoAction } = await import("../../app/actions/traceability");
const { AbrirProcesoForm } = await import("../../app/components/traceability/ProcesoDelLote");
const { filasDeLoEnviado, filaPlaneadaVacia, siguienteClaveDeFila } = await import("../../app/components/traceability/PasosPlaneados");
const { LotProcessError } = await import("../../lib/traceability/errorDeProceso");
const { RecipeError } = await import("../../lib/recetas/errorDeReceta");

const T = es.Traceability as Record<string, string>;

const LIBRE: OpcionesParaPlanear = {
  tipos: TIPOS_DE_PASO.map((tipo) => ({ id: `id-${tipo}`, tipo })),
  ejes: {
    estadoFruto: [{ id: "ef-1", label: "Despulpada con mucílago" }],
    oxigeno: [{ id: "ox-1", label: "Sellado" }],
    temperatura: [{ id: "te-1", label: "Ambiente" }],
    fuenteMicrobiana: [{ id: "fm-1", label: "Nativa" }],
    medio: [{ id: "me-1", label: "Agua limpia" }],
    fisico: [{ id: "fi-1", label: "Ozono" }],
  },
};
const PROPS = {
  lotId: "lote-1",
  recetas: [
    { id: "v1", label: "Lavado de la finca · 3 pasos" },
    { id: "v2", label: "Natural · 2 pasos" },
  ],
  grados: [
    { id: "g-lavado", label: "Lavado" },
    { id: "g-natural", label: "Natural" },
  ],
  estadosDeCereza: [
    { id: "c-entera", label: "Entera" },
    { id: "c-despulpada", label: "Despulpada" },
  ],
  libre: LIBRE,
};

/** Lo que un navegador manda desde el formulario con una receta publicada elegida: cada campo, en el orden del documento. */
const CON_PUBLICADA: readonly [string, string][] = [
  ["lotId", "lote-1"],
  ["intent", "Probar un lavado más corto"],
  ["targetMoisturePct", "11.5"],
  ["processGradeValueId", "g-natural"],
  ["cherryStateValueId", "c-despulpada"],
  ["processRecipeVersionId", "v2"],
  ["notes", "lote de la ladera"],
];
/**
 * Lo que manda con «Libre» y tres filas: una fermentación con cuatro de sus cinco ejes declarados y «opcional» marcada, un lavado con su mucílago en 0
 * (un 0 es un valor, no una ausencia) y su medio, y un secado con su modo. Cada fila manda TODOS los campos que pinta —los «sin declarar» como cadena
 * vacía— y la casilla sólo si está marcada, como un navegador.
 */
const CON_LIBRE: readonly [string, string][] = [
  ["lotId", "lote-1"],
  ["intent", "Que suba la acidez sin pasarse"],
  ["targetMoisturePct", "10.8"],
  ["processGradeValueId", "g-lavado"],
  ["cherryStateValueId", "c-entera"],
  ["processRecipeVersionId", OPCION_LIBRE],
  ["pasos[0][stepTypeValueId]", "id-fermentation"],
  ["pasos[0][estadoFrutoValueId]", "ef-1"],
  ["pasos[0][oxigenoValueId]", "ox-1"],
  ["pasos[0][temperaturaValueId]", "te-1"],
  ["pasos[0][fuenteMicrobianaValueId]", "fm-1"],
  ["pasos[0][fisicoValueId]", ""],
  ["pasos[0][horasSugeridas]", "36"],
  ["pasos[0][intencion]", "fermentar en tanque sellado"],
  ["pasos[0][opcional]", "on"],
  ["pasos[1][stepTypeValueId]", "id-washing"],
  ["pasos[1][estadoFrutoValueId]", ""],
  ["pasos[1][medioValueId]", "me-1"],
  ["pasos[1][mucilagoObjetivo]", "0"],
  ["pasos[1][horasSugeridas]", ""],
  ["pasos[1][intencion]", "lavar hasta que no quede nada"],
  ["pasos[2][stepTypeValueId]", "id-drying"],
  ["pasos[2][estadoFrutoValueId]", ""],
  ["pasos[2][modoSecado]", "african_bed_outdoor"],
  ["pasos[2][horasSugeridas]", "240"],
  ["pasos[2][intencion]", ""],
  ["motivoDeLibre", "fermenta en saco, no en tanque"],
  ["notes", "primera vez con esta finca"],
];

function form(campos: readonly [string, string][]): FormData {
  const f = new FormData();
  for (const [nombre, valor] of campos) f.append(nombre, valor);
  return f;
}
/** Lo enviado que la acción tiene que devolver: todo lo que mandó el formulario MENOS el lote oculto, que lo pone la página y no el operario. */
const sinElLote = (campos: readonly [string, string][]) => Object.fromEntries(campos.filter(([nombre]) => nombre !== "lotId"));

function pintar(estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(AbrirProcesoForm, PROPS));
  } finally {
    dep.estado = undefined;
  }
}
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** El contenido del `<textarea name="…">` (lo que se ve en él), o `null` si no hay. */
const textarea = (html: string, nombre: string): string | null =>
  new RegExp(`<textarea\\b[^>]*\\bname="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</textarea>`).exec(html)?.[1] ?? null;
/** La etiqueta de apertura del `<input name="…">`, o `null`. */
const input = (html: string, nombre: string): string | null => new RegExp(`<input\\b[^>]*\\bname="${escapar(nombre)}"[^>]*>`).exec(html)?.[0] ?? null;
/** El atributo `value` de un `<input name="…">`, o `null` si no lo lleva. */
const valorDe = (html: string, nombre: string): string | null => /\svalue="([^"]*)"/.exec(input(html, nombre) ?? "")?.[1] ?? null;
/** Los valores de las opciones marcadas (`selected`) del `<select name="…">`; `null` si no hay ese select. */
function elegidas(html: string, nombre: string): string[] | null {
  const cuerpo = new RegExp(`<select\\b[^>]*\\bname="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
  if (cuerpo === undefined) return null;
  return [...cuerpo.matchAll(/<option([^>]*)>/g)].filter((m) => /\sselected\b/.test(m[1]!)).map((m) => /value="([^"]*)"/.exec(m[1]!)?.[1] ?? "");
}
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};

beforeEach(() => {
  vi.clearAllMocks();
  dep.parecido.mockReset();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.abrir.mockResolvedValue({});
  dep.estado = undefined;
});

describe("abrirProcesoAction — un rechazo devuelve lo enviado (sólo los campos del formulario); un éxito redirige como hoy", () => {
  it("un rechazo del servicio devuelve su frase y, junto a ella, EXACTAMENTE los campos del formulario como cadenas: ni el lote oculto ni lo que sobre", async () => {
    dep.abrir.mockRejectedValueOnce(new LotProcessError("intent_required"));
    // Lo que sobra: lo que Next añade al enviar y lo que un envío forjado traiga. Ninguno es un campo del formulario y ninguno vuelve.
    const f = form([...CON_PUBLICADA, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]);
    await expect(abrirProcesoAction({}, f)).resolves.toEqual({ error: "error_proceso_intent_required", enviado: sinElLote(CON_PUBLICADA) });
    expect(dep.abrir, "control: el rechazo salió del servicio, no de un formulario mal armado").toHaveBeenCalledTimes(1);
  });

  it("una Libre parecida a una publicada devuelve la frase que la nombra y lo enviado, con sus filas, sus ejes y su motivo", async () => {
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    dep.parecido.mockResolvedValueOnce({ recipeId: "r1", recipeVersionId: "v3", version: 2, nombre: "Lavado de la finca", deLaOrganizacion: true });
    await expect(abrirProcesoAction({}, form(CON_LIBRE))).resolves.toEqual({
      error: "error_receta_libre_parecida_con|Lavado de la finca · v2",
      enviado: sinElLote(CON_LIBRE),
    });
    // Y sin coincidencia que nombrar, la frase de siempre lleva lo mismo.
    dep.abrir.mockRejectedValueOnce(new RecipeError("libre_parecida"));
    dep.parecido.mockResolvedValueOnce(null);
    await expect(abrirProcesoAction({}, form(CON_LIBRE))).resolves.toEqual({ error: "error_receta_libre_parecida", enviado: sinElLote(CON_LIBRE) });
  });

  it("un éxito no devuelve nada: redirige al proceso, como hoy", async () => {
    await expect(abrirProcesoAction({}, form(CON_PUBLICADA))).rejects.toThrow("redirect:/lots/lote-1/process");
    expect(dep.abrir).toHaveBeenCalledTimes(1);
  });
});

describe("AbrirProcesoForm — tras un rechazo pinta lo que el operario mandó, no lo guardado", () => {
  it("con una receta publicada: la intención, la humedad, el grado, el estado de la cereza, la receta y las notas vuelven, y el error se dice", () => {
    const html = pintar({ error: "Falta la intención del proceso.", enviado: sinElLote(CON_PUBLICADA) });
    expect(textarea(html, "intent")).toBe("Probar un lavado más corto");
    expect(valorDe(html, "targetMoisturePct")).toBe("11.5");
    expect(elegidas(html, "processGradeValueId")).toEqual(["g-natural"]);
    expect(elegidas(html, "cherryStateValueId")).toEqual(["c-despulpada"]);
    expect(elegidas(html, "processRecipeVersionId")).toEqual(["v2"]);
    expect(textarea(html, "notes")).toBe("lote de la ladera");
    expect(alerta(html)).toBe("Falta la intención del proceso.");
    // Con una receta publicada no se despliega la Libre.
    expect(html).not.toContain(T.libreStepsHeading);
  });

  it("con «Libre»: vuelve elegida, con sus filas —tipo, ejes, mucílago, modo de secado, horas, intención y «opcional»— y el motivo", () => {
    const html = pintar({ error: "Esos pasos ya son los de una receta publicada.", enviado: sinElLote(CON_LIBRE) });
    expect(elegidas(html, "processRecipeVersionId")).toEqual([OPCION_LIBRE]);
    expect(html).toContain(T.libreStepsHeading);
    // Las tres filas, ni una más.
    expect(elegidas(html, "pasos[0][stepTypeValueId]")).toEqual(["id-fermentation"]);
    expect(elegidas(html, "pasos[1][stepTypeValueId]")).toEqual(["id-washing"]);
    expect(elegidas(html, "pasos[2][stepTypeValueId]")).toEqual(["id-drying"]);
    expect(html).not.toContain('name="pasos[3]');
    // Los ejes de cada fila, con lo elegido.
    expect(elegidas(html, "pasos[0][estadoFrutoValueId]")).toEqual(["ef-1"]);
    expect(elegidas(html, "pasos[0][oxigenoValueId]")).toEqual(["ox-1"]);
    expect(elegidas(html, "pasos[0][temperaturaValueId]")).toEqual(["te-1"]);
    expect(elegidas(html, "pasos[0][fuenteMicrobianaValueId]")).toEqual(["fm-1"]);
    expect(elegidas(html, "pasos[0][fisicoValueId]")).toEqual([""]);
    expect(elegidas(html, "pasos[1][mucilagoObjetivo]")).toEqual(["0"]);
    expect(elegidas(html, "pasos[1][medioValueId]")).toEqual(["me-1"]);
    expect(elegidas(html, "pasos[2][modoSecado]")).toEqual(["african_bed_outdoor"]);
    // Horas, intención y «opcional».
    expect(valorDe(html, "pasos[0][horasSugeridas]")).toBe("36");
    expect(valorDe(html, "pasos[2][horasSugeridas]")).toBe("240");
    expect(valorDe(html, "pasos[0][intencion]")).toBe("fermentar en tanque sellado");
    expect(valorDe(html, "pasos[1][intencion]")).toBe("lavar hasta que no quede nada");
    expect(input(html, "pasos[0][opcional]")).toMatch(/\schecked=""/);
    expect(input(html, "pasos[1][opcional]")).not.toMatch(/\schecked/);
    // El motivo, las notas y el resto de arriba.
    expect(textarea(html, "motivoDeLibre")).toBe("fermenta en saco, no en tanque");
    expect(textarea(html, "notes")).toBe("primera vez con esta finca");
    expect(textarea(html, "intent")).toBe("Que suba la acidez sin pasarse");
    expect(alerta(html)).toBe("Esos pasos ya son los de una receta publicada.");
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio (publicada y Libre)", async () => {
    for (const [caso, campos, rechazo] of [
      ["publicada", CON_PUBLICADA, new LotProcessError("intent_required")],
      ["Libre", CON_LIBRE, new RecipeError("libre_parecida")],
    ] as const) {
      dep.abrir.mockRejectedValueOnce(rechazo);
      dep.parecido.mockResolvedValueOnce(null);
      const estado = await abrirProcesoAction({}, form(campos));
      const reenviado = formDataDeHtml(pintar(estado));
      expect([...reenviado.entries()], caso).toEqual(campos);
    }
  });

  it("control: sin rechazo pinta lo de hoy —todo en blanco, sin receta elegida, sin la Libre y sin alerta—, y un error sin lo enviado tampoco rellena nada", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "algo falló" }],
    ] as const) {
      const html = pintar(estado);
      expect(textarea(html, "intent"), caso).toBe("");
      expect(valorDe(html, "targetMoisturePct"), caso).toBeNull();
      expect(elegidas(html, "processGradeValueId"), caso).toEqual([""]);
      expect(elegidas(html, "cherryStateValueId"), caso).toEqual([""]);
      expect(elegidas(html, "processRecipeVersionId"), caso).toEqual([""]);
      expect(html, caso).not.toContain(T.libreStepsHeading);
      expect(textarea(html, "notes"), caso).toBe("");
      // Lo que se mandaría sin tocar nada (si el navegador no lo frenara por los `required`): el lote y cada campo en blanco; un desplegable manda su opción
      // «— Elegir —», que es la cadena vacía y no está apagada.
      expect(Object.fromEntries(formDataDeHtml(html)), caso).toEqual({
        lotId: "lote-1",
        intent: "",
        targetMoisturePct: "",
        processGradeValueId: "",
        cherryStateValueId: "",
        processRecipeVersionId: "",
        notes: "",
      });
    }
    expect(alerta(pintar())).toBeNull();
  });

  it("filasDeLoEnviado: las filas por su índice y en orden, con claves 0..n-1; sin filas en lo enviado, una fila vacía (la de hoy)", () => {
    const filas = filasDeLoEnviado({ "pasos[3][stepTypeValueId]": "id-drying", "pasos[0][intencion]": "primero", "pasos[0][opcional]": "on", intent: "no es una fila" });
    expect(filas.map((f) => f.clave)).toEqual([0, 1]);
    expect(filas[0]).toEqual({ ...filaPlaneadaVacia(0), intencion: "primero", opcional: true });
    expect(filas[1]).toEqual({ ...filaPlaneadaVacia(1), tipo: "id-drying" });
    // Control: sin lo enviado, o con lo enviado de una receta publicada (sin filas), una sola fila vacía, como el primer render de hoy.
    expect(filasDeLoEnviado(undefined)).toEqual([filaPlaneadaVacia(0)]);
    expect(filasDeLoEnviado(sinElLote(CON_PUBLICADA))).toEqual([filaPlaneadaVacia(0)]);
  });

  it("siguienteClaveDeFila: tras un rechazo de tres filas la siguiente es la 3, no la 1 —si repitiera clave, «Añadir paso» duplicaría `key` e `id`—", () => {
    // El caso que importa: las filas de lo enviado traen 0..n-1, y la primera que se añada tiene que ser n.
    expect(siguienteClaveDeFila(filasDeLoEnviado(sinElLote(CON_LIBRE)))).toBe(3);
    expect(siguienteClaveDeFila([filaPlaneadaVacia(5), filaPlaneadaVacia(2)])).toBe(6);
    // Control: el primer render de hoy (una fila, la 0) sigue dando 1, y sin filas, 0.
    expect(siguienteClaveDeFila([filaPlaneadaVacia(0)])).toBe(1);
    expect(siguienteClaveDeFila([])).toBe(0);
    // Y el componente la usa: una constante (`useState(1)`, lo de antes del piloto) repetiría la clave 1 tras un rechazo de dos filas o más.
    const fuente = sinComentarios(readFileSync("app/components/traceability/PasosPlaneados.tsx", "utf8"));
    expect(fuente).toMatch(/useState\(\(\) => siguienteClaveDeFila\(iniciales\)\)/);
  });

  it("el <form> se remonta con cada respuesta de la acción (key={vuelta}): sin eso React 19 lo reinicia al terminar, y los desplegables controlados quedan en blanco", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/ProcesoDelLote.tsx", "utf8"));
    const abrir = fuente.slice(fuente.indexOf("export function AbrirProcesoForm("), fuente.indexOf("export function IntervencionForm("));
    expect(abrir.length, "no se encontró AbrirProcesoForm: la prueba quedó ciega").toBeGreaterThan(200);
    expect(abrir).toMatch(/const vuelta = useVueltaDeLaAccion\(estado\);/);
    expect(abrir).toMatch(/<form key=\{vuelta\} action=\{accion\}/);
    // Control: el análisis distingue lo escrito de lo comentado.
    expect(sinComentarios("// <form key={vuelta} action={accion}\nconst x = 1;")).not.toContain("<form key={vuelta}");
  });
});
