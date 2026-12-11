/**
 * Registrar una medición (`MeasurementForm`) — Tanda 2 del arreglo «un formulario rechazado se vacía» (decisión de Daniel del 2026-12-10; el defecto, en
 * `CLAUDE.md`). Es el que más se usa en el patio: un número, y alrededor el instrumento, su modo, el material, la zona, quién y cuándo. Un rechazo (un
 * valor fuera del rango físico, un modo que no casa con el material) borraba el número y la NOTA, devolvía los desplegables controlados a su primera
 * opción con el estado de React diciendo otra cosa, y rellenaba «cuándo se midió» con AHORA: la hora que el operario había corregido se perdía sin aviso.
 *
 * Como el piloto (`tests/recetas/abrirProcesoConservaLoEscrito.test.ts`): la acción devuelve lo enviado —sin la clave de envío, el lote, la procedencia ni
 * las corridas ocultos, que los pone la página, ni el desfase horario, que lo escribe el navegador— y el formulario lo pinta y se remonta con cada respuesta.
 * Lo que este formulario añade:
 *
 * - **No redirige al guardar**: sigue montado para la lectura siguiente. El instrumento, el modo, el material, la zona y la variable son estado de React
 *   FUERA del `<form>`, así que el remonte no los toca; tras un éxito vuelven a lo de cargar la página —antes del arreglo lo hacía el reinicio del DOM, con
 *   el estado desfasado—, y tras un rechazo, a lo enviado. Lo mide `pintarRespuestas`, como la revisión de la Tanda 1 (H1) en recibir cereza.
 * - **La inspección de la pasada** viaja en un oculto que no pone la página sino el operario (su desplegable) o la respuesta del guardado anterior: vuelve en
 *   lo enviado, o un rechazo la perdería y la lectura siguiente abriría otra inspección.
 * - **Lo vacío no viaja**: el formulario manda `sinCamposVacios(datos)`, así que la ida y vuelta compara después de quitar los blancos. El desfase lo escribe
 *   el navegador al montar (en el HTML del servidor sale vacío) y se compara aparte.
 *
 * Hermética: el servicio está simulado; las clases de error son las reales.
 */
