/**
 * La fermentación: empezarla (`FermentationForm`), registrar un manejo dentro de ella (`ManejoDeFermentacionForm`) y terminarla (`TerminarFermentacionForm`).
 * Tanda 3 del arreglo «un formulario rechazado se vacía» (decisión de Daniel del 2026-12-10; el defecto, en `CLAUDE.md`; el patrón y su porqué, en
 * `lib/formularios/loEnviado.ts`, `app/components/useVueltaDeLaAccion.ts` y el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`).
 *
 * Como el piloto, formulario por formulario: la acción, al rechazar, devuelve LO ENVIADO —sólo lo que el operario escribe o elige, nunca el lote ni la
 * corrida, que los pone la página—, y el formulario lo pinta y se remonta con cada respuesta (`key={vuelta}`). La prueba que manda es la **ida y vuelta**:
 * el `FormData` de un navegador → la acción DE VERDAD, con su servicio simulado para que rechace → se pinta con el estado que devolvió → `formDataDeHtml`
 * de ese HTML es IGUAL a lo enviado.
 *
 * **Lo que cada formulario añade al piloto:**
 * - **Empezar** tiene una casilla (`inoculated`: marcada si su nombre vino en lo enviado) y un detalle plegable con el nombre de un tanque que no está
 *   registrado: el `<form>` se remonta con cada respuesta y un `<details>` sin `open` nacería plegado, escondiendo lo escrito dentro. El paso, el acto
 *   declarado y el motivo nacen de lo enviado dentro de `ElegirPaso`.
 * - **El manejo** guarda el tipo en estado de React FUERA del `<form>` (el desplegable es controlado y de él depende el selector de paso), así que el
 *   remonte no lo toca: se repone en cada vuelta —tras un rechazo, de lo enviado; tras un éxito, como al cargar la página, como `MeasurementForm`—. Antes
 *   del arreglo lo hacía el reinicio del DOM, con el estado desfasado: tras un éxito el desplegable volvía a su PRIMERA opción —«Inoculación»,
 *   `TIPOS_DE_MANEJO[0]`; no «Agitación», que es con lo que nace la página— mientras el estado de React seguía en el tipo anterior y el selector de paso
 *   seguía siendo el suyo. Eso es lo que dice el mecanismo que documenta `useVueltaDeLaAccion` (un `<select>` controlado vuelve a su primera opción tras el
 *   reinicio); no se midió en un navegador. Y lo enviado sólo llega al selector de paso mientras el tipo es el que se envió: si el operario lo cambia tras el
 *   rechazo, el selector nace como siempre —esa prueba necesita poner el estado del tipo, y vive en `tests/recetas/pantallasDePaso.test.ts`—.
 * - **Terminar** devuelve también las lecturas de cierre marcadas, un grupo de casillas con un mismo `name` (`loEnviadoRepetido`).
 *
 * Lo que no se mide sin navegador es el reinicio en sí (no hay jsdom): que cada `<form>` lleve su `key` lo atan las pruebas de la fuente.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OpcionDeRecipiente } from "../../lib/equipos/equipos";
import type { PasosParaElegir } from "../../lib/recetas/pasosDelFormulario";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form } from "../helpers/conservaLoEscrito";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  empezar: vi.fn(),
  manejo: vi.fn(),
  terminar: vi.fn(),
  /** Las respuestas que `useActionState` va devolviendo, una por pasada del render (`undefined` = sólo el estado inicial). */
  respuestas: undefined as readonly unknown[] | undefined,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // Lo único que cambia: `useActionState` devuelve la respuesta que la prueba pida y una URL en vez de la función que React ataría. Con varias respuestas
    // avanza a la siguiente con una actualización DURANTE el render, y el renderizador del servidor repite el componente al momento conservando su estado
    // —lo que hace el del navegador con una respuesta nueva—.
    useActionState: (_accion: unknown, inicial: unknown) => {
      const [n, setN] = real.useState(0);
      const respuestas = dep.respuestas ?? [inicial];
      if (n < respuestas.length - 1) setN(n + 1);
      return [respuestas[n] ?? inicial, "/__accion/fermentacion", false];
    },
  };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({
  getTranslations: () => Promise.resolve((clave: string, params?: { detail?: string }) => (params?.detail ? `${clave}|${params.detail}` : clave)),
}));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/fermentation", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/fermentation")>()),
  startFermentationRun: dep.empezar,
  recordFermentationIntervention: dep.manejo,
  endFermentationRun: dep.terminar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { startFermentationAction, recordFermentationInterventionAction, endFermentationAction } = await import("../../app/actions/traceability");
