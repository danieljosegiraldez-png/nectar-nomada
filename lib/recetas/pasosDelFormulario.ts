/**
 * Lo que las pantallas operativas de la receta con pasos leen del formulario y entre sí — Parte 2a, tarea 13 (2026-10-03; vuelta a anclar el 2026-10-04).
 * docs/superpowers/specs/2026-10-02-parte-2a-la-receta-con-pasos-design.md: §4.2–§4.4 (el paso de cada registro), §5.2 (la receta
 * Libre se define antes de ejecutarse) y §5.3 (las lecturas de cierre).
 *
 * **Puro, y por qué.** No importa nada que llegue a la base: lo leen por igual las acciones (`app/actions/traceability.ts`,
 * `bandejasDelSecado.ts`), los componentes de cliente (`ElegirPaso`, `PasosPlaneados`, `AbrirProcesoForm`) y las pruebas herméticas.
 * Es el mismo movimiento que `lib/traceability/horizontesDelFormulario.ts`: la lectura del `FormData` baja a `lib/` para poder
 * probarla, porque de un archivo `"use server"` sólo salen funciones `async` y su lógica no se puede importar. Y los TIPOS de lo que
 * `paraLasPantallas.ts` devuelve para los formularios viven aquí, no allí, porque un componente de cliente no puede importar un VALOR de
 * un módulo que llega a `prisma` (`tests/arquitectura/cliente-sin-prisma.test.ts`).
 *
 * **El rótulo de una versión en los selectores de receta («<n> pasos» o «<n> objetivos», adjudicación I5) NO vive aquí**: lo hace `rotuloDeVersion`
 * (`lib/recetas/rotuloDeVersion.ts`), que la ronda F1 del PR-A (F1-5) dejó hecha y que los tres selectores ya llaman; una segunda cuenta sería un segundo
 * vocabulario (`stepsCountSuffix` no es una clave de los textos) que `tests/recetas/rotuloDeVersion.test.ts` no deja usar.
 *
 * **Nada de esto valida.** Los campos llegan tal cual, o nulos si vienen en blanco: quien decide si un paso es de la receta, si su tipo
 * corresponde, si un eje aplica o si falta un motivo es el servicio (`exigePasoCoherente`, tareas 7 y 8; la autoría de la Libre,
 * tareas 3 y 10). Un número ilegible llega como `NaN`, no como `null`: `NaN` no pasa ninguna comprobación de rango del servicio, y
 * `null` sería «no lo declaró» — la ausencia convertida en un valor que nadie escribió. Un `0` es un `0`: el mucílago que queda de un
 * lavado es 0 (decisión de Daniel del 2026-10-03: lo que QUEDA, con 0 = Lavado y 100 = Honey), nunca una ausencia.
 */
import { MAX_PASOS_PLANEADOS } from "./parecido";
import type { PasoEditable } from "./pasos";
import type { TipoDePaso } from "./vocabulario";

/** El valor del desplegable de receta que significa «Libre»: una receta pequeña que se escribe al abrir (diseño §5.2). No es el id de ninguna versión. */
export const OPCION_LIBRE = "libre";

/**
 * Cuántas filas de pasos admite una Libre: la pantalla desactiva «Añadir paso» al llegar (`PasosPlaneados`) y el servicio rechaza más con `libre_demasiados_pasos`.
 * **Este módulo no declara el número, lo re-exporta** (R22): es el mismo con el que el servicio de la receta Libre (`validarPasosPlaneados`, tarea 10)
 * rechaza una Libre con más pasos, y vive en `parecido.ts`, puro como éste —un componente de cliente lo importa sin arrastrar Prisma—. Dos
 * declaraciones iguales hoy son dos números distintos mañana: `tests/arquitectura/pasos-planeados-un-solo-camino.test.ts` (tarea 10) cae si vuelve la segunda.
 */
export { MAX_PASOS_PLANEADOS };

/**
 * Cuántos ÍNDICES de fila se recorren como mucho (AUD-1, hallazgo 4): el doble del tope. La pantalla numera sus filas de 0 a n-1 sin huecos, así que un formulario de verdad
 * nunca llega a esto; sirve para que un envío forjado —con miles de filas o con una fila en el índice 10 000 000— cueste una cota y no lo que traiga. Deja sitio para filas
 * vacías de en medio sin gastar el tope de filas: lo que cuenta contra `MAX_PASOS_PLANEADOS` son las filas que SE LEEN, no los índices.
 */
const INDICES_QUE_SE_RECORREN = 2 * MAX_PASOS_PLANEADOS;

