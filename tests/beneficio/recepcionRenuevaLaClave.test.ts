/**
 * La clave de envío de «Recibir cereza» se renueva con CADA respuesta, también si trae lo mismo que la anterior.
 *
 * Medido en el navegador el 2026-12-14 sobre `main`: tres recepciones de fuera seguidas, sin recargar, dejaban DOS en la base y la pantalla decía
 * «Guardada.» en la tercera. La clave la escribe el navegador al montar el campo oculto y su `key` salía del contenido del estado: dos éxitos seguidos
 * devuelven `{ ok: true }` y `{ ok: true }`, la `key` no cambiaba, el campo no se volvía a crear y la tercera viajaba con la clave de la segunda. El
 * servidor, que toma una clave repetida por un reintento, devolvía la recepción ya guardada.
 *
 * No hay jsdom en este repositorio, así que se llama al componente como una función con sus hooks puestos a mano y se mira la `key` del campo en el
 * árbol que devuelve: React vuelve a crear el campo, y con él la clave, sólo si esa `key` cambia.
 */
import { describe, expect, it, vi } from "vitest";
import type { ReactElement } from "react";

const react = vi.hoisted(() => ({
  /** El valor de cada `useState`, por orden de llamada: lo que React guardaría entre un render y el siguiente. */
  huecos: [] as unknown[],
  llamada: 0,
  sucio: false,
  /** Lo que devuelve `useActionState`: la última respuesta de la acción. */
  estado: {} as unknown,
}));

vi.mock("react", async (importOriginal) => {
  const real = await importOriginal<typeof import("react")>();
  return {
    ...real,
    useState: (inicial: unknown) => {
      const k = react.llamada++;
      if (!(k in react.huecos)) react.huecos[k] = typeof inicial === "function" ? (inicial as () => unknown)() : inicial;
      const poner = (v: unknown) => {
        const siguiente = typeof v === "function" ? (v as (antes: unknown) => unknown)(react.huecos[k]) : v;
        if (!Object.is(siguiente, react.huecos[k])) {
          react.huecos[k] = siguiente;
          react.sucio = true;
        }
      };
      return [react.huecos[k], poner];
    },
    useActionState: () => [react.estado, () => {}, false],
    useRef: (inicial: unknown) => ({ current: inicial }),
  };
});
vi.mock("next-intl", () => ({ useTranslations: () => (clave: string) => clave }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("../../app/actions/recepcionDeCereza", () => ({
  anularRecepcionAction: async () => ({}),
  confirmarFotoDeRecepcionAction: async () => ({}),
  crearProveedorAction: async () => ({}),
  pedirSubidaDeFotoDeRecepcionAction: async () => ({}),
  recibirCerezaAction: async () => ({}),
}));
vi.mock("../../app/components/traceability/AnotarEntregaForm", () => ({ ahoraEnElCampo: () => {} }));

const { RecibirCerezaForm } = await import("../../app/components/beneficio/RecibirCerezaForm");

/** Un render con la respuesta `estado`; como React, lo repite si el propio render puso un estado. */
function pintar(estado: unknown): unknown {
  react.estado = estado;
  for (let vez = 0; vez < 5; vez++) {
    react.llamada = 0;
    react.sucio = false;
    const arbol = RecibirCerezaForm({ beneficioId: "b", proveedores: [{ id: "p", name: "P" }], pedidos: [] });
    if (!react.sucio) return arbol;
  }
  throw new Error("el render no se asienta");
}

/** Las `key` de cada `<input name="claveDeEnvio">` del árbol. */
function clavesDeEnvio(nodo: unknown): (string | null)[] {
  if (Array.isArray(nodo)) return nodo.flatMap(clavesDeEnvio);
  if (nodo === null || typeof nodo !== "object") return [];
  const e = nodo as ReactElement<{ name?: string; children?: unknown }>;
  const propia = e.type === "input" && e.props.name === "claveDeEnvio" ? [e.key] : [];
  return [...propia, ...clavesDeEnvio(e.props?.children)];
}

describe("RecibirCerezaForm — la clave de envío se renueva con cada respuesta de la acción", () => {
  it("dos recepciones guardadas seguidas (`{ ok: true }` y `{ ok: true }`) dejan claves distintas; un repintado sin respuesta nueva, la misma", () => {
    react.huecos = [];
    const alCargar = clavesDeEnvio(pintar({}));
    const primera = { ok: true };
    const tras1 = clavesDeEnvio(pintar(primera));
    const repintado = clavesDeEnvio(pintar(primera));
    const tras2 = clavesDeEnvio(pintar({ ok: true }));
    const tras3 = clavesDeEnvio(pintar({ ok: true }));

    expect(alCargar, "control: el formulario tiene exactamente un campo de clave de envío").toHaveLength(1);
    expect(tras1[0], "tras la primera guardada nace un campo nuevo").not.toBe(alCargar[0]);
    expect(repintado[0], "sin respuesta nueva el campo se conserva: un reintento sigue siendo idempotente").toBe(tras1[0]);
    expect(tras2[0], "tras la segunda, que responde lo mismo, también nace un campo nuevo").not.toBe(tras1[0]);
    expect(tras3[0], "y tras la tercera").not.toBe(tras2[0]);
  });
});