const { FermentationForm } = await import("../../app/components/traceability/FermentationForm");
const { ManejoDeFermentacionForm } = await import("../../app/components/traceability/ManejoDeFermentacionForm");
const { TerminarFermentacionForm } = await import("../../app/components/traceability/TerminarFermentacionForm");
const { LotProcessError } = await import("../../lib/traceability/errorDeProceso");
const { TraceabilityAccessError } = await import("../../lib/traceability/lots");
const { RecipienteError } = await import("../../lib/traceability/recipientes");

type Campos = readonly (readonly [string, string])[];

const PASOS_DE_FERMENTACION: PasosParaElegir = {
  visible: true,
  recetaTienePasos: true,
  pasos: [
    { stepId: "paso-1", seq: 2, tipo: "fermentation", intencion: "anaerobia", opcional: false, hechos: 0, pendiente: true },
    { stepId: "paso-2", seq: 3, tipo: "fermentation", intencion: "con agua", opcional: false, hechos: 0, pendiente: true },
  ],
  tipos: [
    { id: "tipo-ferm", tipo: "fermentation" },
    { id: "tipo-sec", tipo: "drying" },
  ],
};
const PASOS_DEL_MANEJO: PasosParaElegir = {
  visible: true,
  recetaTienePasos: true,
  pasos: [
    { stepId: "paso-1", seq: 1, tipo: "inoculation", intencion: null, opcional: false, hechos: 0, pendiente: true },
    { stepId: "paso-2", seq: 2, tipo: "addition", intencion: null, opcional: false, hechos: 0, pendiente: true },
    { stepId: "paso-3", seq: 3, tipo: "addition", intencion: "agua de la finca", opcional: true, hechos: 0, pendiente: true },
  ],
  tipos: [],
};
const RECIPIENTES: OpcionDeRecipiente[] = [
  { id: "t-1", label: "Tanque 1", libreYSano: true, motivos: [] },
  { id: "t-2", label: "Tanque 2", libreYSano: false, motivos: ["EN_USO"] },
];
const LECTURAS = [
  { id: "m1", etiqueta: "temperature 27 C · 2026-03-02 10:30" },
  { id: "m2", etiqueta: "temperature 24 C · 2026-03-01 09:00" },
  { id: "m3", etiqueta: "ph 4.1 pH · 2026-03-01 08:00" },
];

