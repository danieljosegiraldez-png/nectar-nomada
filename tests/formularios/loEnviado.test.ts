/**
 * Lo que un formulario rechazado vuelve a pintar — el piloto del 2026-12-10 (decisión de Daniel: «arreglar primero los formularios de receta y
 * beneficio» que se vacían cuando el servidor los rechaza; el defecto está en `CLAUDE.md`, «Un formulario rechazado se vacía»).
 *
 * Dos piezas, pensadas para que los demás formularios las usen igual que `AbrirProcesoForm`, y por eso se prueban solas aquí:
 *
 * - `loEnviado` (servidor): de un `FormData`, sólo los campos que el formulario nombra, como cadenas. Nunca un archivo, nunca un campo que no
 *   nombre (el `lotId` oculto, lo que Next añade al enviar, lo que un envío forjado traiga de más).
 * - `loEnviadoRepetido` (servidor, Tanda 2): lo mismo para un grupo de casillas con un mismo `name`, que `loEnviado` no puede devolver entero (da el
 *   primero). Aparte y con su propio tipo para no romper el de cadenas que ya pintan los formularios.
 * - `useVueltaDeLaAccion` (cliente): un número que cambia con CADA respuesta de la acción, aunque traiga lo mismo que la anterior. Es la `key` del
 *   `<form>`: remontarlo es lo que evita que React 19 lo reinicie (ver la cabecera del hook). Sin jsdom, se mide llamándolo como función con su
 *   `useState` puesto a mano, como `conEstado` en `tests/recetas/pantallasDePaso.test.ts`.
 *
 * Hermética: no toca la base.
 */
import { describe, expect, it, vi } from "vitest";

const deps = vi.hoisted(() => ({
  /** `null` = el `useState` real. Si no, en orden de llamada: el valor que sustituye al inicial y el espía que recibe lo que el hook le pase. */
  manual: null as null | { valores: unknown[]; setters: ((valor: unknown) => void)[]; llamadas: number },
}));
vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    useState: (inicial: unknown) => {
      const manual = deps.manual;
      if (manual === null) return real.useState(inicial);
      const i = manual.llamadas++;
      return [i < manual.valores.length ? manual.valores[i] : inicial, manual.setters[i] ?? (() => {})];
    },
  };
});

const { loEnviado, loEnviadoRepetido } = await import("../../lib/formularios/loEnviado");
// El hook se llama como una función cualquiera, fuera de un render y con su `useState` puesto a mano (abajo): con otro nombre, para que la regla de los
// hooks no lo tome por una llamada dentro de un componente, que es lo que vigila.
const { useVueltaDeLaAccion: vueltaDe } = await import("../../app/components/useVueltaDeLaAccion");

function form(campos: readonly [string, string | Blob][]): FormData {
  const f = new FormData();
  for (const [nombre, valor] of campos) f.append(nombre, valor);
  return f;
}

describe("loEnviado — sólo los campos que el formulario nombra, como cadenas, y nunca un archivo", () => {
  it("devuelve cada campo nombrado tal cual se escribió (con sus espacios), y los vacíos como cadena vacía", () => {
    const f = form([
      ["intent", "  probar el lavado  "],
      ["targetMoisturePct", "11.5"],
      ["notes", ""],
    ]);
    expect(loEnviado(f, ["intent", "targetMoisturePct", "notes"])).toEqual({ intent: "  probar el lavado  ", targetMoisturePct: "11.5", notes: "" });
  });

  it("un campo que no nombra no vuelve: el id oculto, lo que añade Next al enviar, lo que traiga de más un envío forjado", () => {
    const f = form([
      ["lotId", "lote-1"],
      ["$ACTION_ID_abc", ""],
      ["contrasena", "no-deberia-volver"],
      ["intent", "probar"],
    ]);
    expect(loEnviado(f, ["intent"])).toEqual({ intent: "probar" });
    // Control: el mismo FormData, nombrando el oculto, sí lo devuelve — el filtro es la lista, no el nombre del campo.
    expect(loEnviado(f, ["intent", "lotId"])).toEqual({ intent: "probar", lotId: "lote-1" });
  });

  it("un patrón devuelve los campos con índice (las filas de la Libre) y sólo ésos", () => {
    const f = form([
      ["pasos[0][stepTypeValueId]", "t1"],
      ["pasos[12][intencion]", "lavar"],
      ["pasos[0]", "no es una fila"],
      ["otros[0][x]", "de otro formulario"],
    ]);
    expect(loEnviado(f, [/^pasos\[\d+\]\[\w+\]$/])).toEqual({ "pasos[0][stepTypeValueId]": "t1", "pasos[12][intencion]": "lavar" });
  });

  it("un patrón con la bandera g no se salta campos (RegExp.test con g guarda lastIndex entre llamadas)", () => {
    const f = form([
      ["pasos[0][a]", "1"],
      ["pasos[1][a]", "2"],
      ["pasos[2][a]", "3"],
    ]);
    expect(Object.keys(loEnviado(f, [/^pasos\[\d+\]\[\w+\]$/g]))).toEqual(["pasos[0][a]", "pasos[1][a]", "pasos[2][a]"]);
  });

  it("un archivo no vuelve nunca, aunque su campo esté nombrado", () => {
    const f = form([
      ["foto", new File(["bytes"], "foto.jpg", { type: "image/jpeg" })],
      ["intent", "probar"],
    ]);
    expect(loEnviado(f, ["foto", "intent"])).toEqual({ intent: "probar" });
  });

  it("con un nombre repetido devuelve el primero, que es el que lee formData.get", () => {
    const f = form([
      ["intent", "primero"],
      ["intent", "segundo"],
    ]);
    expect(loEnviado(f, ["intent"])).toEqual({ intent: f.get("intent") });
    expect(f.get("intent")).toBe("primero");
  });
});

