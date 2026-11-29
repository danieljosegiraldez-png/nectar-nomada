/**
 * Los códigos de error que una fuente LANZA con `new <Clase>(…)`, leídos del texto — compartido por los dos guardias de frases:
 * `tests/arquitectura/codigos-de-receta-tienen-frase.test.ts` (`RecipeError`) y `codigos-de-proceso-tienen-frase.test.ts` (`LotProcessError`). Sacado del primero el
 * 2026-11-14 (Tanda 2 de la auditoría del PR-B, I) para que el segundo no lleve una copia del analizador que derive sola; sus entradas hostiles viven en los dos guardias.
 *
 * **Tres formas de lanzar un código.** (1) Un literal, con cualquiera de las tres comillas. (2) Un condicional entre DOS literales (`cond ? "a" : "b"`, el de
 * `lecturasDeCierre.ts`): se leen los dos. (3) Una variable, dentro de un ayudante declarado que recibe el código en su ÚLTIMO argumento (`numeroONulo`, `elegir`…): el
 * código se lee de cada LLAMADA al ayudante. Lo demás —una plantilla, una variable fuera de un ayudante declarado— vuelve en `sinLiteral`, por su función, para que el guardia
 * lo denuncie por su nombre en vez de dejar de ver sus códigos.
 *
 * **Límite, dicho:** no es un analizador de TypeScript. Respeta cadenas y comentarios (`sinComentarios` + `conLasCadenasTapadas`) y nada más; un condicional cuya condición
 * lleve una comilla no se lee y se denuncia.
 */
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { sinComentarios } from "./sinComentarios";

/** Todos los `.ts` y `.tsx` de `dir`, DESCUBIERTOS y no enumerados (`CLAUDE.md`: «un guardia puede vigilar UN ARCHIVO creyendo vigilar una clase»). */
export function fuentesDe(dir: string): string[] {
  const salida: string[] = [];
  for (const entrada of readdirSync(dir)) {
    const ruta = join(dir, entrada);
    if (statSync(ruta).isDirectory()) salida.push(...fuentesDe(ruta));
    else if (/\.tsx?$/.test(entrada)) salida.push(ruta);
  }
  return salida;
}

/** El texto de la llamada que abre en `desde` (justo después del `(`), hasta su `)`, partido por las comas de primer nivel. Respeta cadenas y plantillas. */
function argumentosDe(fuente: string, desde: number): string[] {
  const argumentos: string[] = [];
  let actual = "";
  let profundidad = 0;
  let i = desde;
  while (i < fuente.length) {
    const c = fuente[i]!;
    if (c === '"' || c === "'" || c === "`") {
      const comilla = c;
      actual += c;
      i += 1;
      while (i < fuente.length && fuente[i] !== comilla) {
        if (fuente[i] === "\\") {
          actual += fuente[i]! + (fuente[i + 1] ?? "");
          i += 2;
          continue;
        }
        actual += fuente[i];
        i += 1;
      }
      actual += comilla;
      i += 1;
      continue;
    }
    if (c === "(" || c === "[" || c === "{") profundidad += 1;
    if (c === ")" || c === "]" || c === "}") {
      if (profundidad === 0) break;
      profundidad -= 1;
    }
    if (c === "," && profundidad === 0) {
      argumentos.push(actual.trim());
      actual = "";
    } else actual += c;
    i += 1;
  }
  if (actual.trim() !== "") argumentos.push(actual.trim());
  return argumentos;
}

