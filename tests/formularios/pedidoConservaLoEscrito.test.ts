/**
 * Crear y cerrar un pedido de cereza — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10; el defecto y el
 * arreglo de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se repiten aquí).
 *
 * `PedidoForm` lleva la fuente (finca propia o productor de fuera, en dos grupos del desplegable), la fecha, los kilos, el margen y la calidad pedida;
 * `CerrarPedidoForm`, la nota de cierre. Los dos lo perdían en cada rechazo. El de crear rechaza por dos vías —su propia validación de la fuente y de
 * la fecha, y el servicio— y las dos pasan por el mismo `catch`: la prueba de la acción mide las dos.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  crear: vi.fn(),
  cerrar: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/pedido", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/pedidosDeCereza", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/pedidosDeCereza")>()),
  crearPedido: dep.crear,
  cerrarPedido: dep.cerrar,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { crearPedidoAction, cerrarPedidoAction } = await import("../../app/actions/recepcionDeCereza");
const { PedidoForm, CerrarPedidoForm } = await import("../../app/components/beneficio/PedidoForm");
const { PedidoError } = await import("../../lib/traceability/pedidosDeCereza");

const RUTA = "app/components/beneficio/PedidoForm.tsx";

/** Lo que un navegador manda desde cada formulario, en el orden del documento. El flote máximo se deja vacío: es opcional. */
const CREAR: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  ["fuente", "P:org-9"],
  ["fecha", "2026-12-12"],
  ["kgPedidos", "500"],
  ["margenCantidadPct", "5"],
  ["minMaduroPct", "90"],
  ["maxVerdePct", "3"],
  ["maxFlotesPct", ""],
];
const CERRAR: readonly [string, string][] = [
  ["pedidoId", "ped-1"],
  ["nota", "Faltaron 80 kg por la lluvia"],
];
/** Lo enviado que crear tiene que devolver: todo MENOS el beneficio oculto. */
const sinElBeneficio = (campos: readonly [string, string][]) => Object.fromEntries(campos.filter(([n]) => n !== "beneficioId"));

function pintar(cual: "crear" | "cerrar", estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(
      cual === "crear"
        ? createElement(PedidoForm, {
            beneficioId: "ben-1",
            fincas: [{ id: "sitio-rosina", name: "Finca Rosina" }],
            proveedores: [
              { id: "org-7", name: "Finca Vecina" },
              { id: "org-9", name: "Don Toño" },
            ],
          })
        : createElement(CerrarPedidoForm, { pedidoId: "ped-1" }),
    );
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
  dep.crear.mockResolvedValue({ id: "ped-nuevo" });
  dep.cerrar.mockResolvedValue({});
  dep.estado = undefined;
});

describe("PedidoForm — un rechazo conserva fuente, fecha, kilos, margen y calidad", () => {
  it("crearPedidoAction: un rechazo del servicio devuelve su frase y EXACTAMENTE los siete campos del operario —no el beneficio oculto—", async () => {
    dep.crear.mockRejectedValueOnce(new PedidoError("kg_invalidos"));
    await expect(crearPedidoAction({}, form([...CREAR, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({ error: "error_kg_invalidos", enviado: sinElBeneficio(CREAR) });
    expect(dep.crear, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("crearPedidoAction: el rechazo de su propia validación (una fuente que no es F: ni P:) también devuelve lo enviado, sin llegar al servicio", async () => {
    const forjada: [string, string][] = CREAR.map(([n, v]) => (n === "fuente" ? [n, "X:1"] : [n, v]));
    await expect(crearPedidoAction({}, form(forjada))).resolves.toEqual({ error: "error_fuente_no_valida", enviado: sinElBeneficio(forjada) });
    expect(dep.crear).not.toHaveBeenCalled();
  });

  it("crearPedidoAction: un éxito devuelve lo de siempre, sin lo enviado", async () => {
    await expect(crearPedidoAction({}, form(CREAR))).resolves.toEqual({ ok: true });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.crear.mockRejectedValueOnce(new PedidoError("kg_invalidos"));
    const html = pintar("crear", await crearPedidoAction({}, form(CREAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(CREAR);
    expect(alerta(html)).toBe("error_kg_invalidos");
  });

  it("control: sin rechazo (y tras un éxito) pinta lo de hoy —fuente sin elegir, que un navegador no manda, y el margen en 0—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "error_kg_invalidos" }],
      ["un éxito", { ok: true }],
    ] as const) {
      expect([...formDataDeHtml(pintar("crear", estado)).entries()], caso).toEqual([
        ["beneficioId", "ben-1"],
        ["fecha", ""],
        ["kgPedidos", ""],
        ["margenCantidadPct", "0"],
        ["minMaduroPct", ""],
        ["maxVerdePct", ""],
        ["maxFlotesPct", ""],
      ]);
    }
  });

  it("el <form> de PedidoForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "PedidoForm");
    expect(cuerpo, "control: es la función de crear").toMatch(/useActionState\(crearPedidoAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});

describe("CerrarPedidoForm — un rechazo conserva la nota de cierre", () => {
  it("cerrarPedidoAction: un rechazo devuelve su frase y SÓLO la nota —no el pedido oculto—", async () => {
    dep.cerrar.mockRejectedValueOnce(new PedidoError("ya_cerrado"));
    await expect(cerrarPedidoAction({}, form(CERRAR))).resolves.toEqual({ error: "error_ya_cerrado", enviado: { nota: "Faltaron 80 kg por la lluvia" } });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.cerrar.mockRejectedValueOnce(new PedidoError("ya_cerrado"));
    const html = pintar("cerrar", await cerrarPedidoAction({}, form(CERRAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(CERRAR);
    expect(alerta(html)).toBe("error_ya_cerrado");
  });

  it("control: sin rechazo pinta lo de hoy —la nota vacía—", () => {
    for (const estado of [undefined, { error: "error_ya_cerrado" }]) {
      expect([...formDataDeHtml(pintar("cerrar", estado)).entries()]).toEqual([
        ["pedidoId", "ped-1"],
        ["nota", ""],
      ]);
    }
  });

  it("el <form> de CerrarPedidoForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "CerrarPedidoForm");
    expect(cuerpo, "control: es la función de cerrar").toMatch(/useActionState\(cerrarPedidoAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});
