/**
 * Parte 2a, tarea 13 — los dos mapas de clave de error que la ficha del lote usa para los errores de la 2a que llegan por
 * `?error=<clave>` (terminar un secado). Hermética y pura.
 *
 * La ficha NUNCA pinta un texto que venga de la URL: valida la clave contra las listas de códigos que tienen texto en
 * `messages/*.json` (`CODIGOS_DE_PROCESO_TRADUCIDOS`, `CODIGOS_DE_RECETA_TRADUCIDOS`) y sólo entonces la traduce.
 */
import { describe, expect, it } from "vitest";
import { RecipeError, CODIGOS_DE_RECETA_TRADUCIDOS } from "../../lib/recetas/errorDeReceta";
import { claveDeErrorParaLaFicha, claveValidaDeLaFicha } from "../../lib/recetas/errorParaLaFicha";
import { LotProcessError, CODIGOS_DE_PROCESO_TRADUCIDOS } from "../../lib/traceability/errorDeProceso";

describe("claveDeErrorParaLaFicha", () => {
  it("un error del proceso con texto propio da su clave", () => {
    expect(claveDeErrorParaLaFicha(new LotProcessError("desviacion_sin_motivo"))).toBe("error_proceso_desviacion_sin_motivo");
  });

  it("un error de la receta con texto propio da su clave", () => {
    expect(claveDeErrorParaLaFicha(new RecipeError("lectura_no_marcada"))).toBe("error_receta_lectura_no_marcada");
  });

  it("otra clase de error, o un código sin texto propio, no da ninguna: sigue su camino", () => {
    expect(claveDeErrorParaLaFicha(new Error("desviacion_sin_motivo"))).toBeNull();
    expect(claveDeErrorParaLaFicha(new LotProcessError("process_not_found"))).toBeNull();
    expect(claveDeErrorParaLaFicha(new RecipeError("un_codigo_que_nadie_tradujo"))).toBeNull();
  });
});

describe("claveValidaDeLaFicha", () => {
  it("deja pasar la clave de un código que tiene texto y niega lo inventado, lo ajeno y lo vacío", () => {
    expect(claveValidaDeLaFicha("error_proceso_sin_receta")).toBe("error_proceso_sin_receta");
    expect(claveValidaDeLaFicha("error_receta_lectura_no_marcada")).toBe("error_receta_lectura_no_marcada");
    expect(claveValidaDeLaFicha("error_proceso_un_codigo_inventado_en_la_url")).toBeNull();
    // El prefijo de una familia con el código de la otra: no es una clave de la ficha.
    expect(claveValidaDeLaFicha("error_receta_sin_receta")).toBeNull();
    expect(claveValidaDeLaFicha("error_bandeja_ocupada")).toBeNull();
    expect(claveValidaDeLaFicha("<script>")).toBeNull();
    expect(claveValidaDeLaFicha("")).toBeNull();
    expect(claveValidaDeLaFicha(undefined)).toBeNull();
  });

  it("cada código con texto, de las dos familias, es una clave válida", () => {
    for (const c of CODIGOS_DE_PROCESO_TRADUCIDOS) expect(claveValidaDeLaFicha(`error_proceso_${c}`), c).toBe(`error_proceso_${c}`);
    for (const c of CODIGOS_DE_RECETA_TRADUCIDOS) expect(claveValidaDeLaFicha(`error_receta_${c}`), c).toBe(`error_receta_${c}`);
    // Control de que los dos recorridos miraron algo: las listas no están vacías.
    expect(CODIGOS_DE_PROCESO_TRADUCIDOS.length).toBeGreaterThan(20);
    expect(CODIGOS_DE_RECETA_TRADUCIDOS.length).toBeGreaterThanOrEqual(16);
  });
});
