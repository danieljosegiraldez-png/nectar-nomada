/**
 * Lo que un formulario rechazado vuelve a pintar: lo que el operario MANDÓ, no lo guardado — el piloto del 2026-12-10 (decisión de Daniel: «arreglar
 * primero los formularios de receta y beneficio» que se vacían cuando el servidor los rechaza; empezó por abrir un proceso, `abrirProcesoAction`).
 *
 * **El defecto** (`CLAUDE.md`, «Un formulario rechazado se vacía, y hay que teclearlo todo otra vez»): con `useActionState` y `<form action={…}>`, React 19
 * reinicia el formulario al terminar la acción —también cuando devuelve un error—, y cada campo no controlado vuelve a su `defaultValue`, que sale de lo
 * guardado: en un alta, vacío. Una validación correcta y una frase clara, y hay que teclearlo todo otra vez.
 *
 * **Cómo se usa, y es lo mismo en cada formulario.** La acción, al rechazar, devuelve `{ error, enviado: loEnviado(formData, CAMPOS) }`, con `CAMPOS` los
 * nombres de SU formulario; y el formulario pinta `estado.enviado?.<campo> ?? <lo guardado>` y se remonta con cada respuesta (`useVueltaDeLaAccion`, que
 * dice por qué hace falta). Un éxito no devuelve nada nuevo: redirige o limpia como antes.
 *
 * **Sólo los campos que se nombran, como cadenas, y nunca un archivo.** Es una lista blanca a propósito: no vuelve un id oculto que pone la página (el
 * `lotId`), ni lo que Next añade al enviar (`$ACTION_ID_…`), ni lo que traiga de más un envío forjado. Un `File` no vuelve aunque su campo se nombre: no
 * cabe en un estado que viaja al navegador, y un `<input type="file">` no admite valor por omisión. Nada sensible se nombra: quien añada aquí un campo de
 * contraseña o de token lo está devolviendo al navegador, y eso se decide en la lista de la acción, no aquí.
 *
 * **Tal cual se escribió**: sin recortar los espacios ni convertir nada. Lo que vuelve es lo que el operario ve otra vez, y el servicio ya juzgó lo enviado.
 * Con un nombre repetido devuelve el primero, que es el que lee `formData.get`; un grupo de casillas con un mismo `name` va por `loEnviadoRepetido`, abajo.
 */
export type LoEnviado = Readonly<Record<string, string>>;

/** Un campo que se devuelve: su `name` exacto, o un patrón para los que llevan índice (`/^pasos\[\d+\]\[\w+\]$/`, las filas de la receta Libre). */
export type CampoQueSeDevuelve = string | RegExp;

const nombra = (campo: CampoQueSeDevuelve, nombre: string): boolean =>
  // `search` y no `test`: un patrón con la bandera `g` guarda `lastIndex` entre llamadas y `test` se saltaría campos; `search` siempre empieza en 0.
  typeof campo === "string" ? campo === nombre : nombre.search(campo) !== -1;

export function loEnviado(formData: FormData, campos: readonly CampoQueSeDevuelve[]): LoEnviado {
  const enviado: Record<string, string> = {};
  for (const [nombre, valor] of formData.entries()) {
    if (typeof valor !== "string" || Object.hasOwn(enviado, nombre)) continue;
    if (campos.some((campo) => nombra(campo, nombre))) enviado[nombre] = valor;
  }
  return enviado;
}

/**
 * Lo enviado en los campos de `name` REPETIDO —un grupo de casillas: las lecturas que motivaron un manejo (`lecturasDeCierre`), las capacidades que pide un
 * paso (`capacidadesRequeridas`)—: TODOS sus valores, en el orden del envío. `loEnviado` sólo devuelve el primero, y por eso esto va aparte (Tanda 2).
 *
 * **Aparte, y no dentro de `LoEnviado`, a propósito.** `LoEnviado` es de cadenas y ya lo pintan los formularios del piloto en adelante: cambiar su tipo los
 * rompería, y unir los valores en una cadena (con comas, con lo que sea) perdería el que lleve ese separador. La acción devuelve las dos cosas, cada una
 * con su lista (`CAMPOS_DE_…` para las sueltas, `REPETIDOS_DE_…` para éstas), y el formulario marca una casilla si su valor vino aquí.
 *
 * **Cada nombre vuelve SIEMPRE, con `[]` si no se marcó ninguna.** En un grupo de casillas «ninguna» es lo que se mandó, y es lo que hay que volver a pintar.
 * Por lo demás, las reglas de `loEnviado`: sólo los nombres que se dan (exactos: un grupo no lleva índice), como cadenas, tal cual, y nunca un archivo.
 */
export type LoEnviadoRepetido = Readonly<Record<string, readonly string[]>>;

export function loEnviadoRepetido(formData: FormData, nombres: readonly string[]): LoEnviadoRepetido {
  const enviado: Record<string, string[]> = {};
  for (const nombre of nombres) enviado[nombre] = formData.getAll(nombre).filter((valor): valor is string => typeof valor === "string");
  return enviado;
}
