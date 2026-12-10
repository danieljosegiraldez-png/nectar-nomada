/**
 * Lo que el paso NO nombra: ni equipo ni recipiente (Parte 2a, tarea 2; registro, D7).
 *
 * **La decisión** (Daniel, 2026-10-03, decisión 3): el paso no nombra equipo ni recipiente; declara las CAPACIDADES que
 * necesita (catálogo `capacidad`, que comprobará la 2c). «No se añaden cama africana, sacos ni bolsa al catálogo
 * `recipiente`», y el catálogo de intervenciones no gana actos: el acto es el tipo de paso (diseño §4.1 y §7).
 *
 * **Por qué una prueba y no sólo el diseño.** Añadir un valor a un catálogo es una línea en `lib/research/catalogs.ts` y una
 * resiembra, sin migración ni revisión de esquema: es justo lo que hace fácil que alguien, con buena intención, meta «cama
 * africana» en `recipiente` el día que un lote la use. Esta prueba fija los conjuntos de valores de hoy (2026-10-04):
 * añadir uno exige cambiar la prueba A CONCIENCIA, con la decisión de Daniel delante.
 *
 * Los valores de abajo son una SEGUNDA copia a propósito: comparar el catálogo consigo mismo no cazaría que alguien lo
 * amplíe. Los de `sustrato_anadido` son los de DESPUÉS del registro I7 (los cuatro alias de `doble_mosto`), que es lo que la
 * tarea 8 siembra. Hermética: compara constantes, sin base y sin red, como
 * `tests/traceability/catalogos-de-intervencion-existen.test.ts`, que mira otra propiedad: que las claves existan.
 *
 * **El primer cambio a conciencia: `enzimas` en `sustrato_anadido`** (Daniel, 2026-12-09: «esa categoría está bien, pueden estar
 * bajo enzimas»). La pectinasa con la que se quita el mucílago «se declara como adición» (`estado_cereza.sin_mucilago_por_enzimas`,
 * `tipo_paso.demucilage`; paquete farm-to-green v2, W08, E=processing_aid), y la categoría de una adición sale de este catálogo:
 * sin el valor no había dónde declararla y habría caído en `co_fermentacion`, que se lee como coinfusión (el hueco que señaló
 * `docs/reference/farm-management/AUDIT_2026-10-04.md`, P3). No es un ACTO —el acto sigue siendo el tipo de paso, decisión 3—
 * sino el «cómo» de un desmucilaginado o de una adición, como `co_fermentacion` y `doble_mosto`. Va al FINAL, detrás de los
 * alias, para no mover ninguna posición: la semilla pone `displayOrder` por posición. Las tres pruebas de abajo lo fijan.
 */
import { describe, expect, it } from "vitest";
import { VARIABLE_CATALOGS } from "../../lib/research/catalogs";
import { CATALOGOS_DE_INTERVENCION } from "../../lib/traceability/lotProcess";

const RECIPIENTE = ["Tanque I", "Tanque II", "Tanque III", "Cooler I", "Cooler II", "GrainProBag"];

/** `sustrato_anadido` ANTES de la decisión del 2026-12-09, en su orden: ninguna de estas posiciones se mueve. */
const SUSTRATO_ANTES_DE_ENZIMAS = ["ninguno", "co_fermentacion", "doble_mosto", "mosto", "mossto", "lixiviado", "previous-batch starter"];

/** Los catálogos del formulario de intervenciones, en el orden de `CATALOGOS_DE_INTERVENCION`, con sus valores. */
const INTERVENCION: Record<string, string[]> = {
  condicion_oxigeno: ["abierto_aerobico", "anaerobico", "maceracion_carbonica", "anoxico"],
  manejo_temperatura: ["ambiente", "cold_hold_prefermentativo", "fermentacion_fria", "choque_termico", "choque_en_frio"],
  medio_lavado: ["agua_limpia", "mosto_propio", "mosto_de_otro_lote", "ninguno_natural"],
  metodo_inoculacion: ["direct pitch", "rehydrated", "spontaneous"],
  sustrato_anadido: [...SUSTRATO_ANTES_DE_ENZIMAS, "enzimas"],
  recipiente: RECIPIENTE,
  cereza_flotado: ["sin_flotadores", "<2%", "2_5%", "5_10%", "10_20%", "20_30%", ">30%"],
  cereza_seleccion: ["uniforme_alta", "uniforme_media", "heterogenea_leve", "heterogenea_alta", "mezcla_no_controlada"],
  levadura_cultivo: ["Sunrise Orange", "Deep Amber", "Cool Blue", "Green Origin", "MP72", "HDA54", "Spontaneous Wild"],
};

