/**
 * DOS vistas del mismo texto, de un solo recorrido y con las posiciones
 * alineadas carácter a carácter, para que un índice valga en las dos.
 *
 * - `conCadenas`: los COMENTARIOS en blanco y las cadenas **intactas**. Es
 *   donde se buscan los `entityType: "x"`, porque el literal ES el dato.
 * - `soloEstructura`: además, el CONTENIDO de cadenas, plantillas y expresiones
 *   regulares en blanco, conservando las comillas. Es donde se cuentan los
 *   paréntesis.
 *
 * **La usan dos guardias**: `tests/arquitectura/vocabulario-de-audit.test.ts`, de donde salió y donde
 * están sus casos hostiles, y `tests/arquitectura/nidos-trampa-en-cada-lectura.test.ts`.
 *
 * **Blanquear los comentarios hizo falta el mismo día que el primero de los dos.** Su
 * primera versión encontró el defecto de `lots.ts` y falló bien. Después se
 * escribió `enmiendas.ts`, cuya cabecera **cita** el defecto —«consultaba
 * `entityType: "Lot"`»— y el analizador contó esa cita como una escritura: el
 * guardia se puso verde con el código roto delante.
 *
 * **Y la segunda vista la pidió la revisión de Codex del 2026-10-05, sobre ese
 * mismo guardia.** La versión anterior contaba cada `(` y `)` sin distinguir
 * código de cadenas, así que un `reason: ")"` dentro de un lector **cerraba el
 * tramo antes de tiempo** y su `entityType` pasaba al lado de las escrituras:
 * el guardia dejaba de denunciar esa lectura huérfana y seguía verde. Y un
 * `"("` extiende el tramo sobre escrituras posteriores y las cuenta como
 * lecturas. Los dos casos son prueba del analizador en `vocabulario-de-audit.test.ts`.
 *
 * **El límite que queda, dicho porque la cabecera anterior afirmaba de más:**
 * reconocer una expresión regular de una división es una HEURÍSTICA —se mira el
 * último carácter significativo, o la palabra que hay delante— y no hay forma léxica de acertar siempre. Lo
 * que sí se garantiza es que los dos casos que Codex demostró están cubiertos y
 * tienen prueba. Decir «no tiene falsos positivos ni negativos», como decía
 * antes, era demasiado fuerte.
 */
export function vistasDelFuente(src: string): { conCadenas: string; soloEstructura: string } {
  const conCadenas = src.split("");
  const soloEstructura = src.split("");
  type Estado = "codigo" | "linea" | "bloque" | "comilla" | "doble" | "plantilla" | "regex";
  let estado: Estado = "codigo";
  /** El último carácter significativo de CÓDIGO: decide si un `/` abre regex o divide. */
  let previo = "";
  const blanquear = (arr: string[], i: number) => {
    if (arr[i] !== "\n") arr[i] = " ";
  };
  const ambas = (i: number) => {
    blanquear(conCadenas, i);
    blanquear(soloEstructura, i);
  };
  /** Dentro de `[…]` un `/` no cierra la expresión regular. */
  let clase = false;
  /** Tras uno de éstos, o tras una de estas palabras, un `/` sólo puede abrir una expresión regular. */
  const TRAS_PALABRA = /(?:^|[^\w$.])(?:return|typeof|case|in|of|void|delete|throw|await|yield|else|do|new|instanceof)\s*$/;
  const ABRE_REGEX = new Set(["", "(", ",", "=", ":", "[", "!", "&", "|", "?", "{", "}", ";", "+", "-", "*", "%", "~", "^", "<", ">", "\n"]);

  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    const sig = src[i + 1];
    if (estado === "codigo") {
      if (c === "/" && sig === "/") { estado = "linea"; ambas(i); ambas(i + 1); i++; continue; }
      if (c === "/" && sig === "*") { estado = "bloque"; ambas(i); ambas(i + 1); i++; continue; }
      if (c === "/" && (ABRE_REGEX.has(previo) || TRAS_PALABRA.test(src.slice(Math.max(0, i - 16), i)))) { estado = "regex"; clase = false; continue; }
      if (c === "'") { estado = "comilla"; continue; }
      if (c === '"') { estado = "doble"; continue; }
      if (c === "`") { estado = "plantilla"; continue; }
      if (!/\s/.test(c)) previo = c;
      continue;
    }
    if (estado === "linea") { if (c === "\n") estado = "codigo"; else ambas(i); continue; }
    if (estado === "bloque") { ambas(i); if (c === "*" && sig === "/") { ambas(i + 1); i++; estado = "codigo"; } continue; }
    // Una expresión regular no pasa de línea: lo que parecía una era otra cosa (el `/` de `</p>`).
    if (estado === "regex" && c === "\n") { estado = "codigo"; previo = c; continue; }
    // Dentro de una cadena, plantilla o regex: `conCadenas` lo conserva,
    // `soloEstructura` lo borra. `\\` se salta el siguiente en las dos.
    if (c === "\\") { blanquear(soloEstructura, i); blanquear(soloEstructura, i + 1); i++; continue; }
    const cierra =
      (estado === "comilla" && c === "'") ||
      (estado === "doble" && c === '"') ||
      (estado === "plantilla" && c === "`") ||
      (estado === "regex" && c === "/" && !clase);
    if (cierra) { estado = "codigo"; previo = c; continue; }
    if (estado === "regex" && (c === "[" || c === "]")) clase = c === "[";
    blanquear(soloEstructura, i);
  }
  return { conCadenas: conCadenas.join(""), soloEstructura: soloEstructura.join("") };
}
