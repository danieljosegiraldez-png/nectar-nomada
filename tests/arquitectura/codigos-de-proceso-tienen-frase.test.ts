import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CODIGOS_DE_PROCESO_TRADUCIDOS } from "../../lib/traceability/errorDeProceso";
import { codigosLanzados, fuentesDe } from "../helpers/codigosLanzados";

/**
 * Cada código de error del PROCESO que SE LANZA (`new LotProcessError("…")`) o tiene su frase en los dos idiomas, o está declarado aquí como código de INTEGRIDAD que sale
 * por el genérico a propósito — Tanda 2 de la auditoría del PR-B (I), 2026-11-14. El molde es `codigos-de-receta-tienen-frase.test.ts`, con el que comparte el analizador.
 *
 * **El agujero.** `tests/recetas/errorParaLaFicha.test.ts` y `tests/traceability/mensajesDeProceso.test.ts` recorren la LISTA (`CODIGOS_DE_PROCESO_TRADUCIDOS`): un código de
 * negocio nuevo, lanzado con un literal y no añadido a la lista, no lo veía nadie —`claveDeErrorDeProceso` devuelve null y `friendlyError` lo pinta por el genérico con el
 * código crudo— y todas las pruebas seguían en verde. Medido al escribirlo: 46 códigos lanzados con literal, 37 en la lista (36 con literal y `lectura_reemplazada` por un
 * condicional) y 10 sin frase, los diez de integridad. `DE_INTEGRIDAD` los nombra uno a uno: un código nuevo que no esté en ninguna de las dos listas pone este archivo en
 * rojo, y quien lo lance decide a conciencia en cuál va.
 *
 * **Descubre sus archivos** (`lib/` y `app/`) y lee tres formas de lanzar: el literal, el condicional entre dos literales (el de `lecturasDeCierre.ts`) y, por su sitio, las
 * plantillas de los dos ayudantes de `lotProcess.ts` que arman el código con el nombre del campo (`SIN_LITERAL_CONOCIDOS`): un sitio nuevo que lance con algo que no se
 * pueda leer se denuncia, no se ignora.
 *
 * **Lo que NO prueba, y se dice:** que la frase sea verdad, ni que cada acción llegue a `friendlyError` (eso es de `mensajesDeProceso` y de `acciones-traducen-sus-errores`).
 *
 * Hermético: sólo lee archivos.
 */

const RAIZ = join(__dirname, "..", "..");
const codigosLanzadosPor = (fuente: string) => codigosLanzados(fuente, "LotProcessError", []);

/**
 * Los códigos de INTEGRIDAD: se lanzan con literal y NO tienen frase a propósito. Sólo llegan con un envío fabricado, o con una fila que desapareció entre cargar la pantalla y
 * enviarla —un id que no es de nadie, una lectura que no es de humedad, un valor de otro catálogo—, y `friendlyError` los pinta por el genérico con el código como detalle.
 * Uno que quiera frase se saca de aquí y entra en `CODIGOS_DE_PROCESO_TRADUCIDOS` con su texto en es y en.
 */
const DE_INTEGRIDAD = [
  "lot_not_found",
  "process_not_found",
  "measurement_not_found",
  "measurement_is_not_moisture",
  "measurement_belongs_to_another_lot",
  "measurement_correction_chain_too_long",
  "catalog_value_not_found",
  "catalog_value_wrong_catalog",
  "motivo_required",
  "ends_before_it_started",
] as const;

/** Los sitios que lanzan con una plantilla, conocidos uno a uno: los dos ayudantes de `lotProcess.ts` que arman el código con el nombre del campo. Son de integridad. */
const SIN_LITERAL_CONOCIDOS = [
  "lib/traceability/lotProcess.ts — exigeDelCatalogo: new LotProcessError(`${campo}_not_found`)",
  "lib/traceability/lotProcess.ts — exigeDelCatalogo: new LotProcessError(`${campo}_wrong_catalog`)",
  "lib/traceability/lotProcess.ts — exigePorcentaje: new LotProcessError(`${campo}_out_of_range`)",
];

const ARCHIVOS = [...fuentesDe(join(RAIZ, "lib")), ...fuentesDe(join(RAIZ, "app"))];
const LANZADOS = new Map<string, string[]>();
const SIN_LITERAL: string[] = [];
for (const archivo of ARCHIVOS) {
  const { codigos, sinLiteral } = codigosLanzadosPor(readFileSync(archivo, "utf8"));
  for (const c of codigos) LANZADOS.set(c, [...(LANZADOS.get(c) ?? []), relative(RAIZ, archivo)]);
  for (const s of sinLiteral) SIN_LITERAL.push(`${relative(RAIZ, archivo)} — ${s}`);
}

const traceability = (idioma: string) =>
  JSON.parse(readFileSync(join(RAIZ, `messages/${idioma}.json`), "utf8")).Traceability as Record<string, unknown>;
const es = traceability("es");
const en = traceability("en");

