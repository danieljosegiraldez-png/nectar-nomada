/**
 * Toda lectura que recorre cajas deja fuera los nidos trampa, **o dice por qué no** (ADR-202).
 *
 * **El defecto que evita.** Un nido trampa es una fila de `Hive`, y el código daba por hecho que toda caja
 * es una colmena. Con cuatro trampas en un meliponario, 11 cifras se movían el día que se escribió esto
 * (`tests/apiary/nidosTrampaNoCuentan.test.ts`). Esa prueba mide los lectores de HOY; ésta hace que el de
 * mañana tenga que decidir.
 *
 * **Descubre las lecturas, no las enumera.** Lo que se enumera son las que no filtran, con su razón y
 * CUÁNTAS son: en `trasladarColmenas` hay varias con la misma clave, y sin la cuenta una nueva sin filtro
 * se escondería detrás de las registradas.
 *
 * **El criterio** es el de `lib/apiary/nidosTrampa.ts`: si imprime un número de cajas o de colonias,
 * filtra; si imprime una fila por caja con su número, no.
 *
 * **Lo que no ve, dicho:** una lista de ids ya calculada (`hiveId: { in: ids }`) no se sigue hasta su
 * origen; una caja leída por `findUnique` no es un recorrido; las pantallas, que filtran en JS la lista
 * que les da `getApiaryDetail`, las cubre `pantallasDeNidosTrampa.test.ts`; y `scripts/` son guiones de
 * datos de una sola vez.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { vistasDelFuente } from "../helpers/vistasDelFuente";

const RAIZ = new URL("../..", import.meta.url).pathname;

const CONSULTA = /\b\w+\s*\.\s*(\w+)\s*\.\s*(findMany|findFirst|findFirstOrThrow|findUnique|findUniqueOrThrow|count|groupBy|aggregate)\s*\(/g;
const DE_CAJAS = new Set(["hive", "hivePlacement", "colony"]);
const DE_UNA = new Set(["findUnique", "findUniqueOrThrow"]);
/** Llega a VARIAS cajas por una relación: `hives: {…}`, `hives: true`, `placements: {…}`. */
const RELACION_A_VARIAS = /\b(?:hives|placements)\s*:\s*(?:\{|true\b)/;
/** Filtra por la caja: `hive: { locationId }`. Un `hive: { select… }` sólo la trae. */
const FILTRO_POR_CAJA = /\bhive\s*:\s*(?:\{\s*(?!select\b|include\b|\s|\})|SOLO_COLMENAS\b)/;

export interface Lectura {
  /** `función › modelo.método` */
  clave: string;
  filtra: boolean;
}

/** Exportada para darle entradas hostiles: el árbol real no contiene los casos que la rompen. */
export function lecturasDeCajas(fuente: string): Lectura[] {
  const { soloEstructura: s } = vistasDelFuente(fuente);
  const funciones = [...s.matchAll(/^(?:export\s+)?(?:default\s+)?(?:(?:async\s+)?function\s*\*?\s*(\w+)|const\s+(\w+))/gm)];
  const salida: Lectura[] = [];
  for (const c of s.matchAll(CONSULTA)) {
    const [todo, modelo, metodo] = c;
    let i = c.index + todo.length;
    const desde = i;
    for (let abiertos = 1; i < s.length && abiertos > 0; i++) {
      if (s[i] === "(") abiertos++;
      else if (s[i] === ")") abiertos--;
    }
    const args = s.slice(desde, i);
    const recorreCajas =
      (DE_CAJAS.has(modelo!) && !DE_UNA.has(metodo!)) ||
      RELACION_A_VARIAS.test(args) ||
      (!DE_UNA.has(metodo!) && FILTRO_POR_CAJA.test(args));
    if (!recorreCajas) continue;
    const f = funciones.filter((x) => x.index < c.index).at(-1);
    salida.push({ clave: `${f?.[1] ?? f?.[2] ?? "(módulo)"} › ${modelo}.${metodo}`, filtra: /\bSOLO_COLMENAS\b/.test(args) });
  }
  return salida;
}

const UNA_FILA = "una fila por caja, con su número: un nido trampa que necesita algo se dice";
const PERMISO = "junta proyectos para autorizar: quien sólo tiene trampas en un sitio también lo ve";
const POR_ID = "cajas elegidas por su id, no las de un sitio";

/** Las lecturas que NO filtran: `archivo › función › modelo.método` → cuántas son y por qué. */
const SIN_FILTRO: Record<string, readonly [cuantas: number, porque: string]> = {
  "lib/apiary/alcanceDelAlimento.ts › alcanceDelAlimento › colonyEvent.findMany": [1, UNA_FILA],
  "lib/apiary/altaEnLote.ts › altaDeColmenasEnLote › hive.findMany": [1, "números ya usados: una trampa también ocupa el suyo"],
  "lib/apiary/avisoDeEnjambrazon.ts › avisosDeEnjambrazon › inspection.findMany": [1, UNA_FILA],
  "lib/apiary/cera.ts › marcosNegrosDelApiario › inspection.findMany": [1, UNA_FILA],
  "lib/apiary/ceraDeExtraccion.ts › fincaDelApiario › location.findUnique": [1, PERMISO],
  "lib/apiary/cierreDeEvento.ts › retirosPendientes › colonyEvent.findMany": [1, UNA_FILA],
  "lib/apiary/colonyEvents.ts › registrarEventoEnLote › colony.findMany": [1, POR_ID],
  "lib/apiary/consultaAVecinos.ts › registrarConsultaAVecinos › location.findUnique": [1, PERMISO],
  "lib/apiary/consultaAVecinos.ts › vecinosOfrecidos › location.findUnique": [1, PERMISO],
  "lib/apiary/cosechasSinSaldo.ts › cosechasSinSaldo › apiaryHarvestEvent.findMany": [1, UNA_FILA],
  "lib/apiary/genealogia.ts › dividirColonia › colony.count": [1, "¿está ocupada la caja de destino? Mira una caja"],
  "lib/apiary/genealogia.ts › lineaDeColonia › colony.findMany": [1, "las hijas de una colonia, estén donde estén"],
  "lib/apiary/hives.ts › getApiaryDetail › location.findUnique": [1, "la ficha las separa en pantalla, y autoriza con los proyectos de todas"],
  "lib/apiary/hives.ts › getApiaryList › location.findMany": [1, "la lista las separa en pantalla, y autoriza con los proyectos de todas"],
  "lib/apiary/limpiezaDeCaja.ts › registrarLimpiezaDeCaja › colony.findFirst": [1, "¿está ocupada esta caja? Mira una caja"],
  "lib/apiary/manejoDeNidosTrampa.ts › contarNidosTrampa › hive.count": [1, "cuenta justamente las trampas"],
  "lib/apiary/manejoDeNidosTrampa.ts › corregirFechaDeNidoTrampa › hivePlacement.findFirst": [1, POR_ID],
  "lib/apiary/manejoDeNidosTrampa.ts › corregirSistemaDeCaja › colony.count": [1, "¿tuvo colonia esta caja? Mira una caja"],
  "lib/apiary/pendienteDeLaVisita.ts › pendientesDeLaVisita › hive.findMany": [1, "las candidatas, que ya vienen filtradas"],
  "lib/apiary/pendienteDeLaVisita.ts › pendientesDeLaVisita › hivePlacement.findMany": [1, "las candidatas, que ya vienen filtradas"],
  "lib/apiary/polinizacion.ts › crearCompromisoDePolinizacion › hive.findMany": [1, PERMISO],
  "lib/apiary/traslado.ts › apiarioDeColmenaEn › hivePlacement.findMany": [1, POR_ID],
  "lib/apiary/traslado.ts › avisosDeDestino › colony.findMany": [1, "una fila por colonia con carencia; hoy no la llama nadie"],
  "lib/apiary/traslado.ts › historialDeColocaciones › hivePlacement.findMany": [1, POR_ID],
  "lib/apiary/traslado.ts › trasladarColmenas › hive.findMany": [2, "las elegidas por su id, y los números ya usados en el destino"],
  "lib/apiary/traslado.ts › trasladarColmenas › hivePlacement.findMany": [1, POR_ID],
  "lib/apiary/vitalesDeColmena.ts › vitalesDeColmenas › colony.findMany": [1, POR_ID],
  "lib/traceability/jornadaDeCampo.ts › requireFieldSessionAccess › hive.findMany": [1, PERMISO],
};

const fuentes = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const ruta = join(dir, e);
    if (statSync(ruta).isDirectory()) return fuentes(ruta);
    return /\.tsx?$/.test(e) ? [ruta] : [];
  });