const valores = (clave: string) => VARIABLE_CATALOGS.find((c) => c.key === clave)?.values.map((v) => v.value);

describe("el paso no nombra equipo ni recipiente: los catálogos que lo dirían no crecen (decisión 3 de Daniel, 2026-10-03)", () => {
  it("control: el análisis ve los dos lados", () => {
    // Si `VARIABLE_CATALOGS` se renombrara o se vaciara, las comparaciones de abajo fallarían todas con un mensaje que no
    // dice por qué: ésta dice que no se está midiendo lo que se cree.
    expect(CATALOGOS_DE_INTERVENCION.length).toBeGreaterThanOrEqual(8);
    expect(Object.keys(INTERVENCION)).toHaveLength(9);
    expect(valores("recipiente"), "recipiente no está sembrado").toBeDefined();
  });

  it("recipiente tiene sus seis valores de hoy y ninguno más: ni cama africana, ni sacos, ni bolsa", () => {
    expect(valores("recipiente")).toEqual(RECIPIENTE);
  });

  it("la lista de catálogos de intervención es la de hoy, en su orden: el acto es el tipo de paso, no un catálogo nuevo", () => {
    expect([...CATALOGOS_DE_INTERVENCION]).toEqual(Object.keys(INTERVENCION));
  });

  it.each(Object.keys(INTERVENCION))("el catálogo de intervención «%s» tiene exactamente sus valores de hoy", (clave) => {
    expect(valores(clave), `${clave}: añadir o quitar un valor exige cambiar esta prueba a conciencia`).toEqual(INTERVENCION[clave]);
  });
});

describe("una enzima se declara como adición: «enzimas» en sustrato_anadido (Daniel, 2026-12-09)", () => {
  const sustrato = () => VARIABLE_CATALOGS.find((c) => c.key === "sustrato_anadido")?.values ?? [];

  it("«enzimas» es un valor CANÓNICO de sustrato_anadido, con su definición", () => {
    const enzimas = sustrato().find((v) => v.value === "enzimas");
    expect(enzimas, "sustrato_anadido no tiene «enzimas»: la pectinasa no tiene categoría de adición").toBeDefined();
    // Un alias no se ofrece en los desplegables (`aliasOfId: null`): como alias, la categoría no se podría elegir.
    expect(enzimas?.aliasOf, "«enzimas» es una categoría propia, no otro nombre de un valor").toBeUndefined();
    expect(enzimas?.definition?.trim(), "«enzimas» sin definición").toBeTruthy();
  });

  it("«enzimas» va al FINAL: es el último valor y ninguna posición anterior se mueve", () => {
    const todos = sustrato().map((v) => v.value);
    expect(todos.at(-1), "«enzimas» no es el último valor de sustrato_anadido").toBe("enzimas");
    // La semilla pone `displayOrder` por posición: meterla delante movería la de los de siempre.
    expect(todos.slice(0, -1), "una posición anterior a «enzimas» cambió").toEqual(SUSTRATO_ANTES_DE_ENZIMAS);
  });

  it("ningún otro catálogo del guardia creció con ella: «enzimas» sólo está en sustrato_anadido y los otros ocho siguen igual", () => {
    const otros = Object.keys(INTERVENCION).filter((clave) => clave !== "sustrato_anadido");
    expect(otros, "control: son los otros ocho").toHaveLength(8);
    const cambiados = otros.flatMap((clave) => {
      const hoy = valores(clave) ?? [];
      return JSON.stringify(hoy) === JSON.stringify(INTERVENCION[clave]) ? [] : [`${clave}: [${hoy.join(", ")}]`];
    });
    expect(cambiados, cambiados.join(" · ")).toEqual([]);
    expect(otros.filter((clave) => (valores(clave) ?? []).includes("enzimas"))).toEqual([]);
  });
});
