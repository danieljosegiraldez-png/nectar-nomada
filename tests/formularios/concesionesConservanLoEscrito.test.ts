/**
 * Conceder la edición del beneficio — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10: arreglar primero los
 * formularios de receta y beneficio, tras el piloto de abrir un proceso, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, que explica el defecto
 * y el arreglo de dos mitades; aquí no se repite).
 *
 * `Concesiones.tsx` tiene dos formularios con `useActionState`, y sólo uno lleva algo que el operario escribe:
 * - `FormularioConceder`: la razón. Un rechazo (un conflicto concurrente, una asignación fuera de ámbito) la borraba.
 * - `FormularioQuitar`: EXENTO — sólo los dos ids ocultos que pone la página y el botón. La última prueba lo ata: si alguien le añade un campo, cae.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import type { PersonaDelBeneficio } from "../../lib/traceability/concesiones";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  conceder: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/conceder", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/concesiones", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/concesiones")>()),
  concederEditarBeneficio: dep.conceder,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { concederEdicionFormAction } = await import("../../app/actions/beneficios");
const { Concesiones } = await import("../../app/beneficio/ajustes/Concesiones");
const { ConcesionError } = await import("../../lib/traceability/concesiones");

const T = es.AjustesDelBeneficio as Record<string, string>;
const RUTA = "app/beneficio/ajustes/Concesiones.tsx";

const persona = (estado: PersonaDelBeneficio["estado"]): PersonaDelBeneficio => ({
  assignmentId: "asig-1",
  persona: "Ana Pérez",
  perfil: "Operario de beneficio",
  ambito: "Las Nubes",
  estado,
  razon: estado === "concedido" ? "lleva la báscula" : null,
  puedeGestionar: true,
});

/** Lo que un navegador manda al conceder: los dos ids ocultos y la razón, en el orden del documento. */
const CONCEDER: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  ["assignmentId", "asig-1"],
  ["reason", "Lleva la báscula los sábados"],
];

/** Pinta la lista con UNA persona, así que hay un solo `<form>`: el de conceder (sin permiso) o el de quitar (concedido). */
function pintar(estado?: unknown, cual: PersonaDelBeneficio["estado"] = "sin_permiso"): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(createElement(Concesiones, { beneficioId: "ben-1", personas: [persona(cual)] }));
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
  dep.conceder.mockResolvedValue(undefined);
  dep.estado = undefined;
});

describe("FormularioConceder — un rechazo conserva la razón escrita", () => {
  it("concederEdicionFormAction: un rechazo devuelve su clave y, junto a ella, SÓLO la razón —ni los ids ocultos ni lo que sobre—", async () => {
    dep.conceder.mockRejectedValueOnce(new ConcesionError("conflicto_concurrente"));
    const f = form([...CONCEDER, ["$ACTION_ID_abc", ""], ["contrasena", "no-deberia-volver"]]);
    await expect(concederEdicionFormAction({}, f)).resolves.toEqual({ error: "conflicto_concurrente", enviado: { reason: "Lleva la báscula los sábados" } });
    expect(dep.conceder, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("concederEdicionFormAction: un éxito no devuelve nada nuevo, redirige como hoy", async () => {
    await expect(concederEdicionFormAction({}, form(CONCEDER))).rejects.toThrow("redirect:/beneficio/ajustes?ok=concedido");
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.conceder.mockRejectedValueOnce(new ConcesionError("asignacion_fuera_de_ambito"));
    const estado = await concederEdicionFormAction({}, form(CONCEDER));
    const html = pintar(estado);
    expect([...formDataDeHtml(html).entries()]).toEqual(CONCEDER);
    expect(alerta(html)).toBe(T.error_asignacion_fuera_de_ambito);
  });

  it("control: sin rechazo, o con un error sin lo enviado, la razón nace vacía como hoy", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "conflicto_concurrente" }],
    ] as const) {
      expect(Object.fromEntries(formDataDeHtml(pintar(estado))), caso).toEqual({ beneficioId: "ben-1", assignmentId: "asig-1", reason: "" });
    }
    expect(alerta(pintar())).toBeNull();
  });

  it("el <form> de FormularioConceder se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioConceder");
    expect(cuerpo, "control: es la función de conceder").toMatch(/useActionState\(concederEdicionFormAction, \{\}\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\}>/);
  });
});

describe("FormularioQuitar — EXENTO: no lleva nada que el operario escriba", () => {
  it("su <form> sólo manda los dos ids ocultos que pone la página (si gana un campo, deja de estar exento y esto cae)", () => {
    const html = pintar(undefined, "concedido");
    expect(html, "control: se pintó el de quitar, no el de conceder").toContain(T.quitar);
    expect([...formDataDeHtml(html).entries()]).toEqual([
      ["beneficioId", "ben-1"],
      ["assignmentId", "asig-1"],
    ]);
  });
});
