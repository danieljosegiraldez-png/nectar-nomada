/**
 * Recibir o rechazar cereza, anular una recepción y dar de alta un productor — «un formulario rechazado se vacía», Tanda 1 · beneficio (decisión de
 * Daniel del 2026-12-10; el defecto y el arreglo de dos mitades están en el piloto, `tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, y no se
 * repiten aquí).
 *
 * `RecibirCerezaForm` es el más largo de la tanda —hasta trece campos— y el que más se usa con guantes en la mesa de recepción. Lo propio de él:
 * - **Lo que se muestra según lo elegido nace de lo enviado.** «Rechazar» despliega el motivo, y el productor decide qué pedidos se ofrecen. Los dos
 *   son estado de React; si no nacieran de lo enviado, tras un rechazo el motivo escrito desaparecería con su campo y el pedido elegido con su
 *   desplegable. La ida y vuelta de «rechazar de fuera» lo mide: sin eso no cuadra.
 * - **Dos campos los escribe el NAVEGADOR al montar, no el operario**: el desfase horario y la clave de envío (la que hace idempotente un doble envío).
 *   Ni vuelven en lo enviado ni los pinta el servidor —salen vacíos en el HTML—, y la ida y vuelta los compara aparte (`pares` dice por qué). Que el
 *   `<form>` se remonte con cada respuesta es, además, lo que renueva la clave: ver el comentario del campo en el componente.
 * - **Un éxito no deja nada elegido** (revisión de la Tanda 1, H1). Recibir no redirige: el formulario de fuera sigue montado para la cereza
 *   siguiente, y el modo y el productor, que viven fuera del `<form>`, sobrevivían al remonte. `pintarRespuestas` lo mide con varias respuestas
 *   seguidas sobre el mismo componente, que `pintar` —un render desde cero cada vez— no puede ver.
 *
 * Hermética: los servicios que escriben están simulados; las clases de error son las reales.
 */
import { createElement, useActionState, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import es from "../../messages/es.json";
import { aTexto, formDataDeHtml } from "../helpers/htmlDePrueba";
import { form, fuenteDeLaFuncion, pares } from "../helpers/conservaLoEscrito";

const dep = vi.hoisted(() => ({
  user: vi.fn(),
  recibir: vi.fn(),
  anular: vi.fn(),
  crearProveedor: vi.fn(),
  beneficioDeLaPagina: vi.fn(),
  /** El estado que `useActionState` devuelve en lugar del inicial (`undefined` = el inicial). */
  estado: undefined as unknown,
  /** Varias respuestas seguidas sobre el mismo componente vivo (`pintarRespuestas`); `undefined` = una sola, `estado`. */
  respuestas: undefined as readonly unknown[] | undefined,
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    // Una respuesta por pasada: con varias, avanza a la siguiente con una actualización DURANTE el render, y el renderizador del servidor repite el
    // componente al momento conservando su estado —lo mismo que hace el del navegador con una respuesta nueva—. Con una sola, no avanza nunca.
    useActionState: (_accion: unknown, inicial: unknown) => {
      const [n, setN] = real.useState(0);
      const respuestas = dep.respuestas ?? [dep.estado ?? inicial];
      if (n < respuestas.length - 1) setN(n + 1);
      return [respuestas[n], "/__accion/recepcion", false];
    },
  };
});
vi.mock("next-intl", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { useTranslations: (espacio: string) => traductorDePrueba(espacio) };
});
vi.mock("next-intl/server", () => ({ getTranslations: () => Promise.resolve((clave: string) => clave) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "ben-1" }), set: () => {} }) }));
vi.mock("../../lib/auth/session", () => ({ getCurrentUser: dep.user }));
vi.mock("../../lib/traceability/recepcionesDeCereza", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/recepcionesDeCereza")>()),
  recibirCereza: dep.recibir,
  anularRecepcion: dep.anular,
}));
vi.mock("../../lib/traceability/proveedoresDeCereza", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/proveedoresDeCereza")>()),
  crearProveedorDeCereza: dep.crearProveedor,
}));
vi.mock("../../lib/traceability/beneficioElegido", async (original) => ({
  ...(await original<typeof import("../../lib/traceability/beneficioElegido")>()),
  beneficioDeLaPagina: dep.beneficioDeLaPagina,
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
  useRouter: () => ({ refresh: () => {} }),
}));

