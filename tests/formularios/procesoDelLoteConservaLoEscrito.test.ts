/**
 * El proceso de un lote — los cinco formularios de `ProcesoDelLote.tsx` que no son abrir (ése es el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`):
 * registrar un manejo, cerrar, cambiar el objetivo de humedad, cambiar la intención y devolver a secado. Tanda 2 del arreglo «un formulario rechazado se
 * vacía» (decisión de Daniel del 2026-12-10; el defecto, en `CLAUDE.md`).
 *
 * Lo mismo que el piloto, formulario por formulario: la acción, al rechazar, devuelve LO ENVIADO —sólo los campos que el operario escribe o elige, nunca el
 * proceso ni el lote ocultos, que los pone la página—, y el formulario lo pinta y se remonta con cada respuesta (`key={vuelta}`). La prueba que manda es la
 * **ida y vuelta**: el `FormData` que mandaría un navegador → la acción DE VERDAD, con su servicio simulado para que rechace → se pinta con el estado que
 * devolvió → `formDataDeHtml` de ese HTML tiene que ser IGUAL a lo enviado. Una por formulario, para que un flip diga cuál cae.
 *
 * **Lo que el manejo añade al piloto**: el paso de la receta, el acto declarado y el motivo viven en `ElegirPaso` —con su desplegable CONTROLADO, cuyo estado
 * nacía de la propuesta y no de lo enviado—, y las lecturas que lo motivaron son un grupo de casillas con un mismo `name` (`loEnviadoRepetido`). Elegir
 * «Ninguno» despliega el tipo y el motivo: eso también tiene que nacer de lo enviado, o la ida y vuelta no cuadra.
 *
 * Los envíos se escriben a mano, campo a campo y en el orden del documento, como en el piloto; el control de abajo comprueba que un formulario recién pintado
 * manda esos mismos nombres en ese mismo orden. Lo que no se puede medir sin navegador es el reinicio en sí (no hay jsdom): que el `<form>` lleve la `key`
 * lo atan las pruebas de la fuente, y el porqué está en la cabecera de `useVueltaDeLaAccion`.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales (el `instanceof` de `friendlyError` es el de verdad).
 */
import { readFileSync } from "node:fs";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PasosParaElegir } from "../../lib/recetas/pasosDelFormulario";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  registrar: vi.fn(),
  cerrar: vi.fn(),
  objetivo: vi.fn(),
  intencion: vi.fn(),
  devolver: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  // Lo único que cambia: `useActionState` devuelve el estado que la prueba pida (el de un rechazo) y una URL en vez de la función que React ataría.
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/proceso", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({
  getTranslations: () => Promise.resolve((clave: string, params?: { detail?: string }) => (params?.detail ? `${clave}|${params.detail}` : clave)),
}));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/lotProcess", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotProcess")>()),
  registrarIntervencion: dep.registrar,
  cerrarProceso: dep.cerrar,
  cambiarObjetivoDeHumedad: dep.objetivo,
  cambiarIntencion: dep.intencion,
  devolverASecado: dep.devolver,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const acciones = await import("../../app/actions/traceability");
const formularios = await import("../../app/components/traceability/ProcesoDelLote");
const { LotProcessError } = await import("../../lib/traceability/errorDeProceso");

type Campos = readonly (readonly [string, string])[];

const PASOS: PasosParaElegir = {
  visible: true,
  recetaTienePasos: true,
  pasos: [
    { stepId: "paso-1", seq: 1, tipo: "pulping", intencion: null, opcional: false, hechos: 0, pendiente: true },
    { stepId: "paso-2", seq: 2, tipo: "washing", intencion: "lavar hasta que no quede nada", opcional: false, hechos: 0, pendiente: true },
  ],
  tipos: [
    { id: "tipo-despulpado", tipo: "pulping" },
    { id: "tipo-lavado", tipo: "washing" },
  ],
};
const LECTURAS = [
  { id: "m1", etiqueta: "temperature 27 C · 2026-03-02 10:30" },
  { id: "m2", etiqueta: "temperature 24 C · 2026-03-01 09:00" },
  { id: "m3", etiqueta: "ph 4.1 pH · 2026-03-01 08:00" },
];

/**
 * Un caso por formulario: el componente con sus props, la acción, el servicio que la prueba hace rechazar (con un código real), y lo que manda un navegador.
 * `ocultos` son los ids que pone la página: viajan en el envío y NO vuelven en lo enviado.
 */