const PANTALLAS = {
  fermentacion: () => createElement(FermentationForm, { lotId: "lote-1", recetaDelProceso: "Lavado clásico", recipientes: RECIPIENTES, pasos: PASOS_DE_FERMENTACION }),
  manejo: () => createElement(ManejoDeFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", pasos: PASOS_DEL_MANEJO }),
  terminar: () => createElement(TerminarFermentacionForm, { lotId: "lote-1", fermentationRunId: "f1", lecturas: LECTURAS }),
};

/** Un caso por formulario y por forma de usarlo: lo que manda un navegador (una casilla, sólo si está marcada), el servicio que se hace rechazar y su frase. */
interface Caso {
  pantalla: keyof typeof PANTALLAS;
  campos: Campos;
  /** Los ocultos que pone la página: viajan en el envío y NO vuelven en lo enviado. */
  ocultos: readonly string[];
  /** Los grupos de casillas con un mismo `name` (`loEnviadoRepetido`), si el formulario tiene. */
  repetidos?: readonly string[];
  accion: (estado: object, formData: FormData) => Promise<unknown>;
  servicio: ReturnType<typeof vi.fn>;
  rechazo: Error;
  frase: string;
}
const CASOS = {
  // Un paso que NO es el propuesto (la propuesta es el 1), un tanque que está en uso, la casilla marcada y su nota.
  "FermentationForm, con paso": {
    pantalla: "fermentacion",
    campos: [
      ["lotId", "lote-1"],
      ["recipeStepId", "paso-2"],
      ["vesselEquipmentId", "t-2"],
      ["vesselNote", ""],
      ["quantity", "300"],
      ["unit", "kg"],
      ["inoculated", "on"],
      ["inoculationNote", "levadura de la casa"],
    ],
    ocultos: ["lotId"],
    accion: startFermentationAction,
    servicio: dep.empezar,
    rechazo: new RecipienteError("recipiente_no_disponible"),
    frase: "error_recipiente_no_disponible",
  },
  // «Ninguno»: se despliegan el acto declarado y el motivo. Sin tanque elegido, el nombre de uno que no está registrado (dentro del detalle plegable) y la
  // casilla sin marcar —que un navegador no manda—.
  "FermentationForm, sin paso": {
    pantalla: "fermentacion",
    campos: [
      ["lotId", "lote-1"],
      ["recipeStepId", ""],
      ["stepTypeValueId", "tipo-ferm"],
      ["motivoDesviacion", "se empezó antes de lo previsto"],
      ["vesselEquipmentId", ""],
      ["vesselNote", "Tanque de la esquina"],
      ["quantity", ""],
      ["unit", "qq"],
      ["inoculationNote", ""],
    ],
    ocultos: ["lotId"],
    accion: startFermentationAction,
    servicio: dep.empezar,
    rechazo: new LotProcessError("sin_proceso_abierto"),
    frase: "error_proceso_sin_proceso_abierto",
  },
  // Una adición con el paso que NO es el propuesto (la propuesta es el 2).
  "ManejoDeFermentacionForm, adición con paso": {
    pantalla: "manejo",
    campos: [
      ["lotId", "lote-1"],
      ["fermentationRunId", "f1"],
      ["interventionType", "addition"],
      ["recipeStepId", "paso-3"],
    ],
    ocultos: ["lotId", "fermentationRunId"],
    accion: recordFermentationInterventionAction,
    servicio: dep.manejo,
    rechazo: new LotProcessError("paso_no_corresponde"),
    frase: "error_proceso_paso_no_corresponde",
  },
  // «Ninguno» en una inoculación: el motivo de la desviación, que sólo se pinta con «Ninguno».
  "ManejoDeFermentacionForm, inoculación sin paso": {
    pantalla: "manejo",
    campos: [
      ["lotId", "lote-1"],
      ["fermentationRunId", "f1"],
      ["interventionType", "inoculation"],
      ["recipeStepId", ""],
      ["motivoDesviacion", "se inoculó antes de tiempo"],
    ],
    ocultos: ["lotId", "fermentationRunId"],
    accion: recordFermentationInterventionAction,
    servicio: dep.manejo,
    rechazo: new TraceabilityAccessError("fermentation_run_already_ended"),
    frase: "error_fermentacion_ya_terminada",
  },
  // Una purga no cumple ningún paso: ni selector ni motivo, y el tipo tiene que volver aunque no sea «Agitación».
  "ManejoDeFermentacionForm, purga": {
    pantalla: "manejo",
    campos: [
      ["lotId", "lote-1"],
      ["fermentationRunId", "f1"],
      ["interventionType", "purge"],
    ],
    ocultos: ["lotId", "fermentationRunId"],
    accion: recordFermentationInterventionAction,
    servicio: dep.manejo,
    rechazo: new TraceabilityAccessError("fermentation_run_already_ended"),
    frase: "error_fermentacion_ya_terminada",
  },
  // El tipo del lote de salida que NO viene primero, la cantidad, la unidad y dos de las tres lecturas.
  TerminarFermentacionForm: {
    pantalla: "terminar",
    campos: [
      ["lotId", "lote-1"],
      ["fermentationRunId", "f1"],
      ["outputLotCode", "SEC-12"],
      ["outputLotType", "parchment"],
      ["quantity", "250.5"],
      ["unit", "kg"],
      ["lecturasDeCierre", "m1"],
      ["lecturasDeCierre", "m3"],
    ],
    ocultos: ["lotId", "fermentationRunId"],
    repetidos: ["lecturasDeCierre"],
    accion: endFermentationAction,
    servicio: dep.terminar,
    rechazo: new LotProcessError("lectura_de_cierre_ajena"),
    frase: "error_proceso_lectura_de_cierre_ajena",
  },
} satisfies Record<string, Caso>;

/** Lo que se manda sin tocar nada recién cargada la página: el control. */
const DE_HOY: Record<keyof typeof PANTALLAS, Campos> = {
  fermentacion: [
    ["lotId", "lote-1"],
    ["recipeStepId", "paso-1"],
    ["vesselEquipmentId", ""],
    ["vesselNote", ""],
    ["quantity", ""],
    ["unit", ""],
    ["inoculationNote", ""],
  ],
  manejo: [
    ["lotId", "lote-1"],
    ["fermentationRunId", "f1"],
    ["interventionType", "agitation"],
  ],
  terminar: [
    ["lotId", "lote-1"],
    ["fermentationRunId", "f1"],
    ["outputLotCode", ""],
    ["outputLotType", "drying"],
    ["quantity", ""],
    ["unit", ""],
  ],
};

/** Lo enviado que la acción tiene que devolver: los campos sueltos del formulario, sin los ocultos ni los grupos. */
const sueltos = (c: Caso) => Object.fromEntries(c.campos.filter(([n]) => !c.ocultos.includes(n) && !(c.repetidos ?? []).includes(n)));
/** Y los grupos, con todos sus valores en orden. */
const grupos = (c: Caso) => Object.fromEntries((c.repetidos ?? []).map((n) => [n, c.campos.filter(([m]) => m === n).map(([, v]) => v)]));
/** Lo que la acción devuelve al rechazar: la frase, lo enviado y, si hay, los grupos. */
const rechazoEsperado = (c: Caso) => ({ error: c.frase, enviado: sueltos(c), ...(c.repetidos ? { enviadoRepetido: grupos(c) } : {}) });

function pintar(pantalla: keyof typeof PANTALLAS, ...respuestas: readonly unknown[]): string {
  dep.respuestas = respuestas.length > 0 ? respuestas : undefined;
  try {
    return renderToStaticMarkup(PANTALLAS[pantalla]());
  } finally {
    dep.respuestas = undefined;
  }
}
const alertas = (html: string): string[] => [...html.matchAll(/<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => aTexto(m[1]!));
const enviado = (f: FormData) => [...f.entries()];

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  for (const s of [dep.empezar, dep.manejo, dep.terminar]) s.mockResolvedValue({});
  dep.respuestas = undefined;
});