describe("loEnviadoRepetido — un grupo de casillas con un mismo name: todos sus valores, en orden (Tanda 2)", () => {
  it("devuelve TODOS los valores de cada nombre, en el orden del envío, y tal cual (una coma dentro de un valor no lo parte)", () => {
    const f = form([
      ["lecturasDeCierre", "m2"],
      ["notes", "x"],
      ["lecturasDeCierre", "m1"],
      ["capacidadesRequeridas", "ca-1, con coma"],
      ["capacidadesRequeridas", " ca-2 "],
    ]);
    expect(loEnviadoRepetido(f, ["lecturasDeCierre", "capacidadesRequeridas"])).toEqual({
      lecturasDeCierre: ["m2", "m1"],
      capacidadesRequeridas: ["ca-1, con coma", " ca-2 "],
    });
  });

  it("un nombre sin ninguna casilla marcada vuelve con [] —«ninguna» es lo que se mandó—, y un nombre que no se da no vuelve", () => {
    const f = form([
      ["lotId", "lote-1"],
      ["otroGrupo", "a"],
      ["otroGrupo", "b"],
    ]);
    expect(loEnviadoRepetido(f, ["lecturasDeCierre"])).toEqual({ lecturasDeCierre: [] });
    // Control: el mismo FormData, nombrando el grupo que sí trae, lo devuelve entero — el filtro es la lista, no el FormData.
    expect(loEnviadoRepetido(f, ["otroGrupo"])).toEqual({ otroGrupo: ["a", "b"] });
  });

  it("un archivo no vuelve nunca, aunque comparta el nombre del grupo", () => {
    const f = form([
      ["adjuntos", "uno"],
      ["adjuntos", new File(["bytes"], "foto.jpg", { type: "image/jpeg" })],
      ["adjuntos", "dos"],
    ]);
    expect(loEnviadoRepetido(f, ["adjuntos"])).toEqual({ adjuntos: ["uno", "dos"] });
  });

  it("es COMPATIBLE con loEnviado: el mismo FormData sigue dando el primero por loEnviado, y los dos por loEnviadoRepetido", () => {
    const f = form([
      ["lecturasDeCierre", "m1"],
      ["lecturasDeCierre", "m2"],
    ]);
    expect(loEnviado(f, ["lecturasDeCierre"])).toEqual({ lecturasDeCierre: "m1" });
    expect(loEnviadoRepetido(f, ["lecturasDeCierre"])).toEqual({ lecturasDeCierre: ["m1", "m2"] });
  });
});

describe("useVueltaDeLaAccion — cambia con cada respuesta de la acción, aunque traiga lo mismo que la anterior", () => {
  /** Llama al hook con su `useState` puesto: [el estado que vio la última vez, la vuelta]. */
  function llamar(estado: unknown, visto: unknown, vuelta: number) {
    const setters = [vi.fn(), vi.fn()];
    const manual = { valores: [visto, vuelta], setters, llamadas: 0 };
    deps.manual = manual;
    try {
      return { devuelve: vueltaDe(estado), setVisto: setters[0]!, setVuelta: setters[1]!, llamadas: manual.llamadas };
    } finally {
      deps.manual = null;
    }
  }

  it("con el MISMO estado (un repintado cualquiera) no cambia nada", () => {
    const estado = { error: "x" };
    const r = llamar(estado, estado, 3);
    expect(r.llamadas, "control: el hook tiene exactamente dos useState (lo visto y la vuelta)").toBe(2);
    expect(r.devuelve).toBe(3);
    expect(r.setVisto).not.toHaveBeenCalled();
    expect(r.setVuelta).not.toHaveBeenCalled();
  });

  it("con una respuesta NUEVA avanza la vuelta, también si trae lo mismo que la anterior (el mismo rechazo repetido)", () => {
    const anterior = { error: "falta la intención", enviado: { intent: "" } };
    const igualPeroNueva = { error: "falta la intención", enviado: { intent: "" } };
    const r = llamar(igualPeroNueva, anterior, 3);
    expect(r.setVisto).toHaveBeenCalledWith(igualPeroNueva);
    expect(r.setVuelta).toHaveBeenCalledWith(4);
  });
});