const TODAS = ["lib", "app"]
  .flatMap((d) => fuentes(join(RAIZ, d)))
  .flatMap((ruta) =>
    lecturasDeCajas(readFileSync(ruta, "utf8")).map((l) => ({ ...l, clave: `${relative(RAIZ, ruta)} › ${l.clave}` })),
  );

describe("cada lectura de cajas decide qué hace con los nidos trampa", () => {
  it("las que no filtran son exactamente las registradas, ni una más ni una menos", () => {
    const sinFiltro: Record<string, number> = {};
    for (const l of TODAS) if (!l.filtra) sinFiltro[l.clave] = (sinFiltro[l.clave] ?? 0) + 1;
    const registradas = Object.fromEntries(Object.entries(SIN_FILTRO).map(([k, [n]]) => [k, n]));
    expect(
      sinFiltro,
      "Una lectura de cajas nueva: si imprime un NÚMERO de cajas o colonias, añade `SOLO_COLMENAS`; si no, regístrala aquí con su razón.",
    ).toEqual(registradas);
  });

  it("control: encuentra lecturas de las dos clases", () => {
    expect(TODAS.filter((l) => l.filtra).length, "ninguna filtra: el detector no mira").toBeGreaterThanOrEqual(12);
    expect(TODAS.length).toBeGreaterThan(30);
  });
});

