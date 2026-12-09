/**
 * `lecturasCandidatasDeCierre` y `vigenteDe` tienen sus llamadores contados — Parte 2a, tarea 13 (Ruling T11-INV del controlador, 2026-10-14; el molde es
 * `pasos-planeados-un-solo-camino.test.ts`, que hace lo mismo con `escribirPasosPlaneados`).
 *
 * ## Por qué
 * `lecturasCandidatasDeCierre(tx, registro)` y `vigenteDe(tx, ids)` (`lib/recetas/lecturasDeCierre.ts`) devuelven lecturas —su id, su valor, su unidad, su
 * fecha y el lote donde se tomaron— y NO preguntan quién mira: el inventario de acceso las clasifica «depende del llamador», y esa etiqueta es una
 * descripción y no una protección (Ruling INV: un comentario basta para engañarlo). Un lector de más —una página, una acción, un servicio— que las importe
 * sin autorizar enseña lecturas de lotes que quien mira quizá no ve. Lo que cierra el hueco es que quien las llame sea una lista corta, conocida, y que cada
 * uno de la lista autorice por su cuenta:
 * - `lib/recetas/convertir.ts`, que las llama DESPUÉS de pedir la autoría de recetas y `view` sobre el lote del proceso que convierte y sobre el de cada lectura;
 * - `lib/recetas/paraLasPantallas.ts` (`lecturasParaMarcar`, sólo `lecturasCandidatasDeCierre`), que pide `view` sobre el lote y descarta, lote por lote, lo
 *   que quien mira no ve — incluido el lote de entrada de la corrida (la prueba de rechazo es `tests/recetas/paraLasPantallas.test.ts`);
 * - y el propio `lecturasDeCierre.ts`, donde `marcarLecturasDeCierre` usa la primera dentro de la transacción de la puerta que ya autorizó.
 *
 * **Y `marcarLecturasDeCierre` también tiene los suyos contados** (Tanda 2 de la auditoría del PR-B, H, 2026-11-14): ESCRIBE `process_step_closing_reading` y no autoriza
 * el lote —lo autoriza la puerta que la llama, con `manage` ANTES de abrir la transacción—. Tenía sólo «≥1 consumidor» (`ritmo-con-quien-lo-lea`), así que una cuarta
 * puerta que la importara sin autorizar no hacía caer nada. Sus llamadores son las tres puertas que cierran o registran: `drying.ts`, `fermentation.ts` y `lotProcess.ts`.
 *
 * **Lo que NO mide.** Que cada uno de la lista autorice bien: lo prueba la suya. Ni que la lista tenga quien la use: lo exige `ritmo-con-quien-lo-lea` para lo
 * que allí se nombra. Éste dice sólo que no hay más.
 *
 * ## Qué mira, dicho con precisión
 * Todo `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs` y `.cjs` de `lib/`, `app/`, `scripts/` y `prisma/`, con los comentarios fuera: ¿nombra el símbolo? Una
 * llamada, una importación, un alias, un `typeof` y una re-exportación lo nombran; un comentario no. Las pruebas (`tests/`) no cuentan: llamarlas desde una
 * prueba no abre ningún camino de producción. El detector tiene su control en las dos direcciones (las fuentes sintéticas de abajo) y se aplica a los archivos
 * reales de la lista, para que un renombrado los ponga en rojo y no en silencio.
 *
 * ## Qué NO mira (límite conocido, fijado abajo con su caso `false`)
 * El nombre armado en tiempo de ejecución (`modulo["vigente" + "De"]`). Y el recorrido de comentarios no es un lexer de TypeScript: una expresión regular
 * literal con comillas puede esconderle texto hasta el fin de la línea.
 *
 * Hermético: sólo lee archivos, no toca la base.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { sinComentarios } from "../helpers/sinComentarios";

const RAIZ = join(__dirname, "..", "..");
const CARPETAS = ["lib", "app", "scripts", "prisma"];
const EXTENSIONES = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/;

const DEFINE = "lib/recetas/lecturasDeCierre.ts";
const CONVERTIR = "lib/recetas/convertir.ts";
const PUERTA_DE_LAS_PANTALLAS = "lib/recetas/paraLasPantallas.ts";

/** Cada símbolo, con los únicos archivos de producción que lo nombran: el que lo define y los que lo llaman tras autorizar. */
const SIMBOLOS: ReadonlyArray<{ simbolo: string; archivos: readonly string[] }> = [
  { simbolo: "lecturasCandidatasDeCierre", archivos: [DEFINE, CONVERTIR, PUERTA_DE_LAS_PANTALLAS] },
  { simbolo: "vigenteDe", archivos: [DEFINE, CONVERTIR] },
  { simbolo: "marcarLecturasDeCierre", archivos: [DEFINE, "lib/traceability/drying.ts", "lib/traceability/fermentation.ts", "lib/traceability/lotProcess.ts"] },
];