describe("el extractor de códigos de proceso lanzados (con entradas hostiles escritas a mano)", () => {
  it("lee el literal y el condicional entre dos literales; denuncia la plantilla y la variable; no ve el comentario, la cadena ni otra clase", () => {
    const { codigos, sinLiteral } = codigosLanzadosPor(`throw new LotProcessError("con_dobles");
      if (x) throw new LotProcessError(reemplazadas.has(id) ? "si_reemplazada" : 'si_ajena');
      function arma(campo: string) { throw new LotProcessError(\`\${campo}_not_found\`); }
      function pasa(c: string) { throw new LotProcessError(c); }
      // throw new LotProcessError("solo_comentado")
      const doc = 'new LotProcessError("dentro_de_una_cadena")';
      throw new RecipeError("de_otra_clase");`);
    expect(codigos).toEqual(["con_dobles", "si_reemplazada", "si_ajena"]);
    expect(sinLiteral).toEqual(["arma: new LotProcessError(`${campo}_not_found`)", "pasa: new LotProcessError(c)"]);
  });

  it("límite conocido, fijado: un condicional cuya condición lleva una comilla no se lee, y se denuncia en vez de ignorarse", () => {
    const { codigos, sinLiteral } = codigosLanzadosPor(`function f() { throw new LotProcessError(modo === "a?" ? "uno" : "dos"); }`);
    expect(codigos).toEqual([]);
    expect(sinLiteral).toEqual(['f: new LotProcessError(modo === "a?" ? "uno" : "dos")']);
  });

  it("un código inventado se encuentra, y es lo que hace fallar al guardia: no está en ninguna de las dos listas", () => {
    const { codigos } = codigosLanzadosPor('async function g() { if (x) throw new LotProcessError("inventado_en_la_prueba"); }');
    expect(codigos).toEqual(["inventado_en_la_prueba"]);
    expect((CODIGOS_DE_PROCESO_TRADUCIDOS as readonly string[]).includes("inventado_en_la_prueba")).toBe(false);
    expect((DE_INTEGRIDAD as readonly string[]).includes("inventado_en_la_prueba")).toBe(false);
  });
});

describe("cada código de proceso que se lanza tiene su frase en es y en, o está declarado como de integridad", () => {
  it("control: el extractor encuentra los códigos de verdad, en varios archivos y por las tres formas (si dejara de casar, «todos tienen frase» se leería igual que «no miré»)", () => {
    expect(ARCHIVOS.length, "control: recorrió lib/ y app/").toBeGreaterThan(200);
    expect(LANZADOS.size).toBeGreaterThanOrEqual(40);
    const archivos = new Set([...LANZADOS.values()].flat());
    expect([...archivos].sort()).toEqual(
      expect.arrayContaining(["lib/recetas/guardian.ts", "lib/recetas/lecturasDeCierre.ts", "lib/traceability/lotProcess.ts", "lib/traceability/fermentation.ts"]),
    );
    // El literal, en el guardián; el condicional, en las lecturas de cierre (`lectura_reemplazada` sólo se lanza así); la plantilla, denunciada por su sitio.
    expect(LANZADOS.get("paso_de_otra_receta")).toContain("lib/recetas/guardian.ts");
    expect(LANZADOS.get("lectura_reemplazada")).toEqual(["lib/recetas/lecturasDeCierre.ts"]);
    expect(SIN_LITERAL.some((s) => s.startsWith("lib/traceability/lotProcess.ts — exigeDelCatalogo"))).toBe(true);
  });

  it("los sitios que lanzan con algo que no se puede leer son EXACTAMENTE los conocidos: uno nuevo se declara aquí o lanza un literal", () => {
    expect([...SIN_LITERAL].sort()).toEqual([...SIN_LITERAL_CONOCIDOS].sort());
  });

  it("las dos listas no se pisan: un código es de negocio (con frase) o de integridad (sin ella), nunca las dos cosas", () => {
    const traducidos = CODIGOS_DE_PROCESO_TRADUCIDOS as readonly string[];
    expect(DE_INTEGRIDAD.filter((c) => traducidos.includes(c))).toEqual([]);
  });

  it("cada código lanzado está en CODIGOS_DE_PROCESO_TRADUCIDOS o en DE_INTEGRIDAD", () => {
    const conocidos: readonly string[] = [...CODIGOS_DE_PROCESO_TRADUCIDOS, ...DE_INTEGRIDAD];
    const sinLista = [...LANZADOS.entries()].filter(([codigo]) => !conocidos.includes(codigo)).map(([codigo, donde]) => `${codigo} (${[...new Set(donde)].join(", ")})`);
    expect(
      sinLista,
      "códigos lanzados que `claveDeErrorDeProceso` no conoce y nadie declaró de integridad: saldrían por el genérico con el código crudo, sin que ninguna prueba lo viera",
    ).toEqual([]);
  });

  it("cada código traducido tiene `Traceability.error_proceso_<código>` en es y en en", () => {
    const faltan: string[] = [];
    for (const codigo of CODIGOS_DE_PROCESO_TRADUCIDOS) {
      for (const [idioma, textos] of [["es", es], ["en", en]] as const) {
        const texto = textos[`error_proceso_${codigo}`];
        if (typeof texto !== "string" || texto.trim() === "") faltan.push(`${idioma}:error_proceso_${codigo}`);
      }
    }
    expect(faltan).toEqual([]);
  });

  it("y al revés: cada código de las dos listas se lanza en algún sitio (una frase que nadie puede provocar es una promesa muerta; un código de integridad que nadie lanza, una lista que envejece)", () => {
    const sobran = [...CODIGOS_DE_PROCESO_TRADUCIDOS, ...DE_INTEGRIDAD].filter((codigo) => !LANZADOS.has(codigo));
    expect(sobran).toEqual([]);
  });
});