interface Caso {
  componente: ComponentType<never>;
  props: object;
  accion: (estado: object, formData: FormData) => Promise<unknown>;
  servicio: ReturnType<typeof vi.fn>;
  rechazo: Error;
  frase: string;
  ocultos: readonly string[];
  /** Lo que se manda, campo a campo y en el orden del documento, como un navegador: una casilla sólo si está marcada. */
  campos: Campos;
  /** Lo que se manda sin tocar nada recién cargada la página (el control). */
  deHoy: Campos;
  /** Los grupos de casillas con un mismo `name` (`loEnviadoRepetido`), si el formulario tiene. */
  repetidos?: readonly string[];
}

const CASOS = {
  // Con un paso que NO es el propuesto (la propuesta es el 1), el «cómo», notas y dos de las tres lecturas.
  "IntervencionForm, con paso": {
    componente: formularios.IntervencionForm,
    props: { lotProcessId: "proc-1", lotId: "lote-1", opciones: [{ id: "cat-1", label: "Despulpadora" }, { id: "cat-2", label: "Canal" }], paso: PASOS, lecturas: LECTURAS },
    accion: acciones.registrarIntervencionAction,
    servicio: dep.registrar,
    rechazo: new LotProcessError("lectura_de_cierre_ajena"),
    frase: "error_proceso_lectura_de_cierre_ajena",
    ocultos: ["lotProcessId", "lotId"],
    campos: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["recipeStepId", "paso-2"],
      ["catalogValueId", "cat-2"],
      ["notes", "a mano, con guantes"],
      ["lecturasDeCierre", "m1"],
      ["lecturasDeCierre", "m3"],
    ],
    deHoy: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["recipeStepId", "paso-1"],
      ["catalogValueId", ""],
      ["notes", ""],
    ],
    repetidos: ["lecturasDeCierre"],
  },
  // «Ninguno»: se despliegan el acto declarado y el motivo de la desviación, y ninguna lectura marcada.
  "IntervencionForm, sin paso": {
    componente: formularios.IntervencionForm,
    props: { lotProcessId: "proc-1", lotId: "lote-1", opciones: [{ id: "cat-1", label: "Despulpadora" }, { id: "cat-2", label: "Canal" }], paso: PASOS, lecturas: LECTURAS },
    accion: acciones.registrarIntervencionAction,
    servicio: dep.registrar,
    rechazo: new LotProcessError("desviacion_sin_motivo"),
    frase: "error_proceso_desviacion_sin_motivo",
    ocultos: ["lotProcessId", "lotId"],
    campos: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["recipeStepId", ""],
      ["stepTypeValueId", "tipo-lavado"],
      ["motivoDesviacion", "el canal estaba libre"],
      ["catalogValueId", "cat-1"],
      ["notes", ""],
    ],
    deHoy: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["recipeStepId", "paso-1"],
      ["catalogValueId", ""],
      ["notes", ""],
    ],
    repetidos: ["lecturasDeCierre"],
  },
  CerrarProcesoForm: {
    componente: formularios.CerrarProcesoForm,
    props: { lotProcessId: "proc-1", lotId: "lote-1", mediciones: [{ id: "med-1", label: "11,2 % · 3 mar" }, { id: "med-2", label: "10,8 % · 4 mar" }] },
    accion: acciones.cerrarProcesoAction,
    servicio: dep.cerrar,
    rechazo: new LotProcessError("moisture_above_target"),
    frase: "error_proceso_moisture_above_target",
    ocultos: ["lotProcessId", "lotId"],
    campos: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["closingMoistureMeasurementId", "med-2"],
    ],
    deHoy: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["closingMoistureMeasurementId", ""],
    ],
  },
  CambiarObjetivoForm: {
    componente: formularios.CambiarObjetivoForm,
    props: { lotProcessId: "proc-1", lotId: "lote-1", actual: 11 },
    accion: acciones.cambiarObjetivoAction,
    servicio: dep.objetivo,
    rechazo: new LotProcessError("process_already_closed"),
    frase: "error_proceso_process_already_closed",
    ocultos: ["lotProcessId", "lotId"],
    campos: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["targetMoisturePct", "10.5"],
      ["razon", "el comprador lo pide más seco"],
    ],
    deHoy: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["targetMoisturePct", "11"],
      ["razon", ""],
    ],
  },
  CambiarIntencionForm: {
    componente: formularios.CambiarIntencionForm,
    props: { lotProcessId: "proc-1", lotId: "lote-1", actual: "Lavado clásico" },
    accion: acciones.cambiarIntencionAction,
    servicio: dep.intencion,
    rechazo: new LotProcessError("intent_required"),
    frase: "error_proceso_intent_required",
    ocultos: ["lotProcessId", "lotId"],
    campos: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["intent", "Lavado con remojo de doce horas"],
      ["razon", "probar el remojo"],
    ],
    deHoy: [
      ["lotProcessId", "proc-1"],
      ["lotId", "lote-1"],
      ["intent", "Lavado clásico"],
      ["razon", ""],
    ],
  },
  DevolverASecadoForm: {
    componente: formularios.DevolverASecadoForm,
    props: { lotId: "lote-1", motivos: [{ id: "mot-1", label: "error_de_medicion" }, { id: "mot-2", label: "otro" }] },
    accion: acciones.devolverASecadoAction,
    servicio: dep.devolver,
    rechazo: new LotProcessError("motivo_otro_requiere_nota"),
    frase: "error_proceso_motivo_otro_requiere_nota",
    ocultos: ["lotId"],
    campos: [
      ["lotId", "lote-1"],
      ["motivoValueId", "mot-2"],
      ["nota", "  "],
    ],
    deHoy: [
      ["lotId", "lote-1"],
      ["motivoValueId", ""],
      ["nota", ""],
    ],
  },
} satisfies Record<string, Caso>;

