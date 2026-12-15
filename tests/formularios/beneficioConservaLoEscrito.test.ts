/**
 * Crear o renombrar un beneficio — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10; el defecto y el arreglo
 * de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se repiten aquí).
 *
 * `FormularioBeneficio` tiene una vuelta que el piloto no tenía: **«sin finca» no manda padre**. Elegirla quita el `name` del desplegable de sitio
 * —el servidor lee la ausencia de `parentLocationId` como «sin finca» (ADR-198)— y despliega el de organización. Así que lo enviado no dice
 * «__sin_finca__» en ninguna parte: lo dice que falte el padre donde se ofrecía. Si el formulario no lo dedujera, la ida y vuelta no cuadraría
 * —volvería a «Elige un sitio», sin el desplegable de organización— y la tercera prueba lo ve.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  crear: vi.fn(),
  actualizar: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/beneficio", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/beneficios", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/beneficios")>()),
  crearBeneficio: dep.crear,
  actualizarBeneficio: dep.actualizar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { guardarBeneficioFormAction } = await import("../../app/actions/beneficios");
const { FormularioBeneficio } = await import("../../app/beneficio/ajustes/FormularioBeneficio");
const { BeneficioError } = await import("../../lib/traceability/beneficios");
const { LocationAccessError } = await import("../../lib/traceability/locations");

const T = es.AjustesDelBeneficio as Record<string, string>;
const RUTA = "app/beneficio/ajustes/FormularioBeneficio.tsx";

/** El alta, como la pinta `/beneficio/ajustes`: sitios de donde colgarlo y organizaciones donde crearlo sin finca. */
const ALTA = {
  padres: [
    { id: "sitio-rosina", name: "Finca Rosina" },
    { id: "sitio-kiva", name: "Kiva Estate" },
  ],
  organizaciones: [
    { id: "org-1", name: "DEMO Rivera Estate" },
    { id: "org-2", name: "DEMO Otra" },
  ],
};
/** La edición: sólo el nombre, con el id oculto que pone la página. */
const EDICION = { existente: { id: "ben-1", name: "Beneficio viejo" } };

/** Lo que un navegador manda, en el orden del documento, en los tres casos. */
const CON_FINCA: readonly [string, string][] = [
  ["parentLocationId", "sitio-kiva"],
  ["name", "Beneficio de la ladera"],
];
const SIN_FINCA: readonly [string, string][] = [
  ["organizationId", "org-2"],
  ["name", "Beneficio prestado"],
];
const RENOMBRAR: readonly [string, string][] = [
  ["locationId", "ben-1"],
  ["name", "Beneficio con nombre nuevo"],
];

function pintar(props: object, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(FormularioBeneficio, props));
  } finally {
    dep.estado = undefined;
  }
}
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Los valores de las opciones marcadas del `<select name="…">`, o `null` si no hay ese select. */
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
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.crear.mockResolvedValue({ id: "ben-nuevo" });
  dep.actualizar.mockResolvedValue({ id: "ben-1" });
  dep.estado = undefined;
});

