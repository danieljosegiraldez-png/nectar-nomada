/** El archivo del servicio de autorización, relativo a la raíz del proyecto. */
export declare const SERVICIO: string;
/** Las tres puertas del servicio por las que pasa toda autorización. */
export declare const RAICES: readonly string[];
/** Las acciones que sólo miran: `view` y `export`. */
export declare const ACCIONES_DE_LECTURA: readonly string[];
/** `archivo:nombre`, la clave con que se identifica una unidad. */
export declare function clave(archivo: string, nombre: string): string;

export interface Autorizacion {
  /** quién llama a quién, por símbolo resuelto, con claves relativas. */
  readonly aristas: Map<string, Set<string>>;
  /** las claves de las tres puertas del servicio. */
  readonly puertas: Set<string>;
  /** cierre transitivo: quién alcanza una puerta, directa o por saltos. */
  readonly autorizan: Set<string>;
  /**
   * Qué permisos (`resourceType` del tercer argumento de `can`) exige cada
   * unidad, propios o heredados del envoltorio que llama.
   */
  readonly recursos: Map<string, Set<string>>;
  /**
   * Lo que cada función deja exigido cuando sale bien, `"recurso:acción"`,
   * siguiendo la acción por los parámetros. `?` es lo que no se pudo leer.
   */
  readonly permisos: Map<string, Set<string>>;
  /** El recorrido punto a punto (`flujo.mjs`): sólo lo lee la compuerta. */
  readonly flujo: { readonly aristas: ReadonlyMap<string, ReadonlySet<string>> };
  /** Unidades que el navegador puede invocar: exports de `"use server"` y de un `route.ts`. */
  readonly entradas: Set<string>;
  readonly archivos: number;
  readonly llamadas: number;
  readonly resueltas: number;
}

/**
 * Construye un `ts.Program` con comprobador de tipos y resuelve cada llamada
 * hasta la declaración real de su símbolo. **Cuesta ~16-23 s y ~1,8 GB** sobre
 * este árbol, medido el 2026-10-04.
 */
export declare function autorizacionPorSimbolo(opciones?: {
  raiz?: string;
  servicio?: string;
  raices?: readonly string[];
}): Autorizacion;

/**
 * Las operaciones que escriben en un modelo de `gobierna` llegando a la escritura
 * sin una acción de escritura garantizada (ficha 005). `camino` sube desde la
 * operación hasta la unidad en la que nadie cubre.
 */
/** La unidad y todo lo que desde ella se llama. */
export declare function alcanzadas(aristas: ReadonlyMap<string, ReadonlySet<string>>, desde: string): string[];

export declare function escriturasSinPermisoDeEscritura(opciones: {
  filas: readonly import("./analizar.mjs").Fila[];
  S: Autorizacion;
  permiso: string;
  gobierna: readonly string[];
  /** Qué acción cuenta como escritura; por omisión, la que no es de lectura. */
  deEscritura?: (accion: string) => boolean;
}): { operacion: string; camino: string[] }[];