/** Un paso de la receta del proceso que un formulario puede ofrecer. */
export interface PasoParaElegir {
  stepId: string;
  seq: number;
  tipo: TipoDePaso;
  intencion: string | null;
  opcional: boolean;
  /** Cuántos registros del hilo del proceso ya lo cumplen (puede ser más de uno: un paso se repite). */
  hechos: number;
  /** Viene DESPUÉS del último paso cumplido (diseño §4.3): lo que el avance propone. */
  pendiente: boolean;
}

/** Un tipo de paso del catálogo `tipo_paso`, con el id que el servicio espera en `stepTypeValueId`. */
export interface TipoParaDeclarar {
  id: string;
  tipo: TipoDePaso;
}

/** Lo que un formulario de registro necesita para elegir el paso de su registro. */
export interface PasosParaElegir {
  /** `false`: el proceso que cubre al lote vive en un lote que quien mira no puede ver (R7): sus pasos no se enseñan. */
  visible: boolean;
  /** La receta del proceso abierto tiene pasos. Con `true` y sin paso elegido, el registro es una desviación y pide motivo (§4.4). */
  recetaTienePasos: boolean;
  /** Los pasos que ESTE registro puede cumplir (§4.1), en orden de `seq`. */
  pasos: readonly PasoParaElegir[];
  /**
   * Los tipos que este registro puede declarar sin paso (§4.1), en el orden de la tabla. **Sólo los trae una fermentación**, que es la única corrida
   * cuyo formulario declara su tipo: un secado sólo cumple «drying» y no lo declara, un manejo de fermentación declara el de su desplegable, y el
   * manejo del proceso toma los suyos de `opcionesParaProceso` (tarea 8). Para esos tres viene `[]`: no hay código muerto que lea otro vocabulario.
   */
  tipos: readonly TipoParaDeclarar[];
}

export interface OpcionDeCatalogo {
  id: string;
  label: string;
}

/** Los ejes de un paso que son un valor de catálogo (diseño §3). */
export type EjeDeCatalogo = "estadoFruto" | "oxigeno" | "temperatura" | "fuenteMicrobiana" | "medio" | "fisico";

/** Los vocabularios que el formulario de la receta Libre ofrece. */
export interface OpcionesParaPlanear {
  tipos: readonly TipoParaDeclarar[];
  ejes: Readonly<Record<EjeDeCatalogo, readonly OpcionDeCatalogo[]>>;
}

/**
 * El paso que se ofrece ya elegido: el primer pendiente, que es el que el avance propone (§4.3). `null` si nada queda pendiente —hay
 * que repetir un paso o declarar la desviación—.
 */
export function propuestoEntre(pasos: readonly PasoParaElegir[]): string | null {
  return pasos.find((p) => p.pendiente)?.stepId ?? null;
}

/**
 * Sólo los pasos de un tipo. Un manejo DENTRO de una fermentación (inoculación o adición) cumple un paso de su propio tipo y no del
 * otro (`recordFermentationIntervention`, tarea 7), así que el formulario filtra por el tipo que el operario elija. No ofrece
 * declarar otro tipo: el tipo del manejo es el que eligió.
 */
export function pasosDelTipo(datos: PasosParaElegir, tipo: string): PasosParaElegir {
  return { ...datos, pasos: datos.pasos.filter((p) => p.tipo === tipo), tipos: [] };
}

const enBlanco = (valor: FormDataEntryValue | null): string | null => {
  const texto = typeof valor === "string" ? valor.trim() : "";
  return texto.length > 0 ? texto : null;
};

const numeroODeNada = (valor: FormDataEntryValue | null): number | null => {
  const texto = enBlanco(valor);
  return texto === null ? null : Number(texto);
};

/** El paso, el tipo y el motivo que un formulario de registro manda (diseño §4.2 y §4.4). */
export interface CamposDePaso {
  recipeStepId: string | null;
  stepTypeValueId: string | null;
  motivoDesviacion: string | null;
}

export function camposDePaso(formData: FormData): CamposDePaso {
  return {
    recipeStepId: enBlanco(formData.get("recipeStepId")),
    stepTypeValueId: enBlanco(formData.get("stepTypeValueId")),
    motivoDesviacion: enBlanco(formData.get("motivoDesviacion")),
  };
}

/** Las lecturas que el operario marcó como «las que motivaron el cierre» (diseño §5.3): sin blancos y sin repetir. */
export function lecturasDelFormulario(formData: FormData): string[] {
  const marcadas = formData.getAll("lecturasDeCierre").map(enBlanco).filter((id): id is string => id !== null);
  return [...new Set(marcadas)];
}

export interface LibreDelFormulario {
  pasos: PasoEditable[];
  motivoDeLibre: string | null;
}

