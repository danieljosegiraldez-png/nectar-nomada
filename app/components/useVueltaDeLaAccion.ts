"use client";

import { useState } from "react";

/**
 * Cuántas respuestas de su acción lleva un formulario: cambia con CADA una, aunque traiga lo mismo que la anterior. Es la `key` del `<form>`, y es la
 * otra mitad de `loEnviado` (`lib/formularios/loEnviado.ts`): ése devuelve lo que el operario mandó, y esto hace que se vea.
 *
 * **Por qué hace falta remontar el `<form>`, y no basta con pintar lo enviado como `defaultValue`.** Medido en el código de `react-dom` 19.2.8, no supuesto:
 *
 * - Al enviar, React pide el reinicio del `<form>` (`requestFormReset`) dentro de la misma transición que la acción, y lo ejecuta —`form.reset()` nativo—
 *   al final de la fase de mutación del commit en que llega la respuesta (`recursivelyResetForms`, tras aplicar los cambios de cada campo).
 * - Un `<textarea>` o un `<input>` no controlado sí sobrevive con un `defaultValue` nuevo: React lo escribe en el DOM antes del reinicio. Salvo un
 *   `type="number"` que tenga el foco (`setDefaultValue` no lo toca), que es justo el campo de la humedad si se envía con Enter.
 * - Un `<select>` no controlado NO: React sólo aplica su `defaultValue` al montarlo (`updateOptions(…, true)` en el alta; en una actualización, sólo si
 *   cambia `multiple`). El reinicio lo devuelve a la opción del primer render.
 * - Uno CONTROLADO tampoco: React marca la opción con `selected` pero nunca `defaultSelected`, y el reinicio deja la primera opción —«— Elegir —»—
 *   mientras el estado de React sigue diciendo otra cosa. Lo mismo una casilla controlada (`defaultChecked` sólo se fija al montar). Y no se repara
 *   solo: el reinicio no avisa al estado, así que el DOM sigue en blanco hasta que el dueño de ese estado se repinta por otra causa (React vuelve a
 *   escribir entonces el valor controlado), y reenviar sin tocar nada manda el valor reiniciado. **Confirmado en el navegador el 2026-12-10**, sobre
 *   `main`: tras un rechazo, el desplegable de receta, el tipo de paso y el mucílago de la fila volvieron a su primera opción, y cambiaron ocho de los
 *   catorce campos de una Libre de una fila; con la `key`, ninguno de los 29 de una Libre de tres. O sea que el desplegable de receta y los de cada fila de la Libre, que T13
 *   hizo controlados para sobrevivir a un rechazo, quedaban en blanco igual.
 * - Con una `key` nueva el `<form>` es OTRO: el viejo se desmonta con su reinicio pendiente, y el nuevo nace sin él (la marca de reinicio sólo la pone
 *   el `<form>` que se envió, al repintarse). Así nada se reinicia, y cada campo nace con lo enviado: los no controlados por su `defaultValue`, y el
 *   estado de React por su valor inicial.
 *
 * **Y por qué una cuenta y no lo enviado mismo como `key`.** Reenviar sin cambiar nada y ser rechazado igual trae lo mismo: con esa `key` el `<form>` no
 * se remontaría, se reiniciaría, y los desplegables controlados quedarían en blanco. Cada respuesta es un objeto nuevo, y eso es lo que se cuenta. Un
 * éxito no cambia nada respecto a antes: la acción redirige (o devuelve su estado de siempre) y el formulario se va o se repinta como hoy.
 *
 * Es el patrón de React para «guardar algo del render anterior» (un `setState` condicionado durante el render): el render se repite al momento, antes de
 * llegar al DOM, con la vuelta nueva.
 */
export function useVueltaDeLaAccion(estado: unknown): number {
  const [visto, setVisto] = useState(estado);
  const [vuelta, setVuelta] = useState(0);
  if (visto !== estado) {
    setVisto(estado);
    setVuelta(vuelta + 1);
  }
  return vuelta;
}