const { recibirCerezaAction, anularRecepcionAction, crearProveedorAction } = await import("../../app/actions/recepcionDeCereza");
const { RecibirCerezaForm, AnularRecepcionForm, NuevoProveedorForm } = await import("../../app/components/beneficio/RecibirCerezaForm");
const { RecepcionError } = await import("../../lib/traceability/recepcionesDeCereza");
const { ProveedorError } = await import("../../lib/traceability/proveedoresDeCereza");

const T = es.Recepcion as Record<string, string>;
const RUTA = "app/components/beneficio/RecibirCerezaForm.tsx";
/** Los escribe el navegador al montar, no el operario: el desfase (`TimezoneOffsetField`) y la clave de envío. */
const DESFASE = "tzOffsetMinutes";
const CLAVE = "claveDeEnvio";
const DEL_NAVEGADOR = [DESFASE, CLAVE];

/** Cereza de fuera, RECHAZADA: con productor, peso declarado, un pedido suyo, Brix con su punto y el motivo (que sólo existe al rechazar). */
const DE_FUERA_PROPS = {
  beneficioId: "ben-1",
  proveedores: [
    { id: "org-7", name: "Finca Vecina" },
    { id: "org-9", name: "Don Toño" },
  ],
  pedidos: [
    { id: "ped-1", etiqueta: "Pedido del 12/12 · 500 kg", fuente: "P:org-9" },
    { id: "ped-2", etiqueta: "Pedido de la vecina", fuente: "P:org-7" },
  ],
};
const DE_FUERA: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  [CLAVE, "clave-1"],
  [DESFASE, "300"],
  ["modo", "rechazar"],
  ["proveedorId", "org-9"],
  ["pesoDeclaradoKg", "210"],
  ["pedidoId", "ped-1"],
  ["brutoKg", "205.5"],
  ["recipientes", "4"],
  ["taraPorRecipienteKg", "1.2"],
  ["brix", "21.4"],
  ["puntoDeMuestreo", "MUCILAGE_PRESSED"],
  ["motivoRechazo", "Mucha cereza verde"],
  ["nota", "Llegó tarde"],
  ["recibidaAt", "2026-12-10T06:40"],
];
/** Una entrega de la finca, RECIBIDA, sin pedido ni Brix: los vacíos se mandan como cadena vacía y así vuelven. */
const DE_LA_FINCA_PROPS = {
  beneficioId: "ben-1",
  entregaId: "ent-1",
  fuenteDeLaEntrega: "F:sitio-rosina",
  pedidos: [{ id: "ped-3", etiqueta: "Pedido de Rosina", fuente: "F:sitio-rosina" }],
};
const DE_LA_FINCA: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  [CLAVE, "clave-2"],
  ["entregaId", "ent-1"],
  [DESFASE, "300"],
  ["modo", "recibir"],
  ["pedidoId", ""],
  ["brutoKg", "98"],
  ["recipientes", "0"],
  ["taraPorRecipienteKg", "0"],
  ["brix", ""],
  ["puntoDeMuestreo", "CHERRY_PULP"],
  ["nota", ""],
  ["recibidaAt", "2026-12-10T06:40"],
];
const ANULAR: readonly [string, string][] = [
  ["recepcionId", "rec-1"],
  ["motivo", "Se registró en el beneficio equivocado"],
];
const PROVEEDOR: readonly [string, string][] = [
  ["nombre", "Don Toño"],
  ["lugar", "Volcancito"],
];
/** Lo enviado que recibir tiene que devolver: lo del operario, sin lo que pone la página (beneficio, entrega) ni lo que escribe el navegador. */
const delOperario = (campos: readonly [string, string][]) =>
  Object.fromEntries(campos.filter(([n]) => !["beneficioId", "entregaId", ...DEL_NAVEGADOR].includes(n)));

function pintar(elemento: () => ReturnType<typeof createElement>, estado?: unknown): string {
  dep.estado = estado;
  try {
    return renderToStaticMarkup(elemento());
  } finally {
    dep.estado = undefined;
  }
}
/**
 * Varias respuestas de la acción seguidas sobre el MISMO componente vivo, que es lo que `pintar` no puede ver: cada `renderToStaticMarkup` nace de cero,
 * así que el estado de React siempre sale del primer render. Aquí el `useActionState` simulado avanza de respuesta en respuesta dentro de un solo render
 * (ver el `vi.mock` de arriba), y lo que se pinta es el componente tras la última. Mide el ESTADO de React entre respuestas: no el reinicio del DOM, ni
 * lo que el operario cambie a mano entre medias. Un rechazo previo hace de «lo que el operario tenía elegido», porque de lo enviado nace ese estado.
 */