describe("las tres acciones de la fermentación — un rechazo devuelve lo enviado (la lista blanca); un éxito, lo de siempre", () => {
  for (const [nombre, c] of Object.entries(CASOS) as [string, Caso][]) {
    it(`${nombre}: un rechazo devuelve su frase y EXACTAMENTE los campos del formulario —ni los ids ocultos ni lo que sobre—`, async () => {
      c.servicio.mockRejectedValueOnce(c.rechazo);
      // Lo que sobra: lo que Next añade al enviar y lo que un envío forjado traiga. Ninguno es un campo del formulario y ninguno vuelve.
      const f = form([...c.campos, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]);
      await expect(c.accion({}, f)).resolves.toEqual(rechazoEsperado(c));
      expect(c.servicio, "control: el rechazo salió del servicio, no de un formulario mal armado").toHaveBeenCalledTimes(1);
    });
  }

  it("un éxito no cambia: empezar redirige a la ficha; el manejo y terminar devuelven un estado vacío", async () => {
    await expect(startFermentationAction({}, form(CASOS["FermentationForm, con paso"].campos))).rejects.toThrow("redirect:/lots/lote-1");
    await expect(recordFermentationInterventionAction({}, form(CASOS["ManejoDeFermentacionForm, purga"].campos))).resolves.toEqual({});
    await expect(endFermentationAction({}, form(CASOS.TerminarFermentacionForm.campos))).resolves.toEqual({});
  });
});