function form(campos: Campos): FormData {
  const f = new FormData();
  for (const [nombre, valor] of campos) f.append(nombre, valor);
  return f;
}
/** Lo enviado que la acción tiene que devolver: los campos sueltos del formulario, sin los ocultos ni los grupos. */
const sueltos = (c: Caso) => Object.fromEntries(c.campos.filter(([n]) => !c.ocultos.includes(n) && !(c.repetidos ?? []).includes(n)));
/** Y los grupos, con todos sus valores en orden. */
const grupos = (c: Caso) => Object.fromEntries((c.repetidos ?? []).map((n) => [n, c.campos.filter(([m]) => m === n).map(([, v]) => v)]));
/** Lo que la acción devuelve al rechazar: la frase, lo enviado y, si hay, los grupos. */
const rechazoEsperado = (c: Caso) => ({ error: c.frase, enviado: sueltos(c), ...(c.repetidos ? { enviadoRepetido: grupos(c) } : {}) });

function pintar(c: Caso, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(c.componente, c.props as never));
  } finally {
    dep.estado = undefined;
  }
}
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Los valores de las opciones marcadas (`selected`) del `<select name="…">`; `null` si no hay ese select. */
function elegidas(html: string, nombre: string): string[] | null {
  const cuerpo = new RegExp(`<select\\b[^>]*\\bname="${escapar(nombre)}"[^>]*>([\\s\\S]*?)</select>`).exec(html)?.[1];
  if (cuerpo === undefined) return null;
  return [...cuerpo.matchAll(/<option([^>]*)>/g)].filter((m) => /\sselected\b/.test(m[1]!)).map((m) => /value="([^"]*)"/.exec(m[1]!)?.[1] ?? "");
}
/** Las casillas marcadas del grupo `nombre`, por su valor. */
const marcadas = (html: string, nombre: string): string[] =>
  [...html.matchAll(/<input\b[^>]*>/g)]
    .map((m) => m[0])
    .filter((e) => e.includes(`name="${nombre}"`) && /\schecked=""/.test(e))
    .map((e) => /\svalue="([^"]*)"/.exec(e)?.[1] ?? "");

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  for (const s of [dep.registrar, dep.cerrar, dep.objetivo, dep.intencion, dep.devolver]) s.mockResolvedValue({});
  dep.estado = undefined;
});

describe("las cinco acciones del proceso — un rechazo devuelve lo enviado (la lista blanca); un éxito redirige como hoy", () => {
  for (const [nombre, c] of Object.entries(CASOS) as [string, Caso][]) {
    it(`${nombre}: un rechazo devuelve su frase y EXACTAMENTE los campos del formulario —ni los ids ocultos ni lo que sobre—`, async () => {
      c.servicio.mockRejectedValueOnce(c.rechazo);
      // Lo que sobra: lo que Next añade al enviar y lo que un envío forjado traiga. Ninguno es un campo del formulario y ninguno vuelve.
      const f = form([...c.campos, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]);
      await expect(c.accion({}, f)).resolves.toEqual(rechazoEsperado(c));
      expect(c.servicio, "control: el rechazo salió del servicio, no de un formulario mal armado").toHaveBeenCalledTimes(1);
    });

    it(`${nombre}: un éxito no devuelve nada, redirige al proceso como hoy`, async () => {
      await expect(c.accion({}, form(c.campos))).rejects.toThrow("redirect:/lots/lote-1/process");
      expect(c.servicio).toHaveBeenCalledTimes(1);
    });
  }
});

