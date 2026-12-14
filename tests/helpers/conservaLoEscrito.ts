/**
 * Lo que comparten las pruebas de «un formulario rechazado conserva lo escrito» (`tests/formularios/*ConservaLoEscrito.test.ts` y compañía), que siguen
 * al piloto (`tests/recetas/abrirProcesoConservaLoEscrito.test.ts`, decisión de Daniel del 2026-12-10). Tres piezas y nada más: armar el `FormData` de
 * un navegador, quitar de él lo que el navegador escribe solo al montar, y leer la fuente de UNA función de un componente para atar que su `<form>` se
 * remonta con cada respuesta (`useVueltaDeLaAccion`, que dice por qué hace falta).
 */
import { readFileSync } from "node:fs";
import { sinComentarios } from "./sinComentarios";

/** El `FormData` que un navegador manda: cada campo, en el orden del documento (el mismo orden que lee `formDataDeHtml`). */
export function form(campos: readonly (readonly [string, string])[]): FormData {
  const f = new FormData();
  for (const [nombre, valor] of campos) f.append(nombre, valor);
  return f;
}

/**
 * Los pares de un `FormData`, en orden, sin los campos que nombra `sin`. Es para los que escribe el NAVEGADOR al montar el campo y nunca el servidor —el
 * desfase horario (`TimezoneOffsetField`), la clave de envío de una recepción—: en el HTML de `renderToStaticMarkup` salen vacíos, y en el navegador el
 * `<form>` remontado los vuelve a escribir al nacer. Compararlos sería comparar el reloj de la prueba con el del servidor, no la ida y vuelta.
 */
export const pares = (f: FormData, sin: readonly string[] = []): [string, FormDataEntryValue][] => [...f.entries()].filter(([nombre]) => !sin.includes(nombre));

/**
 * La fuente, sin comentarios (`sinComentarios`), de la función `nombre` de un archivo: desde su declaración hasta la siguiente declaración de primer
 * nivel —`function`, `const`, `interface` o `type` al principio de una línea— o el final. Un archivo con varios formularios tiene un `<form key={vuelta}>`
 * por función, y la prueba de cada uno tiene que mirar el SUYO: con el archivo entero, quitar la `key` de uno lo taparían los demás. Revienta si no la
 * encuentra, para que ninguna prueba mire una cadena vacía.
 */
export function fuenteDeLaFuncion(ruta: string, nombre: string): string {
  const fuente = sinComentarios(readFileSync(ruta, "utf8"));
  const inicio = fuente.search(new RegExp(`^(?:export )?function ${nombre}\\(`, "m"));
  if (inicio === -1) throw new Error(`no está la función ${nombre} en ${ruta}`);
  const fin = fuente.slice(inicio + 1).search(/^(?:export )?(?:function|const|interface|type) /m);
  return fuente.slice(inicio, fin === -1 ? undefined : inicio + 1 + fin);
}
