/**
 * Convertir la Libre de un proceso terminado en receta — Tanda 2 del arreglo «un formulario rechazado se vacía» (decisión de Daniel del 2026-12-10; el
 * defecto, en `CLAUDE.md`). El formulario pide un solo dato, el nombre, y es justo el que se rechaza (`nombre_repetido`, `nombre_requerido`): sin el
 * arreglo, el rechazo lo borraba y había que pensar otro nombre sin ver el que se había escrito.
 *
 * Como el piloto (`tests/recetas/abrirProcesoConservaLoEscrito.test.ts`): la acción, al rechazar, devuelve lo enviado —el nombre, y no el proceso ni el
 * lote ocultos—, y el formulario lo pinta y se remonta con cada respuesta. La ida y vuelta va con la acción de verdad, su servicio simulado para que
 * rechace. Hermética.
 */
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { sinComentarios } from "../helpers/sinComentarios";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  convertir: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/convertir", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/recetas/convertir", async (original) => ({
  ...(await original<typeof import("../../lib/recetas/convertir")>()),
  convertirLibre: dep.convertir,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { convertirLibreAction } = await import("../../app/actions/traceability");
const { ConvertirLibreForm } = await import("../../app/components/traceability/ConvertirLibre");
const { RecipeError } = await import("../../lib/recetas/errorDeReceta");

const PROPS = { lotProcessId: "proc-9", lotId: "lote-1" };
/** Lo que manda un navegador: los dos ocultos y el nombre, en el orden del documento. */
const ENVIO: readonly [string, string][] = [
  ["lotProcessId", "proc-9"],
  ["lotId", "lote-1"],
  ["nombre", "  Lavado de la finca, 2026  "],
];
function form(campos: readonly [string, string][]): FormData {
  const f = new FormData();
  for (const [nombre, valor] of campos) f.append(nombre, valor);
  return f;
}
function pintar(estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(ConvertirLibreForm, PROPS));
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
  dep.convertir.mockResolvedValue({ recipeId: "receta-nueva", sinDireccion: [] });
  dep.estado = undefined;
});

describe("convertirLibreAction — un rechazo devuelve el nombre escrito; un éxito redirige como hoy", () => {
  it("un rechazo devuelve su frase y EXACTAMENTE el nombre, tal cual: ni el proceso ni el lote ocultos ni lo que sobre", async () => {
    dep.convertir.mockRejectedValueOnce(new RecipeError("nombre_repetido"));
    const f = form([...ENVIO, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]);
    await expect(convertirLibreAction({}, f)).resolves.toEqual({ error: "error_receta_nombre_repetido", enviado: { nombre: "  Lavado de la finca, 2026  " } });
    expect(dep.convertir, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("un éxito no devuelve nada: redirige a la receta nueva, como hoy", async () => {
    await expect(convertirLibreAction({}, form(ENVIO))).rejects.toThrow("redirect:/recipes/receta-nueva?ok=convertida");
  });
});

describe("ConvertirLibreForm — tras un rechazo pinta el nombre que se escribió", () => {
  it("ida y vuelta — ConvertirLibreForm: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.convertir.mockRejectedValueOnce(new RecipeError("nombre_repetido"));
    const estado = await convertirLibreAction({}, form(ENVIO));
    const html = pintar(estado);
    expect([...formDataDeHtml(html).entries()]).toEqual(ENVIO);
    expect(alerta(html)).toBe("error_receta_nombre_repetido");
  });

  it("control: sin rechazo, y con un error sin lo enviado, el nombre nace vacío como hoy (y sin alerta sin error)", () => {
    for (const estado of [undefined, { error: "algo falló" }]) {
      expect([...formDataDeHtml(pintar(estado)).entries()]).toEqual([
        ["lotProcessId", "proc-9"],
        ["lotId", "lote-1"],
        ["nombre", ""],
      ]);
    }
    expect(alerta(pintar())).toBeNull();
  });

  it("fuente — ConvertirLibreForm: llama a useVueltaDeLaAccion(estado) y su <form> lleva key={vuelta}", () => {
    const fuente = sinComentarios(readFileSync("app/components/traceability/ConvertirLibre.tsx", "utf8"));
    expect(fuente).toContain("export function ConvertirLibreForm(");
    expect(fuente).toMatch(/const vuelta = useVueltaDeLaAccion\(estado\);/);
    expect(fuente).toMatch(/<form key=\{vuelta\} action=\{accion\}/);
  });
});