/** ¿Nombra el CÓDIGO de `fuente` (no un comentario) el símbolo `simbolo`? Una llamada, una importación, un alias o una re-exportación lo nombran. */
export function nombra(fuente: string, simbolo: string): boolean {
  return new RegExp(`\\b${simbolo}\\b`).test(sinComentarios(fuente));
}

function fuentes(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    if (nombre === "node_modules" || nombre.startsWith(".")) continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...fuentes(ruta));
    else if (EXTENSIONES.test(nombre)) salida.push(relative(RAIZ, ruta));
  }
  return salida;
}

const TODAS = CARPETAS.flatMap((c) => fuentes(join(RAIZ, c)));
const leer = (f: string) => readFileSync(join(RAIZ, f), "utf8");

describe("lecturasCandidatasDeCierre, vigenteDe y marcarLecturasDeCierre tienen sus llamadores contados", () => {
  it("el detector ve la llamada, la importación, el alias, el typeof y la re-exportación, y no el comentario ni un nombre parecido (control del propio análisis)", () => {
    const a = "lecturasCandidatasDeCierre";
    expect(nombra("const { candidatas } = await lecturasCandidatasDeCierre(prisma, registro);", a)).toBe(true);
    expect(nombra('import { lecturasCandidatasDeCierre } from "./lecturasDeCierre";', a)).toBe(true);
    expect(nombra('import { lecturasCandidatasDeCierre as candidatas } from "./lecturasDeCierre";', a)).toBe(true);
    expect(nombra('export { lecturasCandidatasDeCierre } from "./lecturasDeCierre";', a)).toBe(true);
    expect(nombra("type R = Awaited<ReturnType<typeof lecturasCandidatasDeCierre>>;", a)).toBe(true);
    expect(nombra("const f = modulo.lecturasCandidatasDeCierre;", a)).toBe(true);
    expect(nombra("// la define `lecturasCandidatasDeCierre`", a)).toBe(false);
    expect(nombra("/* lecturasCandidatasDeCierre */ const x = 1;", a)).toBe(false);
    expect(nombra("lecturasCandidatasDeCierreDeOtraCosa(); otraLecturasCandidatasDeCierre();", a)).toBe(false);
    // Límite conocido, fijado: el nombre armado en tiempo de ejecución no se ve.
    expect(nombra('modulo["lecturasCandidatas" + "DeCierre"](tx, r);', a)).toBe(false);
    // El mismo detector, con el otro símbolo: `vigenteDe` no es una palabra común de la casa, pero `\b` la distingue de `vigenteDeLaCadena`.
    expect(nombra("const vigentes = await vigenteDe(tx, ids);", "vigenteDe")).toBe(true);
    expect(nombra("const vigentes = await vigenteDeLaCadena(tx, ids);", "vigenteDe")).toBe(false);
    expect(nombra("// la corrección vigenteDe una cadena", "vigenteDe")).toBe(false);
  });

  it("mira el repositorio de verdad: más de 100 archivos, y quien define los símbolos y quienes los llaman se ven a sí mismos", () => {
    expect(TODAS.length).toBeGreaterThan(100);
    for (const { simbolo, archivos } of SIMBOLOS) {
      for (const archivo of archivos) expect(nombra(leer(archivo), simbolo), `${archivo} ya no nombra ${simbolo}`).toBe(true);
    }
  });

  for (const { simbolo, archivos } of SIMBOLOS) {
    it(`${simbolo}: sólo la nombran ${archivos.join(", ")}`, () => {
      const nombran = TODAS.filter((f) => nombra(leer(f), simbolo)).sort();
      expect(
        nombran,
        `${simbolo} aparece en ${nombran.join(", ")}: devuelve lecturas de TODO lo que alcance su definición, sin preguntar quién mira, y sólo ${archivos.join(", ")} (que autorizan antes o después, cada uno con su prueba de rechazo) pueden nombrarla; quien necesite otra lectura la añade a esa lista a conciencia, con su autorización`,
      ).toEqual([...archivos].sort());
    });
  }
});
