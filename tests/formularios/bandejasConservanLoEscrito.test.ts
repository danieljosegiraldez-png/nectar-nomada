/**
 * Los cuatro formularios de `/beneficio/bandejas` — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de Daniel del 2026-12-10; el
 * defecto y el arreglo de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se repiten aquí).
 *
 * Crear un tipo, registrar una tanda numerada, registrar un pesaje y mover una bandeja: los cuatro llevan algo que el operario escribe o elige, y los
 * cuatro lo perdían en cada rechazo. El del pesaje es el que más dolía —diez campos, con tres o cuatro profundidades medidas a mano—.
 *
 * **Dos cosas de este archivo que el piloto no tenía:**
 * - En el pesaje, el `lotId` es un DESPLEGABLE que el operario elige, no un id oculto que pone la página: va en la lista blanca, y la prueba de la
 *   acción lo exige. El desfase horario (`tzOffsetMinutes`), en cambio, lo escribe el navegador al montar el campo: no vuelve, y la ida y vuelta lo
 *   compara aparte (`pares`, en `tests/helpers/conservaLoEscrito.ts`, dice por qué).
 * - `moverBandejaAction` la comparte la ficha del lote (`BandejasDelSecado.tsx`, que no es de esta tanda): desde hoy también allí devuelve lo enviado;
 *   ese formulario lo ignora hasta que lo arregle su tanda, y no cambia nada para él.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import type { PosicionParaMover } from "../../lib/traceability/bandejasDelSecado";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion, pares } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  crearTipo: vi.fn(),
  registrarBandejas: vi.fn(),
  registrarPesaje: vi.fn(),
  moverBandeja: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return { ...real, useActionState: (_accion: unknown, inicial: unknown) => [dep.estado ?? inicial, "/__accion/bandejas", false] };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/equipos/bandejas", async (original) => ({
  ...(await original<typeof import("../../lib/equipos/bandejas")>()),
  crearTipoDeBandeja: dep.crearTipo,
  registrarBandejas: dep.registrarBandejas,
}));
vi.mock("../../lib/traceability/capacidadDeBandeja", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/capacidadDeBandeja")>()),
  registrarPesaje: dep.registrarPesaje,
}));
vi.mock("../../lib/traceability/bandejasDelSecado", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/bandejasDelSecado")>()),
  moverBandeja: dep.moverBandeja,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
}));

const { crearTipoAction, registrarBandejasAction, registrarPesajeAction } = await import("../../app/actions/bandejas");
const { moverBandejaAction } = await import("../../app/actions/bandejasDelSecado");
const { FormularioNuevoTipo, FormularioRegistrarBandejas, FormularioPesaje, FormularioMoverBandeja } = await import(
  "../../app/beneficio/bandejas/Formularios"
);
const { BandejaConfigError } = await import("../../lib/equipos/bandejas");
const { PesajeError } = await import("../../lib/traceability/capacidadDeBandeja");
const { BandejaError } = await import("../../lib/traceability/bandejasDelSecado");

const B = es.Bandejas as Record<string, string>;
const S = es.BandejasDelSecado as Record<string, string>;
const RUTA = "app/beneficio/bandejas/Formularios.tsx";
/** Lo escribe el navegador al montar (`TimezoneOffsetField`), no el operario: ni vuelve en lo enviado ni lo pinta el servidor. */
const DESFASE = "tzOffsetMinutes";

const TIPOS = [
  { id: "tipo-1", nombre: "Africana 4×2" },
  { id: "tipo-2", nombre: "Malla 1×1" },
];
const POSICIONES: PosicionParaMover[] = [
  { id: "pos-1", instalacion: "Cuarto oscuro", estante: "E1", nivel: 1, puesto: 1, ocupada: false, ocupadaPor: null },
  { id: "pos-2", instalacion: null, instalacionOculta: true, estante: "E2", nivel: 2, puesto: 3, ocupada: true, ocupadaPor: "B-07" },
];

/** Lo que un navegador manda desde cada formulario: cada campo, en el orden del documento. */
const NUEVO_TIPO: readonly [string, string][] = [
  ["organizationId", "org-1"],
  ["nombre", "Africana 4×2"],
  ["ancho", "4"],
  ["largo", "2"],
  ["unidad", "cm"],
];
const REGISTRAR: readonly [string, string][] = [
  ["siteId", "sitio-2"],
  ["trayTypeId", "tipo-2"],
  ["cantidad", "12"],
];
/** La cuarta profundidad, vacía: es opcional, y vacía se manda como cadena vacía (no como cero) y así vuelve. */
const PESAJE: readonly [string, string][] = [
  ["trayTypeId", "tipo-1"],
  ["materialState", "PARCHMENT"],
  ["lotId", "lote-9"],
  ["netKg", "18.4"],
  ["profundidad1", "3.5"],
  ["profundidad2", "4"],
  ["profundidad3", "3.8"],
  ["profundidad4", ""],
  ["occurredAt", "2026-12-10T08:30"],
  [DESFASE, "300"],
];
const MOVER: readonly [string, string][] = [
  ["equipmentId", "eq-1"],
  ["posicionId", "pos-2"],
];