import { readFileSync } from "node:fs";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sinCamposVacios } from "../../lib/traceability/avisoDeModo";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  registrar: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
  /** Varias respuestas seguidas sobre el mismo componente vivo (`pintarRespuestas`); `undefined` = una sola, `estado`. */
  respuestas: undefined as readonly unknown[] | undefined,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // Una respuesta por pasada, como en `recibirCerezaConservaLoEscrito.test.ts`: con varias, avanza a la siguiente con una actualización DURANTE el render,
    // y el renderizador del servidor repite el componente al momento conservando su estado —lo que hace el del navegador con una respuesta nueva—.
    useActionState: (_accion: unknown, inicial: unknown) => {
      const [n, setN] = real.useState(0);
      const respuestas = dep.respuestas ?? [dep.estado ?? inicial];
      if (n < respuestas.length - 1) setN(n + 1);
      return [respuestas[n], "/__accion/medicion", false];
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
vi.mock("../../lib/traceability/measurements", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/measurements")>()),
  recordMeasurement: dep.registrar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { recordMeasurementAction } = await import("../../app/actions/traceability");
const { MeasurementForm } = await import("../../app/components/traceability/MeasurementForm");
const { MeasurementValidationError } = await import("../../lib/traceability/measurements");

type Props = ComponentProps<typeof MeasurementForm>;
type Campos = readonly (readonly [string, string])[];

const INSTRUMENTOS: Props["instrumentos"] = [
  {
    id: "eq-1",
    name: "Termómetro de punta",
    modos: [
      { id: "modo-1", label: "Pulpa", materialState: "CHERRY", variable: "temperature", rangeMin: null, rangeMax: null },
      { id: "modo-2", label: "Pergamino", materialState: "PARCHMENT", variable: "temperature", rangeMin: null, rangeMax: null },
    ],
  },
  { id: "eq-2", name: "Higrómetro", modos: [] },
];
const OBSERVADORES = [
  { id: "p-1", displayName: "Daniel" },
  { id: "p-2", displayName: "Rosa" },
];

/** La pantalla del lote, sin nada prellenado: cada dato se elige en su desplegable. */
const SUELTA: Props = { lotId: "lote-1", claveDeEnvio: "clave-1", observers: OBSERVADORES, selfPersonId: "p-1", instrumentos: INSTRUMENTOS };
/** La cola de secado: la variable, el instrumento, su modo y el material llegan decididos y se mandan ocultos; hay una inspección que elegir. */
const DE_LA_COLA: Props = {
  lotId: "lote-1",
  claveDeEnvio: "clave-2",
  observers: OBSERVADORES,
  selfPersonId: "p-1",
  dryingRunId: "sec-1",
  instrumentos: INSTRUMENTOS,
  inspecciones: [{ id: "insp-1", label: "Pasada de la mañana" }],
  variableInicial: "moisture",
  instrumentInicial: "eq-1",
  modoInicial: "modo-2",
  materialInicial: "PARCHMENT",
};

/**
 * Lo que un navegador manda desde cada una, campo a campo y en el orden del documento, ANTES de `sinCamposVacios`: el desfase lo escribió el navegador al
 * montar; la hora, el operario (corregida: midió antes de anotar).
 */
const ENVIOS: Record<"suelta" | "de la cola", { props: Props; campos: Campos }> = {
  suelta: {
    props: SUELTA,
    campos: [
      ["claveDeEnvio", "clave-1"],
      ["lotId", "lote-1"],
      ["tzOffsetMinutes", "300"],
      ["provenanceClass", "measured_fact"],
      ["variable", "temperature"],
      ["value", "81.5"],
      ["unit", "F"],
      ["occurredAt", "2026-03-02T07:30"],
      ["materialState", "PARCHMENT"],
      ["instrumentId", "eq-1"],
      ["instrumentModeId", "modo-2"],
      ["samplingZone", "NORTH"],
      ["operatorPersonId", "p-2"],
      ["notes", "a la sombra del beneficio"],
    ],
  },
  // Con la inspección que el servidor abrió con la lectura anterior de la pasada (no está entre las del desplegable) y sin nota.
  "de la cola": {
    props: DE_LA_COLA,
    campos: [
      ["claveDeEnvio", "clave-2"],
      ["lotId", "lote-1"],
      ["tzOffsetMinutes", "300"],
      ["provenanceClass", "measured_fact"],
      ["dryingRunId", "sec-1"],
      ["samplingEventId", "insp-9"],
      ["variable", "moisture"],
      ["materialState", "PARCHMENT"],
      ["instrumentId", "eq-1"],
      ["instrumentModeId", "modo-2"],
      ["value", "9.4"],
      ["unit", "%"],
      ["occurredAt", "2026-03-02T09:15"],
      ["samplingZone", "CENTER"],
      ["operatorPersonId", "p-1"],
      ["notes", ""],
    ],
  },
};
/** Los ocultos que pone la página (o el navegador, el desfase): viajan y NO vuelven en lo enviado. */
const NO_VUELVEN = ["claveDeEnvio", "lotId", "tzOffsetMinutes", "provenanceClass", "fermentationRunId", "dryingRunId", "storageAssignmentId"];

const form = (campos: Campos): FormData => {
  const f = new FormData();
  for (const [n, v] of campos) f.append(n, v);
  return f;
};
const pares = (f: FormData): [string, string][] => [...f.entries()].map(([n, v]) => [n, String(v)]);
/** Lo que llega a la acción: el formulario la llama con `sinCamposVacios(datos)`. */
const loQueLlega = (campos: Campos) => pares(sinCamposVacios(form(campos)));
/** Lo que se compara en la ida y vuelta: lo que llega, sin el desfase, que el navegador vuelve a escribir al montar y en el HTML del servidor sale vacío. */
const sinDesfase = (p: [string, string][]) => p.filter(([n]) => n !== "tzOffsetMinutes");

function pintar(props: Props, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(MeasurementForm, props));
  } finally {
    dep.estado = undefined;
  }
}
/** Varias respuestas seguidas sobre el MISMO componente vivo (ver el `vi.mock` de React): lo que se pinta tras la última. */
function pintarRespuestas(props: Props, respuestas: readonly unknown[]): string {
  dep.respuestas = respuestas;
  try {
    return renderToStaticMarkup(createElement(MeasurementForm, props));
  } finally {
    dep.respuestas = undefined;
  }
}
const reenvio = (html: string) => sinDesfase(pares(sinCamposVacios(formDataDeHtml(html))));
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
const rechazo = () => new MeasurementValidationError("value_out_of_range");
const FRASE = "error_measurement|value_out_of_range";
/** Lo que la acción tiene que devolver al rechazar ese envío. */
const rechazoDe = (campos: Campos) => ({ error: FRASE, enviado: Object.fromEntries(loQueLlega(campos).filter(([n]) => !NO_VUELVEN.includes(n))) });

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.registrar.mockResolvedValue({ inspeccionId: null });
  dep.estado = undefined;
  dep.respuestas = undefined;
});