describe("el analizador, con entradas hostiles", () => {
  const una = (cuerpo: string) => lecturasDeCajas(`export async function f() {\n${cuerpo}\n}\n`);

  it("un `)` dentro de una cadena no corta el argumento antes de su filtro", () => {
    expect(una('await prisma.hive.count({ where: { identifier: ")", ...SOLO_COLMENAS } });')).toEqual([
      { clave: "f › hive.count", filtra: true },
    ]);
  });

  it("el filtro nombrado en un comentario o en una cadena no cuenta", () => {
    expect(una("await prisma.hive.count({ where: { locationId } /* SOLO_COLMENAS */ });")[0]!.filtra).toBe(false);
    expect(una('await prisma.hive.count({ where: { identifier: "SOLO_COLMENAS" } });')[0]!.filtra).toBe(false);
  });

  it("el filtro de la consulta de al lado no la cubre", () => {
    const dos = una("await prisma.hive.count({ where: SOLO_COLMENAS });\nawait tx.hive.count({ where: { locationId } });");
    expect(dos.map((l) => l.filtra)).toEqual([true, false]);
  });

  it("ve las que llegan a las cajas por una relación, también dentro de un `findUnique`", () => {
    expect(una("await prisma.location.findUnique({ where: { id }, include: { hives: true } });")).toHaveLength(1);
    expect(una("await prisma.inspection.findMany({ where: { colony: { hive: { locationId } } } });")).toHaveLength(1);
    expect(una("await prisma.location.findMany({ where: { placements: { some: {} } } });")).toHaveLength(1);
  });

  it("no ve lo que no recorre cajas: una sola por su id, o la caja traída junto a otra cosa", () => {
    expect(una("await prisma.hive.findUnique({ where: { id } });")).toEqual([]);
    expect(una("await prisma.inspection.findMany({ where: { colonyId }, include: { colony: { select: { hive: { select: { identifier: true } } } } } });")).toEqual([]);
    expect(lecturasDeCajas(readFileSync(join(RAIZ, "lib/traceability/quantity.ts"), "utf8"))).toEqual([]);
  });
});