const PANTALLAS = {
  nuevoTipo: () => createElement(FormularioNuevoTipo, { organizationId: "org-1" }),
  registrar: () =>
    createElement(FormularioRegistrarBandejas, {
      sitios: [
        { id: "sitio-1", name: "Las Nubes" },
        { id: "sitio-2", name: "Kiva Estate" },
      ],
      tipos: TIPOS,
    }),
  pesaje: () =>
    createElement(FormularioPesaje, {
      tipos: TIPOS,
      lotes: [
        { id: "lote-8", lotCode: "LN-08" },
        { id: "lote-9", lotCode: "LN-09" },
      ],
    }),
  mover: () => createElement(FormularioMoverBandeja, { equipmentId: "eq-1", posiciones: POSICIONES }),
};

function pintar(pantalla: keyof typeof PANTALLAS, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(PANTALLAS[pantalla]());
  } finally {
    dep.estado = undefined;
  }
}
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
/** Lo que manda un `FormData` sin el desfase, como objeto. */
const sinDesfase = (campos: readonly [string, string][]) => Object.fromEntries(campos.filter(([n]) => n !== DESFASE));

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.crearTipo.mockResolvedValue({ id: "tipo-nuevo" });
  dep.registrarBandejas.mockResolvedValue({ numeros: ["B-01", "B-12"] });
  dep.registrarPesaje.mockResolvedValue({});
  dep.moverBandeja.mockResolvedValue({});
  dep.estado = undefined;
});