function pintarRespuestas(elemento: () => ReturnType<typeof createElement>, respuestas: readonly unknown[]): string {
  dep.respuestas = respuestas;
  try {
    return renderToStaticMarkup(elemento());
  } finally {
    dep.respuestas = undefined;
  }
}
/** Lo que manda `RecibirCerezaForm` de fuera recién cargado, sin tocar nada: recibir, sin productor (su «— Elige —» no se envía) ni pedido. */
const DE_FUERA_COMO_AL_CARGAR: readonly [string, string][] = [
  ["beneficioId", "ben-1"],
  [CLAVE, ""],
  [DESFASE, ""],
  ["modo", "recibir"],
  ["pesoDeclaradoKg", ""],
  ["brutoKg", ""],
  ["recipientes", "0"],
  ["taraPorRecipienteKg", "0"],
  ["brix", ""],
  ["puntoDeMuestreo", "CHERRY_PULP"],
  ["nota", ""],
  ["recibidaAt", ""],
];
const deFuera = () => createElement(RecibirCerezaForm, DE_FUERA_PROPS);
const deLaFinca = () => createElement(RecibirCerezaForm, DE_LA_FINCA_PROPS);
const anular = () => createElement(AnularRecepcionForm, { recepcionId: "rec-1" });
const proveedor = () => createElement(NuevoProveedorForm);
const alerta = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="alert"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
const estado = (html: string): string | null => {
  const m = /<p\b[^>]*\brole="status"[^>]*>([\s\S]*?)<\/p>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};
/** El texto del botón de enviar (las etiquetas de los dos modos dicen lo mismo que el botón, así que no basta con buscarlo en el HTML). */
const boton = (html: string): string | null => {
  const m = /<button\b[^>]*>([\s\S]*?)<\/button>/.exec(html);
  return m === null ? null : aTexto(m[1]!);
};

beforeEach(() => {
  vi.clearAllMocks();
  dep.user.mockResolvedValue({ userAccountId: "actor" });
  dep.recibir.mockResolvedValue({ id: "rec-nueva" });
  dep.anular.mockResolvedValue({});
  dep.crearProveedor.mockResolvedValue({ id: "org-nuevo" });
  dep.beneficioDeLaPagina.mockResolvedValue({ beneficios: [{ id: "ben-1" }], elegido: { id: "ben-1" } });
  dep.estado = undefined;
});

