/**
 * El secado: empezarlo (`DryingForm`) y las bandejas de la ficha del lote (`BandejasDelSecado`: cargar una, bajar la ÚLTIMA —que cierra el secado— y mover
 * una). Tanda 3 del arreglo «un formulario rechazado se vacía» (decisión de Daniel del 2026-12-10; el defecto, en `CLAUDE.md`; el patrón y su porqué, en
 * `lib/formularios/loEnviado.ts`, `app/components/useVueltaDeLaAccion.ts` y el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`).
 *
 * Como el piloto, formulario por formulario: la acción, al rechazar, devuelve LO ENVIADO —sólo lo que el operario escribe o elige, nunca el lote, la corrida,
 * la bandeja ni `esUltima`, que los pone la página—, y el formulario lo pinta y se remonta con cada respuesta (`key={vuelta}`). La prueba que manda es la
 * **ida y vuelta**: el `FormData` de un navegador → la acción DE VERDAD, con su servicio simulado para que rechace → se pinta con el estado que devolvió →
 * `formDataDeHtml` de ese HTML es IGUAL a lo enviado.
 *
 * **Lo que este archivo añade:**
 * - **Mover es un formulario por FILA, y cada fila tiene su propio estado** (`MoverBandeja`). Con un estado compartido por todas, un rechazo no diría de qué
 *   fila vino —el equipo es un oculto que pone la página, y no vuelve—, y la posición rechazada para una bandeja se pintaría elegida en todas: un clic en
 *   «Mover» de otra fila la mandaría sin que nadie la eligiera. Por eso `useActionState` se simula POR LLAMADA (cada fila es una), y una prueba exige que la
 *   fila de al lado nazca como siempre.
 * - **Bajar la última** devuelve también las lecturas de cierre marcadas (`loEnviadoRepetido`), y lo devuelven sus DOS caminos de rechazo: el de leer el
 *   formulario (sin desenlace, una cantidad que no es un número) y el del servicio.
 * - **Cargar** devuelve la bandeja elegida: ahí `equipmentId` es un desplegable del operario. En mover es un oculto, y no vuelve.
 *
 * Lo que no se mide sin navegador es el reinicio en sí (no hay jsdom): que cada `<form>` lleve su `key` lo atan las pruebas de la fuente.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import type { PasosParaElegir } from "../../lib/recetas/pasosDelFormulario";
import type { PosicionParaMover } from "../../lib/traceability/bandejasDelSecado";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form } from "../helpers/conservaLoEscrito";
import { sinComentarios } from "../helpers/sinComentarios";
import { readFileSync } from "node:fs";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  empezarSecado: vi.fn(),
  cargar: vi.fn(),
  bajar: vi.fn(),
  mover: vi.fn(),
  /** Por acción, el estado que recibe CADA llamada a `useActionState` con ella, en el orden del render (`undefined` = el inicial). */
  estados: new Map<unknown, readonly unknown[]>(),
  /** Cuántas llamadas lleva cada acción en el render en curso. */
  llamadas: new Map<unknown, number>(),
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // Lo único que cambia: `useActionState` devuelve el estado que la prueba pida PARA ESA LLAMADA (la k-ésima con esa acción: cada fila de mover es una) y
    // una URL en vez de la función que React ataría.
    useActionState: (accion: unknown, inicial: unknown) => {
      const k = dep.llamadas.get(accion) ?? 0;
      dep.llamadas.set(accion, k + 1);
      return [dep.estados.get(accion)?.[k] ?? inicial, "/__accion/secado", false];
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
vi.mock("../../lib/traceability/drying", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/drying")>()),
  startDryingRun: dep.empezarSecado,
}));
vi.mock("../../lib/traceability/bandejasDelSecado", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/bandejasDelSecado")>()),
  cargarBandeja: dep.cargar,
  bajarBandeja: dep.bajar,
  moverBandeja: dep.mover,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { startDryingAction } = await import("../../app/actions/traceability");
const { cargarBandejaAction, bajarBandejaAction, moverBandejaAction } = await import("../../app/actions/bandejasDelSecado");
const { DryingForm } = await import("../../app/components/traceability/DryingForm");
const { BandejasDelSecado } = await import("../../app/components/traceability/BandejasDelSecado");
const { LotProcessError } = await import("../../lib/traceability/errorDeProceso");
const { BandejaError } = await import("../../lib/traceability/bandejasDelSecado");

type Campos = readonly (readonly [string, string])[];
const S = es.BandejasDelSecado as Record<string, string>;

const PASOS_DE_SECADO: PasosParaElegir = {
  visible: true,
  recetaTienePasos: true,
  pasos: [
    { stepId: "paso-1", seq: 4, tipo: "drying", intencion: "camas africanas", opcional: false, hechos: 0, pendiente: true },
    { stepId: "paso-2", seq: 5, tipo: "drying", intencion: "reposo en sombra", opcional: false, hechos: 0, pendiente: true },
  ],
  tipos: [],
};

const POSICIONES: PosicionParaMover[] = [
  { id: "pos-1", instalacion: "Cuarto oscuro", estante: "E1", nivel: 1, puesto: 1, ocupada: false, ocupadaPor: null },
  { id: "pos-2", instalacion: "Cuarto oscuro", estante: "E2", nivel: 2, puesto: 3, ocupada: true, ocupadaPor: "B-07" },
];
const fila = (id: string, equipmentId: string, nombre: string, hasta: string | null = null) => ({
  id,
  equipmentId,
  nombre,
  desde: "2026-12-01T13:00:00.000Z",
  hasta,
  posicion: null,
  conflicto: [],
  conflictoSinAcceso: 0,
  fija: false,
});
const COMUNES = {
  lotId: "lote-1",
  dryingRunId: "sec-1",
  disponibles: [
    { id: "eq-8", nombre: "B-08" },
    { id: "eq-9", nombre: "B-09" },
  ],
  puedeRegistrar: true,
  tiposDeSalida: [
    { valor: "parchment", etiqueta: "Pergamino" },
    { valor: "dry_cherry", etiqueta: "Cereza seca" },
  ],
  posicionesPorBandeja: { "eq-1": POSICIONES, "eq-2": POSICIONES },
  lecturasDeCierre: [
    { id: "m1", etiqueta: "moisture 11.2 % · 2026-12-09 08:00" },
    { id: "m2", etiqueta: "moisture 11.8 % · 2026-12-08 08:00" },
    { id: "m3", etiqueta: "water_activity 0.58 aw · 2026-12-09 08:05" },
  ],
};
/**
 * Una bandeja cargada (y otra ya bajada): bajarla es bajar la ÚLTIMA, y su formulario cierra el secado. En el orden del documento, los formularios son:
 * 0 = bajar la última (t1), 1 = mover (t1), 2 = cargar.
 */
const UNA_CARGADA = { ...COMUNES, filas: [fila("t1", "eq-1", "B-01"), fila("t0", "eq-0", "B-00", "2026-12-02T13:00:00.000Z")] };
/** Dos cargadas: 0 = bajar (t1), 1 = mover (t1), 2 = bajar (t2), 3 = mover (t2), 4 = cargar. */
const DOS_CARGADAS = { ...COMUNES, filas: [fila("t1", "eq-1", "B-01"), fila("t2", "eq-2", "B-02")] };
const ULTIMA = 0;
const MOVER_T1 = 1;
const CARGAR = 2;

/** Lo que un navegador manda desde cada formulario, campo a campo y en el orden del documento (una casilla, sólo si está marcada). */
const ENVIOS = {
  /** Un paso que NO es el propuesto (la propuesta es el 1). */
  "DryingForm, con paso": [
    ["lotId", "lote-1"],
    ["recipeStepId", "paso-2"],
    ["method", "raised_bed"],
    ["layerDepthCm", "3.5"],
    ["quantity", "120.5"],
    ["unit", "kg"],
  ],
  /** «Ninguno»: se despliega el motivo de la desviación. */
  "DryingForm, sin paso": [
    ["lotId", "lote-1"],
    ["recipeStepId", ""],
    ["motivoDesviacion", "llovió y se secó en el patio"],
    ["method", "patio"],
    ["layerDepthCm", ""],
    ["quantity", ""],
    ["unit", "qq"],
  ],
  /** Cómo terminó, el lote de salida, su tipo (el que NO viene primero), la cantidad, la unidad y dos de las tres lecturas. */
  "bajar la última": [
    ["lotId", "lote-1"],
    ["dryingRunTrayId", "t1"],
    ["esUltima", "1"],
    ["endedOutcome", "interrupted"],
    ["outputLotCode", "PG-07"],
    ["outputLotType", "dry_cherry"],
    ["quantity", "84.5"],
    ["unit", "kg"],
    ["lecturasDeCierre", "m1"],
    ["lecturasDeCierre", "m3"],
  ],
  /** Sin desenlace —el «— elige —» apagado no se manda—: lo rechaza la acción al LEER el formulario, antes del servicio. */
  "bajar la última, sin desenlace": [
    ["lotId", "lote-1"],
    ["dryingRunTrayId", "t1"],
    ["esUltima", "1"],
    ["outputLotCode", "PG-07"],
    ["outputLotType", "parchment"],
    ["quantity", ""],
    ["unit", ""],
    ["lecturasDeCierre", "m2"],
  ],
  mover: [
    ["lotId", "lote-1"],
    ["equipmentId", "eq-1"],
    ["posicionId", "pos-2"],
  ],
  cargar: [
    ["lotId", "lote-1"],
    ["dryingRunId", "sec-1"],
    ["equipmentId", "eq-9"],
  ],
} satisfies Record<string, Campos>;

/** Lo que se manda sin tocar nada recién cargada la página: el control. */
const DE_HOY = {
  DryingForm: [
    ["lotId", "lote-1"],
    ["recipeStepId", "paso-1"],
    ["method", ""],
    ["layerDepthCm", ""],
    ["quantity", ""],
    ["unit", ""],
  ],
  // Los dos desplegables obligatorios en «— elige —», que un navegador no manda, y ninguna lectura marcada.
  "bajar la última": [
    ["lotId", "lote-1"],
    ["dryingRunTrayId", "t1"],
    ["esUltima", "1"],
    ["outputLotCode", ""],
    ["quantity", ""],
    ["unit", ""],
  ],
  mover: [
    ["lotId", "lote-1"],
    ["equipmentId", "eq-1"],
  ],
  cargar: [
    ["lotId", "lote-1"],
    ["dryingRunId", "sec-1"],
  ],
} satisfies Record<string, Campos>;

function pintar(elemento: ReactElement, estados: readonly (readonly [unknown, readonly unknown[]])[] = []): string {
  dep.estados = new Map(estados);
  dep.llamadas = new Map();
  try {
    return renderToStaticMarkup(elemento);
  } finally {
    dep.estados = new Map();
    dep.llamadas = new Map();
  }
}
const secado = () => createElement(DryingForm, { lotId: "lote-1", pasos: PASOS_DE_SECADO });
const bandejas = (props: typeof UNA_CARGADA = UNA_CARGADA) => createElement(BandejasDelSecado, props);
const alertas = (html: string): string[] => [...html.matchAll(/<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/g)].map((m) => aTexto(m[1]!));
const enviado = (f: FormData) => [...f.entries()];

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  for (const s of [dep.empezarSecado, dep.cargar, dep.bajar, dep.mover]) s.mockResolvedValue({});
});