describe("recordMeasurementAction — un rechazo devuelve lo enviado (la lista blanca); un éxito devuelve lo de siempre", () => {
  it("un rechazo devuelve su frase y EXACTAMENTE lo que el operario escribe o elige: ni los ocultos de la página, ni el desfase, ni lo que sobre", async () => {
    for (const [caso, { campos }] of Object.entries(ENVIOS)) {
      dep.registrar.mockRejectedValueOnce(rechazo());
      const f = sinCamposVacios(form([...campos, ["$ACTION_ID_abc", "x"], ["contrasena", "no-deberia-volver"]]));
      await expect(recordMeasurementAction({}, f), caso).resolves.toEqual(rechazoDe(campos));
    }
    expect(dep.registrar, "control: los dos rechazos salieron del servicio").toHaveBeenCalledTimes(2);
    // Control: lo esperado no está vacío y lleva la inspección de la pasada, que es un oculto pero no de la página.
    expect(rechazoDe(ENVIOS["de la cola"].campos).enviado).toMatchObject({ samplingEventId: "insp-9", occurredAt: "2026-03-02T09:15" });
  });

  it("un éxito no cambia: devuelve la inspección que usó o creó, o nada", async () => {
    dep.registrar.mockResolvedValueOnce({ inspeccionId: "insp-9" });
    await expect(recordMeasurementAction({}, form(loQueLlega(ENVIOS.suelta.campos)))).resolves.toEqual({ inspeccionId: "insp-9" });
    await expect(recordMeasurementAction({}, form(loQueLlega(ENVIOS.suelta.campos)))).resolves.toEqual({});
  });
});

describe("MeasurementForm — tras un rechazo pinta lo que el operario mandó", () => {
  for (const [caso, { props, campos }] of Object.entries(ENVIOS)) {
    it(`ida y vuelta — MeasurementForm, ${caso}: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio`, async () => {
      dep.registrar.mockRejectedValueOnce(rechazo());
      const estado = await recordMeasurementAction({}, sinCamposVacios(form(campos)));
      const html = pintar(props, estado);
      expect(reenvio(html)).toEqual(sinDesfase(loQueLlega(campos)));
      expect(alerta(html)).toBe(FRASE);
      // El desfase sale vacío del servidor (lo escribe el navegador al montar): por eso la comparación lo deja fuera, y no porque falte.
      expect(formDataDeHtml(html).get("tzOffsetMinutes")).toBe("");
    });
  }

  it("la hora corregida vuelve tal cual, en vez de AHORA: el campo nace con lo enviado y el efecto sólo rellena uno vacío", () => {
    const html = pintar(SUELTA, rechazoDe(ENVIOS.suelta.campos));
    expect(/<input\b[^>]*name="occurredAt"[^>]*>/.exec(html)?.[0]).toContain('value="2026-03-02T07:30"');
    // Control: sin rechazo el campo sale vacío del servidor, para que lo rellene el navegador.
    expect(/<input\b[^>]*name="occurredAt"[^>]*>/.exec(pintar(SUELTA))?.[0]).toContain('value=""');
  });

  it("control: sin rechazo, y con un error sin lo enviado, pinta lo de hoy", () => {
    const deHoy = [
      ["claveDeEnvio", "clave-1"],
      ["lotId", "lote-1"],
      ["provenanceClass", "measured_fact"],
      ["variable", "temperature"],
      ["unit", "C"],
      ["operatorPersonId", "p-1"],
    ];
    for (const estado of [undefined, { error: "algo falló" }]) expect(reenvio(pintar(SUELTA, estado))).toEqual(deHoy);
    const deHoyDeLaCola = [
      ["claveDeEnvio", "clave-2"],
      ["lotId", "lote-1"],
      ["provenanceClass", "measured_fact"],
      ["dryingRunId", "sec-1"],
      ["variable", "moisture"],
      ["materialState", "PARCHMENT"],
      ["instrumentId", "eq-1"],
      ["instrumentModeId", "modo-2"],
      ["unit", "%"],
      ["operatorPersonId", "p-1"],
    ];
    for (const estado of [undefined, { error: "algo falló" }]) expect(reenvio(pintar(DE_LA_COLA, estado))).toEqual(deHoyDeLaCola);
    expect(alerta(pintar(SUELTA))).toBeNull();
  });
});