describe("guardarBeneficioFormAction — un rechazo devuelve lo enviado (sitio, organización y nombre); un éxito redirige como hoy", () => {
  it("con finca, sin finca y al renombrar: cada rechazo devuelve su clave y EXACTAMENTE lo que el operario eligió o escribió —nunca el id oculto—", async () => {
    dep.crear.mockRejectedValueOnce(new BeneficioError("padre_invalido"));
    await expect(guardarBeneficioFormAction({}, form([...CON_FINCA, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({
      error: "padre_invalido",
      enviado: { parentLocationId: "sitio-kiva", name: "Beneficio de la ladera" },
    });
    dep.crear.mockRejectedValueOnce(new BeneficioError("organizacion_invalida"));
    await expect(guardarBeneficioFormAction({}, form(SIN_FINCA))).resolves.toEqual({
      error: "organizacion_invalida",
      enviado: { organizationId: "org-2", name: "Beneficio prestado" },
    });
    dep.actualizar.mockRejectedValueOnce(new BeneficioError("datos_invalidos"));
    await expect(guardarBeneficioFormAction({}, form(RENOMBRAR))).resolves.toEqual({
      error: "datos_invalidos",
      enviado: { name: "Beneficio con nombre nuevo" },
    });
  });

  it("el rechazo de acceso (una ubicación que no está) también devuelve lo enviado", async () => {
    dep.crear.mockRejectedValueOnce(new LocationAccessError("location_not_found"));
    await expect(guardarBeneficioFormAction({}, form(CON_FINCA))).resolves.toEqual({
      error: "no_encontrado",
      enviado: { parentLocationId: "sitio-kiva", name: "Beneficio de la ladera" },
    });
  });

  it("un éxito no devuelve nada nuevo: redirige como hoy (con su aviso de «sin finca» cuando no hay padre)", async () => {
    await expect(guardarBeneficioFormAction({}, form(CON_FINCA))).rejects.toThrow("redirect:/beneficio/ajustes?ok=guardado");
    await expect(guardarBeneficioFormAction({}, form(SIN_FINCA))).rejects.toThrow("redirect:/beneficio/ajustes?ok=creado_sin_finca");
  });
});

describe("FormularioBeneficio — tras un rechazo pinta lo enviado, también «sin finca»", () => {
  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio (con finca, sin finca, renombrar)", async () => {
    for (const [caso, props, campos, servicio, rechazo] of [
      ["con finca", ALTA, CON_FINCA, dep.crear, new BeneficioError("padre_invalido")],
      ["sin finca", ALTA, SIN_FINCA, dep.crear, new BeneficioError("organizacion_invalida")],
      ["renombrar", EDICION, RENOMBRAR, dep.actualizar, new BeneficioError("datos_invalidos")],
    ] as const) {
      servicio.mockRejectedValueOnce(rechazo);
      const estado = await guardarBeneficioFormAction({}, form(campos));
      const html = pintar(props, estado);
      expect([...formDataDeHtml(html).entries()], caso).toEqual(campos);
      expect(alerta(html), caso).toBe(T[`error_${rechazo.message}`]);
    }
  });

  it("«sin finca» vuelve elegida: el desplegable de sitio sin nombre y en «sin finca», y el de organización desplegado con la elegida", () => {
    const html = pintar(ALTA, { error: "organizacion_invalida", enviado: { organizationId: "org-2", name: "Beneficio prestado" } });
    expect(elegidas(html, "parentLocationId"), "el sitio no se manda con «sin finca»").toBeNull();
    expect(html).toMatch(/<option value="__sin_finca__" selected="">/);
    expect(elegidas(html, "organizationId")).toEqual(["org-2"]);
  });

  it("control: sin rechazo pinta lo de hoy —sitio sin elegir, sin desplegable de organización, nombre vacío o el guardado—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "padre_invalido" }],
    ] as const) {
      const alta = pintar(ALTA, estado);
      expect(elegidas(alta, "parentLocationId"), caso).toEqual([""]);
      expect(elegidas(alta, "organizationId"), caso).toBeNull();
      // «— Elige un sitio —» está apagada: un navegador no la manda (y el `required` frena el envío).
      expect([...formDataDeHtml(alta).entries()], caso).toEqual([["name", ""]]);
      expect([...formDataDeHtml(pintar(EDICION, estado)).entries()], caso).toEqual([
        ["locationId", "ben-1"],
        ["name", "Beneficio viejo"],
      ]);
    }
    expect(alerta(pintar(ALTA))).toBeNull();
  });

  it("el <form> de FormularioBeneficio se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioBeneficio");
    expect(cuerpo, "control: es la función del beneficio").toMatch(/useActionState\(guardarBeneficioFormAction, \{\}\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\}>/);
  });
});
