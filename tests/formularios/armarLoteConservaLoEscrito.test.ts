/**
 * Armar un lote con cereza de varias recepciones — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10; el
 * defecto y el arreglo de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se repiten aquí).
 *
 * Lo propio de `ArmarLoteForm`: los kilos de cada recepción van en un campo con nombre por recepción (`kg.<recepcionId>`) y son estado de React,
 * porque deciden el aviso de «pedidos distintos» y si el botón se enciende. Así que lo enviado tiene que devolver esos nombres —un patrón, no una lista
 * fija— y el estado tiene que NACER de ellos: si no, tras un rechazo por un código repetido los kilos repartidos entre tres recepciones desaparecían, y
 * con ellos el aviso. La prueba lo mide con el aviso, que sólo sale si los kilos volvieron.
 *
 * Hermética: el servicio que arma está simulado; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  armar: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/armar", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/lotesDeBeneficio", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/lotesDeBeneficio")>()),
  armarLote: dep.armar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { armarLoteAction } = await import("../../app/actions/recepcionDeCereza");
const { ArmarLoteForm } = await import("../../app/components/beneficio/ArmarLoteForm");
const { LoteDeBeneficioError } = await import("../../lib/traceability/lotesDeBeneficio");

const T = es.Recepcion as Record<string, string>;
const RUTA = "app/components/beneficio/ArmarLoteForm.tsx";

/** Tres recepciones: las dos primeras de pedidos distintos (el aviso), la tercera sin pedido. */
const PROPS = {
  beneficioId: "ben-1",
  recepciones: [
    { id: "rec-a", etiqueta: "R-001 · Finca Rosina", disponibleKg: 150, pedidoId: "ped-1" },
    { id: "rec-b", etiqueta: "R-002 · Don Toño", disponibleKg: 80, pedidoId: "ped-2" },
    { id: "rec-c", etiqueta: "R-003 · sin pedido", disponibleKg: 40, pedidoId: null },
  ],
};
/** Lo que un navegador manda, en el orden del documento: el beneficio oculto, el código y un campo por recepción —el vacío también, como cadena vacía—. */
const ARMAR: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  ["codigo", "PE-90"],
  ["kg.rec-a", "120.5"],
  ["kg.rec-b", "80"],
  ["kg.rec-c", ""],
];

function pintar(estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(ArmarLoteForm, PROPS));
  } finally {
    dep.estado = undefined;
  }
}
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.armar.mockResolvedValue({ id: "lote-nuevo", lotCode: "PE-90" });
  dep.estado = undefined;
});

describe("ArmarLoteForm — un rechazo conserva el código y los kilos de cada recepción", () => {
  it("armarLoteAction: un rechazo devuelve su frase y EXACTAMENTE el código y los kg.<recepción> —ni el beneficio oculto ni lo que sobre—", async () => {
    dep.armar.mockRejectedValueOnce(new LoteDeBeneficioError("codigo_repetido"));
    await expect(armarLoteAction({}, form([...ARMAR, ["$ACTION_ID_abc", ""], ["kgx", "no es una recepción"]]))).resolves.toEqual({
      error: "error_codigo_repetido",
      enviado: { codigo: "PE-90", "kg.rec-a": "120.5", "kg.rec-b": "80", "kg.rec-c": "" },
    });
    expect(dep.armar, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("armarLoteAction: un éxito no devuelve nada nuevo, redirige a la ficha del lote como hoy", async () => {
    await expect(armarLoteAction({}, form(ARMAR))).rejects.toThrow("redirect:/lots/lote-nuevo");
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio, y el aviso vuelve con los kilos", async () => {
    dep.armar.mockRejectedValueOnce(new LoteDeBeneficioError("codigo_repetido"));
    const html = pintar(await armarLoteAction({}, form(ARMAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(ARMAR);
    expect(alerta(html)).toBe("error_codigo_repetido");
    // El aviso de pedidos distintos sale de los kilos, que son estado de React: sólo está si el estado nació de lo enviado.
    expect(html).toContain(T.avisoPedidosDistintos);
  });

  it("control: sin rechazo pinta lo de hoy —código y kilos vacíos, sin aviso—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "error_codigo_repetido" }],
    ] as const) {
      const html = pintar(estado);
      expect([...formDataDeHtml(html).entries()], caso).toEqual([
        ["beneficioId", "ben-1"],
        ["codigo", ""],
        ["kg.rec-a", ""],
        ["kg.rec-b", ""],
        ["kg.rec-c", ""],
      ]);
      expect(html, caso).not.toContain(T.avisoPedidosDistintos);
    }
  });

  it("el <form> de ArmarLoteForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "ArmarLoteForm");
    expect(cuerpo, "control: es la función de armar").toMatch(/useActionState\(armarLoteAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});
