/**
 * ADR-202 — qué caja es un nido trampa, y el filtro que la deja fuera de las cuentas. Hermética.
 *
 * Las dos trampas del filtro están probadas por su FORMA, porque contra la base ya las prueba
 * `nidosTrampaNoCuentan.test.ts`: `{ not: "nido_trampa" }` a secas descarta las filas con `null` —todas
 * las cajas de hoy—, y un `OR` de primer nivel pisa el `OR` de quien lo mezcle con `...`.
 */
import { describe, expect, it } from "vitest";
import { esNidoTrampa, SOLO_COLMENAS } from "../../lib/apiary/nidosTrampa";
import { exigeDiaNoFuturo, NidoTrampaInvalido } from "../../lib/apiary/reglasDeNidosTrampa";
import { admiteNidosTrampa } from "../../lib/apiary/sitioDeAbejas";

describe("qué es un nido trampa", () => {
  it("sólo `nido_trampa`: una caja sin sistema registrado es una colmena normal", () => {
    expect(esNidoTrampa({ system: "nido_trampa" })).toBe(true);
    expect(esNidoTrampa({ system: null })).toBe(false);
    expect(esNidoTrampa({ system: "langstroth" })).toBe(false);
  });

  it("el filtro nombra el `null` y va envuelto en AND, para no pisar el OR de quien lo mezcle", () => {
    expect(Object.keys(SOLO_COLMENAS)).toEqual(["AND"]);
    expect(JSON.stringify(SOLO_COLMENAS)).toContain('{"system":null}');
    const mezclado = { ...SOLO_COLMENAS, OR: [{ locationId: "a" }] };
    expect(mezclado).toHaveProperty("AND");
    expect(mezclado.OR).toEqual([{ locationId: "a" }]);
  });

  it("los nidos trampa van en un meliponario, nunca en un apiario de Apis ni en otro lugar", () => {
    expect(admiteNidosTrampa("meliponary")).toBe(true);
    expect(admiteNidosTrampa("apiary_site")).toBe(false);
    expect(admiteNidosTrampa("plot")).toBe(false);
    expect(admiteNidosTrampa(null)).toBe(false);
  });
});

describe("un día futuro se mide en la zona del sitio", () => {
  const dia = (d: string) => new Date(`${d}T00:00:00Z`);
  // 2027-01-05T02:00Z son las 21:00 del 4 en Panamá.
  const nocheDelCuatro = new Date("2027-01-05T02:00:00Z");

  it("hoy se acepta, mañana no — y «hoy» es el del sitio, aunque en UTC ya sea mañana", () => {
    expect(() => exigeDiaNoFuturo(dia("2027-01-04"), "America/Panama", nocheDelCuatro)).not.toThrow();
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), "America/Panama", nocheDelCuatro)).toThrow(NidoTrampaInvalido);
  });

  it("sin zona declarada se usa la de la casa: ningún meliponario creado desde la aplicación la tiene", () => {
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), null, nocheDelCuatro)).toThrow("fecha_futura");
    // Control: con otra zona, el mismo instante ya es día 5 y se acepta. Sin él, un `throw` fijo pasaría.
    expect(() => exigeDiaNoFuturo(dia("2027-01-05"), "UTC", nocheDelCuatro)).not.toThrow();
  });
});
