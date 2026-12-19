/**
 * Anotar y anular una merma de recepción — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10; el defecto y
 * el arreglo de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se repiten aquí).
 *
 * `MermaForm` lleva los kilos, el motivo y la hora; `AnularMermaForm`, el motivo de la anulación. Los dos lo perdían en cada rechazo —una merma
 * sobre lo disponible, una merma que ya no está—. La hora de la merma la rellena el navegador con «ahora» SÓLO si está vacía (`ahoraEnElCampo`), así
 * que la enviada sobrevive; el desfase horario, en cambio, lo escribe el navegador al montar y la ida y vuelta lo compara aparte (`pares`).
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion, pares } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  anotar: vi.fn(),
  anular: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/merma", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/recepcionesDeCereza", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/recepcionesDeCereza")>()),
  anotarMerma: dep.anotar,
  anularMerma: dep.anular,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
  useRouter: () => ({ refresh: () => {} }),
}));

const { anotarMermaAction, anularMermaAction } = await import("../../app/actions/recepcionDeCereza");
const { MermaForm, AnularMermaForm } = await import("../../app/components/beneficio/MermaForm");
const { RecepcionError } = await import("../../lib/traceability/recepcionesDeCereza");

const RUTA = "app/components/beneficio/MermaForm.tsx";
/** Lo escribe el navegador al montar (`TimezoneOffsetField`), no el operario: ni vuelve en lo enviado ni lo pinta el servidor. */
const DESFASE = "tzOffsetMinutes";

/** Lo que un navegador manda desde cada formulario, en el orden del documento. */
const ANOTAR: readonly [string, string][] = [
  ["recepcionId", "rec-1"],
  [DESFASE, "300"],
  ["kg", "12.5"],
  ["motivo", "Se mojó en el camión"],
  ["anotadaAt", "2026-12-10T07:15"],
];
const ANULAR: readonly [string, string][] = [
  ["mermaId", "merma-1"],
  ["motivo", "La anoté dos veces"],
];

function pintar(cual: "anotar" | "anular", estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(
      cual === "anotar" ? createElement(MermaForm, { recepcionId: "rec-1", disponibleKg: 50 }) : createElement(AnularMermaForm, { mermaId: "merma-1" }),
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
  dep.anotar.mockResolvedValue({});
  dep.anular.mockResolvedValue({});
  dep.estado = undefined;
});

describe("MermaForm — un rechazo conserva los kilos, el motivo y la hora", () => {
  it("anotarMermaAction: un rechazo devuelve su frase y EXACTAMENTE kilos, motivo y hora —ni la recepción oculta ni el desfase del navegador—", async () => {
    dep.anotar.mockRejectedValueOnce(new RecepcionError("merma_sobre_lo_disponible"));
    await expect(anotarMermaAction({}, form([...ANOTAR, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({
      error: "error_merma_sobre_lo_disponible",
      enviado: { kg: "12.5", motivo: "Se mojó en el camión", anotadaAt: "2026-12-10T07:15" },
    });
    expect(dep.anotar, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("anotarMermaAction: un éxito devuelve lo de siempre, sin lo enviado", async () => {
    await expect(anotarMermaAction({}, form(ANOTAR))).resolves.toEqual({ ok: true });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.anotar.mockRejectedValueOnce(new RecepcionError("merma_sobre_lo_disponible"));
    const html = pintar("anotar", await anotarMermaAction({}, form(ANOTAR)));
    const reenviado = formDataDeHtml(html);
    expect(pares(reenviado, [DESFASE])).toEqual(pares(form(ANOTAR), [DESFASE]));
    // El desfase está en el formulario, vacío en el HTML del servidor: el navegador lo escribe al montar el `<form>` remontado.
    expect(reenviado.get(DESFASE)).toBe("");
    expect(alerta(html)).toBe("error_merma_sobre_lo_disponible");
  });

  it("control: sin rechazo (y tras un éxito) pinta lo de hoy —kilos, motivo y hora vacíos; la hora la escribe el navegador al montar—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "error_merma_sobre_lo_disponible" }],
      ["un éxito", { ok: true }],
    ] as const) {
      expect([...formDataDeHtml(pintar("anotar", estado)).entries()], caso).toEqual([
        ["recepcionId", "rec-1"],
        [DESFASE, ""],
        ["kg", ""],
        ["motivo", ""],
        ["anotadaAt", ""],
      ]);
    }
  });

  it("el <form> de MermaForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "MermaForm");
    expect(cuerpo, "control: es la función de anotar").toMatch(/useActionState\(anotarMermaAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});

describe("AnularMermaForm — un rechazo conserva el motivo de la anulación", () => {
  it("anularMermaAction: un rechazo devuelve su frase y SÓLO el motivo —no la merma oculta—", async () => {
    dep.anular.mockRejectedValueOnce(new RecepcionError("merma_no_encontrada"));
    await expect(anularMermaAction({}, form(ANULAR))).resolves.toEqual({ error: "error_merma_no_encontrada", enviado: { motivo: "La anoté dos veces" } });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.anular.mockRejectedValueOnce(new RecepcionError("merma_no_encontrada"));
    const html = pintar("anular", await anularMermaAction({}, form(ANULAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(ANULAR);
    expect(alerta(html)).toBe("error_merma_no_encontrada");
  });

  it("control: sin rechazo pinta lo de hoy —el motivo vacío—", () => {
    for (const estado of [undefined, { error: "error_merma_no_encontrada" }]) {
      expect([...formDataDeHtml(pintar("anular", estado)).entries()]).toEqual([
        ["mermaId", "merma-1"],
        ["motivo", ""],
      ]);
    }
  });

  it("el <form> de AnularMermaForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "AnularMermaForm");
    expect(cuerpo, "control: es la función de anular").toMatch(/useActionState\(anularMermaAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});