describe("DryingForm — empezar un secado conserva el paso, el motivo, el método, la capa, la cantidad y la unidad", () => {
  const RECHAZOS = {
    "DryingForm, con paso": [new LotProcessError("paso_no_corresponde"), "error_proceso_paso_no_corresponde"],
    "DryingForm, sin paso": [new LotProcessError("sin_proceso_abierto"), "error_proceso_sin_proceso_abierto"],
  } as const;

  for (const [caso, [rechazo, frase]] of Object.entries(RECHAZOS)) {
    const campos = ENVIOS[caso as keyof typeof RECHAZOS];
    it(`startDryingAction (${caso}): un rechazo devuelve su frase y EXACTAMENTE lo que el operario escribe o elige —ni el lote oculto ni lo que sobre—`, async () => {
      dep.empezarSecado.mockRejectedValueOnce(rechazo);
      const f = form([...campos, ["$ACTION_ID_abc", ""], ["stepTypeValueId", "un-tipo-que-este-formulario-no-pinta"]]);
      await expect(startDryingAction({}, f)).resolves.toEqual({ error: frase, enviado: Object.fromEntries(campos.filter(([n]) => n !== "lotId")) });
      expect(dep.empezarSecado, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
    });

    it(`ida y vuelta — ${caso}: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio`, async () => {
      dep.empezarSecado.mockRejectedValueOnce(rechazo);
      const estado = await startDryingAction({}, form(campos));
      const html = pintar(secado(), [[startDryingAction, [estado]]]);
      expect(enviado(formDataDeHtml(html))).toEqual(campos);
      expect(alertas(html), "y el error se dice").toEqual([frase]);
    });
  }

  it("startDryingAction: un éxito no devuelve nada, redirige a la ficha como hoy", async () => {
    await expect(startDryingAction({}, form(ENVIOS["DryingForm, con paso"]))).rejects.toThrow("redirect:/lots/lote-1");
  });

  it("control — DryingForm: sin rechazo, y con un error sin lo enviado, pinta lo de hoy (el paso propuesto, todo lo demás vacío)", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "algo falló" }],
    ] as const) {
      expect(enviado(formDataDeHtml(pintar(secado(), [[startDryingAction, [estado]]]))), caso).toEqual(DE_HOY.DryingForm);
    }
  });
});