describe("RecibirCerezaForm — un rechazo conserva lo pesado y lo elegido, también el modo, el productor y el pedido", () => {
  it("recibirCerezaAction: un rechazo devuelve su frase y EXACTAMENTE lo del operario —ni el beneficio ni la entrega ocultos, ni la clave ni el desfase—", async () => {
    dep.recibir.mockRejectedValueOnce(new RecepcionError("pesos_invalidos"));
    await expect(recibirCerezaAction({}, form([...DE_FUERA, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({ error: "error_pesos_invalidos", enviado: delOperario(DE_FUERA) });
    dep.recibir.mockRejectedValueOnce(new RecepcionError("ya_recibida"));
    await expect(recibirCerezaAction({}, form(DE_LA_FINCA))).resolves.toEqual({ error: "error_ya_recibida", enviado: delOperario(DE_LA_FINCA) });
    expect(dep.recibir, "control: los dos rechazos salieron del servicio").toHaveBeenCalledTimes(2);
  });

  it("recibirCerezaAction: un éxito devuelve lo de siempre, sin lo enviado", async () => {
    await expect(recibirCerezaAction({}, form(DE_LA_FINCA))).resolves.toEqual({ ok: true });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio (de fuera rechazando, de la finca recibiendo)", async () => {
    for (const [caso, elemento, campos, rechazo] of [
      ["de fuera, rechazando", deFuera, DE_FUERA, new RecepcionError("pesos_invalidos")],
      ["de la finca, recibiendo", deLaFinca, DE_LA_FINCA, new RecepcionError("ya_recibida")],
    ] as const) {
      dep.recibir.mockRejectedValueOnce(rechazo);
      const html = pintar(elemento, await recibirCerezaAction({}, form(campos)));
      const reenviado = formDataDeHtml(html);
      expect(pares(reenviado, DEL_NAVEGADOR), caso).toEqual(pares(form(campos), DEL_NAVEGADOR));
      // Los dos están en el formulario, vacíos en el HTML del servidor: el navegador los escribe al montar el `<form>` remontado.
      expect([reenviado.get(DESFASE), reenviado.get(CLAVE)], caso).toEqual(["", ""]);
      expect(alerta(html), caso).toBe(`error_${rechazo.message}`);
    }
  });

  it("«rechazar» vuelve elegido y con su motivo, y el botón dice «rechazar»", () => {
    const html = pintar(deFuera, { error: "error_pesos_invalidos", enviado: delOperario(DE_FUERA) });
    // Las dos opciones del modo, enteras: React escribe `checked` antes que `value`, así que se mira cada etiqueta y no un orden de atributos.
    const radios = [...html.matchAll(/<input\b[^>]*\bname="modo"[^>]*>/g)].map((m) => m[0]);
    expect(radios.map((r) => [/\svalue="([^"]*)"/.exec(r)?.[1], /\schecked=""/.test(r)])).toEqual([
      ["recibir", false],
      ["rechazar", true],
    ]);
    expect(html).toContain(T.motivoRechazo);
    expect(html).toContain(T.rechazarBoton);
  });

  it("control: sin rechazo (y tras un éxito) pinta lo de hoy —recibir, sin productor ni pedido, tara y recipientes en 0, pulpa de cereza—", () => {
    for (const [caso, estado] of [
      ["el estado inicial", undefined],
      ["un error sin lo enviado", { error: "error_pesos_invalidos" }],
      ["un éxito", { ok: true }],
    ] as const) {
      const html = pintar(deFuera, estado);
      expect([...formDataDeHtml(html).entries()], caso).toEqual(DE_FUERA_COMO_AL_CARGAR);
      expect(html, caso).not.toContain(T.motivoRechazo);
    }
  });

  it("control del instrumento: con varias respuestas seguidas, el estado de React sobrevive de una a otra y se pinta la última; con una, no avanza", () => {
    function Sonda() {
      const [estado] = useActionState(async (s: { marca: string }) => s, { marca: "inicial" });
      const [loPrimero] = useState(estado);
      return createElement("p", null, `${loPrimero.marca}/${estado.marca}`);
    }
    expect(pintarRespuestas(() => createElement(Sonda), [{ marca: "rechazo" }, { marca: "exito" }])).toBe("<p>rechazo/exito</p>");
    expect(pintarRespuestas(() => createElement(Sonda), [{ marca: "rechazo" }])).toBe("<p>rechazo/rechazo</p>");
  });

  it("tras un ÉXITO, el modo y el productor vuelven a «recibir» y a «— Elige —», como al cargar: la cereza siguiente no hereda el productor de la anterior", () => {
    // El formulario de fuera sigue montado entre recepciones (recibir no redirige), y el modo y el productor son estado de React fuera del `<form>`.
    // Antes del piloto el reinicio del DOM los devolvía a la primera opción —con el estado de React desfasado—; tras el remonte, el éxito los repone.
    const html = pintarRespuestas(deFuera, [{ error: "error_pesos_invalidos", enviado: delOperario(DE_FUERA) }, { ok: true }]);
    expect(estado(html), "control: lo pintado es el éxito, la última respuesta").toBe(T.guardada);
    expect(alerta(html), "control: sin el error de la respuesta anterior").toBeNull();
    expect([...formDataDeHtml(html).entries()]).toEqual(DE_FUERA_COMO_AL_CARGAR);
    expect(html, "sin el motivo del rechazo").not.toContain(T.motivoRechazo);
    expect(boton(html), "y el botón vuelve a decir «recibir»").toBe(T.recibirBoton);
  });

  it("…y tras un SEGUNDO rechazo (el mismo, reenviado sin tocar nada) sigue lo enviado: en cada vuelta se repone la RESPUESTA, no el vacío", () => {
    const rechazo = () => ({ error: "error_pesos_invalidos", enviado: delOperario(DE_FUERA) });
    const html = pintarRespuestas(deFuera, [rechazo(), rechazo()]);
    expect(alerta(html), "control: lo pintado es un rechazo").toBe("error_pesos_invalidos");
    expect(pares(formDataDeHtml(html), DEL_NAVEGADOR)).toEqual(pares(form(DE_FUERA), DEL_NAVEGADOR));
    expect(boton(html)).toBe(T.rechazarBoton);
  });

  it("el <form> de RecibirCerezaForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "RecibirCerezaForm");
    expect(cuerpo, "control: es la función de recibir").toMatch(/useActionState\(recibirCerezaAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});

describe("AnularRecepcionForm — un rechazo conserva el motivo de la anulación", () => {
  it("anularRecepcionAction: un rechazo devuelve su frase y SÓLO el motivo —no la recepción oculta—", async () => {
    dep.anular.mockRejectedValueOnce(new RecepcionError("ya_anulada"));
    await expect(anularRecepcionAction({}, form(ANULAR))).resolves.toEqual({ error: "error_ya_anulada", enviado: { motivo: "Se registró en el beneficio equivocado" } });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.anular.mockRejectedValueOnce(new RecepcionError("ya_anulada"));
    const html = pintar(anular, await anularRecepcionAction({}, form(ANULAR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(ANULAR);
    expect(alerta(html)).toBe("error_ya_anulada");
  });

  it("control: sin rechazo pinta lo de hoy —el motivo vacío—", () => {
    for (const estado of [undefined, { error: "error_ya_anulada" }]) {
      expect([...formDataDeHtml(pintar(anular, estado)).entries()]).toEqual([
        ["recepcionId", "rec-1"],
        ["motivo", ""],
      ]);
    }
  });

  it("el <form> de AnularRecepcionForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "AnularRecepcionForm");
    expect(cuerpo, "control: es la función de anular").toMatch(/useActionState\(anularRecepcionAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});

describe("NuevoProveedorForm — un rechazo conserva el nombre y el lugar del productor", () => {
  it("crearProveedorAction: un rechazo del servicio, y el de un beneficio que no vale, devuelven su frase y EXACTAMENTE nombre y lugar", async () => {
    dep.crearProveedor.mockRejectedValueOnce(new ProveedorError("proveedor_repetido"));
    await expect(crearProveedorAction({}, form([...PROVEEDOR, ["$ACTION_ID_abc", ""]]))).resolves.toEqual({
      error: "error_proveedor_repetido",
      enviado: { nombre: "Don Toño", lugar: "Volcancito" },
    });
    // Sin beneficio elegido el alta se rechaza antes de llegar al servicio, y lo escrito vuelve igual.
    dep.beneficioDeLaPagina.mockResolvedValueOnce({ beneficios: [], elegido: null });
    await expect(crearProveedorAction({}, form(PROVEEDOR))).resolves.toEqual({
      error: "error_beneficio_no_valido",
      enviado: { nombre: "Don Toño", lugar: "Volcancito" },
    });
    expect(dep.crearProveedor, "control: sólo el primero llegó al servicio").toHaveBeenCalledTimes(1);
  });

  it("crearProveedorAction: un éxito devuelve lo de siempre, sin lo enviado", async () => {
    await expect(crearProveedorAction({}, form(PROVEEDOR))).resolves.toEqual({ ok: true });
  });

  it("ida y vuelta: enviar, ser rechazado y reenviar sin tocar nada manda LO MISMO, con la acción de verdad en medio", async () => {
    dep.crearProveedor.mockRejectedValueOnce(new ProveedorError("proveedor_repetido"));
    const html = pintar(proveedor, await crearProveedorAction({}, form(PROVEEDOR)));
    expect([...formDataDeHtml(html).entries()]).toEqual(PROVEEDOR);
    expect(alerta(html)).toBe("error_proveedor_repetido");
  });

  it("control: sin rechazo (y tras un éxito) pinta lo de hoy —nombre y lugar vacíos—", () => {
    for (const estado of [undefined, { error: "error_proveedor_repetido" }, { ok: true }]) {
      expect([...formDataDeHtml(pintar(proveedor, estado)).entries()]).toEqual([
        ["nombre", ""],
        ["lugar", ""],
      ]);
    }
  });

  it("el <form> de NuevoProveedorForm se remonta con cada respuesta (key={vuelta})", () => {
    const cuerpo = fuenteDeLaFuncion(RUTA, "NuevoProveedorForm");
    expect(cuerpo, "control: es la función del productor").toMatch(/useActionState\(crearProveedorAction, inicial\)/);
    expect(cuerpo).toMatch(/const vuelta = useVueltaDeLaAccion\(state\);/);
    expect(cuerpo).toMatch(/<form key=\{vuelta\} action=\{formAction\}/);
  });
});