/**
 * La fila `i` de los pasos de la Libre, o `null` si está VACÍA DEL TODO: sin tipo, sin horas, sin intención, sin ninguno de los ejes y sin «opcional». Una fila con CUALQUIER
 * otra cosa escrita no es vacía aunque no tenga tipo: llega con el tipo en blanco (`""`) y es el servicio quien la rechaza (`tipo_de_paso_desconocido`), en vez de que
 * desaparezca. Un `0` de mucílago, un número ilegible (`NaN`) o la casilla «opcional» marcada cuentan como escritos.
 */
function filaDeLaLibre(formData: FormData, i: number): PasoEditable | null {
  const campo = (nombre: string) => formData.get(`pasos[${i}][${nombre}]`);
  const stepTypeValueId = enBlanco(campo("stepTypeValueId"));
  const intencion = enBlanco(campo("intencion"));
  const opcional = campo("opcional") === "on";
  const horasSugeridas = numeroODeNada(campo("horasSugeridas"));
  const estadoFrutoValueId = enBlanco(campo("estadoFrutoValueId"));
  const mucilagoObjetivo = numeroODeNada(campo("mucilagoObjetivo"));
  const oxigenoValueId = enBlanco(campo("oxigenoValueId"));
  const temperaturaValueId = enBlanco(campo("temperaturaValueId"));
  const fuenteMicrobianaValueId = enBlanco(campo("fuenteMicrobianaValueId"));
  const medioValueId = enBlanco(campo("medioValueId"));
  const fisicoValueId = enBlanco(campo("fisicoValueId"));
  // Sin validar a propósito (como todo lo demás de aquí): el `<select>` sólo ofrece los valores de `DryingEnvironment`, y lo que llegue de un envío forjado lo rechaza el servicio
  // (`validarPaso`, que desde AUD-1 hallazgo 6 SÍ lo mira: `valor_de_otro_catalogo`).
  const modoSecado = enBlanco(campo("modoSecado")) as PasoEditable["modoSecado"];
  const vacia =
    stepTypeValueId === null && intencion === null && !opcional && horasSugeridas === null && estadoFrutoValueId === null && mucilagoObjetivo === null &&
    oxigenoValueId === null && temperaturaValueId === null && fuenteMicrobianaValueId === null && medioValueId === null && fisicoValueId === null && modoSecado === null;
  if (vacia) return null;
  return {
    stepTypeValueId: stepTypeValueId ?? "",
    intencion,
    opcional,
    horasSugeridas,
    estadoFrutoValueId,
    mucilagoObjetivo,
    oxigenoValueId,
    temperaturaValueId,
    fuenteMicrobianaValueId,
    medioValueId,
    fisicoValueId,
    modoSecado,
  };
}

/**
 * La receta Libre que trae el formulario de abrir un proceso, o `null` si el operario no eligió «Libre» (diseño §5.2).
 *
 * Los pasos llegan como `pasos[0][stepTypeValueId]`, `pasos[0][horasSugeridas]`… porque la cuenta no se sabe de antemano. Se recorren los índices (hasta
 * `INDICES_QUE_SE_RECORREN`), en vez de fiarse de un campo de cuenta que un envío truncado dejaría mal (`parseTargetRows`, el mismo criterio). Cada fila lleva sólo los campos que el
 * formulario sabe pedir: lo demás de un `PasoEditable` (rango de temperatura, volteo, humedad, adiciones, fines, metas) es del editor de la tarea 14. Los nombres de campo son los que
 * `PasosPlaneados.tsx` escribe; `tests/arquitectura/pantallas-de-paso.test.ts` ata los dos lados.
 *
 * **Nada desaparece sin aviso** (AUD-1, hallazgo 4). Antes el recorrido paraba en la primera fila sin tipo y en `MAX_PASOS_PLANEADOS`: lo que venía después se perdía sin
 * decirlo, y `libre_demasiados_pasos` no se alcanzaba nunca desde la pantalla. Ahora sólo se salta una fila vacía del todo (`filaDeLaLibre`); una fila con algo escrito y sin tipo llega
 * al servicio y cae por `tipo_de_paso_desconocido`; y el recorrido lee hasta UNA fila más que el tope, que es lo que hace falta para que el servicio diga `libre_demasiados_pasos`.
 */
export function libreDelFormulario(formData: FormData): LibreDelFormulario | null {
  if (formData.get("processRecipeVersionId") !== OPCION_LIBRE) return null;
  const pasos: PasoEditable[] = [];
  for (let i = 0; i < INDICES_QUE_SE_RECORREN && pasos.length <= MAX_PASOS_PLANEADOS; i++) {
    const fila = filaDeLaLibre(formData, i);
    if (fila !== null) pasos.push(fila);
  }
  return { pasos, motivoDeLibre: enBlanco(formData.get("motivoDeLibre")) };
}
