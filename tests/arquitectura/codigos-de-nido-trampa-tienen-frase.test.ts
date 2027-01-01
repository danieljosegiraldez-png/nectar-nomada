/**
 * Cada código que enseña la PÁGINA de los nidos trampa tiene su frase en los DOS idiomas (ADR-202): los de
 * `NidoTrampaInvalido` y `AltaEnLoteInvalida`, y los que escribe su acción.
 *
 * **No mira los rechazos de los demás servicios a una trampa** (`nido_trampa`, `destino_nido_trampa`,
 * `receptora_en_nido_trampa`, `nido_trampa_no_se_traslada`): ésos no tienen frase, como los otros códigos de
 * sus clases. La pantalla no ofrece esos actos para una trampa; sólo llega ahí una página abierta de antes.
 *
 * `rechazo` (`app/actions/nidosTrampa.ts`) arma la clave con el código —`nidoTrampaError_<código>`—, así que
 * uno nuevo sin texto no lo ve el compilador ni `claves-de-traduccion-existen`: la pantalla enseñaría la clave.
 * Mira la FUENTE, y al revés: una frase que ningún código provoca es una promesa muerta.
 *
 * Hermética: sólo lee archivos.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codigosLanzados, fuentesDe } from "../helpers/codigosLanzados";

const RAIZ = process.cwd();
/** Los que la acción escribe sin pasar por un código lanzado. */
const DE_LA_ACCION = ["falta_el_proyecto", "fecha_invalida", "sin_permiso"];
/** El único que se lanza con una plantilla: lleva detrás qué números chocan. */
const CON_VALOR = "identificadores_ya_usados";

const fuentes = [...fuentesDe(join(RAIZ, "lib")), ...fuentesDe(join(RAIZ, "app"))].map((a) => readFileSync(a, "utf8"));
const lanzados = ["NidoTrampaInvalido", "AltaEnLoteInvalida"].map((clase) => {
  const todos = fuentes.map((f) => codigosLanzados(f, clase, []));
  return { codigos: todos.flatMap((x) => x.codigos), sinLiteral: todos.flatMap((x) => x.sinLiteral) };
});
const esperados = [...new Set([...lanzados.flatMap((x) => x.codigos), ...DE_LA_ACCION, CON_VALOR])].sort();

describe("los códigos de la página de los nidos trampa tienen frase", () => {
  it("control: encuentra códigos de las dos clases, y el único sin literal es el conocido", () => {
    expect(lanzados[0]!.codigos).toContain("fecha_futura");
    expect(lanzados[1]!.codigos).toContain("prefijo_vacio");
    expect(lanzados[0]!.sinLiteral).toEqual([]);
    expect(lanzados[1]!.sinLiteral).toHaveLength(1);
    expect(lanzados[1]!.sinLiteral[0]).toContain(CON_VALOR);
  });

  it.each(["es", "en"])("en %s, ni falta ni sobra ninguna", (idioma) => {
    const textos = JSON.parse(readFileSync(join(RAIZ, `messages/${idioma}.json`), "utf8")).Apiary as Record<string, string>;
    const frases = Object.keys(textos).filter((k) => k.startsWith("nidoTrampaError_")).map((k) => k.slice("nidoTrampaError_".length));
    expect(frases.sort()).toEqual(esperados);
    // Sin el hueco, la frase diría que hay números repetidos y no cuáles.
    expect(textos[`nidoTrampaError_${CON_VALOR}`]).toContain("{valor}");
  });
});