describe("FormularioNuevoTipo — un rechazo conserva nombre, medidas y unidad", () => {
  it("crearTipoAction: un rechazo devuelve su clave y EXACTAMENTE nombre, ancho, largo y unidad —no la organización oculta ni lo que sobre—", async () => {
    dep.crearTipo.mockRejectedValueOnce(new BandejaConfigError("nombre_repetido"));
    await expect(crearTipoAction({}, form([...NUEVO_TIPO, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({
      error: "nombre_repetido",
      enviado: { nombre: "Africana 4×2", ancho: "4", largo: "2", unidad: "cm" },
    });
    expect(dep.crearTipo, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("crearTipoAction: un éxito devuelve lo de siempre, sin lo enviado", async () => {
    await expect(crearTipoAction({}, form(NUEVO_TIPO))).resolves.toEqual({ ok: "tipoCreado" });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.crearTipo.mockRejectedValueOnce(new BandejaConfigError("nombre_repetido"));
    const html = pintar("nuevoTipo", await crearTipoAction({}, form(NUEVO_TIPO)));
    expect([...formDataDeHtml(html).entries()]).toEqual(NUEVO_TIPO);
    expect(alerta(html)).toBe(B.error_nombre_repetido);
  });

  it("control: sin rechazo (y tras un éxito) pinta lo de hoy —todo vacío y la unidad en pies—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "nombre_repetido" }],
      ["un éxito", { ok: "Tipo creado." }],
    ] as const) {
      expect(Object.fromEntries(formDataDeHtml(pintar("nuevoTipo", estado))), caso).toEqual({ organizationId: "org-1", nombre: "", ancho: "", largo: "", unidad: "ft" });
    }
  });

  it("el <form> de FormularioNuevoTipo se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioNuevoTipo");
    expect(cuerpo, "control: es la función del tipo").toMatch(/useActionState\(crearTipoAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\}>/);
  });
});

describe("FormularioRegistrarBandejas — un rechazo conserva sitio, tipo y cantidad", () => {
  it("registrarBandejasAction: un rechazo devuelve su clave y EXACTAMENTE sitio, tipo y cantidad", async () => {
    dep.registrarBandejas.mockRejectedValueOnce(new BandejaConfigError("tipo_no_encontrado"));
    await expect(registrarBandejasAction({}, form([...REGISTRAR, ["contrasena", "no-deberia-volver"]]))).resolves.toEqual({
      error: "tipo_no_encontrado",
      enviado: { siteId: "sitio-2", trayTypeId: "tipo-2", cantidad: "12" },
    });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.registrarBandejas.mockRejectedValueOnce(new BandejaConfigError("tipo_no_encontrado"));
    const html = pintar("registrar", await registrarBandejasAction({}, form(REGISTRAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(REGISTRAR);
    expect(alerta(html)).toBe(B.error_tipo_no_encontrado);
  });

  it("control: sin rechazo pinta lo de hoy —los dos desplegables en «— elegir —», que un navegador no manda, y la cantidad vacía—", () => {
    for (const estado of [undefined, { error: "tipo_no_encontrado" }]) {
      expect([...formDataDeHtml(pintar("registrar", estado)).entries()]).toEqual([["cantidad", ""]]);
    }
  });

  it("el <form> de FormularioRegistrarBandejas se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioRegistrarBandejas");
    expect(cuerpo, "control: es la función de registrar").toMatch(/useActionState\(registrarBandejasAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\}>/);
  });
});

describe("FormularioPesaje — un rechazo conserva tipo, estado, lote, kilos, profundidades y hora", () => {
  it("registrarPesajeAction: un rechazo devuelve su clave y EXACTAMENTE los nueve campos del operario —el lote elegido sí, el desfase del navegador no—", async () => {
    dep.registrarPesaje.mockRejectedValueOnce(new PesajeError("estado_invalido"));
    await expect(registrarPesajeAction({}, form(PESAJE))).resolves.toEqual({ error: "estado_invalido", enviado: sinDesfase(PESAJE) });
    expect(dep.registrarPesaje, "control: el rechazo salió del servicio").toHaveBeenCalledTimes(1);
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.registrarPesaje.mockRejectedValueOnce(new PesajeError("estado_invalido"));
    const html = pintar("pesaje", await registrarPesajeAction({}, form(PESAJE)));
    const reenviado = formDataDeHtml(html);
    expect(pares(reenviado, [DESFASE])).toEqual(pares(form(PESAJE), [DESFASE]));
    // El desfase está en el formulario, vacío en el HTML del servidor: el navegador lo escribe al montar el `<form>` remontado.
    expect(reenviado.get(DESFASE)).toBe("");
    expect(alerta(html)).toBe(B.error_estado_invalido);
  });

  it("control: sin rechazo pinta lo de hoy —desplegables sin elegir, cifras vacías y la hora vacía (la escribe el navegador al montar)—", () => {
    for (const estado of [undefined, { error: "estado_invalido" }]) {
      expect(Object.fromEntries(formDataDeHtml(pintar("pesaje", estado)))).toEqual({
        netKg: "",
        profundidad1: "",
        profundidad2: "",
        profundidad3: "",
        profundidad4: "",
        occurredAt: "",
        [DESFASE]: "",
      });
    }
  });

  it("el <form> de FormularioPesaje se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioPesaje");
    expect(cuerpo, "control: es la función del pesaje").toMatch(/useActionState\(registrarPesajeAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\}>/);
  });
});

describe("FormularioMoverBandeja — un rechazo conserva la posición elegida", () => {
  it("moverBandejaAction: un rechazo devuelve su clave y SÓLO la posición —ni el equipo oculto ni el lote de la ficha—", async () => {
    dep.moverBandeja.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    await expect(moverBandejaAction({}, form([...MOVER, ["lotId", "lote-9"]]))).resolves.toEqual({ error: "bandeja_ocupada", enviado: { posicionId: "pos-2" } });
  });

  it("moverBandejaAction: un éxito devuelve lo de siempre, un estado vacío", async () => {
    await expect(moverBandejaAction({}, form(MOVER))).resolves.toEqual({});
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.moverBandeja.mockRejectedValueOnce(new BandejaError("bandeja_ocupada"));
    const html = pintar("mover", await moverBandejaAction({}, form(MOVER)));
    expect([...formDataDeHtml(html).entries()]).toEqual(MOVER);
    expect(alerta(html)).toBe(S.error_bandeja_ocupada);
  });

  it("control: sin rechazo pinta lo de hoy —«Mover a…», que un navegador no manda—", () => {
    for (const estado of [undefined, { error: "bandeja_ocupada" }]) {
      expect([...formDataDeHtml(pintar("mover", estado)).entries()]).toEqual([["equipmentId", "eq-1"]]);
    }
  });

  it("el <form> de FormularioMoverBandeja se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "FormularioMoverBandeja");
    expect(cuerpo, "control: es la función de mover").toMatch(/useActionState\(moverBandejaAction, /);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{action\} /);
  });
});
