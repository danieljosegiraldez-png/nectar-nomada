/**
 * Parte 2a, tarea 13 — las pantallas de paso, atadas por la fuente: cada formulario que elige un paso usa el selector; la lectura de cierre llega por las
 * TRES puertas que terminan una corrida; los nombres de campo de la receta Libre son los que lee su parser; cada eje del vocabulario tiene su campo y su
 * rótulo; cada tipo de aviso de recepción —y su forma reducida— tiene su texto y quien lo pinte; y la ficha ofrece lo que esta tarea reescribe sólo a quien
 * puede registrar.
 *
 * Hermético: sólo lee archivos. **Su límite, dicho:** comprueba que la pieza está ahí y que los nombres casan, no que la pantalla la use bien; eso lo miden las
 * pruebas de render (`pantallasDePaso`, `paginaDelProceso`, `paginasDeEmpezar`) y las de las acciones (`accionesDePaso`). Lo que pide el RULING T13C-1 (2) —que
 * el filtro de ejes por tipo, el índice por fila y el botón de quitar de la Libre, y el filtro por tipo y la llave del manejo de fermentación, tengan quien los
 * ate— se reparte así: lo que se puede MEDIR renderizando, se mide renderizando (`FilaDeLaLibre`, en `pantallasDePaso.test.ts`); lo que sólo se ve en el
 * cableado entre el estado y el componente (que `PasosPlaneados` dé a cada fila su índice, y que el manejo use `pasosDelTipo(pasos, tipo)` con `key={tipo}`),
 * se ata aquí, **leyendo el código sin comentarios**: un comentario que nombre la pieza no la deja en verde. Cada prueba lleva su control.
 *
 * **Lo que este guardia NO prueba, dicho:** el ESTADO de las pantallas —añadir una fila a la Libre, quitarla, elegir su tipo, elegir «Libre» en el desplegable de
 * receta, escribir el motivo— no se prueba renderizando: no hay jsdom ni testing-library, y un render estático no alcanza lo que un `useState` hace después. Lo que se ata
 * aquí es la CONEXIÓN —que el desplegable mueva el estado, que cada fila reciba su índice y sus manejadores, que cada id llegue al formulario que es—, leyendo el código sin
 * comentarios; lo que sí se puede medir pintando (una fila con su tipo ya elegido, lo que «Libre» despliega) se mide en `pantallasDePaso.test.ts`.
 *
 * Sobre los tres selectores de receta: esta tarea NO los cambia (Ruling T13A-2: ya rotulan con `rotuloDeVersion`, y `tests/recetas/rotuloDeVersion.test.ts`, del
 * PR-A, es quien lo ata), así que aquí no hay una segunda prueba que exija otra función.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { EJES_POR_TIPO_DE_PASO } from "../../lib/recetas/vocabulario";
import { sinComentarios } from "../helpers/sinComentarios";

const raiz = new URL("../..", import.meta.url).pathname;
const leer = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");
/** De la primera aparición de `desde` a la primera de `hasta` que le sigue (o al final). Lanza si `desde` no está: un guardia ciego no debe pasar. */
function bloque(fuente: string, desde: string, hasta: string): string {
  const i = fuente.indexOf(desde);
  if (i < 0) throw new Error(`no encuentro «${desde}»: el guardia quedó ciego`);
  const j = fuente.indexOf(hasta, i + desde.length);
  return fuente.slice(i, j < 0 ? undefined : j);
}
const nombresEn = (fuente: string, patron: RegExp) => new Set([...fuente.matchAll(patron)].map((m) => m[1]!));
/**
 * Los campos ocultos de un trozo de código (con los comentarios ya quitados): el `name` y la expresión de su `value={…}`, en orden. Uno de `value="literal"` no cuenta (no lleva un id).
 * Lo lee el MISMO extractor que el cierre de la clase (`ocultosDe`), no una expresión regular propia: antes `type={"hidden"}` —el mismo campo, escrito con llaves— lo veía el cierre pero no
 * esta lectura, y las aserciones de cada sitio caían diciendo «no manda el lote» ante un oculto que sí lo mandaba (ronda R4, el flip del preludio lo midió).
 */
function camposOcultos(codigo: string): { nombre: string; valor: string }[] {
  return ocultosDe(codigo)
    .filter((o) => o.nombre !== null && !o.literal)
    .map((o) => ({ nombre: o.nombre!, valor: o.valor.trim() }));
}
/** Lo que lleva como `value` el campo oculto `nombre`: una expresión por cada aparición (lo normal es una sola). */
const valoresOcultos = (codigo: string, nombre: string) => camposOcultos(codigo).filter((c) => c.nombre === nombre).map((c) => c.valor);
/** La expresión que recibe la prop `nombre={…}` en una llamada JSX, o `undefined` si no la lleva. */
const propDe = (llamada: string, nombre: string) => new RegExp(`\\b${nombre}=\\{([^}]*)\\}`).exec(llamada)?.[1]?.trim();
/**
 * Las etiquetas JSX `<nombre …>` de un código (ya sin comentarios), cada una con el índice donde empieza: de su `<nombre` al `/>` —o al `>`— que cierra SU apertura, contando llaves y
 * comillas, de modo que un `/>` o un `>` dentro de una expresión `{…}` (o de una cadena entre comillas) no la corta. `[]` si no hay ninguna. Una etiqueta que está ENTERA dentro de una
 * cadena de JS (`'<input … />'`, o con acento grave) es texto y no una etiqueta: no cuenta. Es la regla estrecha a propósito —la comilla pegada al `<` y la misma pegada al cierre—,
 * porque una más ancha podría tomar un apóstrofo de prosa por una cadena y dejar el guardia ciego; lo que no encaja se cuenta (la orilla segura).
 */
function etiquetas(codigo: string, nombre: string): { texto: string; indice: number }[] {
  const encontradas: { texto: string; indice: number }[] = [];
  for (const m of codigo.matchAll(new RegExp(`<${nombre}(?![\\w.:-])`, "g"))) {
    const inicio = m.index!;
    let profundidad = 0;
    let fin = -1;
    for (let i = inicio; i < codigo.length; i++) {
      const c = codigo[i]!;
      if (c === "{") profundidad++;
      else if (c === "}") profundidad--;
      else if (profundidad === 0 && (c === '"' || c === "'")) {
        i = codigo.indexOf(c, i + 1);
        if (i < 0) break;
      } else if (profundidad === 0 && c === "/" && codigo[i + 1] === ">") {
        fin = i + 2;
        break;
      } else if (profundidad === 0 && c === ">") {
        fin = i + 1;
        break;
      }
    }
    if (fin < 0) throw new Error(`la etiqueta <${nombre}…> no cierra: el guardia quedó ciego`);
    const antes = codigo[inicio - 1];
    if ((antes === "'" || antes === "`") && codigo[fin] === antes) continue;
    encontradas.push({ texto: codigo.slice(inicio, fin), indice: inicio });
  }
  return encontradas;
}
/** Las llamadas JSX a `<nombre …>`; lanza si no hay ninguna: un guardia ciego no debe pasar. */
function llamadas(codigo: string, nombre: string): string[] {
  const encontradas = etiquetas(codigo, nombre).map((e) => e.texto);
  if (encontradas.length === 0) throw new Error(`no encuentro ninguna llamada a <${nombre}: el guardia quedó ciego`);
  return encontradas;
}