/** Si `texto` es UNA cadena literal sin interpolación, su contenido; si no, null. */
function literal(texto: string): string | null {
  const m = /^(["'`])([A-Za-z0-9_]+)\1$/.exec(texto.trim());
  return m ? m[2]! : null;
}

/** Los códigos que `texto` puede valer: un literal, o un condicional entre dos literales (`cond ? "a" : "b"`, con la condición sin comillas). Si no, null. */
function literales(texto: string): string[] | null {
  const uno = literal(texto);
  if (uno !== null) return [uno];
  const m = /^[^"'`?]+\?\s*(["'`])([A-Za-z0-9_]+)\1\s*:\s*(["'`])([A-Za-z0-9_]+)\3$/.exec(texto.trim());
  return m ? [m[2]!, m[4]!] : null;
}

/**
 * La misma fuente con el CONTENIDO de cada cadena tapado (las comillas se quedan; cada carácter de dentro pasa a `·`, menos los saltos de línea): las posiciones no cambian. Sirve para buscar
 * `new <Clase>(` sólo donde es código: un texto que lo cite dentro de una cadena no lanza nada. El argumento se lee después de la fuente SIN tapar, en la misma posición.
 */
function conLasCadenasTapadas(fuente: string): string {
  let salida = "";
  let comilla: string | null = null;
  for (let i = 0; i < fuente.length; i++) {
    const c = fuente[i]!;
    if (comilla === null) {
      salida += c;
      if (c === '"' || c === "'" || c === "`") comilla = c;
    } else if (c === "\\") {
      salida += "··";
      i += 1;
    } else if (c === comilla) {
      salida += c;
      comilla = null;
    } else if (c === "\n") {
      // Como en `sinComentarios`: una cadena con `"` o `'` no sobrevive a un salto de línea (era un apóstrofo de prosa o una expresión regular); sólo la plantilla puede ocupar varias.
      salida += c;
      if (comilla !== "`") comilla = null;
    } else {
      salida += "·";
    }
  }
  return salida;
}

/** El nombre de la función `function nombre(` más cercana ANTES de `posicion`, o null. */
function funcionQueContiene(fuente: string, posicion: number): string | null {
  let nombre: string | null = null;
  for (const m of fuente.slice(0, posicion).matchAll(/\bfunction\s+([A-Za-z0-9_]+)\s*[<(]/g)) nombre = m[1]!;
  return nombre;
}

/**
 * Los códigos que `fuente` lanza con `new <clase>(…)` y los sitios donde se lanza con algo que no se puede leer (`"<función>: new <clase>(<argumento>)"`).
 * `ayudantesConCodigoEnElUltimoArgumento`: las funciones que lanzan `new <clase>(variable)` con el código que les pasa quien las llama, en su último argumento.
 */
export function codigosLanzados(fuente: string, clase: string, ayudantesConCodigoEnElUltimoArgumento: readonly string[]): { codigos: string[]; sinLiteral: string[] } {
  const limpia = sinComentarios(fuente);
  const tapada = conLasCadenasTapadas(limpia);
  const codigos: string[] = [];
  const sinLiteral: string[] = [];
  for (const m of tapada.matchAll(new RegExp(`new\\s+${clase}\\s*\\(`, "g"))) {
    const [primero] = argumentosDe(limpia, m.index! + m[0].length);
    const leidos = literales(primero ?? "");
    if (leidos !== null) {
      codigos.push(...leidos);
      continue;
    }
    const funcion = funcionQueContiene(tapada, m.index!);
    if (!funcion || !ayudantesConCodigoEnElUltimoArgumento.includes(funcion)) {
      sinLiteral.push(`${funcion ?? "(fuera de una función)"}: new ${clase}(${primero ?? ""})`);
    }
  }
  // Los códigos que llegan por el último argumento de la llamada a un ayudante.
  for (const ayudante of ayudantesConCodigoEnElUltimoArgumento) {
    for (const m of tapada.matchAll(new RegExp(`(?<![A-Za-z0-9_])${ayudante}\\s*\\(`, "g"))) {
      // La propia declaración (`function numeroONulo(`) no es una llamada.
      if (/function\s+$/.test(tapada.slice(0, m.index!))) continue;
      const argumentos = argumentosDe(limpia, m.index! + m[0].length);
      const codigo = literal(argumentos[argumentos.length - 1] ?? "");
      // Dentro de otro ayudante se pasa la variable `codigo` tal cual (`elegirONulo` llama a `elegir(..., codigo)`): no es un código nuevo.
      if (codigo !== null) codigos.push(codigo);
    }
  }
  return { codigos, sinLiteral };
}