describe("los cinco formularios — tras un rechazo pintan lo que el operario mandó, no lo guardado", () => {
  it("IntervencionForm, con paso: vuelve el paso ELEGIDO (no el propuesto), sin motivo ni acto, el «cómo», las notas y sólo las lecturas marcadas", () => {
    const c = CASOS["IntervencionForm, con paso"];
    const html = pintar(c, { ...rechazoEsperado(c), error: "Esa lectura no es de este lote." });
    expect(elegidas(html, "recipeStepId")).toEqual(["paso-2"]);
    expect(html).not.toContain('name="motivoDesviacion"');
    expect(html).not.toContain('name="stepTypeValueId"');
    expect(elegidas(html, "catalogValueId")).toEqual(["cat-2"]);
    expect(marcadas(html, "lecturasDeCierre")).toEqual(["m1", "m3"]);
    expect(alerta(html)).toBe("Esa lectura no es de este lote.");
  });

  it("IntervencionForm, sin paso: vuelve «Ninguno», y con él el acto declarado y el motivo, que sólo se despliegan con «Ninguno»", () => {
    const c = CASOS["IntervencionForm, sin paso"];
    const html = pintar(c, rechazoEsperado(c));
    expect(elegidas(html, "recipeStepId")).toEqual([""]);
    expect(elegidas(html, "stepTypeValueId")).toEqual(["tipo-lavado"]);
    expect(/<textarea\b[^>]*name="motivoDesviacion"[^>]*>([\s\S]*?)<\/textarea>/.exec(html)?.[1]).toBe("el canal estaba libre");
    expect(marcadas(html, "lecturasDeCierre")).toEqual([]);
  });

  for (const [nombre, c] of Object.entries(CASOS) as [string, Caso][]) {
    it(`ida y vuelta — ${nombre}: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio`, async () => {
      c.servicio.mockRejectedValueOnce(c.rechazo);
      const estado = await c.accion({}, form(c.campos));
      const html = pintar(c, estado);
      expect([...formDataDeHtml(html).entries()]).toEqual(c.campos);
      expect(alerta(html), "y el error se dice").toBe(c.frase);
    });
  }

  for (const [nombre, c] of Object.entries(CASOS) as [string, Caso][]) {
    it(`control — ${nombre}: sin rechazo, y con un error sin lo enviado, pinta lo de hoy; y el envío escrito a mano lleva cada campo que pinta el de hoy`, () => {
      for (const [caso, estado] of [
        ["el estado inicial", undefined],
        ["un error sin lo enviado", { error: "algo falló" }],
      ] as const) {
        expect([...formDataDeHtml(pintar(c, estado)).entries()], caso).toEqual(c.deHoy);
      }
      expect(alerta(pintar(c)), "sin rechazo no hay alerta").toBeNull();
      // El envío a mano no se salta ningún campo que el formulario manda siempre (lo que añade son las casillas marcadas y lo que despliega «Ninguno»); que no
      // invente ninguno lo dice la ida y vuelta, que exige que el formulario lo pinte.
      const delEnvio = new Set(c.campos.map(([n]) => n));
      expect(c.deHoy.map(([n]) => n).filter((n) => !delEnvio.has(n))).toEqual([]);
    });
  }
});

describe("el <form> de cada uno se remonta con cada respuesta (key={vuelta}): sin eso React 19 lo reinicia al terminar, y un desplegable controlado queda en blanco", () => {
  const fuente = sinComentarios(readFileSync("app/components/traceability/ProcesoDelLote.tsx", "utf8"));
  /** El cuerpo de `export function <nombre>(` hasta la siguiente función exportada (o el final). */
  function cuerpo(nombre: string): string {
    const desde = fuente.indexOf(`export function ${nombre}(`);
    const hasta = fuente.indexOf("export function ", desde + 1);
    return desde === -1 ? "" : fuente.slice(desde, hasta === -1 ? undefined : hasta);
  }
  for (const nombre of ["IntervencionForm", "CerrarProcesoForm", "CambiarObjetivoForm", "CambiarIntencionForm", "DevolverASecadoForm"]) {
    it(`fuente — ${nombre}: llama a useVueltaDeLaAccion(estado) y su <form> lleva key={vuelta}`, () => {
      const suyo = cuerpo(nombre);
      expect(suyo.length, `no se encontró ${nombre}: la prueba quedó ciega`).toBeGreaterThan(200);
      expect(suyo).toMatch(/const vuelta = useVueltaDeLaAccion\(estado\);/);
      expect(suyo).toMatch(/<form key=\{vuelta\} action=\{accion\}/);
    });
  }
  it("control del análisis: cada cuerpo es el de su función (no se solapan), y lo comentado no cuenta", () => {
    expect(cuerpo("CerrarProcesoForm")).not.toContain("export function CambiarObjetivoForm(");
    expect(cuerpo("DevolverASecadoForm")).toContain("devolverASecadoAction");
    expect(sinComentarios("// <form key={vuelta} action={accion}\nconst x = 1;")).not.toContain("<form key={vuelta}");
  });
});