describe("BandejasDelSecado, bajar la última — un rechazo conserva cómo terminó, el lote de salida, la cantidad y las lecturas marcadas", () => {
  it("bajarBandejaAction: un rechazo del servicio devuelve su código, lo enviado SIN la bandeja, el lote ni `esUltima`, y las lecturas marcadas aparte", async () => {
    dep.bajar.mockRejectedValueOnce(new LotProcessError("lectura_de_cierre_ajena"));
    await expect(bajarBandejaAction({}, form([...ENVIOS["bajar la última"], ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]))).resolves.toEqual({
      error: "lectura_de_cierre_ajena",
      enviado: { endedOutcome: "interrupted", outputLotCode: "PG-07", outputLotType: "dry_cherry", quantity: "84.5", unit: "kg" },
      enviadoRepetido: { lecturasDeCierre: ["m1", "m3"] },
    });
    expect(dep.bajar, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("bajarBandejaAction: el rechazo de su propia lectura del formulario (sin desenlace) también devuelve lo enviado, sin llegar al servicio", async () => {
    await expect(bajarBandejaAction({}, form(ENVIOS["bajar la última, sin desenlace"]))).resolves.toEqual({
      error: "desenlace_requerido",
      enviado: { outputLotCode: "PG-07", outputLotType: "parchment", quantity: "", unit: "" },
      enviadoRepetido: { lecturasDeCierre: ["m2"] },
    });
    expect(dep.bajar).not.toHaveBeenCalled();
  });

  it("bajarBandejaAction: un éxito devuelve lo de siempre, un estado vacío", async () => {
    await expect(bajarBandejaAction({}, form(ENVIOS["bajar la última"]))).resolves.toEqual({});
  });

  it("ida y vuelta — bajar la última: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.bajar.mockRejectedValueOnce(new LotProcessError("lectura_de_cierre_ajena"));
    const estado = await bajarBandejaAction({}, form(ENVIOS["bajar la última"]));
    const html = pintar(bandejas(), [[bajarBandejaAction, [estado]]]);
    expect(enviado(formDataDeHtml(html, ULTIMA))).toEqual(ENVIOS["bajar la última"]);
    expect(alertas(html), "y el error se dice").toEqual([S.error_lectura_de_cierre_ajena]);
  });

  it("ida y vuelta — bajar la última, sin desenlace: el rechazo de la acción misma vuelve también con lo enviado", async () => {
    const estado = await bajarBandejaAction({}, form(ENVIOS["bajar la última, sin desenlace"]));
    const html = pintar(bandejas(), [[bajarBandejaAction, [estado]]]);
    expect(enviado(formDataDeHtml(html, ULTIMA))).toEqual(ENVIOS["bajar la última, sin desenlace"]);
    expect(alertas(html)).toEqual([S.error_desenlace_requerido]);
  });

  it("control — bajar la última: sin rechazo, y con un error sin lo enviado, pinta lo de hoy", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "ya_bajada" }],
    ] as const) {
      expect(enviado(formDataDeHtml(pintar(bandejas(), [[bajarBandejaAction, [estado]]]), ULTIMA)), caso).toEqual(DE_HOY["bajar la última"]);
    }
  });
});