describe("MeasurementForm — no redirige: de una respuesta a la siguiente, lo de fuera del <form> sigue a la respuesta", () => {
  const deHoyTrasGuardar = [
    ["claveDeEnvio", "clave-1"],
    ["lotId", "lote-1"],
    ["provenanceClass", "measured_fact"],
    // La inspección que devolvió el guardado viaja con la lectura siguiente: tres zonas de una pasada son UNA inspección (eso no cambia).
    ["samplingEventId", "insp-9"],
    ["variable", "temperature"],
    ["unit", "C"],
    ["operatorPersonId", "p-1"],
  ];

  it("tras un ÉXITO, el instrumento, el modo, el material, la zona y la variable vuelven a lo de cargar la página —no a lo de la lectura anterior—", () => {
    const html = pintarRespuestas(SUELTA, [rechazoDe(ENVIOS.suelta.campos), { inspeccionId: "insp-9" }]);
    expect(reenvio(html)).toEqual(deHoyTrasGuardar);
  });

  it("tras un SEGUNDO rechazo sigue lo enviado (no se repone el vacío en cada vuelta)", () => {
    const html = pintarRespuestas(SUELTA, [rechazoDe(ENVIOS.suelta.campos), rechazoDe(ENVIOS.suelta.campos)]);
    expect(reenvio(html)).toEqual(sinDesfase(loQueLlega(ENVIOS.suelta.campos)));
  });

  it("control de pintarRespuestas: con una sola respuesta es lo mismo que pintar, y con dos llega a la segunda", () => {
    expect(pintarRespuestas(SUELTA, [rechazoDe(ENVIOS.suelta.campos)])).toBe(pintar(SUELTA, rechazoDe(ENVIOS.suelta.campos)));
    expect(alerta(pintarRespuestas(SUELTA, [rechazoDe(ENVIOS.suelta.campos), { error: "otra frase", enviado: {} }]))).toBe("otra frase");
  });
});

describe("el <form> se remonta con cada respuesta (key={vuelta}): sin eso React 19 lo reinicia al terminar, y los desplegables controlados quedan en blanco", () => {
  it("fuente — MeasurementForm: llama a useVueltaDeLaAccion(state) y su <form> lleva key={vuelta}", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/MeasurementForm.tsx", "utf8"));
    expect(fuente).toContain("export function MeasurementForm(");
    expect(fuente).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(fuente).toMatch(/<form key=\{vuelta\} action=\{/);
  });

  // El remonte tiene un precio que `form.reset()` no tenía: un `<details>` sin `open` lleva su plegado en el DOM y nace cerrado en cada vuelta (revisión
  // de la Tanda 2, M1). Sin DOM, el clic que lo abre no se puede simular: se lee en la fuente, como la `key`.
  it("fuente — MeasurementForm: el <details> del detalle lleva open y onToggle con un estado de FUERA del <form>, así que el remonte no lo pliega", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/MeasurementForm.tsx", "utf8"));
    const declarado = fuente.search(/const \[detalleAbierto, setDetalleAbierto\] = useState\(false\);/);
    expect(declarado, "el estado del plegado existe, cerrado al cargar").toBeGreaterThan(-1);
    expect(declarado, "y se declara antes del <form> que se remonta, no dentro").toBeLessThan(fuente.indexOf("<form key={vuelta}"));
    expect(fuente).toMatch(/<details className="nn-details" open=\{detalleAbierto\} onToggle=\{\(e\) => setDetalleAbierto\(e\.currentTarget\.open\)\}>/);
  });

  it("control: el detalle sigue cerrado al cargar la página, y tras un rechazo o un éxito que nadie abrió", () => {
    const detalles = (html: string): string[] => html.match(/<details\b[^>]*>/g) ?? [];
    for (const html of [
      pintar(SUELTA),
      pintar(SUELTA, rechazoDe(ENVIOS.suelta.campos)),
      pintarRespuestas(SUELTA, [rechazoDe(ENVIOS.suelta.campos), { inspeccionId: "insp-9" }]),
    ]) {
      expect(detalles(html), "control: hay un <details> que mirar").toHaveLength(1);
      expect(detalles(html)[0]).not.toMatch(/\bopen\b/);
    }
  });
});