describe("los tres formularios — tras un rechazo pintan lo que el operario mandó, no lo guardado", () => {
  for (const [nombre, c] of Object.entries(CASOS) as [string, Caso][]) {
    it(`ida y vuelta — ${nombre}: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio`, async () => {
      c.servicio.mockRejectedValueOnce(c.rechazo);
      const estado = await c.accion({}, form(c.campos));
      const html = pintar(c.pantalla, estado);
      expect(enviado(formDataDeHtml(html))).toEqual(c.campos);
      expect(alertas(html), "y el error se dice").toEqual([c.frase]);
    });
  }

  it("FermentationForm: la nota de un tanque que no está registrado vuelve con su detalle ABIERTO —el remonte lo creaba plegado—; sin nota, plegado como siempre", async () => {
    const abierto = (html: string) => /<details\b[^>]*\sopen=""/.test(html);
    const conNota = CASOS["FermentationForm, sin paso"];
    conNota.servicio.mockRejectedValueOnce(conNota.rechazo);
    expect(abierto(pintar("fermentacion", await conNota.accion({}, form(conNota.campos))))).toBe(true);
    const sinNota = CASOS["FermentationForm, con paso"];
    sinNota.servicio.mockRejectedValueOnce(sinNota.rechazo);
    expect(abierto(pintar("fermentacion", await sinNota.accion({}, form(sinNota.campos)))), "con la nota vacía no hay nada que enseñar").toBe(false);
    expect(abierto(pintar("fermentacion")), "control: el estado inicial, plegado").toBe(false);
  });

  it("ManejoDeFermentacionForm: vuelve el paso ELEGIDO (no el propuesto) con su selector, o «Ninguno» con su motivo, o ninguno de los dos con una purga", async () => {
    const elegidas = (html: string, nombre: string) => {
      const cuerpo = new RegExp(`<select\\b[^>]*\\bname="${nombre}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
      return cuerpo === undefined ? null : [...cuerpo.matchAll(/<option([^>]*)>/g)].filter((m) => /\sselected\b/.test(m[1]!)).map((m) => /value="([^"]*)"/.exec(m[1]!)?.[1] ?? "");
    };
    const respuestaDe = async (nombre: keyof typeof CASOS) => {
      CASOS[nombre].servicio.mockRejectedValueOnce(CASOS[nombre].rechazo);
      return pintar("manejo", await CASOS[nombre].accion({}, form(CASOS[nombre].campos)));
    };
    const adicion = await respuestaDe("ManejoDeFermentacionForm, adición con paso");
    expect(elegidas(adicion, "interventionType")).toEqual(["addition"]);
    expect(elegidas(adicion, "recipeStepId")).toEqual(["paso-3"]);
    expect(adicion).not.toContain('name="motivoDesviacion"');
    const inoculacion = await respuestaDe("ManejoDeFermentacionForm, inoculación sin paso");
    expect(elegidas(inoculacion, "recipeStepId")).toEqual([""]);
    expect(/<textarea\b[^>]*name="motivoDesviacion"[^>]*>([\s\S]*?)<\/textarea>/.exec(inoculacion)?.[1]).toBe("se inoculó antes de tiempo");
    const purga = await respuestaDe("ManejoDeFermentacionForm, purga");
    expect(elegidas(purga, "interventionType")).toEqual(["purge"]);
    expect(purga).not.toContain('name="recipeStepId"');
  });

  it("ManejoDeFermentacionForm: tras un ÉXITO el tipo vuelve a lo de cargar la página (Agitación) y el selector de paso se va —no se queda el del manejo anterior—", async () => {
    // Una respuesta rechazada y, DESPUÉS, una buena sobre el mismo componente vivo: lo elegido es estado de React fuera del `<form>`, y el remonte no lo toca.
    // Esta prueba pasa también sin el arreglo (ahí todo nace en «Agitación»): vigila que el arreglo no deje el tipo anterior pegado tras guardar bien, que es
    // lo que pasa si sólo se repone tras un rechazo.
    const c = CASOS["ManejoDeFermentacionForm, adición con paso"];
    c.servicio.mockRejectedValueOnce(c.rechazo);
    const rechazada = await c.accion({}, form(c.campos));
    const html = pintar("manejo", rechazada, {});
    expect(enviado(formDataDeHtml(html))).toEqual(DE_HOY.manejo);
    expect(html).not.toContain('name="recipeStepId"');
    // Control: la misma respuesta rechazada, sola, sí deja la adición (si no, «volvió a Agitación» no distinguiría un arreglo de nada).
    expect(enviado(formDataDeHtml(pintar("manejo", rechazada)))).toEqual(c.campos);
  });

  it("TerminarFermentacionForm: vuelven marcadas sólo las lecturas que el operario marcó, y ninguna si no marcó ninguna", async () => {
    const c = CASOS.TerminarFermentacionForm;
    const marcadas = (html: string) =>
      [...html.matchAll(/<input\b[^>]*>/g)].map((m) => m[0]).filter((e) => e.includes('name="lecturasDeCierre"') && /\schecked=""/.test(e)).map((e) => /\svalue="([^"]*)"/.exec(e)?.[1]);
    c.servicio.mockRejectedValueOnce(c.rechazo);
    expect(marcadas(pintar("terminar", await c.accion({}, form(c.campos))))).toEqual(["m1", "m3"]);
    c.servicio.mockRejectedValueOnce(c.rechazo);
    const sinMarcar = c.campos.filter(([n]) => n !== "lecturasDeCierre");
    expect(marcadas(pintar("terminar", await c.accion({}, form(sinMarcar))))).toEqual([]);
  });

  for (const pantalla of Object.keys(PANTALLAS) as (keyof typeof PANTALLAS)[]) {
    it(`control — ${pantalla}: sin rechazo, y con un error sin lo enviado, pinta lo de hoy; y el envío escrito a mano lleva cada campo que pinta el de hoy`, () => {
      for (const [caso, estado] of [
        ["el estado inicial", undefined],
        ["un error sin lo enviado", { error: "algo falló" }],
      ] as const) {
        expect(enviado(formDataDeHtml(pintar(pantalla, estado))), caso).toEqual(DE_HOY[pantalla]);
      }
      expect(alertas(pintar(pantalla)), "sin rechazo no hay alerta").toEqual([]);
      // El envío a mano no se salta ningún campo que el formulario manda siempre (lo que añaden los envíos son las casillas marcadas y lo que despliega
      // «Ninguno»); que no invente ninguno lo dice la ida y vuelta, que exige que el formulario lo pinte.
      const delEnvio = new Set(Object.values(CASOS).filter((c) => c.pantalla === pantalla).flatMap((c) => c.campos.map(([n]) => n)));
      expect(DE_HOY[pantalla].map(([n]) => n).filter((n) => !delEnvio.has(n))).toEqual([]);
    });
  }
});

describe("cada <form> se remonta con cada respuesta (key={vuelta}): sin eso React 19 lo reinicia al terminar, y un desplegable controlado queda en blanco", () => {
  /** La fuente, sin comentarios, de `function <nombre>(` hasta la siguiente declaración de primer nivel; `""` si no está. */
  function cuerpo(archivo: string, nombre: string): string {
    const fuente = sinComentarios(readFileSync(`app/components/traceability/${archivo}`, "utf8"));
    const desde = fuente.search(new RegExp(`^(?:export )?function ${nombre}\\(`, "m"));
    if (desde === -1) return "";
    const hasta = fuente.slice(desde + 1).search(/^(?:export )?(?:function|const|interface|type) /m);
    return fuente.slice(desde, hasta === -1 ? undefined : desde + 1 + hasta);
  }
  for (const [archivo, estado, accion] of [
    ["FermentationForm", "state", "formAction"],
    ["ManejoDeFermentacionForm", "estado", "accion"],
    ["TerminarFermentacionForm", "estado", "accion"],
  ] as const) {
    it(`fuente — ${archivo}: llama a useVueltaDeLaAccion(${estado}) y su <form> lleva key={vuelta}`, () => {
      const suyo = cuerpo(`${archivo}.tsx`, archivo);
      expect(suyo.length, `no se encontró ${archivo}: la prueba quedó ciega`).toBeGreaterThan(200);
      expect(suyo).toMatch(new RegExp(`const vuelta = useVueltaDeLaAccion\\(${estado}\\);`));
      expect(suyo).toMatch(new RegExp(`<form key=\\{vuelta\\} action=\\{${accion}\\}`));
    });
  }

  it("control del análisis: cada cuerpo es el de su función, y lo comentado no cuenta", () => {
    expect(cuerpo("TerminarFermentacionForm.tsx", "una-que-no-existe")).toBe("");
    expect(cuerpo("TerminarFermentacionForm.tsx", "TerminarFermentacionForm")).not.toContain("recordFermentationInterventionAction");
    expect(sinComentarios("// <form key={vuelta} action={accion}\nconst x = 1;")).not.toContain("<form key=");
  });
});
