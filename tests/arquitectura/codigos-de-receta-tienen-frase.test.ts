import { readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { CODIGOS_DE_RECETA_TRADUCIDOS } from "../../lib/recetas/errorDeReceta";
import { codigosLanzados, fuentesDe } from "../helpers/codigosLanzados";

/**
 * Cada código de error de receta que SE LANZA tiene su lugar en `CODIGOS_DE_RECETA_TRADUCIDOS` y su texto en los DOS idiomas — F2-7 de la revisión final del PR-A.
 *
 * **El agujero.** Las pruebas de `tests/recetas/mensajesDeReceta.test.ts` recorren la LISTA: comprueban que cada código de `CODIGOS_DE_RECETA_TRADUCIDOS` tenga texto. Un código
 * nuevo que alguien lance con `new RecipeError("inventado")` y no añada a la lista no lo ve nadie: `claveDeErrorDeReceta` devuelve `null`, `friendlyError` lo manda al genérico
 * («No se pudo guardar la receta: inventado») y todas las pruebas siguen en verde, porque ninguna miraba lo lanzado. Este guardia mira la FUENTE: extrae cada código lanzado y
 * exige las dos cosas —que esté en la lista y que tenga `Traceability.error_receta_<código>` en es y en en— y, al revés, que cada código de la lista se lance en algún sitio
 * (un texto que nadie puede provocar es una promesa muerta).
 *
 * **Descubre sus archivos.** Recorre todo `lib/` y `app/`; no enumera los cuatro de `lib/recetas`. `paso_de_otra_version` se lanza desde `lib/traceability/processTargets.ts`, y una lista
 * escrita a mano lo habría dejado fuera (`CLAUDE.md`: «un guardia puede vigilar UN ARCHIVO creyendo vigilar una clase»).
 *
 * **El analizador vive en `tests/helpers/codigosLanzados.ts`** desde el 2026-11-14, compartido con `codigos-de-proceso-tienen-frase.test.ts`; las entradas hostiles de abajo lo prueban.
 *
 * **Dos formas de lanzar un código.** (1) `new RecipeError("código")`, con cualquiera de las tres comillas. (2) `new RecipeError(codigo)` con el código en una variable: son los
 * ayudantes de `lib/recetas/formularioDePaso.ts` (`numeroONulo`, `elegir`), que lanzan el que les pasa quien los llama. Para ésos el código es el último argumento, escrito en la
 * llamada: se extrae de ahí. Un ayudante NUEVO que lance con una variable no está declarado y el guardia lo denuncia por su nombre, en vez de dejar de ver sus códigos.
 *
 * **Lo que NO prueba, y se dice:** que la frase sea verdad, ni que cada acción llegue a `friendlyError` (eso es de `mensajesDeReceta.test.ts` y de `acciones-traducen-sus-errores`).
 * No es un analizador de TypeScript: un código armado con una plantilla (`` `rango_${x}` ``) o una concatenación no se puede leer, y se denuncia como «sin literal».
 *
 * Hermético: sólo lee archivos.
 */

const RAIZ = join(__dirname, "..", "..");

/** Los ayudantes que lanzan `new RecipeError(<variable>)` con el código que les pasa quien los llama (el último argumento). Declararlos aquí es lo que permite leerlos. */
const AYUDANTES_CON_CODIGO_EN_EL_ULTIMO_ARGUMENTO = ["numeroONulo", "elegir", "elegirONulo"];

/** El analizador compartido (`tests/helpers/codigosLanzados.ts`), con la clase de aquí y sus ayudantes; sus entradas hostiles están abajo. */
const codigosLanzadosPor = (fuente: string) => codigosLanzados(fuente, "RecipeError", AYUDANTES_CON_CODIGO_EN_EL_ULTIMO_ARGUMENTO);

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

describe("el extractor de códigos lanzados (con entradas hostiles escritas a mano)", () => {
  it("lee un código con comillas dobles, simples o acento grave, y partido en varias líneas", () => {
    const { codigos } = codigosLanzadosPor(`throw new RecipeError("con_dobles");
      throw new RecipeError('con_simples');
      throw new RecipeError(\`con_acento_grave\`);
      throw new RecipeError(
        "partido_en_lineas",
      );`);
    expect(codigos).toEqual(["con_dobles", "con_simples", "con_acento_grave", "partido_en_lineas"]);
  });

  it("un código inventado en un texto cualquiera se encuentra, y es lo que hace fallar al guardia", () => {
    const { codigos } = codigosLanzadosPor('function f() { if (x) throw new RecipeError("inventado_en_la_prueba"); }');
    expect(codigos).toEqual(["inventado_en_la_prueba"]);
    // Y el guardia lo rechazaría: no está en la lista.
    expect((CODIGOS_DE_RECETA_TRADUCIDOS as readonly string[]).includes("inventado_en_la_prueba")).toBe(false);
  });

  it("lo que está en un comentario o dentro de una cadena no se lanza", () => {
    const { codigos } = codigosLanzadosPor(`// throw new RecipeError("solo_comentado");
      /* new RecipeError("en_un_bloque") */
      const doc = 'new RecipeError("dentro_de_una_cadena")';`);
    expect(codigos).toEqual([]);
  });

  it("un código armado con una plantilla o una variable fuera de un ayudante declarado se denuncia, no se ignora", () => {
    const { codigos, sinLiteral } = codigosLanzadosPor(`function ayudanteNuevo(c: string) { throw new RecipeError(c); }
      function otro(n: number) { throw new RecipeError(\`rango_\${n}\`); }`);
    expect(codigos).toEqual([]);
    expect(sinLiteral).toEqual(["ayudanteNuevo: new RecipeError(c)", "otro: new RecipeError(`rango_${n}`)"]);
  });

  it("un ayudante declarado pasa su código en el último argumento: se lee de la llamada, con cadenas y plantillas por medio", () => {
    const { codigos, sinLiteral } = codigosLanzadosPor(`function numeroONulo(formData: FormData, campo: string, codigo: string) { if (!ok) throw new RecipeError(codigo); }
      const a = numeroONulo(formData, \`adiciones[\${i}][cantidad]\`, "adicion_invalida");
      const b = elegir(formData, "modo", [1, 2, (3)], 'valor_de_otro_catalogo');
      const c = elegirONulo(formData, "regla", REGLAS, "fin_invalido") ?? "first";`);
    expect(sinLiteral).toEqual([]);
    expect(codigos).toEqual(["adicion_invalida", "valor_de_otro_catalogo", "fin_invalido"]);
  });

  it("el último argumento de una llamada a un ayudante que NO es un literal (la variable `codigo` de otro ayudante) no cuenta como código", () => {
    const { codigos } = codigosLanzadosPor("function elegirONulo() { return elegir(formData, campo, validos, codigo); }");
    expect(codigos).toEqual([]);
  });
});

describe("cada código de receta que se lanza está en la lista y tiene su texto en es y en", () => {
  it("control: el extractor encuentra los códigos de verdad, en varios archivos (si dejara de casar, «todos tienen texto» se leería igual que «no miré»)", () => {
    expect(ARCHIVOS.length, "control: recorrió lib/ y app/").toBeGreaterThan(200);
    expect(LANZADOS.size).toBeGreaterThanOrEqual(21);
    const archivos = new Set([...LANZADOS.values()].flat());
    expect([...archivos].sort()).toEqual(
      expect.arrayContaining([
        "lib/recetas/autoria.ts",
        "lib/recetas/formularioDePaso.ts",
        "lib/recetas/pasos.ts",
        "lib/recetas/versiones.ts",
        // De OTRO directorio: lo que demuestra que el descubrimiento sirve.
        "lib/traceability/processTargets.ts",
      ]),
    );
    // Uno por cada forma de lanzar: literal, y por un ayudante de formulario.
    expect(LANZADOS.get("sin_permiso_de_autoria")).toContain("lib/recetas/autoria.ts");
    expect(LANZADOS.get("horas_invalidas")).toContain("lib/recetas/formularioDePaso.ts");
  });

  it("ningún código se lanza con algo que no se pueda leer, fuera de los ayudantes declarados", () => {
    expect(SIN_LITERAL).toEqual([]);
  });

  it("cada código lanzado está en CODIGOS_DE_RECETA_TRADUCIDOS", () => {
    const traducidos = CODIGOS_DE_RECETA_TRADUCIDOS as readonly string[];
    const sinLista = [...LANZADOS.entries()].filter(([codigo]) => !traducidos.includes(codigo)).map(([codigo, donde]) => `${codigo} (${[...new Set(donde)].join(", ")})`);
    expect(sinLista, "códigos lanzados que `claveDeErrorDeReceta` no conoce: saldrían por el genérico con el código crudo").toEqual([]);
  });

  it("cada código lanzado tiene `Traceability.error_receta_<código>` en es y en en", () => {
    const faltan: string[] = [];
    for (const codigo of LANZADOS.keys()) {
      for (const [idioma, textos] of [["es", es], ["en", en]] as const) {
        const texto = textos[`error_receta_${codigo}`];
        if (typeof texto !== "string" || texto.trim() === "") faltan.push(`${idioma}:error_receta_${codigo}`);
      }
    }
    expect(faltan).toEqual([]);
  });

  it("y al revés: cada código de la lista se lanza en algún sitio (un texto que nadie puede provocar es una promesa muerta)", () => {
    const sobran = (CODIGOS_DE_RECETA_TRADUCIDOS as readonly string[]).filter((codigo) => !LANZADOS.has(codigo));
    expect(sobran).toEqual([]);
  });
});
