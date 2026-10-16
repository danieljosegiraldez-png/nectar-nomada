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
 * Cuántas filas de pasos se leen como mucho: una fila sin tipo corta el recorrido, y esto sólo impide que un envío forjado lo alargue sin fin.
 * **Este módulo no declara el número, lo re-exporta** (R22): es el mismo con el que el servicio de la receta Libre (`validarPasosPlaneados`, tarea 10)
 * rechaza una Libre con más pasos, y vive en `parecido.ts`, puro como éste —un componente de cliente lo importa sin arrastrar Prisma—. Dos
 * declaraciones iguales hoy son dos números distintos mañana: `tests/arquitectura/pasos-planeados-un-solo-camino.test.ts` (tarea 10) cae si vuelve la segunda.
 */
export { MAX_PASOS_PLANEADOS };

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

/**
 * Lo que un selector de recetas dice de cada versión (tarea 5, adjudicación I5): cuántos PASOS tiene si los tiene y, si no, cuántas METAS
 * —las versiones de antes de la 2a no tienen pasos—. Con pasos nunca dice «objetivos»: sus metas son de sus pasos y no del perfil de la receta
 * (`listRecipeVersionsForLot` sólo trae las metas sin paso), y sin nada dice «0 objetivos», no «0 pasos». Los tres selectores —la página del
 * proceso, la ficha del lote (el perfil de tueste) y `roast/new`— rotulan por aquí, para que una receta se llame igual en las tres.
 */
export function resumenDeVersion(v: { _count: { steps: number }; targets: readonly unknown[] }): { n: number; sufijo: "stepsCountSuffix" | "targetsCountSuffix" } {
  return v._count.steps > 0 ? { n: v._count.steps, sufijo: "stepsCountSuffix" } : { n: v.targets.length, sufijo: "targetsCountSuffix" };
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
 * La receta Libre que trae el formulario de abrir un proceso, o `null` si el operario no eligió «Libre» (diseño §5.2).
 *
 * Los pasos llegan como `pasos[0][stepTypeValueId]`, `pasos[0][horasSugeridas]`… porque la cuenta no se sabe de antemano. Se recorren
 * los índices hasta que uno viene sin tipo, en vez de fiarse de un campo de cuenta que un envío truncado dejaría mal
 * (`parseTargetRows`, el mismo criterio). Cada fila lleva sólo los campos que el formulario sabe pedir: lo demás de un `PasoEditable`
 * (rango de temperatura, volteo, humedad, adiciones, fines, metas) es del editor de la tarea 14. Los nombres de campo son los que
 * `PasosPlaneados.tsx` escribe; `tests/arquitectura/pantallas-de-paso.test.ts` ata los dos lados.
 */
export function libreDelFormulario(formData: FormData): LibreDelFormulario | null {
  if (formData.get("processRecipeVersionId") !== OPCION_LIBRE) return null;
  const pasos: PasoEditable[] = [];
  for (let i = 0; i < MAX_PASOS_PLANEADOS; i++) {
    const campo = (nombre: string) => formData.get(`pasos[${i}][${nombre}]`);
    const stepTypeValueId = enBlanco(campo("stepTypeValueId"));
    if (stepTypeValueId === null) break;
    pasos.push({
      stepTypeValueId,
      intencion: enBlanco(campo("intencion")),
      opcional: campo("opcional") === "on",
      horasSugeridas: numeroODeNada(campo("horasSugeridas")),
      estadoFrutoValueId: enBlanco(campo("estadoFrutoValueId")),
      mucilagoObjetivo: numeroODeNada(campo("mucilagoObjetivo")),
      oxigenoValueId: enBlanco(campo("oxigenoValueId")),
      temperaturaValueId: enBlanco(campo("temperaturaValueId")),
      fuenteMicrobianaValueId: enBlanco(campo("fuenteMicrobianaValueId")),
      medioValueId: enBlanco(campo("medioValueId")),
      fisicoValueId: enBlanco(campo("fisicoValueId")),
      // Sin validar a propósito (como todo lo demás de aquí): el `<select>` sólo ofrece los valores de `DryingEnvironment`, y lo que
      // llegue de un envío forjado lo rechaza el servicio.
      modoSecado: enBlanco(campo("modoSecado")) as PasoEditable["modoSecado"],
    });
  }
  return { pasos, motivoDeLibre: enBlanco(formData.get("motivoDeLibre")) };
}