/** El índice de la `}` que cierra la `{` de la posición `abre`. */
function cierreDeLlave(texto: string, abre: number): number {
  let profundidad = 0;
  for (let i = abre; i < texto.length; i++) {
    if (texto[i] === "{") profundidad++;
    else if (texto[i] === "}" && --profundidad === 0) return i;
  }
  throw new Error("una llave no cierra: el guardia quedó ciego");
}
type Atributo = { nombre: string; valor: string; literal: boolean };
/** ¿Es el valor un literal (cadena, número, booleano, null)? Lo que no lo es es una expresión: una variable, un acceso, una llamada. */
const esLiteral = (valor: string) => /^(?:"[^"]*"|'[^']*'|`[^`$]*`|-?\d+(?:\.\d+)?|true|false|null|undefined)$/.test(valor);
const sinComillas = (valor: string) => valor.replace(/^(["'`])(.*)\1$/s, (_todo, _comilla: string, texto: string) => texto);
/**
 * Los atributos de PRIMER nivel de una etiqueta de apertura: `nombre`, el `valor` (lo de dentro de `{…}` o lo de las comillas) y si es `literal`. Un atributo sin valor (`required`) es
 * `true` literal; un `{...resto}` es un atributo llamado `...`. Lanza ante lo que no entiende: un guardia ciego no debe pasar.
 */
function atributos(etiqueta: string): Atributo[] {
  const salida: Atributo[] = [];
  let i = etiqueta.search(/\s/); // tras el nombre de la etiqueta
  if (i < 0) return salida;
  while (i < etiqueta.length) {
    while (i < etiqueta.length && /\s/.test(etiqueta[i]!)) i++;
    const resto = etiqueta.slice(i);
    if (resto === "" || resto.startsWith(">") || resto.startsWith("/>")) break;
    if (resto.startsWith("{")) {
      const fin = cierreDeLlave(etiqueta, i);
      salida.push({ nombre: "...", valor: etiqueta.slice(i + 1, fin).trim().replace(/^\.\.\./, ""), literal: false });
      i = fin + 1;
      continue;
    }
    const nombre = /^[\w:-]+/.exec(resto)?.[0];
    if (nombre === undefined) throw new Error(`no entiendo el atributo «${resto.slice(0, 30)}»: el guardia quedó ciego`);
    i += nombre.length;
    if (etiqueta[i] !== "=") {
      salida.push({ nombre, valor: "true", literal: true });
      continue;
    }
    i += 1;
    const c = etiqueta[i];
    if (c === "{") {
      const fin = cierreDeLlave(etiqueta, i);
      const valor = etiqueta.slice(i + 1, fin).trim();
      salida.push({ nombre, valor, literal: esLiteral(valor) });
      i = fin + 1;
    } else if (c === '"' || c === "'") {
      const fin = etiqueta.indexOf(c, i + 1);
      if (fin < 0) throw new Error(`una cadena no cierra en «${resto.slice(0, 30)}»: el guardia quedó ciego`);
      salida.push({ nombre, valor: etiqueta.slice(i + 1, fin), literal: true });
      i = fin + 1;
    } else {
      throw new Error(`no entiendo el valor del atributo «${nombre}»: el guardia quedó ciego`);
    }
  }
  return salida;
}

/** Lo que el análisis halla: la expresión (o el literal) que lleva el campo o la prop, y si es un literal. */
type Hallado = { valor: string; literal: boolean };
type InputDeCampo = Hallado & { nombre: string | null; contenedor: string; n: number; tipo: "hidden" | "incierto" };
/**
 * Los `<input>` de un código que SON un campo oculto (`type` literal «hidden») o PODRÍAN serlo (`incierto`: su `type` no es un literal —`type={t}`, `type={String("hidden")}`— o lleva un
 * `{...resto}` que podría traer uno), en orden: su `name` (o `null` si no es una cadena literal o hay un `{...resto}`), su `value`, el contenedor (la función de primer nivel que lo contiene) y
 * su número de aparición entre los del mismo tipo, contenedor y nombre. Un `<input type="text">` literal no es ni lo uno ni lo otro. **Lo que no puede leer lo devuelve como `incierto`, no lo calla.**
 */
function inputsOcultosODudosos(codigo: string): InputDeCampo[] {
  const funciones = [...codigo.matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+(\w+)/gm)].map((m) => ({ nombre: m[1]!, indice: m.index! }));
  const vistos = new Map<string, number>();
  const hallados: InputDeCampo[] = [];
  for (const { texto, indice } of etiquetas(codigo, "input")) {
    const a = atributos(texto);
    const tipoAttr = a.find((x) => x.nombre === "type");
    const conResto = a.some((x) => x.nombre === "...");
    const esOculto = tipoAttr !== undefined && tipoAttr.literal && sinComillas(tipoAttr.valor) === "hidden";
    // Un `type` que no es un literal, o un `{...resto}` sin un `type="hidden"` literal que lo preceda, puede esconder un campo oculto: se cuenta (la orilla segura).
    const esDudoso = !esOculto && ((tipoAttr !== undefined && !tipoAttr.literal) || conResto);
    if (!esOculto && !esDudoso) continue;
    const tipo = esOculto ? "hidden" : "incierto";
    const nombreAttr = a.find((x) => x.nombre === "name");
    const nombre = nombreAttr !== undefined && nombreAttr.literal && !conResto ? sinComillas(nombreAttr.valor) : null;
    const valorAttr = a.find((x) => x.nombre === "value");
    const contenedor = funciones.filter((f) => f.indice <= indice).at(-1)?.nombre ?? "(fuera de toda función)";
    const clave = `${tipo}\u0000${contenedor}\u0000${nombre ?? ""}`;
    const n = (vistos.get(clave) ?? 0) + 1;
    vistos.set(clave, n);
    hallados.push({ nombre, valor: valorAttr?.valor ?? "(sin value)", literal: valorAttr?.literal ?? true, contenedor, n, tipo });
  }
  return hallados;
}
/** Todos los `<input type="hidden">` de un código, en orden (los de `type` dudoso no están: los cuenta `descubrir` como no clasificados). */
const ocultosDe = (codigo: string) => inputsOcultosODudosos(codigo).filter((i) => i.tipo === "hidden");
const TERMINA_EN_ID = /Id$/;
/**
 * Lo que la clase llama «un id oculto» en un código (ya sin comentarios): cada `<input type="hidden">` cuyo `name` termina en `Id` (o no se puede leer: no se sabe que NO lo sea), cada `<input>` de
 * `type` dudoso (no literal, o con un `{...resto}`) en esas mismas condiciones, y cada prop `…Id` —o `{...resto}`— de una llamada a uno de `componentes`. La clave dice dónde está:
 * `Contenedor › oculto nombre #n`, `Contenedor › input de type NO LITERAL nombre #n` y `<Componente>#k › prop` (la `k`-ésima llamada).
 */
function descubrir(codigo: string, componentes: readonly string[]): Map<string, Hallado> {
  const hallados = new Map<string, Hallado>();
  for (const o of inputsOcultosODudosos(codigo)) {
    if (o.nombre !== null && !TERMINA_EN_ID.test(o.nombre)) continue;
    const que = o.tipo === "hidden" ? "oculto" : "input de type NO LITERAL";
    hallados.set(`${o.contenedor} › ${que} ${o.nombre ?? "SIN NOMBRE LITERAL"} #${o.n}`, { valor: o.valor, literal: o.literal });
  }
  for (const [clave, h] of propsDeId(codigo, componentes)) hallados.set(clave, h);
  return hallados;
}
/**
 * Las props que un código (ya sin comentarios) pasa a las llamadas JSX de `componentes` y que pueden llevar el id de un registro: cada prop `…Id` y cada `{...resto}`. La clave es `<Componente>#k › prop`
 * (la `k`-ésima llamada). Lo comparten `descubrir` (que las clasifica) y la comprobación de los componentes declarados «sin ids» (que exige que no haya ninguna).
 */
function propsDeId(codigo: string, componentes: readonly string[]): Map<string, Hallado> {
  const hallados = new Map<string, Hallado>();
  for (const componente of componentes) {
    etiquetas(codigo, componente).forEach(({ texto }, k) => {
      for (const a of atributos(texto)) {
        if (a.nombre === "..." || TERMINA_EN_ID.test(a.nombre)) hallados.set(`<${componente}>#${k + 1} › ${a.nombre}`, { valor: a.valor, literal: a.literal });
      }
    });
  }
  return hallados;
}
/** Qué hay de mal entre lo hallado y lo que se declaró: sin clasificar (ni en la tabla ni en las exclusiones), filas de campos que ya no existen, filas con otra variable, y filas en las dos listas. */
function clasificar(hallados: ReadonlyMap<string, Hallado>, tabla: ReadonlyMap<string, string>, exclusiones: ReadonlyMap<string, string>) {
  return {
    sinClasificar: [...hallados.keys()].filter((k) => !tabla.has(k) && !exclusiones.has(k)),
    huerfanas: [...tabla.keys(), ...exclusiones.keys()].filter((k) => !hallados.has(k)),
    distintas: [...tabla].filter(([k, esperado]) => hallados.has(k) && hallados.get(k)!.valor !== esperado).map(([k, esperado]) => `${k}: lleva «${hallados.get(k)!.valor}» y debería llevar «${esperado}»`),
    enLasDos: [...tabla.keys()].filter((k) => exclusiones.has(k)),
  };
}
/** El código de `export function nombre(` hasta el `export function` siguiente (o el final del archivo): un formulario de `ProcesoDelLote.tsx` o `MeasurementForm.tsx`. */
const delFormulario = (codigo: string, nombre: string) => bloque(codigo, `export function ${nombre}(`, "\nexport function ");

/** ¿Lo que sigue a un `=` (o a `export default`) es una función: `function`, una flecha (`(…) =>`, `x =>`, con `async` o con tipo de retorno) o una función envuelta en `memo`/`forwardRef`/`lazy`? */
function empiezaFuncion(resto: string): boolean {
  if (/^\s*(?:async\s+)?function\b/.test(resto) || /^\s*(?:React\.)?(?:memo|forwardRef|lazy)\s*[<(]/.test(resto)) return true;
  const sinAsync = resto.replace(/^\s*async\s+/, "");
  if (/^\s*\w+\s*=>/.test(sinAsync)) return true;
  const abre = sinAsync.search(/\S/);
  if (abre < 0 || sinAsync[abre] !== "(") return false;
  let profundidad = 0;
  for (let i = abre; i < sinAsync.length; i++) {
    if (sinAsync[i] === "(") profundidad++;
    else if (sinAsync[i] === ")" && --profundidad === 0) return /^\s*(?::[^=]*?)?=>/.test(sinAsync.slice(i + 1));
  }
  return false;
}
type ExportDeValor = { nombre: string; componente: boolean };
/**
 * Todo lo que un código (ya sin comentarios) exporta como VALOR, en cualquier estilo, y si es un componente: `export function`, `export async function`, con genéricos (`function X<T>(`),
 * `export default function X(`, `export const|let|var X = …` con una función, una flecha, `memo(…)`, `forwardRef(…)` o `lazy(…)`, y `export class X` son componentes (si tienen nombre); lo demás que
 * se exporta —`export const X = 5`, `export enum`, `export { a, b as c }`, `export default X`, `export * from`— es `componente: false`, y lo que ni siquiera se entiende se devuelve así, con un
 * nombre que lo dice, y no se calla. `export type`, `export interface` y `export declare` no son valores y no están.
 *
 * **Su límite, dicho:** reconoce la forma del inicializador, no su contenido (una función envuelta en una función propia —`export const X = conAlgo(() => …)`— sale `componente: false`, y quien
 * la exporta tiene que decir qué es); un tipo de variable con `;` dentro (`export const X: { a: number; b: string } = …`) sale `componente: false`; y una cadena multilínea con un `export` al
 * inicio de línea contaría como un export más. Los tres fallan hacia pedir una razón, nunca hacia no mirar.
 */
function exportesDeValor(codigo: string): ExportDeValor[] {
  const salida: ExportDeValor[] = [];
  for (const m of codigo.matchAll(/^export\s+/gm)) {
    const resto = codigo.slice(m.index! + m[0].length);
    if (/^(?:type|interface|declare)\b/.test(resto)) continue;
    let r: RegExpExecArray | null;
    if ((r = /^default\s+(?:async\s+)?function\b\s*\*?\s*(\w+)/.exec(resto)) || (r = /^default\s+class\s+(\w+)/.exec(resto))) {
      salida.push({ nombre: r[1]!, componente: true });
    } else if (/^default\b/.test(resto)) {
      // Una exportación por defecto sin nombre (`export default function (`, `export default memo(…)`, `export default X`): no tiene un nombre con el que llamarla.
      salida.push({ nombre: "default", componente: false });
    } else if ((r = /^\{([^}]*)\}/.exec(resto))) {
      for (const parte of r[1]!.split(",")) {
        const nombre = parte.trim().split(/\s+as\s+/).at(-1)!.trim();
        if (nombre !== "") salida.push({ nombre, componente: false });
      }
    } else if ((r = /^\*(?:\s+as\s+(\w+))?/.exec(resto))) {
      salida.push({ nombre: r[1] ?? "*", componente: false });
    } else if ((r = /^(?:async\s+)?function\b\s*\*?\s*(\w+)/.exec(resto)) || (r = /^(?:abstract\s+)?class\s+(\w+)/.exec(resto))) {
      salida.push({ nombre: r[1]!, componente: true });
    } else if ((r = /^(?:const\s+)?enum\s+(\w+)/.exec(resto))) {
      salida.push({ nombre: r[1]!, componente: false });
    } else if ((r = /^(?:const|let|var)\s+(\w+)/.exec(resto))) {
      const trasElNombre = resto.slice(r[0].length, r[0].length + 400);
      const igual = /^\s*(?::[^;]*?)?=(?![>=])/.exec(trasElNombre);
      salida.push({ nombre: r[1]!, componente: igual !== null && empiezaFuncion(trasElNombre.slice(igual[0].length)) });
    } else {
      salida.push({ nombre: `(NO ENTIENDO: ${resto.slice(0, 30).split("\n")[0]})`, componente: false });
    }
  }
  return salida;
}
/**
 * Qué hay de mal entre los exports de VALOR de un archivo de componentes y lo que se declaró: cada uno tiene que ser un componente que alguien llama (`hayLlamada`) o estar en `noComponentes` con su
 * razón (la clave es `archivo › nombre`); y una fila de `noComponentes` de un export que ya no existe es huérfana. Un componente que NADIE llama en los archivos cubiertos es justo el que podría llamar,
 * con un id, una pantalla que este guardia no lee: se le pide su razón.
 */
function clasificarExports(
  archivo: string,
  exportes: readonly ExportDeValor[],
  hayLlamada: (nombre: string) => boolean,
  noComponentes: Readonly<Record<string, string>>,
) {
  const sinClasificar: string[] = [];
  for (const e of exportes) {
    const clave = `${archivo} › ${e.nombre}`;
    if (clave in noComponentes) continue;
    if (!e.componente) sinClasificar.push(`${clave} (no es un componente que se reconozca)`);
    else if (!hayLlamada(e.nombre)) sinClasificar.push(`${clave} (es un componente que ninguna llamada de los archivos cubiertos usa)`);
  }
  const vistos = new Set(exportes.map((e) => `${archivo} › ${e.nombre}`));
  const huerfanas = Object.keys(noComponentes).filter((k) => k.startsWith(`${archivo} › `) && !vistos.has(k));
  return { sinClasificar, huerfanas };
}

const TRACE = "app/components/traceability";
const PAGINA_FICHA = "app/lots/[id]/page.tsx";
const PAGINA_PROCESO = "app/lots/[id]/process/page.tsx";

/**
 * Los archivos de `app/components/traceability/` que un código (ya sin comentarios) importa: el nombre, sin extensión, de cada `from "…/components/traceability/X"` y de cada
 * `import("…/components/traceability/X")`, en orden y sin repetir. Un `import type` también cuenta (la orilla segura: se pide clasificarlo). Lanza si importa el directorio sin nombrar un archivo:
 * no sabría decir cuál. **Su límite, dicho:** sólo ve ese directorio; los componentes de `app/components/apiary/` o `commerce/` que la ficha también importa no los mira.
 */
function nombresImportadosDeComponentes(codigo: string): string[] {
  if (/(?:\bfrom\s*|\bimport\s*\(\s*)["'][^"']*\/components\/traceability["']/.test(codigo)) throw new Error("importa app/components/traceability sin nombrar un archivo: el guardia quedó ciego");
  const nombres = [...codigo.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*)["'][^"']*\/components\/traceability\/([\w.-]+)["']/g)].map((m) => m[1]!.replace(/\.tsx?$/, ""));
  return [...new Set(nombres)];
}
/** `X` → `app/components/traceability/X.tsx` (o `.ts`); lanza si no es ningún archivo, para que un guardia ciego no pase. */
function archivoDeComponente(nombre: string): string {
  for (const extension of [".tsx", ".ts"]) if (existsSync(join(raiz, TRACE, `${nombre}${extension}`))) return `${TRACE}/${nombre}${extension}`;
  throw new Error(`«${nombre}» no es ningún archivo de ${TRACE}: el guardia quedó ciego`);
}
/** Los archivos de componentes que un código importa, con su ruta desde la raíz (la clave con que se declaran). */
const archivosDeComponentesImportados = (codigo: string) => nombresImportadosDeComponentes(codigo).map(archivoDeComponente);
/**
 * Qué hay de mal entre los archivos de componentes que las páginas importan y lo declarado: los que no están en ninguna lista (`sinClasificar`), las filas de «sin ids» o de «fuera de alcance» de un archivo que
 * ninguna página importa ya (`huerfanas`), y los que están en más de una lista (`enVariasListas`). `cubiertos` son los de ARCHIVOS_DE_COMPONENTES, que ya atan sus ids una a una.
 */
function clasificarImportados(
  importados: readonly string[],
  cubiertos: readonly string[],
  sinIds: Readonly<Record<string, string>>,
  fueraDeAlcance: Readonly<Record<string, string>>,
) {
  const declaradosAparte = [...Object.keys(sinIds), ...Object.keys(fueraDeAlcance)];
  const declarados = [...cubiertos, ...declaradosAparte];
  return {
    sinClasificar: importados.filter((a) => !declarados.includes(a)),
    huerfanas: declaradosAparte.filter((a) => !importados.includes(a)),
    enVariasListas: [...new Set(declarados.filter((a, i) => declarados.indexOf(a) !== i))],
  };
}

describe("las pantallas de paso", () => {
  it("los cuatro formularios de registro eligen su paso con ElegirPaso", () => {
    const formularios: Record<string, string> = {
      "FermentationForm.tsx": leer(`${TRACE}/FermentationForm.tsx`),
      "DryingForm.tsx": leer(`${TRACE}/DryingForm.tsx`),
      "IntervencionForm (ProcesoDelLote.tsx)": bloque(leer(`${TRACE}/ProcesoDelLote.tsx`), "export function IntervencionForm(", "/**\n * Cerrar el proceso"),
      "ManejoDeFermentacionForm.tsx": leer(`${TRACE}/ManejoDeFermentacionForm.tsx`),
    };
    // Control: el análisis leyó los cuatro y ninguno vino vacío.
    expect(Object.keys(formularios)).toHaveLength(4);
    for (const [nombre, fuente] of Object.entries(formularios)) {
      expect(fuente.length, `${nombre} vino vacío`).toBeGreaterThan(200);
      expect(sinComentarios(fuente), `${nombre} no usa <ElegirPaso`).toContain("<ElegirPaso");
    }
  });

  it("el manejo de una fermentación sólo ofrece los pasos del tipo elegido, y reinicia el selector al cambiar de tipo", () => {
    const fuente = sinComentarios(leer(`${TRACE}/ManejoDeFermentacionForm.tsx`));
    expect(fuente).toContain("pasosDelTipo(pasos, tipo)");
    expect(fuente).toContain("<ElegirPaso key={tipo}");
    // Control: el detector distingue lo escrito de lo comentado — un comentario que nombra las dos piezas no las deja en verde.
    const soloEnUnComentario = sinComentarios("// pasosDelTipo(pasos, tipo) y <ElegirPaso key={tipo}\nconst x = 1;");
    expect(soloEnUnComentario).not.toContain("pasosDelTipo(pasos, tipo)");
    expect(soloEnUnComentario).not.toContain("<ElegirPaso key={tipo}");
  });

  it("PasosPlaneados da a cada fila su ÍNDICE (pasos[i][campo]) y quien la quita, sin comentarios que lo finjan", () => {
    const fuente = sinComentarios(leer(`${TRACE}/PasosPlaneados.tsx`));
    // El nombre de campo de una fila lleva el índice de la fila, y el parser (`libreDelFormulario`) recorre esos índices en orden.
    expect(fuente).toContain("`pasos[${indice}][${campo}]`");
    expect(fuente).toMatch(/<FilaDeLaLibre[^>]*indice=\{i\}/);
    // Quitar una fila es quitar ESA fila (por su clave), no la última ni todas.
    expect(fuente).toContain(".filter((f) => f.clave !== clave)");
    // Control: el detector distingue lo escrito de lo comentado.
    expect(sinComentarios("// `pasos[${indice}][${campo}]`\nconst x = 1;")).not.toContain("pasos[${indice}]");
  });

  it("PasosPlaneados entrega a cada fila lo suyo —la fila, los vocabularios, si hay varias, y los manejadores poner y quitar—: la conexión, no el estado (ronda de arreglo de T13D, hallazgo 4c)", () => {
    const fuente = sinComentarios(leer(`${TRACE}/PasosPlaneados.tsx`));
    // Hasta el `/>` de la llamada: un `[^>]*` se cortaría en el `>` de `filas.length > 1`.
    const llamada = bloque(fuente, "<FilaDeLaLibre", "/>");
    // `FilaDeLaLibre` no tiene estado propio: lo que la fila hace al cambiar un campo o al quitarse es lo que `PasosPlaneados` le pasa. Pasarle un manejador vacío
    // (`poner={() => {}}`, `quitar={() => {}}`) deja la fila viva y muda: se ve igual, y nada del primer render lo delata.
    for (const prop of ["fila={fila}", "opciones={opciones}", "hayVarias={filas.length > 1}", "poner={poner}", "quitar={quitar}"]) {
      expect(llamada, `PasosPlaneados no pasa ${prop} a FilaDeLaLibre`).toContain(prop);
    }
    // Control del análisis: el detector ve la llamada entera aun con el `>` de la comparación, y distingue un manejador vacío de uno conectado.
    const control = bloque('<FilaDeLaLibre key={f.clave} hayVarias={filas.length > 1} poner={() => {}} quitar={quitar} />', "<FilaDeLaLibre", "/>");
    expect(control).toContain("quitar={quitar}");
    expect(control).not.toContain("poner={poner}");
  });

  it("AbrirProcesoForm despliega la Libre con SU elección y SU motivo, y el campo del motivo se llama como lo lee el parser", () => {
    const fuente = sinComentarios(leer(`${TRACE}/ProcesoDelLote.tsx`));
    const abrir = bloque(fuente, "export function AbrirProcesoForm(", "export function IntervencionForm(");
    // El desplegable de receta es controlado y su cambio mueve el estado `receta`: sin eso «Libre» no se puede elegir y la Libre no se despliega nunca.
    expect(abrir).toMatch(/name="processRecipeVersionId" value=\{receta\} onChange=\{\(e\) => setReceta\(e\.target\.value\)\}/);
    // Quien despliega la Libre recibe SU elección, SUS vocabularios y SU motivo (con el que lo guarda): el componente en sí lo mide `pantallasDePaso.test.ts`.
    // Y, desde el piloto del 2026-12-10, las filas que devolvió un rechazo (`filasDeLoEnviado`): lo que pintan lo mide `abrirProcesoConservaLoEscrito.test.ts`.
    expect(abrir).toContain(
      "<PasosYMotivoDeLaLibre seleccionada={receta} libre={libre} motivo={motivoDeLibre} onMotivo={setMotivoDeLibre} filas={filasDeLoEnviado(enviado)} />",
    );
    // El campo del motivo se llama como lo lee `libreDelFormulario` (la acción de abrir lo lee por ahí): un nombre distinto lo dejaría sin llegar al servicio.
    const nombreDelCampo = /<textarea\b[^>]*\bname="(\w+)"/;
    const enLaPantalla = nombreDelCampo.exec(bloque(fuente, "export function PasosYMotivoDeLaLibre(", "export function AbrirProcesoForm("))?.[1];
    const enElParser = /motivoDeLibre: enBlanco\(formData\.get\("(\w+)"\)\)/.exec(leer("lib/recetas/pasosDelFormulario.ts"))?.[1];
    expect(enElParser, "el análisis no encontró el campo del motivo en libreDelFormulario: el guardia quedó ciego").toBeDefined();
    expect(enLaPantalla, "el análisis no encontró el <textarea> del motivo en ProcesoDelLote.tsx: el guardia quedó ciego").toBeDefined();
    expect(enLaPantalla, `la pantalla manda el motivo como «${enLaPantalla}» y el parser lee «${enElParser}»`).toBe(enElParser);
    // Control del análisis: el patrón lee el nombre que hay, sea cual sea, y no uno fijo.
    expect(nombreDelCampo.exec('<textarea id="x" name="motivoLibre" rows={2} />')?.[1]).toBe("motivoLibre");
  });

  it("la lectura de cierre llega por las tres puertas que terminan una corrida", () => {
    const puertas: Record<string, string> = {
      "terminar fermentación (TerminarFermentacionForm.tsx)": leer(`${TRACE}/TerminarFermentacionForm.tsx`),
      "terminar secado (la ficha, endDryingFormAction)": bloque(leer(PAGINA_FICHA), "<form action={endDryingFormAction}", "</form>"),
      "bajar la última bandeja (BandejasDelSecado.tsx)": bloque(leer(`${TRACE}/BandejasDelSecado.tsx`), 'name="esUltima"', "</form>"),
    };
    expect(Object.keys(puertas)).toHaveLength(3);
    for (const [nombre, fuente] of Object.entries(puertas)) {
      const codigo = sinComentarios(fuente);
      expect(codigo, `${nombre} no ofrece <LecturasDeCierre`).toContain("<LecturasDeCierre");
      // Y le pasa lecturas de verdad: pintar la sección con una lista vacía escrita a mano (`lecturas={[]}`) la deja en pantalla diciendo «no hay lecturas que marcar»
      // aunque las haya — el flip de la parte D lo destapó: el guardia sólo miraba que la pieza estuviera.
      expect(codigo, `${nombre} pinta <LecturasDeCierre con una lista vacía escrita a mano`).toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
      // La ayuda de las puertas que TERMINAN una corrida es la de cierre (AUD-1, W1): ahí lo marcado SÍ se propone como fin cuando se sabe hacia dónde iba la medida.
      expect(codigo, `${nombre} no pinta <LecturasDeCierre con la ayuda de cierre`).toMatch(/<LecturasDeCierre[^>]*\bayuda="cierre"/);
    }
    // Control del análisis: el detector distingue una lista de verdad de una vacía.
    expect('<LecturasDeCierre idBase="x" lecturas={lecturas} />').toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
    expect('<LecturasDeCierre idBase="x" lecturas={[]} />').not.toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
    expect('<LecturasDeCierre idBase="x" lecturas={lecturas} ayuda="cierre" />').toMatch(/<LecturasDeCierre[^>]*\bayuda="cierre"/);
    expect('<LecturasDeCierre idBase="x" lecturas={lecturas} ayuda="manejo" />').not.toMatch(/<LecturasDeCierre[^>]*\bayuda="cierre"/);
  });

  it("las lecturas de cierre de la última bandeja llevan un id base PROPIO de cada fila (bandeja-<id>): con uno fijo, las filas repetirían ids y el for de sus etiquetas", () => {
    const ultima = sinComentarios(bloque(leer(`${TRACE}/BandejasDelSecado.tsx`), 'name="esUltima"', "</form>"));
    // Desde la Tanda 3 del arreglo «un formulario rechazado se vacía», con las lecturas que el operario marcó si el cierre se rechazó (`loEnviadoRepetido`).
    expect(ultima, "las lecturas de la última bandeja no llevan el id base de su fila").toContain(
      '<LecturasDeCierre idBase={`bandeja-${f.id}`} lecturas={lecturasDeCierre} ayuda="cierre" marcadas={bajar.enviadoRepetido?.lecturasDeCierre} />',
    );
    // Control del análisis: el detector distingue el id de la fila de uno constante.
    expect('<LecturasDeCierre idBase="bandeja" lecturas={lecturasDeCierre} />').not.toContain("idBase={`bandeja-${f.id}`}");
  });

  it("la ficha no pide los pasos del manejo cuando la cobertura falló: un linaje de más de 64 generaciones se dice con su texto en vez de reventar", () => {
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    // La condición (lo que hay entre la asignación y el `?` del ternario), no cualquier mención de `errorDeCobertura` en la ficha.
    const condicion = bloque(ficha, "const pasosDelManejo =", "?");
    expect(condicion, "los pasos del manejo se piden aunque la cobertura haya fallado").toContain("errorDeCobertura === null");
    // Control del análisis: el detector distingue una condición que lo lleva de una que no.
    expect(bloque("const pasosDelManejo =\n  puedeRegistrar && activeFermentation && errorDeCobertura === null\n  ? await x : null;", "const pasosDelManejo =", "?")).toContain("errorDeCobertura === null");
    expect(bloque("const pasosDelManejo =\n  puedeRegistrar && activeFermentation\n  ? await x : null;", "const pasosDelManejo =", "?")).not.toContain("errorDeCobertura === null");
  });

  it("la casilla de cierre se llama como la leen las acciones", () => {
    expect(leer(`${TRACE}/LecturasDeCierre.tsx`)).toContain('name="lecturasDeCierre"');
    expect(leer("lib/recetas/pasosDelFormulario.ts")).toContain('formData.getAll("lecturasDeCierre")');
  });

  it("los nombres de campo de las filas de la Libre son exactamente los que lee libreDelFormulario", () => {
    const delFormulario = new Set([
      ...nombresEn(leer(`${TRACE}/PasosPlaneados.tsx`), /nombre\("(\w+)"\)/g),
      ...nombresEn(leer(`${TRACE}/PasosPlaneados.tsx`), /campo: "(\w+)"/g),
    ]);
    const delParser = nombresEn(leer("lib/recetas/pasosDelFormulario.ts"), /campo\("(\w+)"\)/g);
    // Control: el análisis encontró los doce campos, y no dos listas vacías que se «igualan».
    expect(delParser.size).toBeGreaterThanOrEqual(12);
    expect([...delFormulario].sort()).toEqual([...delParser].sort());
  });

  it("cada eje del vocabulario tiene su campo en la Libre y su rótulo en los dos idiomas (las adiciones son del editor)", () => {
    const ejes = [...new Set(Object.values(EJES_POR_TIPO_DE_PASO).flat())].filter((e) => e !== "adiciones").sort();
    expect(ejes.length).toBeGreaterThanOrEqual(8);
    const componente = leer(`${TRACE}/PasosPlaneados.tsx`);
    for (const eje of ejes) {
      expect(componente, `el eje ${eje} no tiene campo en PasosPlaneados.tsx`).toContain(`"${eje}"`);
      for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
        const texto = (mensajes.Traceability as Record<string, string>)[`libreEje_${eje}`];
        expect(texto, `falta Traceability.libreEje_${eje} en ${idioma}.json`).toBeTruthy();
      }
    }
  });

  it("la sección de la ficha a la que vuelven los errores de terminar un secado existe, y la ficha pinta el TEXTO de la clave que vuelve —nunca el código crudo de la URL—", () => {
    expect(leer(PAGINA_FICHA)).toContain('id="procesamiento"');
    expect(leer("app/actions/traceability.ts")).toContain("#procesamiento");
    // La ficha valida la clave contra las listas con texto propio, traduce ESA clave y pinta el resultado en la sección; el parámetro tal cual no se pinta nunca (lo escribe cualquiera).
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    expect(ficha).toContain("claveValidaDeLaFicha(codigoError)");
    expect(ficha).toContain('t(claveDeErrorEnLaUrl as "error_proceso_sin_proceso_abierto")');
    expect(ficha).toMatch(/\{mensajeDeErrorDelPaso \? <p[^>]*role="alert"[^>]*>\{mensajeDeErrorDelPaso\}<\/p> : null\}/);
    expect(ficha, "la ficha pinta el parámetro de la URL tal cual").not.toMatch(/>\s*\{codigoError\}\s*</);
    // Control del análisis: el patrón ve una línea escrita así y no una que pinta el código crudo.
    expect('{mensajeDeErrorDelPaso ? <p className="nn-error" role="alert">{mensajeDeErrorDelPaso}</p> : null}').toMatch(/\{mensajeDeErrorDelPaso \? <p[^>]*role="alert"[^>]*>\{mensajeDeErrorDelPaso\}<\/p> : null\}/);
    expect('<p role="alert">{codigoError}</p>').toMatch(/>\s*\{codigoError\}\s*</);
  });

  it("la ficha lee los pasos del manejo y las lecturas de cierre de sus dos corridas, con la autorización de leer el lote", () => {
    const ficha = leer(PAGINA_FICHA);
    expect(ficha).toContain('pasosParaElegir(user.userAccountId, lot.id, "fermentationIntervention")');
    expect(ficha).toContain("lecturasParaMarcar(user.userAccountId, lot.id, donde)");
    expect(ficha).toContain("pasos={pasosDelManejo}");
    expect(ficha).toContain("lecturas={lecturasParaCerrarFermentacion}");
    expect(ficha).toContain("lecturasDeCierre={lecturasParaCerrarSecado}");
  });

  it("la ficha ata cada formulario a SU corrida y pide las lecturas de cada corrida al registro de ESA corrida, sin comentarios que lo finjan", () => {
    // La ficha no la renderiza ninguna prueba (1.600 líneas, veinte dependencias) y todos los ids son `string`: `tsc` tampoco ve un id cruzado. Lo único que lo ata es esta
    // lectura del código (ronda de arreglo de T13D, hallazgo 2: poner `lot.id` como `fermentationRunId`, pedir las lecturas de la fermentación como `dryingRun` o con `lot.id`, o
    // pasarle al fin del secado las lecturas de la fermentación sobrevivían a las 3.779 pruebas).
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    // Los dos formularios de la fermentación abierta: la corrida es la ABIERTA, no el lote, y cada uno recibe lo suyo.
    expect(ficha, "el manejo de la fermentación no recibe su corrida y sus pasos").toMatch(
      /<ManejoDeFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+pasos=\{pasosDelManejo\}\s*\/>/,
    );
    expect(ficha, "terminar la fermentación no recibe su corrida y sus lecturas").toMatch(
      /<TerminarFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+lecturas=\{lecturasParaCerrarFermentacion\}\s*\/>/,
    );
    // Las lecturas que se ofrecen al cerrar cada corrida salen del registro de ESA corrida —su tabla y su id—, y no se intercambian de variable.
    expect(bloque(ficha, "const lecturasParaCerrarFermentacion =", ";\n"), "las lecturas de la fermentación no se piden a su corrida").toContain(
      'lecturasDe({ registro: "fermentationRun", registroId: activeFermentation.id })',
    );
    expect(bloque(ficha, "const lecturasParaCerrarSecado =", ";\n"), "las lecturas del secado no se piden a su corrida").toContain(
      'lecturasDe({ registro: "dryingRun", registroId: activeDrying.id })',
    );
    // El fin del secado pinta las lecturas del SECADO (exactamente esa lista, no la de la fermentación ni una vacía).
    expect(ficha, "terminar el secado no pinta las lecturas del secado").toMatch(/<LecturasDeCierre idBase="sec" lecturas=\{lecturasParaCerrarSecado\} ayuda="cierre"\s*\/>/);
    // Control del análisis: el patrón distingue la corrida de la fermentación del lote y una lista de la otra.
    const manejo = /<ManejoDeFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+pasos=\{pasosDelManejo\}\s*\/>/;
    expect("<ManejoDeFermentacionForm lotId={lot.id} fermentationRunId={activeFermentation.id} pasos={pasosDelManejo} />").toMatch(manejo);
    expect("<ManejoDeFermentacionForm lotId={lot.id} fermentationRunId={lot.id} pasos={pasosDelManejo} />").not.toMatch(manejo);
    const secado = /<LecturasDeCierre idBase="sec" lecturas=\{lecturasParaCerrarSecado\} ayuda="cierre"\s*\/>/;
    expect('<LecturasDeCierre idBase="sec" lecturas={lecturasParaCerrarFermentacion} ayuda="cierre" />').not.toMatch(secado);
    expect('<LecturasDeCierre idBase="sec" lecturas={lecturasParaCerrarSecado} ayuda="manejo" />').not.toMatch(secado);
  });

  describe("los campos ocultos que llevan el id de una corrida, de una bandeja o de un equipo: cada uno lleva el de SU corrida o SU fila, no el del lote ni el de otra", () => {
    // Ronda R2 de T13D, hallazgo 2 (la misma clase que el hallazgo 2 de la R1). Ninguna prueba renderiza la ficha ni los formularios de las bandejas, y todos esos ids son
    // `string`: `tsc` no ve un `value={lot.id}` donde iba `value={activeDrying.id}`, y el servicio recibiría el id de un lote como si fuera una corrida (o el de una bandeja
    // como si fuera un equipo). Se ata cada campo a la variable que debe ser, leyendo el código sin comentarios. Son 13 sitios, enumerados con `grep` sobre los cinco archivos
    // que los escriben o los alimentan: 5 en la ficha (2 campos y 3 props), 4 en las bandejas, 2 en los formularios de la fermentación y 2 en el de la medición.
    // Fuera quedaron, a propósito, en esta R2: los `lotId` (el id del lote, no de una corrida), `esUltima` (un literal), los campos de la medición que no son de una corrida
    // (`storageAssignmentId`, `samplingEventId`, `instrumentId`) y los cuatro `lotProcessId` de `ProcesoDelLote.tsx` (la página del proceso, no la ficha ni las bandejas).
    // **La R3 los ató todos** (el describe de abajo, «los ids que la R2 dejó sueltos», y el «cierre de la clase» del final): esta nota cuenta qué ató la R2, no lo que hoy queda suelto.

    it("control del análisis: lee el value de cada campo oculto y de cada prop, lee un id cruzado COMO cruzado, y no cuenta lo comentado, lo que no está oculto ni un literal", () => {
      expect(valoresOcultos('<input type="hidden" name="dryingRunId" value={activeDrying.id} />', "dryingRunId")).toEqual(["activeDrying.id"]);
      // Un id cruzado se LEE como cruzado: es lo que hace caer a las aserciones de abajo (el control que tiene que salir distinto).
      expect(valoresOcultos('<input type="hidden" name="dryingRunId" value={lot.id} />', "dryingRunId")).toEqual(["lot.id"]);
      // Con los atributos en otro orden y repartidos en varias líneas, también.
      expect(valoresOcultos('<input\n  value={f.id}\n  name="dryingRunTrayId"\n  type="hidden"\n/>', "dryingRunTrayId")).toEqual(["f.id"]);
      // Dentro de un condicional, como en la medición.
      expect(valoresOcultos('{dryingRunId ? <input type="hidden" name="dryingRunId" value={dryingRunId} /> : null}', "dryingRunId")).toEqual(["dryingRunId"]);
      // `type` escrito con llaves, en las tres formas de literal que acepta `esLiteral`: es el MISMO campo oculto y esta lectura lo ve como lo ve el cierre de la clase (ronda R4: antes `camposOcultos` tenía su
      // propia expresión regular de `type="hidden"` y las aserciones de cada sitio caían diciendo «no manda el lote» ante un oculto que sí lo mandaba). En el árbol real todos los ocultos son `type="hidden"`
      // literal, así que SÓLO este control ve que las dos lecturas sigan siendo la misma (AUD-1, Parte E, R4-1: devolver `camposOcultos` a su expresión regular compilaba y pasaba todo).
      expect(valoresOcultos('<input type={"hidden"} name="lotId" value={lot.id} />', "lotId")).toEqual(["lot.id"]);
      expect(valoresOcultos("<input type={'hidden'} name=\"lotId\" value={lot.id} />", "lotId")).toEqual(["lot.id"]);
      expect(valoresOcultos('<input type={`hidden`} name="lotId" value={lot.id} />', "lotId")).toEqual(["lot.id"]);
      // Y los que NO son un oculto siguen sin serlo: un `type` no literal (lo cuenta aparte `descubrir`, como dudoso) y un literal que no es «hidden», escrito con llaves.
      expect(valoresOcultos("<input type={t} name=\"lotId\" value={lot.id} />", "lotId")).toEqual([]);
      expect(valoresOcultos('<input type={"text"} name="lotId" value={lot.id} />', "lotId")).toEqual([]);
      // No cuentan: un campo comentado (la aserción se hace sobre el código sin comentarios), uno que no está oculto, uno de valor literal, ni el de otro nombre.
      expect(valoresOcultos(sinComentarios('{/* <input type="hidden" name="dryingRunId" value={activeDrying.id} /> */}'), "dryingRunId")).toEqual([]);
      expect(valoresOcultos('<input type="text" name="dryingRunId" value={activeDrying.id} />', "dryingRunId")).toEqual([]);
      expect(valoresOcultos('<input type="hidden" name="esUltima" value="1" />', "esUltima")).toEqual([]);
      expect(valoresOcultos('<input type="hidden" name="lotId" value={lot.id} />', "dryingRunId")).toEqual([]);
      // Una prop: lee la expresión entera (también la que lleva `?.` y `??`), y una ausente es `undefined`.
      expect(propDe("<Bandejas lotId={lot.id} dryingRunId={activeDrying.id} />", "dryingRunId")).toBe("activeDrying.id");
      expect(propDe("<Medicion dryingRunId={activeDrying?.id ?? null} />", "dryingRunId")).toBe("activeDrying?.id ?? null");
      expect(propDe("<Bandejas lotId={lot.id} />", "dryingRunId")).toBeUndefined();
    });

    it("la ficha: el giro y el fin del secado mandan la corrida ABIERTA, y las bandejas y la medición reciben el id de la corrida que les toca", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      const giro = bloque(ficha, "<form action={recordDryingTurnFormAction}", "</form>");
      const finDelSecado = bloque(ficha, "<form action={endDryingFormAction}", "</form>");
      expect(valoresOcultos(giro, "dryingRunId"), "el giro del secado no manda la corrida abierta").toEqual(["activeDrying.id"]);
      expect(valoresOcultos(finDelSecado, "dryingRunId"), "terminar el secado no manda la corrida abierta").toEqual(["activeDrying.id"]);
      // Las props con que la ficha llama a quienes escriben el id en un campo oculto (las de los dos formularios de la fermentación las ata el guardia de arriba).
      expect(propDe(bloque(ficha, "<BandejasDelSecado", "/>"), "dryingRunId"), "las bandejas no reciben la corrida del secado abierto").toBe("activeDrying.id");
      const medicion = bloque(ficha, "<MeasurementForm", "/>");
      expect(propDe(medicion, "fermentationRunId"), "la medición no recibe la fermentación abierta").toBe("activeFermentation?.id ?? null");
      expect(propDe(medicion, "dryingRunId"), "la medición no recibe el secado abierto").toBe("activeDrying?.id ?? null");
    });

    it("BandejasDelSecado: bajar manda la bandeja de SU fila (también la última), mover el equipo de SU fila y cargar la corrida que recibe", () => {
      const bandejas = sinComentarios(leer(`${TRACE}/BandejasDelSecado.tsx`));
      const bajar = bloque(bandejas, '<form key={vueltaDeBajar} action={accionBajar} style={{ display: "inline" }}>', "</form>");
      const bajarLaUltima = bloque(bandejas, '<form key={vueltaDeBajar} action={accionBajar} className="nn-form"', "</form>");
      // Desde la Tanda 3, mover es `MoverBandeja`, un formulario por fila con su propio estado: su oculto lleva el equipo que recibe, y la fila le da el SUYO.
      const mover = bloque(bandejas, "<form key={vuelta} action={accionMover}", "</form>");
      const moverDeLaFila = bloque(bandejas, "<MoverBandeja", "/>");
      const cargar = bloque(bandejas, "<form key={vueltaDeCargar} action={accionCargar}", "</form>");
      expect(valoresOcultos(bajar, "dryingRunTrayId"), "bajar una bandeja no manda la bandeja de su fila").toEqual(["f.id"]);
      expect(valoresOcultos(bajarLaUltima, "dryingRunTrayId"), "bajar la última bandeja no manda la bandeja de su fila").toEqual(["f.id"]);
      expect(valoresOcultos(mover, "equipmentId"), "mover no manda el equipo que recibe").toEqual(["equipmentId"]);
      expect(propDe(moverDeLaFila, "equipmentId"), "la fila no le da a mover el equipo de su fila").toBe("f.equipmentId");
      expect(valoresOcultos(cargar, "dryingRunId"), "cargar una bandeja no manda la corrida que recibe el componente").toEqual(["dryingRunId"]);
    });

    it("los formularios de la fermentación mandan la corrida que reciben: el manejo y el fin", () => {
      for (const formulario of ["ManejoDeFermentacionForm.tsx", "TerminarFermentacionForm.tsx"]) {
        const codigo = sinComentarios(leer(`${TRACE}/${formulario}`));
        expect(valoresOcultos(codigo, "fermentationRunId"), `${formulario} no manda la corrida que recibe`).toEqual(["fermentationRunId"]);
      }
    });

    it("MeasurementForm: la fermentación y el secado de la medición llevan la corrida que recibe cada uno, no la del otro", () => {
      const medicion = sinComentarios(leer(`${TRACE}/MeasurementForm.tsx`));
      expect(valoresOcultos(medicion, "fermentationRunId"), "la medición no manda la fermentación que recibe").toEqual(["fermentationRunId"]);
      expect(valoresOcultos(medicion, "dryingRunId"), "la medición no manda el secado que recibe").toEqual(["dryingRunId"]);
    });
  });

  describe("los ids que la R2 dejó sueltos (ronda R3 de T13D): el proceso y el lote de cada formulario de la página del proceso, el lote de cada campo oculto y los ids de la medición", () => {
    // Ronda R3 de T13D, hallazgo 3 (la misma clase que los hallazgos 2 de la R1 y de la R2: un id oculto, o la prop que lo alimenta, cuyo valor puede ser OTRO id `string` y compila).
    // La R2 ató los 13 sitios de ids de corrida y declaró fuera, a propósito, los de esta ronda; la re-revisión midió que `value={lotId}` donde iba `lotProcessId`,
    // `lotProcessId={lot.id}` en la llamada, `<BandejasDelSecado lotId={activeDrying.id}` o `storageAssignmentId={lot.id}` compilan (`tsc` 0 bytes) y dejaban todo en verde.
    // Cada sitio se ata a la variable que debe ser, leyendo el código sin comentarios. El CIERRE de la clase —que un campo nuevo sin clasificar haga caer la prueba por su nombre—
    // es el describe de abajo («cierre de la clase»); aquí están las aserciones de cada sitio con su mensaje.

    it("control del análisis: `llamadas` corta cada etiqueta en SU `/>` aunque una prop lleve otro dentro, y no confunde un componente con otro de nombre parecido", () => {
      const codigo =
        '<A x={<B y={1} />} loteId={lot.id} /><AB loteId={otro.id} /><A\n  loteId={uno.id}\n  filas={filas.map((f) => ({ ...f, d: f.desde > 0 ? 1 : 2 }))}\n  etiqueta="a>b"\n  procesoId={abierto.id}\n/>';
      const encontradas = llamadas(codigo, "A");
      // Dos llamadas a «A» (la segunda repartida en varias líneas) y ninguna a «AB».
      expect(encontradas).toHaveLength(2);
      // La primera NO se corta en el `/>` de la prop `x`: llega a su propio cierre y lleva su `loteId`.
      expect(propDe(encontradas[0]!, "loteId")).toBe("lot.id");
      // La segunda lleva el `>` de una expresión y el de una cadena sin cortarse, y llega a su última prop.
      expect(propDe(encontradas[1]!, "loteId")).toBe("uno.id");
      expect(propDe(encontradas[1]!, "procesoId")).toBe("abierto.id");
      // Sin ninguna llamada, o con una etiqueta que no cierra, lanza (un guardia ciego no pasa).
      expect(() => llamadas(codigo, "NoExiste")).toThrow(/ciego/);
      expect(() => llamadas("<A x={1}", "A")).toThrow(/ciego/);
    });

    it("ProcesoDelLote.tsx: cada formulario del proceso manda el proceso (lotProcessId) y el lote (lotId) que recibe, y el de abrir y el de devolver a secado mandan el lote", () => {
      const proceso = sinComentarios(leer(`${TRACE}/ProcesoDelLote.tsx`));
      for (const formulario of ["IntervencionForm", "CerrarProcesoForm", "CambiarObjetivoForm", "CambiarIntencionForm"]) {
        const codigo = delFormulario(proceso, formulario);
        expect(valoresOcultos(codigo, "lotProcessId"), `${formulario} no manda el proceso que recibe`).toEqual(["lotProcessId"]);
        expect(valoresOcultos(codigo, "lotId"), `${formulario} no manda el lote que recibe`).toEqual(["lotId"]);
      }
      for (const formulario of ["AbrirProcesoForm", "DevolverASecadoForm"]) {
        const codigo = delFormulario(proceso, formulario);
        expect(valoresOcultos(codigo, "lotId"), `${formulario} no manda el lote que recibe`).toEqual(["lotId"]);
        expect(valoresOcultos(codigo, "lotProcessId"), `${formulario} manda un proceso que no recibe`).toEqual([]);
      }
    });

    it("la página del proceso: cada formulario recibe el proceso ABIERTO (abierto.id) y el lote de la página (lot.id)", () => {
      const pagina = sinComentarios(leer(PAGINA_PROCESO));
      for (const formulario of ["IntervencionForm", "CerrarProcesoForm", "CambiarObjetivoForm", "CambiarIntencionForm"]) {
        const [llamada, ...otras] = llamadas(pagina, formulario);
        expect(otras, `${formulario} se llama más de una vez`).toEqual([]);
        expect(propDe(llamada!, "lotProcessId"), `${formulario} no recibe el proceso abierto`).toBe("abierto.id");
        expect(propDe(llamada!, "lotId"), `${formulario} no recibe el lote de la página`).toBe("lot.id");
      }
      for (const formulario of ["AbrirProcesoForm", "DevolverASecadoForm"]) {
        const [llamada, ...otras] = llamadas(pagina, formulario);
        expect(otras, `${formulario} se llama más de una vez`).toEqual([]);
        expect(propDe(llamada!, "lotId"), `${formulario} no recibe el lote de la página`).toBe("lot.id");
      }
    });

    it("ConvertirLibre.tsx y la página del proceso: el formulario de convertir manda el proceso y el lote que recibe, y la página le da el proceso que se convierte (p.id) y el lote (lot.id)", () => {
      const formulario = sinComentarios(leer(`${TRACE}/ConvertirLibre.tsx`));
      expect(valoresOcultos(formulario, "lotProcessId"), "ConvertirLibreForm no manda el proceso que recibe").toEqual(["lotProcessId"]);
      expect(valoresOcultos(formulario, "lotId"), "ConvertirLibreForm no manda el lote que recibe").toEqual(["lotId"]);
      const [llamada, ...otras] = llamadas(sinComentarios(leer(PAGINA_PROCESO)), "ConvertirLibreForm");
      expect(otras, "ConvertirLibreForm se llama más de una vez").toEqual([]);
      expect(propDe(llamada!, "lotProcessId"), "ConvertirLibreForm no recibe el proceso que se convierte").toBe("p.id");
      expect(propDe(llamada!, "lotId"), "ConvertirLibreForm no recibe el lote de la página").toBe("lot.id");
    });

    it("la ficha: las bandejas y la medición reciben el lote (lot.id), y la medición el almacenamiento ACTUAL (currentStorage)", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      const [bandejas] = llamadas(ficha, "BandejasDelSecado");
      expect(propDe(bandejas!, "lotId"), "las bandejas no reciben el lote de la ficha").toBe("lot.id");
      const [medicion] = llamadas(ficha, "MeasurementForm");
      expect(propDe(medicion!, "lotId"), "la medición no recibe el lote de la ficha").toBe("lot.id");
      expect(propDe(medicion!, "storageAssignmentId"), "la medición no recibe el almacenamiento actual del lote").toBe("currentStorage?.id ?? null");
    });

    it("los campos ocultos lotId llevan el lote y no el id de una corrida: la ficha (el giro y el fin del secado), las bandejas (bajar, la última, mover y cargar), los dos formularios de la fermentación y la medición", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      expect(valoresOcultos(bloque(ficha, "<form action={recordDryingTurnFormAction}", "</form>"), "lotId"), "el giro del secado no manda el lote").toEqual(["lot.id"]);
      expect(valoresOcultos(bloque(ficha, "<form action={endDryingFormAction}", "</form>"), "lotId"), "terminar el secado no manda el lote").toEqual(["lot.id"]);
      const bandejas = sinComentarios(leer(`${TRACE}/BandejasDelSecado.tsx`));
      const formulariosDeBandejas: Record<string, string> = {
        "bajar una bandeja": bloque(bandejas, '<form key={vueltaDeBajar} action={accionBajar} style={{ display: "inline" }}>', "</form>"),
        "bajar la última": bloque(bandejas, '<form key={vueltaDeBajar} action={accionBajar} className="nn-form"', "</form>"),
        mover: bloque(bandejas, "<form key={vuelta} action={accionMover}", "</form>"),
        cargar: bloque(bandejas, "<form key={vueltaDeCargar} action={accionCargar}", "</form>"),
      };
      for (const [cual, codigo] of Object.entries(formulariosDeBandejas)) {
        expect(valoresOcultos(codigo, "lotId"), `${cual} no manda el lote que recibe el componente`).toEqual(["lotId"]);
      }
      // Mover (`MoverBandeja`, Tanda 3) recibe el lote de la fila de `BandejasDelSecado`, que es el que recibe el componente.
      expect(propDe(bloque(bandejas, "<MoverBandeja", "/>"), "lotId"), "la fila no le da a mover el lote que recibe el componente").toBe("lotId");
      for (const archivo of ["ManejoDeFermentacionForm.tsx", "TerminarFermentacionForm.tsx", "MeasurementForm.tsx"]) {
        expect(valoresOcultos(sinComentarios(leer(`${TRACE}/${archivo}`)), "lotId"), `${archivo} no manda el lote que recibe`).toEqual(["lotId"]);
      }
    });

    it("MeasurementForm: el almacenamiento, la inspección de la pasada, el instrumento y su modo llevan cada uno SU variable, y no la de otro", () => {
      // `storageAssignmentId` es una prop (la alimenta la ficha, atada arriba); los otros tres son el estado del formulario (`instrumentId` y `modoId` salen de un
      // `<select>` y de las props `instrumentoInicial`/`modoInicial`; `inspeccionDeLaPasada` de otro `<select>` o de lo que devuelve la acción). Cruzarlos compila —todos
      // son `string`— y el servidor recibiría el id de un instrumento como el de un modo, o el de una zona como el de la inspección.
      const medicion = sinComentarios(leer(`${TRACE}/MeasurementForm.tsx`));
      expect(valoresOcultos(medicion, "storageAssignmentId"), "la medición no manda el almacenamiento que recibe").toEqual(["storageAssignmentId"]);
      expect(valoresOcultos(medicion, "samplingEventId"), "la medición no manda la inspección de la pasada").toEqual(["inspeccionDeLaPasada"]);
      expect(valoresOcultos(medicion, "instrumentId"), "la medición no manda el instrumento elegido").toEqual(["instrumentId"]);
      expect(valoresOcultos(medicion, "instrumentModeId"), "la medición no manda el modo elegido").toEqual(["modoId"]);
    });
  });

  describe("cierre de la clase (ronda R3 de T13D): cada campo oculto …Id y cada prop …Id que las pantallas pasan a un formulario está en la TABLA —con la variable que debe llevar— o en las EXCLUSIONES —con su razón—", () => {
    // **Por qué existe.** La R2 ató 13 sitios de ids ocultos de corrida y la re-revisión encontró OTROS de la misma clase que había dejado fuera por decisión, no por defecto: cada
    // ronda destapaba los siguientes. La regla de la casa pide cerrar la clase por construcción —«un guardia de clase DESCUBRE sus archivos, no los enumera»— y no atar de uno en uno otra
    // vez. La clase: un id oculto —un `<input type="hidden" name="…Id">`, o la prop `…Id={…}` que una página o la ficha pasa a un formulario— cuyo valor puede ser OTRO id `string`: compila, y
    // el servicio recibiría el id de un lote como el de un proceso, o el de una corrida como el de un lote. Aquí el análisis DESCUBRE todos y exige que cada uno esté clasificado: un campo
    // nuevo sin clasificar, o una fila de la tabla de un campo que ya no está, hace caer la prueba por su nombre.
    //
    // **Qué mide, con números medidos con `grep` (y su control).** Archivos cubiertos: la ficha del lote y la página del proceso, y los componentes de `ARCHIVOS_DE_COMPONENTES`, que PR-B toca y que escriben
    // o reciben esos ids (`BandejasDelSecado`, `ManejoDeFermentacionForm`, `TerminarFermentacionForm`, `MeasurementForm`, `ProcesoDelLote` y, desde la Parte E, `ConvertirLibre`). Campos
    // ocultos: `grep -c 'type="hidden"'` da 4 (ficha) + 0 (proceso) + 9 + 2 + 2 + 12 + 10 + 2 = 41, y el extractor halla los mismos 41; de ellos 35 terminan en `Id` (ficha 4, bandejas 8,
    // manejo 2, terminar 2, medición 7, proceso 10, convertir 2) y 6 no (`claveDeEnvio`, `esUltima`, `provenanceClass`, `variable`, `materialState`, `unit`: ver más abajo). Props `…Id`: las de las
    // llamadas a los componentes exportados por esos archivos —11 en la ficha (manejo 2, terminar 2, bandejas 2, medición 5) y 12 en la página del proceso (intervención 2, cerrar 2,
    // cambiar intención 2, cambiar objetivo 2, devolver 1, abrir 1, convertir 2)—, 23 en total. Descubiertos 58; en la TABLA 57; en las EXCLUSIONES 1 (`selfPersonId` de la medición:
    // preselecciona la opción de un `<select>` que el operario ve y cambia, no viaja oculto). Control de los números: el mismo `grep` sobre `BandejasDelSecado.tsx`, con sus 9 a la vista, da 9; y
    // de las 36 líneas de la ficha con una prop `…Id={`, 9 (las 11 props) son llamadas a los cuatro componentes de arriba y 27 son de formularios que PR-B no toca (`PhotoUploadForm`, …), que
    // quedan fuera; en la página del proceso son 9 líneas y todas son de sus siete formularios (las 12 props). (Antes de la Parte E: 39 ocultos, 33 en `Id`, 21 props, 54 descubiertos, 53 en la TABLA.)
    // **Estos números son una medición fechada, no un invariante:** la prueba no los fija —exige la TABLA y deriva sus recuentos, para que un oculto nuevo y clasificado cambie UN sitio—, así que si el
    // código cambia se reescribe esta nota, no la prueba. Vueltos a medir en la ronda AUD-1 con una sonda temporal sobre este mismo análisis (ocho archivos cubiertos; 41 ocultos = 35 en `Id` + 6; 54 `<input`,
    // que `grep -o '<input'` también da; props 11 + 12; descubiertos 58; TABLA 57; EXCLUSIONES 1): coinciden con los de arriba.
    // **Tanda 3 del arreglo «un formulario rechazado se vacía» (2026-12-11):** mover pasó a `MoverBandeja`, un formulario por fila con su propio estado, exportado
    // y llamado desde `BandejasDelSecado.tsx`, así que sus dos props `…Id` (el lote y el equipo de la fila) se descubren y se atan: 25 props (11 + 12 + 2),
    // 60 descubiertos, 59 en la TABLA, 1 en las EXCLUSIONES. Los ocultos no cambian: `grep -c 'type="hidden"'` sobre `BandejasDelSecado.tsx` sigue dando 9, antes y
    // después. Medido contando las filas de la TABLA (59, 24 de ellas props; eran 57 y 22) y con las pruebas de abajo en verde, que exigen que nada quede sin
    // clasificar y que cada fila se halle.
    //
    // **Fuera de alcance, dicho.** Los demás archivos de `app/` que PR-B no toca (hay unos 320 `type="hidden"` en todo `app/`; ver el hallazgo de la R2) no se barren aquí, ni las props
    // de la ficha a formularios que PR-B no toca (`PhotoUploadForm`, `ProcesarMielForm`, …). **Su límite:** el análisis lee el código sin comentarios y ve los `<input type="hidden">`
    // escritos en los archivos cubiertos; el que pinte OTRO componente (`<TimezoneOffsetField />`) no lo ve, y una etiqueta metida en una cadena de JS junto a más texto la cuenta (la orilla
    // segura: sólo se descarta la que ocupa la cadena entera); lo que no entiende (`name={…}`, `{...resto}`, una llave sin cerrar) lo cuenta como no clasificado o lanza, nunca lo calla.
    // **Ronda R4 (preludio de la Parte E):** esa frase no era exacta para un `<input type={t} name="aId" …/>` —el `type` no literal se descartaba sin decir nada—; ahora un `<input>` de `type`
    // no literal, o con un `{...resto}` y sin un `type="hidden"` literal, cuyo `name` termine en `Id` (o no se pueda leer) cuenta como NO clasificado (`input de type NO LITERAL`), y el que se
    // acepte a propósito va a las EXCLUSIONES con su razón. **Su límite:** un `<input>` de `type` no literal cuyo `name` NO termina en `Id` no se mira (no es un id); y el recuento por texto de
    // abajo sólo cuenta los `type="hidden"` escritos con literal, así que lo dudoso lo ve el extractor y no ese recuento. Medido (sonda aproximada que corta cada `<input` en su primer `/>`; control: halla los
    // mismos 39 `type="hidden"`): de los 51 `<input` de los siete archivos de entonces, 0 tenían un `type` no literal y 0 un `{...resto}`; con la Parte E son 54 de los ocho archivos cubiertos (medido con `etiquetas` y con `grep -o '<input'`, que dan lo mismo) y siguen siendo 0 y 0: hoy esta regla no dispara en código real, sólo en sus controles.
    // Un componente nuevo con `…Id` en un archivo que una de las dos páginas importe no escapa (AUD-1, Parte E, COMPONENTES): los archivos de componentes se DERIVAN de esos imports, y uno que no esté en
    // `ARCHIVOS_DE_COMPONENTES` (con sus filas en la TABLA), en `COMPONENTES_SIN_IDS` ni en `COMPONENTES_FUERA_DE_ALCANCE` cae por su nombre. **Y los componentes se descubren por TODOS los estilos de export de
    // valor** (`exportesDeValor`: `export function`, `async`, genéricos, `default`, `const` con función, flecha, `memo`, `forwardRef` o `lazy`, y `class`), no sólo por `export function`: el control
    // «cada export de valor» (más abajo) exige que todo lo que exportan los archivos de `ARCHIVOS_DE_COMPONENTES` sea un componente que alguna llamada de los archivos cubiertos usa, o esté en `NO_COMPONENTES` con su razón.

    const ARCHIVOS_DE_COMPONENTES = ["BandejasDelSecado.tsx", "ManejoDeFermentacionForm.tsx", "TerminarFermentacionForm.tsx", "MeasurementForm.tsx", "ProcesoDelLote.tsx", "ConvertirLibre.tsx"].map((f) => `${TRACE}/${f}`);
    const ARCHIVOS_CUBIERTOS = [PAGINA_FICHA, PAGINA_PROCESO, ...ARCHIVOS_DE_COMPONENTES];
    /** Los componentes que exportan los archivos de `ARCHIVOS_DE_COMPONENTES`, en cualquier estilo de export: sus llamadas, en cualquiera de los archivos cubiertos, son «un formulario» para la clase. */
    const componentesExportados = (codigo: string) => exportesDeValor(codigo).filter((e) => e.componente).map((e) => e.nombre);
    /**
     * Lo que los archivos de componentes exportan como valor y NO es un componente que alguna llamada de los archivos cubiertos use, con su razón. La clave es `archivo › nombre`. Hoy no hay ninguno: todos
     * los exports de los archivos de `ARCHIVOS_DE_COMPONENTES` son `export function` de un formulario que la ficha o la página del proceso llaman (o, `PasosYMotivoDeLaLibre`, que llama `AbrirProcesoForm` en su mismo archivo).
     */
    const NO_COMPONENTES: Record<string, string> = {};

    /**
     * **Los archivos que las páginas importan y que NO están en ARCHIVOS_DE_COMPONENTES** (AUD-1, Parte E, COMPONENTES). El cierre «por construcción» de arriba sólo vale para los archivos listados: una prop `…Id`
     * que una página pasara a un componente de un archivo que nadie listó no la vería nadie (sonda de la revisión: `<LecturasDeCierre … loteId={lot.id} />` en la página del proceso dejaba el guardia en
     * verde). Por eso los archivos de componentes se DERIVAN de lo que la ficha y la página del proceso importan de `app/components/traceability/`, y cada uno tiene que estar en ARCHIVOS_DE_COMPONENTES (sus ids
     * se atan uno a uno, arriba) o en una de estas dos listas, con su razón: un archivo nuevo que una página importe cae por su nombre hasta que alguien decida cuál es.
     *
     * `SIN_IDS`: componentes que no llevan el id de ningún registro. **Se mide, no se declara:** ninguna llamada de las dos páginas les pasa una prop `…Id` ni un `{...resto}`.
     * `FUERA_DE_ALCANCE`: formularios de la ficha que esta tarea no toca y que SÍ reciben ids (`lotId`, …); sus ids no se atan aquí (el «Fuera de alcance, dicho» de arriba). Lo que se mide es que sigan siendo
     * sólo de la ficha: la página del proceso, que es donde esta tarea escribe, no los importa.
     */
    const COMPONENTES_SIN_IDS: Record<string, string> = {
      [`${TRACE}/LecturasDeCierre.tsx`]: "recibe las lecturas ya hechas ({ id, etiqueta }), un prefijo para los id HTML de sus casillas (idBase) y qué ayuda pintar: ninguna prop es el id de un registro",
      [`${TRACE}/VeredictoDeBeneficio.tsx`]: "pinta un veredicto ya calculado (veredicto): no recibe ningún id",
      [`${TRACE}/TargetComparisonTable.tsx`]: "pinta filas ya calculadas (rows): no recibe ningún id",
      [`${TRACE}/etiquetasDeManejo.ts`]: "funciones de texto sin componentes: no hay nada que llamar con un id",
    };
    const SOLO_DE_LA_FICHA = "formulario de la ficha que esta tarea no toca; recibe el lote y su contexto (lotId…) y no se ata aquí (fuera de alcance, dicho arriba). La página del proceso no lo importa";
    const COMPONENTES_FUERA_DE_ALCANCE: Record<string, string> = Object.fromEntries(
      ["MeasurementCorrectionForm", "PhotoUploadForm", "LabourEntryForm", "MaterialConsumptionForm", "SelectionForm", "ClasificacionPorMalla", "PerfilOptimoForm", "HarvestSourcesForm"].map((nombre) => [`${TRACE}/${nombre}.tsx`, `${nombre}: ${SOLO_DE_LA_FICHA}`]),
    );
    const PAGINAS = [PAGINA_FICHA, PAGINA_PROCESO];

    /** Para cada campo hallado: la variable que debe llevar. La clave es `archivo › lo que `descubrir` dice`. */
    const TABLA_POR_ARCHIVO: Record<string, Record<string, string>> = {
      [PAGINA_FICHA]: {
        "LotDetailPage › oculto lotId #1": "lot.id", // el giro del secado
        "LotDetailPage › oculto dryingRunId #1": "activeDrying.id",
        "LotDetailPage › oculto lotId #2": "lot.id", // terminar el secado
        "LotDetailPage › oculto dryingRunId #2": "activeDrying.id",
        "<ManejoDeFermentacionForm>#1 › lotId": "lot.id",
        "<ManejoDeFermentacionForm>#1 › fermentationRunId": "activeFermentation.id",
        "<TerminarFermentacionForm>#1 › lotId": "lot.id",
        "<TerminarFermentacionForm>#1 › fermentationRunId": "activeFermentation.id",
        "<BandejasDelSecado>#1 › lotId": "lot.id",
        "<BandejasDelSecado>#1 › dryingRunId": "activeDrying.id",
        "<MeasurementForm>#1 › lotId": "lot.id",
        "<MeasurementForm>#1 › fermentationRunId": "activeFermentation?.id ?? null",
        "<MeasurementForm>#1 › dryingRunId": "activeDrying?.id ?? null",
        "<MeasurementForm>#1 › storageAssignmentId": "currentStorage?.id ?? null",
      },
      [PAGINA_PROCESO]: {
        "<IntervencionForm>#1 › lotProcessId": "abierto.id",
        "<IntervencionForm>#1 › lotId": "lot.id",
        "<CerrarProcesoForm>#1 › lotProcessId": "abierto.id",
        "<CerrarProcesoForm>#1 › lotId": "lot.id",
        "<CambiarIntencionForm>#1 › lotProcessId": "abierto.id",
        "<CambiarIntencionForm>#1 › lotId": "lot.id",
        "<CambiarObjetivoForm>#1 › lotProcessId": "abierto.id",
        "<CambiarObjetivoForm>#1 › lotId": "lot.id",
        "<DevolverASecadoForm>#1 › lotId": "lot.id",
        "<AbrirProcesoForm>#1 › lotId": "lot.id",
        // Parte E: la oferta de convertir recibe el proceso TERMINADO que cubre al lote (el de la iteración de la cadena, que la condición iguala a `ultimo`), no el abierto: no hay.
        "<ConvertirLibreForm>#1 › lotProcessId": "p.id",
        "<ConvertirLibreForm>#1 › lotId": "lot.id",
      },
      [`${TRACE}/BandejasDelSecado.tsx`]: {
        "BandejasDelSecado › oculto lotId #1": "lotId", // bajar una bandeja
        "BandejasDelSecado › oculto dryingRunTrayId #1": "f.id",
        "BandejasDelSecado › oculto lotId #2": "lotId", // bajar la última
        "BandejasDelSecado › oculto dryingRunTrayId #2": "f.id",
        "BandejasDelSecado › oculto lotId #3": "lotId", // cargar
        "BandejasDelSecado › oculto dryingRunId #1": "dryingRunId",
        // Mover, desde la Tanda 3 un formulario por fila con su propio estado (`MoverBandeja`): la fila le da su lote y SU equipo, y él los manda.
        "<MoverBandeja>#1 › lotId": "lotId",
        "<MoverBandeja>#1 › equipmentId": "f.equipmentId",
        "MoverBandeja › oculto lotId #1": "lotId",
        "MoverBandeja › oculto equipmentId #1": "equipmentId",
      },
      [`${TRACE}/ManejoDeFermentacionForm.tsx`]: {
        "ManejoDeFermentacionForm › oculto lotId #1": "lotId",
        "ManejoDeFermentacionForm › oculto fermentationRunId #1": "fermentationRunId",
      },
      [`${TRACE}/TerminarFermentacionForm.tsx`]: {
        "TerminarFermentacionForm › oculto lotId #1": "lotId",
        "TerminarFermentacionForm › oculto fermentationRunId #1": "fermentationRunId",
      },
      [`${TRACE}/MeasurementForm.tsx`]: {
        "MeasurementForm › oculto lotId #1": "lotId",
        "MeasurementForm › oculto fermentationRunId #1": "fermentationRunId",
        "MeasurementForm › oculto dryingRunId #1": "dryingRunId",
        "MeasurementForm › oculto storageAssignmentId #1": "storageAssignmentId",
        "MeasurementForm › oculto samplingEventId #1": "inspeccionDeLaPasada", // estado del formulario: el `<select>` de la inspección o lo que devolvió la acción
        "MeasurementForm › oculto instrumentId #1": "instrumentId", // estado del formulario: el `<select>` del instrumento
        "MeasurementForm › oculto instrumentModeId #1": "modoId", // estado del formulario: el `<select>` del modo
      },
      [`${TRACE}/ProcesoDelLote.tsx`]: {
        "AbrirProcesoForm › oculto lotId #1": "lotId",
        "IntervencionForm › oculto lotProcessId #1": "lotProcessId",
        "IntervencionForm › oculto lotId #1": "lotId",
        "CerrarProcesoForm › oculto lotProcessId #1": "lotProcessId",
        "CerrarProcesoForm › oculto lotId #1": "lotId",
        "CambiarObjetivoForm › oculto lotProcessId #1": "lotProcessId",
        "CambiarObjetivoForm › oculto lotId #1": "lotId",
        "CambiarIntencionForm › oculto lotProcessId #1": "lotProcessId",
        "CambiarIntencionForm › oculto lotId #1": "lotId",
        "DevolverASecadoForm › oculto lotId #1": "lotId",
      },
      [`${TRACE}/ConvertirLibre.tsx`]: {
        "ConvertirLibreForm › oculto lotProcessId #1": "lotProcessId",
        "ConvertirLibreForm › oculto lotId #1": "lotId",
      },
    };
    /** Lo que se descubre y NO es un id oculto de valor variable que haya que atar, con su razón. */
    const EXCLUSIONES_POR_ARCHIVO: Record<string, Record<string, string>> = {
      [PAGINA_FICHA]: {
        "<MeasurementForm>#1 › selfPersonId": "preselecciona la opción de un <select> de personas (OpcionesDePersona) que el operario ve y puede cambiar: no viaja oculto, y una persona de más no es el id de un registro de la medición",
      },
    };
    /** Los ocultos cuyo nombre NO termina en `Id`, con su razón: ninguno lleva el id de un registro. */
    const OCULTOS_QUE_NO_SON_UN_ID: Record<string, string> = {
      claveDeEnvio: "la clave de idempotencia del envío, no el id de un registro",
      esUltima: "una bandera literal «1»",
      provenanceClass: "el literal «measured_fact»",
      variable: "el valor de un enumerado de la medición",
      materialState: "el valor de un enumerado de la medición",
      unit: "el valor de un enumerado de la medición",
    };
    const aplanar = (porArchivo: Record<string, Record<string, string>>) => new Map(Object.entries(porArchivo).flatMap(([archivo, filas]) => Object.entries(filas).map(([clave, v]) => [`${archivo} › ${clave}`, v] as const)));
    const TABLA = aplanar(TABLA_POR_ARCHIVO);
    const EXCLUSIONES = aplanar(EXCLUSIONES_POR_ARCHIVO);
    const codigoDe = (archivo: string) => sinComentarios(leer(archivo));
    /** Todo lo que el análisis descubre en los archivos cubiertos (`ARCHIVOS_CUBIERTOS`), con el archivo delante de la clave. */
    function descubiertosEnLosArchivosCubiertos() {
      const componentes = ARCHIVOS_DE_COMPONENTES.flatMap((a) => componentesExportados(codigoDe(a)));
      const hallados = new Map<string, Hallado>();
      for (const archivo of ARCHIVOS_CUBIERTOS) for (const [clave, h] of descubrir(codigoDe(archivo), componentes)) hallados.set(`${archivo} › ${clave}`, h);
      return { componentes, hallados };
    }

    it("control del análisis: halla un campo oculto …Id nuevo y lo da por sin clasificar, lee un id cruzado COMO cruzado, y no cuenta lo comentado, lo que no está oculto ni lo que no es un id", () => {
      const falso = [
        "export function Falso({ lotId, otroId }: Props) {",
        "  return (",
        "    <form>",
        '      <input type="hidden" name="lotId" value={lotId} />',
        '      <input type="hidden" name="otroId" value={otroId} />',
        '      {/* <input type="hidden" name="comentadoId" value={x} /> */}',
        '      <input type="text" name="visibleId" value={x} />',
        '      <input type="hidden" name="bandera" value="1" />',
        '      <input type="hidden" name="fijoId" value="abc" />',
        '      <input type="hidden" {...campo} />',
        '      <input type="hidden" name={nombre} value={y} />',
        "      <Sub unId={y} otra=\"z\" fijaId=\"abc\" {...resto} />",
        '      <Sub unId={w} />',
        "      <Otro conId={q} />",
        "    </form>",
        "  );",
        "}",
        "const ejemplo = '<input type=\"hidden\" name=\"enCadenaId\" value={z} />';",
      ].join("\n");
      const hallados = descubrir(sinComentarios(falso), ["Sub"]);
      // Lo que ve: los dos ocultos …Id y el de valor literal, los dos que no se pueden leer, y las props …Id (y el «...») de las dos llamadas a «Sub».
      expect([...hallados.keys()]).toEqual([
        "Falso › oculto lotId #1",
        "Falso › oculto otroId #1",
        "Falso › oculto fijoId #1",
        "Falso › oculto SIN NOMBRE LITERAL #1",
        "Falso › oculto SIN NOMBRE LITERAL #2",
        "<Sub>#1 › unId",
        "<Sub>#1 › fijaId",
        "<Sub>#1 › ...",
        "<Sub>#2 › unId",
      ]);
      // No cuenta: el comentado, el que no está oculto, el que no termina en Id (`bandera`), la etiqueta que es sólo una cadena de JS, ni la prop de un componente que no es de los cubiertos.
      for (const ajeno of ["comentadoId", "visibleId", "bandera", "enCadenaId", "conId"]) expect([...hallados.keys()].join("|"), ajeno).not.toContain(ajeno);
      // Un id cruzado se LEE como cruzado, y un literal como literal.
      expect(hallados.get("Falso › oculto otroId #1")).toEqual({ valor: "otroId", literal: false });
      expect(hallados.get("Falso › oculto fijoId #1")).toEqual({ valor: "abc", literal: true });
      // El control que tiene que salir distinto: con la tabla que sólo conoce «lotId», lo demás cuenta como NO clasificado (el campo extra, el de valor literal, los que no se leen, las props).
      const tabla = new Map([["Falso › oculto lotId #1", "lotId"]]);
      const sola = clasificar(hallados, tabla, new Map());
      expect(sola.sinClasificar).toEqual([
        "Falso › oculto otroId #1",
        "Falso › oculto fijoId #1",
        "Falso › oculto SIN NOMBRE LITERAL #1",
        "Falso › oculto SIN NOMBRE LITERAL #2",
        "<Sub>#1 › unId",
        "<Sub>#1 › fijaId",
        "<Sub>#1 › ...",
        "<Sub>#2 › unId",
      ]);
      expect(sola.huerfanas).toEqual([]);
      // Con el campo en la tabla y el literal en las exclusiones, ese par deja de contar; una fila de un campo que no existe cuenta como huérfana; una con otra variable, como distinta.
      const mas = clasificar(hallados, new Map([...tabla, ["Falso › oculto otroId #1", "otroId"], ["Falso › oculto desaparecidoId #1", "x"]]), new Map([["Falso › oculto fijoId #1", "literal"]]));
      expect(mas.sinClasificar).not.toContain("Falso › oculto otroId #1");
      expect(mas.sinClasificar).not.toContain("Falso › oculto fijoId #1");
      expect(mas.huerfanas).toEqual(["Falso › oculto desaparecidoId #1"]);
      expect(mas.distintas).toEqual([]);
      expect(clasificar(hallados, new Map([["Falso › oculto lotId #1", "lot.id"]]), new Map()).distintas).toEqual(["Falso › oculto lotId #1: lleva «lotId» y debería llevar «lot.id»"]);
      expect(clasificar(hallados, tabla, new Map([["Falso › oculto lotId #1", "x"]])).enLasDos).toEqual(["Falso › oculto lotId #1"]);
      // `atributos` lee las expresiones con llaves y las cadenas con `>` sin cortarse, y lanza ante lo que no entiende.
      expect(atributos('<A a={f({ b: 1 })} t="x>y" lleno {...r} />').map((x) => [x.nombre, x.valor, x.literal])).toEqual([["a", "f({ b: 1 })", false], ["t", "x>y", true], ["lleno", "true", true], ["...", "r", false]]);
      expect(() => atributos("<A a={1 />")).toThrow(/ciego/);
    });

    it("control del análisis (R4): un <input> de type NO literal —o con {...resto} y sin un type=\"hidden\" literal— cuyo name termina en Id (o no se lee) cuenta como NO clasificado; type={\"hidden\"} se lee como oculto", () => {
      const falso = [
        "export function Falso({ t, a }: Props) {",
        "  return (",
        "    <form>",
        '      <input type={t} name="uno" value={a} />', // el name no termina en Id: no es un id, no se mira
        '      <input type={t} name="unoId" value={a} />',
        '      <input type={String("hidden")} name="dosId" value={a} />',
        '      <input type={"hidden"} name="tresId" value={a} />',
        '      <input name="cuatroId" {...resto} />',
        '      <input type="text" name="cincoId" value={a} />', // un literal que no es hidden: no es un campo oculto
        '      <input name="seisId" value={a} />', // sin type: es un campo de texto
        '      <input type="text" name="sieteId" {...resto} />',
        "      <input type={t} {...resto} />",
        "      <input type={t} name={nombre} />",
        "    </form>",
        "  );",
        "}",
      ].join("\n");
      const codigo = sinComentarios(falso);
      const hallados = descubrir(codigo, []);
      expect([...hallados.keys()]).toEqual([
        "Falso › input de type NO LITERAL unoId #1",
        "Falso › input de type NO LITERAL dosId #1",
        "Falso › oculto tresId #1",
        "Falso › input de type NO LITERAL SIN NOMBRE LITERAL #1",
        "Falso › input de type NO LITERAL SIN NOMBRE LITERAL #2",
        "Falso › input de type NO LITERAL SIN NOMBRE LITERAL #3",
        "Falso › input de type NO LITERAL SIN NOMBRE LITERAL #4",
      ]);
      // Ni el de name sin Id, ni el literal «text», ni el que no lleva type, están entre lo hallado.
      for (const ajeno of ["uno #", "cincoId", "seisId"]) expect([...hallados.keys()].join("|"), ajeno).not.toContain(ajeno);
      // `type={"hidden"}` es un oculto de verdad y lo ve el recuento de campos ocultos; los dudosos NO son «ocultos» (los cuenta aparte `descubrir`).
      expect(ocultosDe(codigo).map((o) => o.nombre)).toEqual(["tresId"]);
      // El control que tiene que salir distinto: con la tabla que sólo conoce «tresId», los seis dudosos quedan sin clasificar; con uno aceptado a propósito en las exclusiones, deja de contar.
      const tabla = new Map([["Falso › oculto tresId #1", "a"]]);
      expect(clasificar(hallados, tabla, new Map()).sinClasificar).toHaveLength(6);
      const aceptado = clasificar(hallados, tabla, new Map([["Falso › input de type NO LITERAL unoId #1", "type decidido por el servidor, no por el operario"]]));
      expect(aceptado.sinClasificar).toHaveLength(5);
      expect(aceptado.sinClasificar).not.toContain("Falso › input de type NO LITERAL unoId #1");
    });

    it("control del análisis (R4): `exportesDeValor` ve TODOS los estilos de export de valor y no cuenta tipos, comentarios ni lo que no se exporta; `clasificarExports` pide su razón a lo que no es un componente que alguien llama", () => {
      const falso = [
        "export function A() { return null; }",
        "export async function B() { return null; }",
        "export function C<T>({ x }: { x: T }) { return null; }",
        "export default function D() { return null; }",
        "export const E = () => null;",
        "export const F = async (a: number, { b }: { b: () => void }): Promise<void> => {};",
        "export const G = function () { return null; };",
        "export const H = memo(function H() { return null; });",
        "export const I = React.forwardRef<HTMLDivElement, P>((p, r) => null);",
        "export class J {}",
        "export const Zz: (a: number) => void = (a) => {};",
        "export const K = 5;",
        "export const L: Record<string, number> = {};",
        "export enum M { a }",
        "export { N, O as P };",
        "export default Q;",
        'export * from "./x";',
        "export type R = string;",
        "export interface S {}",
        "export type { U };",
        "const noExportada = () => null;",
        "// export function Comentada() {}",
      ].join("\n");
      const exportes = exportesDeValor(sinComentarios(falso));
      expect(exportes.map((e) => `${e.nombre}${e.componente ? "*" : ""}`)).toEqual(["A*", "B*", "C*", "D*", "E*", "F*", "G*", "H*", "I*", "J*", "Zz*", "K", "L", "M", "N", "P", "default", "*"]);
      // Sin ninguna llamada a «Zz», el componente que nadie usa y todo lo que no es un componente quedan sin clasificar (en el orden del archivo); los demás componentes, llamados, no.
      const sinLlamar = clasificarExports("X.tsx", exportes, (n) => n !== "Zz", {});
      expect(sinLlamar.sinClasificar.map((s) => s.split(" (")[0])).toEqual(["X.tsx › Zz", "X.tsx › K", "X.tsx › L", "X.tsx › M", "X.tsx › N", "X.tsx › P", "X.tsx › default", "X.tsx › *"]);
      // Control: si se llama a «Zz», sale de la lista, y lo que no es un componente sigue pidiendo su razón.
      expect(clasificarExports("X.tsx", exportes, () => true, {}).sinClasificar).toHaveLength(7);
      // Una razón escrita lo clasifica (K sale); una fila de un export que ya no existe es huérfana; la de otro archivo no se mira.
      const conRazon = clasificarExports("X.tsx", exportes, () => true, { "X.tsx › K": "una constante", "X.tsx › Fantasma": "ya no existe", "Y.tsx › Otro": "de otro archivo" });
      expect(conRazon.sinClasificar.map((s) => s.split(" (")[0])).not.toContain("X.tsx › K");
      expect(conRazon.huerfanas).toEqual(["X.tsx › Fantasma"]);
      // Lo que no entiende no lo calla.
      expect(exportesDeValor("export =x;")).toEqual([{ nombre: "(NO ENTIENDO: =x;)", componente: false }]);
    });

    it("cada export de VALOR de los archivos de ARCHIVOS_DE_COMPONENTES es un componente que alguna llamada de los archivos cubiertos usa, o está en NO_COMPONENTES con su razón: ninguno escapa por su estilo de export", () => {
      let vistos = 0;
      for (const archivo of ARCHIVOS_DE_COMPONENTES) {
        const exportes = exportesDeValor(codigoDe(archivo));
        vistos += exportes.length;
        const c = clasificarExports(archivo, exportes, (n) => ARCHIVOS_CUBIERTOS.some((a) => etiquetas(codigoDe(a), n).length > 0), NO_COMPONENTES);
        expect(c.sinClasificar, `${archivo}: exports de valor sin clasificar —un componente nuevo que ninguna pantalla cubierta llama podría llamarlo, con un id, una que este guardia no lee—: añádelo a NO_COMPONENTES con su razón, o llámalo desde la ficha o la página del proceso`).toEqual([]);
        expect(c.huerfanas, `${archivo}: filas de NO_COMPONENTES de un export que ya no existe`).toEqual([]);
      }
      // Control: el análisis vio los exports de los archivos de ARCHIVOS_DE_COMPONENTES —un suelo, no su recuento exacto: 11 era lo medido en la R4 y la Parte E añadió `ConvertirLibreForm`—, y no una lista vacía que «no incumple» nada.
      expect(vistos, "el análisis no halló los exports de valor").toBeGreaterThanOrEqual(11);
    });

    it("control del análisis (COMPONENTES): los archivos de componentes se derivan de los imports —en cualquier forma—, un archivo nuevo queda sin clasificar, y una prop …Id o un {...resto} se leen como tales", () => {
      const pagina = sinComentarios(
        [
          'import { A } from "../../components/traceability/A";',
          'import Link from "next/link";',
          "import {\n  B,\n  C,\n} from '../../../components/traceability/B';",
          'import type { T } from "../../components/traceability/Tipos";',
          'import { D } from "@/app/components/traceability/D";',
          'const Lazy = dynamic(() => import("../../components/traceability/Lazy"));',
          'export { Reexp } from "../../components/traceability/Reexp.tsx";',
          'import { Repetido } from "../../components/traceability/A";',
          '// import { Comentado } from "../../components/traceability/Comentado";',
          'import { Otro } from "../../components/apiary/Otro";',
          'import { Hermano } from "../../components/traceabilityX/Hermano";',
        ].join("\n"),
      );
      // Ve el de comillas dobles y simples, el repartido en varias líneas, el de alias, el tipo, el dinámico y el reexportado; no repite, y no ve lo comentado ni lo de otro directorio.
      expect(nombresImportadosDeComponentes(pagina)).toEqual(["A", "B", "Tipos", "D", "Lazy", "Reexp"]);
      // Importar el directorio sin nombrar un archivo no se puede clasificar: lanza.
      expect(() => nombresImportadosDeComponentes('import x from "../../components/traceability";')).toThrow(/ciego/);
      // `.tsx` o `.ts` según exista, y lanza ante un nombre que no es ningún archivo.
      expect(archivoDeComponente("LecturasDeCierre")).toBe(`${TRACE}/LecturasDeCierre.tsx`);
      expect(archivoDeComponente("etiquetasDeManejo")).toBe(`${TRACE}/etiquetasDeManejo.ts`);
      expect(() => archivoDeComponente("NoExiste")).toThrow(/ciego/);
      // Un archivo importado que nadie declaró queda sin clasificar (el control que tiene que salir distinto); una fila de un archivo que ya nadie importa es huérfana; y uno en dos listas, repetido.
      const c = clasificarImportados(["x/A.tsx", "x/Nuevo.tsx", "x/Sin.tsx", "x/Fuera.tsx"], ["x/A.tsx"], { "x/Sin.tsx": "r", "x/Ya.tsx": "r" }, { "x/Fuera.tsx": "r", "x/Sin.tsx": "r" });
      expect(c.sinClasificar).toEqual(["x/Nuevo.tsx"]);
      expect(c.huerfanas).toEqual(["x/Ya.tsx"]);
      expect(c.enVariasListas).toEqual(["x/Sin.tsx"]);
      expect(clasificarImportados(["x/A.tsx"], ["x/A.tsx"], {}, {})).toEqual({ sinClasificar: [], huerfanas: [], enVariasListas: [] });
      // Una prop …Id de una llamada a un componente declarado «sin ids» se lee (la que lo haría caer), también la de una llamada repartida en líneas, y un {...resto}; las que no son un id no.
      const llamada = '<Sub idBase="x" lecturas={l} ayuda="a" /><Sub\n  lecturas={l}\n  loteId={lot.id}\n  {...resto}\n/><Otro unId={y} />';
      expect([...propsDeId(llamada, ["Sub"]).keys()]).toEqual(["<Sub>#2 › loteId", "<Sub>#2 › ..."]);
      expect(propsDeId('<Sub idBase="x" lecturas={l} ayuda="a" />', ["Sub"]).size).toBe(0);
    });

    it("cada archivo de app/components/traceability/ que importan la ficha y la página del proceso está en ARCHIVOS_DE_COMPONENTES, en «sin ids» o en «fuera de alcance»: un archivo nuevo no escapa por no estar listado", () => {
      const importados = [...new Set(PAGINAS.flatMap((p) => archivosDeComponentesImportados(codigoDe(p))))];
      // Control: el derivado ve los archivos que se sabe que las páginas importan (los de ARCHIVOS_DE_COMPONENTES) y además otros que no están listados —los que hay que clasificar—. Sin esto,
      // «ninguno sin clasificar» se leería igual que «el análisis no halló ningún import».
      for (const archivo of ARCHIVOS_DE_COMPONENTES) expect(importados, `el análisis no ve que una página importe ${archivo}`).toContain(archivo);
      expect(importados.filter((a) => !ARCHIVOS_DE_COMPONENTES.includes(a)).length, "el análisis no halló ningún archivo fuera de ARCHIVOS_DE_COMPONENTES").toBeGreaterThan(0);
      const c = clasificarImportados(importados, ARCHIVOS_DE_COMPONENTES, COMPONENTES_SIN_IDS, COMPONENTES_FUERA_DE_ALCANCE);
      expect(
        c.sinClasificar,
        "archivos de componentes que una página importa y nadie clasificó —podrían recibir un id que este guardia no lee—: añádelos a ARCHIVOS_DE_COMPONENTES (y a la TABLA), a COMPONENTES_SIN_IDS o a COMPONENTES_FUERA_DE_ALCANCE, con su razón",
      ).toEqual([]);
      expect(c.huerfanas, "filas de «sin ids» o «fuera de alcance» de un archivo que ninguna página importa ya").toEqual([]);
      expect(c.enVariasListas, "archivos en más de una lista").toEqual([]);
    });

    it("lo declarado «sin ids» no recibe ninguno de las dos páginas (ninguna prop …Id ni {...resto}), y lo «fuera de alcance» no lo importa la página del proceso", () => {
      const componentes = Object.keys(COMPONENTES_SIN_IDS).flatMap((a) => componentesExportados(codigoDe(a)));
      let llamadasVistas = 0;
      for (const pagina of PAGINAS) {
        const codigo = codigoDe(pagina);
        llamadasVistas += componentes.reduce((suma, c) => suma + etiquetas(codigo, c).length, 0);
        expect([...propsDeId(codigo, componentes).keys()], `${pagina}: pasa un id a un componente que se declaró sin ids`).toEqual([]);
      }
      // Control: el análisis vio componentes y llamadas a ellos (la ficha llama a los tres que exportan uno). Sin esto, «ninguna recibe un id» se leería igual que «no miré».
      expect(componentes.length, "el análisis no halló los componentes de «sin ids»").toBeGreaterThanOrEqual(3);
      expect(llamadasVistas, "el análisis no vio ninguna llamada a los componentes de «sin ids»").toBeGreaterThanOrEqual(3);
      const delProceso = archivosDeComponentesImportados(codigoDe(PAGINA_PROCESO));
      expect(
        Object.keys(COMPONENTES_FUERA_DE_ALCANCE).filter((a) => delProceso.includes(a)),
        "la página del proceso importa un formulario que se declaró sólo de la ficha: clasifícalo (ARCHIVOS_DE_COMPONENTES y la TABLA) o sácalo de «fuera de alcance»",
      ).toEqual([]);
      // Control: la página del proceso importa algo de ese directorio (si no, «no importa ninguno de la lista» no diría nada).
      expect(delProceso.length).toBeGreaterThan(0);
    });

    it("ningún campo oculto …Id ni prop …Id de un formulario queda sin clasificar: cada uno está en la TABLA o en las EXCLUSIONES", () => {
      const { componentes, hallados } = descubiertosEnLosArchivosCubiertos();
      // Control: el análisis vio los formularios (los componentes de ARCHIVOS_DE_COMPONENTES; el 11 es un suelo, el de la R4, no el recuento exacto) y vio campos. Sin esto, «ninguno sin clasificar» se lee igual que «no miré».
      expect(componentes.length, "el análisis no halló los componentes exportados").toBeGreaterThanOrEqual(11);
      expect(hallados.size, "el análisis no halló campos").toBeGreaterThan(0);
      expect(clasificar(hallados, TABLA, EXCLUSIONES).sinClasificar, "campos …Id sin clasificar: añádelos a la TABLA con la variable que deben llevar, o a las EXCLUSIONES con su razón").toEqual([]);
    });

    it("ninguna fila de la tabla ni de las exclusiones habla de un campo que ya no existe, y ninguna está en las dos listas", () => {
      const { hallados } = descubiertosEnLosArchivosCubiertos();
      const c = clasificar(hallados, TABLA, EXCLUSIONES);
      expect(c.huerfanas, "filas de campos que ya no están en el código").toEqual([]);
      expect(c.enLasDos, "filas en la tabla y en las exclusiones a la vez").toEqual([]);
    });

    it("cada fila de la TABLA lleva la variable que debe ser: el id del lote, de la corrida, del proceso, de la bandeja o del equipo de SU formulario, y no el de otro", () => {
      const { hallados } = descubiertosEnLosArchivosCubiertos();
      // Control: la tabla se comparó con algo (si no, «ninguna distinta» sería una lista vacía de comparar nada).
      expect([...TABLA.keys()].filter((k) => hallados.has(k)).length).toBe(TABLA.size);
      expect(clasificar(hallados, TABLA, EXCLUSIONES).distintas, "campos que llevan otra variable que la de la tabla").toEqual([]);
    });

    it("los campos ocultos cuyo nombre NO termina en Id son exactamente los que se leyeron: ninguno es un id con otro nombre", () => {
      const noId = new Set<string>();
      for (const archivo of ARCHIVOS_CUBIERTOS) for (const o of ocultosDe(codigoDe(archivo))) if (o.nombre !== null && !TERMINA_EN_ID.test(o.nombre)) noId.add(o.nombre);
      expect([...noId].sort(), "un campo oculto nuevo cuyo nombre no termina en Id: ¿lleva el id de un registro?").toEqual(Object.keys(OCULTOS_QUE_NO_SON_UN_ID).sort());
    });

    it("el análisis no se deja ningún type=\"hidden\" en los archivos cubiertos: su recuento propio, por texto, coincide con el del extractor", () => {
      // El recuento por texto es un segundo método a propósito: una expresión regular sobre `type="hidden"` (sin las etiquetas que son sólo una cadena de JS), contra el extractor de etiquetas.
      const sinEnCadena = (codigo: string) => codigo.replace(/(['`])<input\b[\s\S]*?\/>\1/g, "");
      const ocultosPorTexto = (codigo: string) => (sinEnCadena(codigo).match(/type=\s*\{?\s*["'`]hidden["'`]/g) ?? []).length;
      for (const archivo of ARCHIVOS_CUBIERTOS) {
        const codigo = codigoDe(archivo);
        expect(ocultosDe(codigo).length, `${archivo}: el extractor y el recuento por texto no coinciden`).toBe(ocultosPorTexto(codigo));
      }
      // Controles: el recuento por texto de cada archivo es lo que las tablas DECLARAN —las filas «oculto» de la TABLA y de las EXCLUSIONES de ese archivo, más los ocultos cuyo nombre no termina en Id
      // (que se piden por su nombre en OCULTOS_QUE_NO_SON_UN_ID)—, y no un número escrito a mano: un oculto nuevo y clasificado cambia UN sitio, su fila, y no esta prueba. (R4: antes eran un 4 para la
      // ficha y un 9 para las bandejas fijos aquí, así que añadir un oculto legítimo hacía caer DOS pruebas.)
      const filasOcultas = (archivo: string) =>
        [TABLA_POR_ARCHIVO, EXCLUSIONES_POR_ARCHIVO].flatMap((tabla) => Object.keys(tabla[archivo] ?? {})).filter((k) => k.includes(" › oculto ")).length;
      const noTerminanEnId = (codigo: string) => ocultosDe(codigo).filter((o) => o.nombre !== null && !TERMINA_EN_ID.test(o.nombre)).length;
      for (const archivo of ARCHIVOS_CUBIERTOS) {
        const codigo = codigoDe(archivo);
        expect(ocultosPorTexto(codigo), `${archivo}: el recuento por texto no es lo que declaran la TABLA, las EXCLUSIONES y los ocultos que no son un id`).toBe(filasOcultas(archivo) + noTerminanEnId(codigo));
      }
      // …y no es una suma de ceros: la ficha y las bandejas tienen alguno, y en total hay más que los de un solo archivo.
      expect(ocultosPorTexto(codigoDe(PAGINA_FICHA))).toBeGreaterThan(0);
      expect(ocultosPorTexto(codigoDe(`${TRACE}/BandejasDelSecado.tsx`))).toBeGreaterThan(0);
      expect(ARCHIVOS_CUBIERTOS.reduce((suma, a) => suma + ocultosPorTexto(codigoDe(a)), 0)).toBeGreaterThan(ocultosPorTexto(codigoDe(`${TRACE}/MeasurementForm.tsx`)));
      // Control del análisis: el derivado DISCREPA con una tabla que no declara un oculto que el código sí tiene (sin esto, «coincide» no distinguiría una tabla completa de una incompleta).
      expect(filasOcultas("un-archivo-que-la-tabla-no-conoce.tsx")).toBe(0);
      expect(filasOcultas(PAGINA_FICHA)).toBeGreaterThan(0);
      // …coinciden ante lo que los dos entienden (un oculto de verdad, y uno que es sólo una cadena de JS)…
      const normal = '<input type="hidden" name="aId" value={a} />';
      const enCadena = "const e = '<input type=\"hidden\" name=\"bId\" value={b} />';";
      expect([ocultosPorTexto(normal), ocultosDe(normal).length]).toEqual([1, 1]);
      expect([ocultosPorTexto(enCadena), ocultosDe(enCadena).length]).toEqual([0, 0]);
      // …y DISCREPAN ante un oculto que el extractor no ve (un componente propio con `type="hidden"`): ahí el guardia cae en vez de callar.
      const ajeno = '<CampoOculto type="hidden" name="cId" value={c} />';
      expect([ocultosPorTexto(ajeno), ocultosDe(ajeno).length]).toEqual([1, 0]);
    });
  });

  it("la ficha ofrece los formularios de registro que esta tarea reescribe —manejo y fin de fermentación, fin de secado— y lee lo que les hace falta sólo si quien mira puede registrar (R17)", () => {
    const ficha = leer(PAGINA_FICHA);
    // Lo que se lee para ofrecerlos: las tres lecturas nuevas piden `puedeRegistrar` en su propia condición.
    for (const asignacion of ["const pasosDelManejo =", "const lecturasParaCerrarFermentacion =", "const lecturasParaCerrarSecado ="]) {
      expect(bloque(ficha, asignacion, ";\n"), `${asignacion} se lee sin mirar puedeRegistrar`).toContain("puedeRegistrar");
    }
    // Los formularios: cada etiqueta tiene `puedeRegistrar ?` en las cuatro líneas de antes (la ventana de `accion-que-no-puedes-no-se-ofrece`).
    const condicionado = (fuente: string, etiqueta: string): boolean => {
      const lineas = fuente.split("\n");
      const i = lineas.findIndex((l) => l.includes(etiqueta));
      if (i < 0) throw new Error(`no encuentro «${etiqueta}»: el guardia quedó ciego`);
      return /puedeRegistrar\s*\?/.test(lineas.slice(Math.max(0, i - 4), i).join("\n"));
    };
    // Control del análisis: distingue un formulario con condición delante de uno sin ella.
    expect(condicionado("{puedeRegistrar ? (\n<>\n<Formulario />", "<Formulario")).toBe(true);
    expect(condicionado("<p>nada</p>\n<Formulario />", "<Formulario")).toBe(false);
    for (const etiqueta of ["<ManejoDeFermentacionForm", "<TerminarFermentacionForm", "<form action={endDryingFormAction}"]) {
      expect(condicionado(ficha, etiqueta), `${etiqueta} se ofrece sin mirar puedeRegistrar`).toBe(true);
    }
  });

  it("la ficha ya no llama a las dos acciones viejas sin estado (el manejo y el fin de una fermentación pasan por sus componentes)", () => {
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    expect(ficha).not.toContain("recordFermentationInterventionFormAction");
    expect(ficha).not.toContain("endFermentationFormAction");
    expect(ficha).toContain("<ManejoDeFermentacionForm");
    expect(ficha).toContain("<TerminarFermentacionForm");
    // Control: el detector ve una llamada escrita.
    expect(sinComentarios("<form action={endFermentationFormAction}>")).toContain("endFermentationFormAction");
  });

  describe("los avisos de recepción: cinco tipos, la forma reducida de una recepción que no se ve, y quien los pinta", () => {
    /** Los tipos, leídos de la fuente del módulo (importarlo traería la base a una prueba hermética: `pantallasDePaso.test.ts` hace lo mismo). */
    const lista = /export const TIPOS_DE_AVISO_DE_RECEPCION = \[([^\]]*)\] as const/.exec(leer("lib/recetas/recepcion.ts"))?.[1] ?? "";
    const TIPOS = [...lista.matchAll(/"(\w+)"/g)].map((m) => m[1]!);
    /** Los dos que nacen de una recepción: los únicos que tienen forma reducida (`AvisoReducido` en `paraLasPantallas.ts`). */
    const CON_FORMA_REDUCIDA = ["recepcion_sin_brix", "brix_fuera_de_la_banda"];

    it("control: la lista de tipos se leyó de la fuente (son los cinco de PE-77/78) y la forma reducida es de los dos que nacen de una recepción", () => {
      expect(TIPOS).toEqual(["sin_recepcion", "recepcion_sin_brix", "brix_fuera_de_la_banda", "receta_sin_paso_de_recepcion", "paso_de_recepcion_sin_banda"]);
      // La declaración entera (sus miembros llevan `;` por dentro): hasta la primera línea en blanco que le sigue.
      const reducido = bloque(sinComentarios(leer("lib/recetas/paraLasPantallas.ts")), "export type AvisoReducido", "\n\n");
      const usados = [...reducido.matchAll(/tipo: "(\w+)"/g)].map((m) => m[1]!).sort();
      expect(usados).toEqual([...CON_FORMA_REDUCIDA].sort());
    });

    it("cada tipo tiene su texto en los dos idiomas, sin enseñar su código, y los dos con forma reducida tienen además el suyo", () => {
      for (const tipo of TIPOS) {
        for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
          const texto = (mensajes.Traceability as Record<string, string>)[`avisoRecepcion_${tipo}`];
          expect(texto, `falta Traceability.avisoRecepcion_${tipo} en ${idioma}.json`).toBeTruthy();
          expect(texto, `${idioma}: el texto de ${tipo} enseña el código crudo`).not.toContain(tipo);
        }
      }
      for (const tipo of CON_FORMA_REDUCIDA) {
        for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
          const texto = (mensajes.Traceability as Record<string, string>)[`avisoRecepcionReducido_${tipo}`];
          expect(texto, `falta Traceability.avisoRecepcionReducido_${tipo} en ${idioma}.json`).toBeTruthy();
          expect(texto, `${idioma}: el texto reducido de ${tipo} enseña el código crudo`).not.toContain(tipo);
        }
      }
    });

    it("la página del proceso pinta cada uno de los cinco tipos y las dos formas reducidas (una clave sin quien la pinte es un aviso que nadie dice)", () => {
      const pagina = sinComentarios(leer(PAGINA_PROCESO));
      for (const tipo of TIPOS) expect(pagina, `la página no pinta avisoRecepcion_${tipo}`).toContain(`"avisoRecepcion_${tipo}"`);
      for (const tipo of CON_FORMA_REDUCIDA) expect(pagina, `la página no pinta avisoRecepcionReducido_${tipo}`).toContain(`"avisoRecepcionReducido_${tipo}"`);
      // Control: el detector distingue una clave escrita de una comentada.
      expect(sinComentarios('// t("avisoRecepcion_sin_recepcion")\nconst x = 1;')).not.toContain('"avisoRecepcion_sin_recepcion"');
    });
  });

  it("el mucílago que queda de la Libre se elige con el selector de seis tramos, y ya no se llama «quitado»", () => {
    const componente = leer(`${TRACE}/PasosPlaneados.tsx`);
    expect(componente).toContain("<SelectorDeMucilago");
    expect(componente).toContain("TRAMOS_DE_MUCILAGO.map");
    expect(componente).not.toContain("mucilagoQuitadoPct");
    expect(leer("lib/recetas/pasosDelFormulario.ts")).not.toContain("mucilagoQuitadoPct");
  });

  it("el manejo del proceso ofrece las lecturas de cierre —las que lee su página, no una lista vacía escrita a mano— y su acción las lee (la cuarta puerta de la tarea 11)", () => {
    const formulario = sinComentarios(bloque(leer(`${TRACE}/ProcesoDelLote.tsx`), "export function IntervencionForm(", "/**\n * Cerrar el proceso"));
    expect(formulario.length, "el formulario de manejo vino vacío").toBeGreaterThan(200);
    expect(formulario, "el manejo no ofrece <LecturasDeCierre con las lecturas que recibe").toMatch(/<LecturasDeCierre[^>]*\blecturas=\{lecturas\}/);
    // AUD-1, W1: la marca de un manejo nunca propone un fin al convertir, así que su ayuda es la del manejo y no la de cierre (que promete lo contrario).
    expect(formulario, "el manejo no pinta <LecturasDeCierre con la ayuda del manejo").toMatch(/<LecturasDeCierre[^>]*\bayuda="manejo"/);
    expect(formulario, "el manejo pinta la ayuda de cierre, que promete un fin").not.toMatch(/<LecturasDeCierre[^>]*\bayuda="cierre"/);
    const accion = sinComentarios(bloque(leer("app/actions/traceability.ts"), "export async function registrarIntervencionAction(", "export async function cerrarProcesoAction("));
    expect(accion, "la acción del manejo no lee las lecturas marcadas").toContain("lecturasDeCierre: lecturasDelFormulario(formData)");
    // La página las pide al registro de ESTE manejo y se las da al formulario, ya con su etiqueta (no una lista escrita a mano).
    const pagina = sinComentarios(leer(PAGINA_PROCESO));
    expect(pagina, "la página no pide las lecturas del manejo").toContain('lecturasParaMarcar(user.userAccountId, lot.id, { registro: "lotProcessIntervention" })');
    expect(propDe(llamadas(pagina, "IntervencionForm")[0]!, "lecturas"), "la página no le da al manejo las lecturas que leyó").toBe("lecturasDelManejo");
    expect(pagina).toContain("const lecturasDelManejo = lecturas.map(");
    // Control del análisis: el detector distingue las lecturas que se reciben de una lista vacía escrita a mano.
    expect('<LecturasDeCierre idBase="i" lecturas={lecturas} />').toMatch(/<LecturasDeCierre[^>]*\blecturas=\{lecturas\}/);
    expect('<LecturasDeCierre idBase="i" lecturas={[]} />').not.toMatch(/<LecturasDeCierre[^>]*\blecturas=\{lecturas\}/);
  });

  it("la oferta de convertir manda los campos que lee su acción, y la página la pinta sólo con puedeConvertirLibre, una vez y en el proceso que cubre al lote", () => {
    const formulario = sinComentarios(leer(`${TRACE}/ConvertirLibre.tsx`));
    const accion = sinComentarios(bloque(leer("app/actions/traceability.ts"), "export async function convertirLibreAction(", "export async function cambiarObjetivoAction("));
    for (const campo of ["lotProcessId", "lotId", "nombre"]) {
      expect(formulario, `el formulario no manda «${campo}»`).toContain(`name="${campo}"`);
      expect(accion, `la acción no lee «${campo}»`).toContain(`formData.get("${campo}")`);
    }
    // Control: el bloque de la acción se leyó entero y es el de convertir.
    expect(accion).toContain("convertirLibre(user.userAccountId");
    const pagina = sinComentarios(leer(PAGINA_PROCESO));
    expect(pagina).toContain("puedeConvertirLibre(user.userAccountId");
    // Sólo se pinta si `puedeConvertirLibre` lo dijo (`convertible`), y en el proceso que cubre al lote: si no, saldría en cada proceso de la cadena.
    expect(pagina, "la oferta no depende de `convertible` o no es sólo del último proceso").toMatch(/\{convertible && ultimo !== null && p\.id === ultimo\.id \? <ConvertirLibreForm /);
    // Control del análisis: el patrón distingue la condición completa de una a la que le falta una parte.
    const condicion = /\{convertible && ultimo !== null && p\.id === ultimo\.id \? <ConvertirLibreForm /;
    expect("{convertible && ultimo !== null && p.id === ultimo.id ? <ConvertirLibreForm lotProcessId={p.id} />").toMatch(condicion);
    expect("{ultimo !== null && p.id === ultimo.id ? <ConvertirLibreForm lotProcessId={p.id} />").not.toMatch(condicion);
    expect("{convertible && ultimo !== null ? <ConvertirLibreForm lotProcessId={p.id} />").not.toMatch(condicion);
  });
});