describe("BandejasDelSecado, mover — un rechazo conserva la posición elegida, en SU fila", () => {
  it("ida y vuelta — mover: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.mover.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    const estado = await moverBandejaAction({}, form(ENVIOS.mover));
    const html = pintar(bandejas(), [[moverBandejaAction, [estado]]]);
    expect(enviado(formDataDeHtml(html, MOVER_T1))).toEqual(ENVIOS.mover);
    expect(alertas(html), "y el error se dice").toEqual([S.error_bandeja_ocupada]);
  });

  it("cada fila tiene su estado: el rechazo de una bandeja no se pinta en la de al lado —ni su posición elegida ni su error—", async () => {
    dep.mover.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    const estado = await moverBandejaAction({}, form(ENVIOS.mover));
    // La primera llamada con `moverBandejaAction` es la fila t1, que es la que se rechazó; la segunda, la t2, nace con el estado inicial.
    const html = pintar(bandejas(DOS_CARGADAS), [[moverBandejaAction, [estado, undefined]]]);
    expect(enviado(formDataDeHtml(html, 1)), "la fila rechazada vuelve con su posición").toEqual(ENVIOS.mover);
    expect(enviado(formDataDeHtml(html, 3)), "la fila de al lado no hereda la posición de la otra").toEqual([
      ["lotId", "lote-1"],
      ["equipmentId", "eq-2"],
    ]);
    expect(alertas(html), "un solo error, el de la fila rechazada").toEqual([S.error_bandeja_ocupada]);
    // Control: las dos filas tienen su formulario de mover (si no, «la de al lado no hereda» no miraría nada).
    expect(formDataDeHtml(html, 3).get("equipmentId")).toBe("eq-2");
  });

  it("control — mover: sin rechazo, y con un error sin lo enviado, pinta lo de hoy («Mover a…», que un navegador no manda)", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "bandeja_ocupada" }],
    ] as const) {
      expect(enviado(formDataDeHtml(pintar(bandejas(), [[moverBandejaAction, [estado]]]), MOVER_T1)), caso).toEqual(DE_HOY.mover);
    }
  });
});

describe("BandejasDelSecado, cargar — un rechazo conserva la bandeja elegida", () => {
  it("cargarBandejaAction: un rechazo devuelve su código y SÓLO la bandeja elegida —ni el lote ni la corrida ocultos, ni lo que sobre—", async () => {
    dep.cargar.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    await expect(cargarBandejaAction({}, form([...ENVIOS.cargar, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({
      error: "bandeja_ocupada",
      enviado: { equipmentId: "eq-9" },
    });
    expect(dep.cargar, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("cargarBandejaAction: un éxito devuelve lo de siempre, un estado vacío", async () => {
    await expect(cargarBandejaAction({}, form(ENVIOS.cargar))).resolves.toEqual({});
  });

  it("ida y vuelta — cargar: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.cargar.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    const estado = await cargarBandejaAction({}, form(ENVIOS.cargar));
    const html = pintar(bandejas(), [[cargarBandejaAction, [estado]]]);
    expect(enviado(formDataDeHtml(html, CARGAR))).toEqual(ENVIOS.cargar);
    expect(alertas(html), "y el error se dice").toEqual([S.error_bandeja_ocupada]);
  });

  it("control — cargar: sin rechazo, y con un error sin lo enviado, pinta lo de hoy (la bandeja sin elegir)", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "bandeja_ocupada" }],
    ] as const) {
      expect(enviado(formDataDeHtml(pintar(bandejas(), [[cargarBandejaAction, [estado]]]), CARGAR)), caso).toEqual(DE_HOY.cargar);
    }
  });

  it("control del montaje: con una bandeja cargada hay tres formularios —bajar la última, mover y cargar— y en ese orden; con dos, cinco", () => {
    const una = pintar(bandejas());
    expect(formDataDeHtml(una, ULTIMA).get("esUltima")).toBe("1");
    expect(formDataDeHtml(una, MOVER_T1).get("equipmentId")).toBe("eq-1");
    expect(formDataDeHtml(una, CARGAR).get("dryingRunId")).toBe("sec-1");
    expect(() => formDataDeHtml(una, 3)).toThrow(/tiene 3 formularios/);
    expect(() => formDataDeHtml(pintar(bandejas(DOS_CARGADAS)), 5)).toThrow(/tiene 5 formularios/);
  });
});

describe("cada <form> se remonta con la respuesta de SU acción (key={vuelta…}): sin eso React 19 lo reinicia al terminar y un desplegable vuelve a «— elige —»", () => {
  /** La fuente, sin comentarios, de `function <nombre>(` hasta la siguiente declaración de primer nivel; `""` si no está. */
  function cuerpo(ruta: string, nombre: string): string {
    const fuente = sinComentarios(readFileSync(ruta, "utf8"));
    const desde = fuente.search(new RegExp(`^(?:export )?function ${nombre}\\(`, "m"));
    if (desde === -1) return "";
    const hasta = fuente.slice(desde + 1).search(/^(?:export )?(?:function|const|interface|type) /m);
    return fuente.slice(desde, hasta === -1 ? undefined : desde + 1 + hasta);
  }
  const BANDEJAS = "app/components/traceability/BandejasDelSecado.tsx";

  it("fuente — DryingForm: llama a useVueltaDeLaAccion(state) y su <form> lleva key={vuelta}", () => {
    const suyo = cuerpo("app/components/traceability/DryingForm.tsx", "DryingForm");
    expect(suyo.length, "no se encontró DryingForm: la prueba quedó ciega").toBeGreaterThan(200);
    expect(suyo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(suyo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });

  it("fuente — BandejasDelSecado, bajar: sus dos <form> (una bandeja y la última) llevan key={vueltaDeBajar}, la vuelta de bajarBandejaAction", () => {
    const suyo = cuerpo(BANDEJAS, "BandejasDelSecado");
    expect(suyo.length, "no se encontró BandejasDelSecado: la prueba quedó ciega").toBeGreaterThan(200);
    expect(suyo).toMatch(/const \[bajar, accionBajar\] = useActionState\(bajarBandejaAction, \{\}\);/);
    expect(suyo).toMatch(/const vueltaDeBajar = useVueltaDeLaAccion\(bajar\);/);
    expect(suyo).toMatch(/<form key=\{vueltaDeBajar\} action=\{accionBajar\} style=\{\{ display: "inline" \}\}>/);
    expect(suyo).toMatch(/<form key=\{vueltaDeBajar\} action=\{accionBajar\} className="nn-form"/);
  });

  it("fuente — BandejasDelSecado, cargar: su <form> lleva key={vueltaDeCargar}, la vuelta de cargarBandejaAction", () => {
    const suyo = cuerpo(BANDEJAS, "BandejasDelSecado");
    expect(suyo).toMatch(/const \[cargar, accionCargar\] = useActionState\(cargarBandejaAction, \{\}\);/);
    expect(suyo).toMatch(/const vueltaDeCargar = useVueltaDeLaAccion\(cargar\);/);
    expect(suyo).toMatch(/<form key=\{vueltaDeCargar\} action=\{accionCargar\}/);
  });

  it("fuente — MoverBandeja: tiene su PROPIO useActionState (uno por fila), llama a useVueltaDeLaAccion(mover) y su <form> lleva key={vuelta}", () => {
    const suyo = cuerpo(BANDEJAS, "MoverBandeja");
    expect(suyo.length, "no se encontró MoverBandeja: la prueba quedó ciega").toBeGreaterThan(200);
    expect(suyo).toMatch(/const \[mover, accionMover\] = useActionState\(moverBandejaAction, \{\}\);/);
    expect(suyo).toMatch(/const vuelta = useVueltaDeLaAccion\(mover\);/);
    expect(suyo).toMatch(/<form key=\{vuelta\} action=\{accionMover\}/);
    // Y la ficha no comparte un estado de mover para todas las filas: `BandejasDelSecado` no llama a `moverBandejaAction`.
    expect(cuerpo(BANDEJAS, "BandejasDelSecado")).not.toContain("moverBandejaAction");
  });

  it("control del análisis: cada cuerpo es el de su función, y lo comentado no cuenta", () => {
    expect(cuerpo(BANDEJAS, "una-que-no-existe")).toBe("");
    expect(sinComentarios("// <form key={vueltaDeBajar} action={accionBajar}\nconst x = 1;")).not.toContain("<form key=");
  });
});
