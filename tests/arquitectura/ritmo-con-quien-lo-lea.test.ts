import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * **Una función que calcula la cola de trabajo tiene que tener quien la pinte.**
 *
 * ## El hueco que lo motiva, medido el 2026-09-27
 *
 * `lib/traceability/ritmo.ts` se escribió el 2026-09-13 tras una auditoría de Daniel sobre la
 * pantalla de lotes —su frase está en la cabecera de ese archivo: «la lista es una cola de trabajo,
 * no un inventario»—. Calcula tres cosas que nadie más calcula: si un lote **va tarde**, cuántas
 * **lecturas debe** por su ritmo declarado, y un **puntaje de urgencia** para ordenar.
 *
 * Dos semanas después, buscando sus dos símbolos exportados en todo el repositorio, los únicos
 * resultados estaban en `tests/traceability/ritmo.test.ts`. **La cola estaba calculada, probada, y
 * sin pintar en ninguna pantalla.** Nada se rompió: simplemente el trabajo no llegó a nadie, y
 * ninguna compuerta podía notarlo porque sus pruebas pasaban.
 *
 * ## Por qué un guardia y no una promesa
 *
 * Es el mismo patrón que `campos-con-dos-puertas`: un cálculo que existe y una puerta que no se
 * cerró. La diferencia es que aquí no hay pérdida de dato, hay **trabajo invisible** — y eso no se
 * nota nunca solo, porque no produce ningún síntoma.
 *
 * ## Su límite, dicho
 *
 * Comprueba que EXISTE un consumidor fuera de `tests/`, no que lo use bien. Que el estado y el orden
 * de la cola sean correctos lo sostienen las pruebas de `tests/beneficio/colaDeSecado.test.ts`.
 */

/** Los símbolos que no deben quedarse sin consumidor, y por qué importa cada uno. */
const CALCULOS_SIN_LOS_QUE_LA_COLA_NO_EXISTE = [
  { modulo: "traceability/ritmo", simbolo: "estadoDeRitmo", quePasaSiNadieLoLlama: "nadie sabe si un lote va tarde ni cuántas lecturas debe" },
  { modulo: "traceability/ritmo", simbolo: "puntajeDeUrgencia", quePasaSiNadieLoLlama: "la cola no se puede ordenar por urgencia" },
  // **Añadido el 2026-09-30, porque la enfermedad volvió el mismo día.** La tanda de volteo se
  // fusionó con su servicio, su migración y sus pruebas — y NINGUNA pantalla la llamaba: el
  // operario no podía registrar una tanda. Exactamente lo que este guardia existe para impedir,
  // en la pieza de al lado, y no lo vio porque sólo miraba `ritmo.ts`.
  { modulo: "traceability/drying", simbolo: "registrarTandaDeVolteo", quePasaSiNadieLoLlama: "el operario no puede registrar que revolvió varias unidades de una pasada" },
  // **Añadido el 2026-10-16 (Parte 2a, tarea 13, Ruling T12-INV).** Los avisos de recepción se calculan al leer (tarea 12) y no se guardan: si ninguna puerta
  // importa la función, la receta que pide una banda de Brix a la llegada —o que no la declara— no avisa de nada y nadie lo nota. El módulo se nombra como lo
  // escribe su única puerta (`lib/recetas/paraLasPantallas.ts`, que está en el mismo directorio: «./recepcion»); que sea la ÚNICA lo fija
  // `avisos-de-recepcion-por-una-puerta`, y éste fija la otra mitad: que sea una.
  { modulo: "./recepcion", simbolo: "avisosDeRecepcion", quePasaSiNadieLoLlama: "la receta pide una banda de Brix a la recepción, o no la declara, y nadie lo dice: el aviso se calcula y no llega a ninguna puerta" },
  // **Añadido el 2026-10-19 (Parte 2a, tarea 13, commit 4: las pantallas), por la misma razón que las de arriba.** La receta con pasos calcula qué paso sigue,
  // qué lecturas se pueden marcar al cerrar, qué avisos de recepción hay y con qué receta publicada coincide una Libre; si ninguna pantalla lo pide, el
  // operario registra todo como desviación, no puede marcar lo que motivó un cierre, no se entera de una recepción fuera de la banda y abrir un proceso
  // exige una receta que nadie puede escribir. Ninguna otra compuerta lo notaría: sus pruebas pasan. Los cuatro de `paraLasPantallas.ts`, que entró en el
  // commit 1 de la tarea y no tenía pantalla hasta éste (por eso no pudieron entrar antes sin poner este guardia en rojo):
  { modulo: "recetas/paraLasPantallas", simbolo: "pasosParaElegir", quePasaSiNadieLoLlama: "los formularios de empezar y de registrar no ofrecen los pasos de la receta: todo registro bajo una receta con pasos saldría como desviación" },
  { modulo: "recetas/paraLasPantallas", simbolo: "opcionesParaPlanear", quePasaSiNadieLoLlama: "la receta Libre no se puede escribir: abrir un proceso exige receta y «Libre» sería una opción sin pasos" },
  { modulo: "recetas/paraLasPantallas", simbolo: "lecturasParaMarcar", quePasaSiNadieLoLlama: "el operario no puede marcar las lecturas que motivaron el cierre: la receta nunca aprende un fin" },
  { modulo: "recetas/paraLasPantallas", simbolo: "avisosParaLaPagina", quePasaSiNadieLoLlama: "la página del proceso no dice qué recepciones caen fuera de lo que la receta pide a la llegada" },
  // Los dos que `paraLasPantallas.ts` y la acción de abrir consumen dentro de `lib/recetas`, con la ruta con que los importan (`./avance`, `recetas/libre`): ése es el texto que se busca.
  { modulo: "./avance", simbolo: "avanceDelProceso", quePasaSiNadieLoLlama: "nadie propone el siguiente paso de la receta: el avance está calculado y probado y no llega a ninguna pantalla" },
  { modulo: "recetas/libre", simbolo: "parecidoDeLaLibre", quePasaSiNadieLoLlama: "el rechazo de una Libre parecida a una publicada no dice CUÁL: el operario no sabe qué receta usar en su lugar" },
  // **Añadido el 2026-10-24 (Parte 2a, tarea 13, commit 5), cuando las tareas 10 y 11 dejaron la pantalla de lo suyo a ésta.** La tarea 11 calcula, guarda y
  // convierte, y dijo que no pinta nada; si ninguna pantalla lo pide, el operario no puede marcar lo que motivó un manejo ni convertir su Libre, y ninguna otra
  // compuerta lo notaría: sus pruebas pasan.
  { modulo: "recetas/convertir", simbolo: "convertirLibre", quePasaSiNadieLoLlama: "una receta Libre terminada por humedad no se puede convertir en receta: lo que la ejecución enseñó se pierde" },
  { modulo: "recetas/convertir", simbolo: "puedeConvertirLibre", quePasaSiNadieLoLlama: "la oferta de convertir se pintaría a quien el servicio va a rechazar, o a nadie" },
  { modulo: "recetas/lecturasDeCierre", simbolo: "marcarLecturasDeCierre", quePasaSiNadieLoLlama: "terminar una corrida o registrar un manejo ignora las lecturas que el operario marcó" },
] as const;

/**
 * Los archivos que IMPORTAN ese símbolo desde `ritmo.ts`.
 *
 * **Se mira el import y no el nombre, y eso lo enseñó un flip-test fallido** (2026-09-27). La primera
 * versión de este guardia buscaba el nombre del símbolo en `lib`, `app` y `scripts`. Mutando la cola
 * para que NO usara `ritmo.ts` —dejando dos constantes locales con los mismos nombres— el guardia
 * siguió en verde: encontraba los nombres, que era lo único que medía. Un comentario que los
 * mencionara habría bastado igual.
 *
 * Exigir el import cierra las dos: una constante local no importa nada, y un comentario tampoco.
 */
function consumidoresDe(modulo: string, simbolo: string): string[] {
  let archivos: string[];
  try {
    archivos = execFileSync("git", ["grep", "-l", "-F", modulo, "--", "lib", "app", "scripts"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter((f) => f.length > 0 && !f.endsWith(`lib/${modulo}.ts`));
  } catch {
    // `git grep` sale con 1 cuando no encuentra nada, y eso aquí es el fallo que se busca.
    return [];
  }

  return archivos.filter((archivo) => {
    const fuente = readFileSync(archivo, "utf8");
    // La línea de import que trae el símbolo, sin contar un `import type`: un tipo no llama a nada.
    const lineas = fuente.split("\n").filter((l) => l.includes(modulo) && l.includes("import"));
    return lineas.some((l) => {
      const soloTipos = /import\s+type\s*\{/.test(l);
      const traeElSimbolo = new RegExp(`(^|[{,\\s])${simbolo}\\s*(,|\\}|$)`).test(l);
      const comoTipo = new RegExp(`type\\s+${simbolo}\\b`).test(l);
      return traeElSimbolo && !soloTipos && !comoTipo;
    });
  });
}

describe("el ritmo de la cola tiene quien lo lea", () => {
  /**
   * El control positivo, sin el cual este guardia no valdría nada: si el `git grep` no encuentra un
   * símbolo que SÍ está, la prueba pasaría en verde midiendo el vacío. Se busca uno que el propio
   * archivo del ritmo exporta y que este guardia cita, así que tiene que aparecer.
   */
  it("el buscador encuentra el archivo que define el símbolo", () => {
    const enElRepositorio = execFileSync("git", ["grep", "-l", "-F", "estadoDeRitmo", "--", "lib"], {
      encoding: "utf8",
    })
      .split("\n")
      .filter((f) => f.length > 0);
    expect(enElRepositorio, "el buscador no ve ni el archivo que define el símbolo").toContain(
      "lib/traceability/ritmo.ts",
    );
  });

  for (const { modulo, simbolo, quePasaSiNadieLoLlama } of CALCULOS_SIN_LOS_QUE_LA_COLA_NO_EXISTE) {
    it(`${simbolo} se usa fuera de sus pruebas`, () => {
      const consumidores = consumidoresDe(modulo, simbolo);
      expect(
        consumidores,
        `${simbolo} sólo lo llaman sus pruebas: ${quePasaSiNadieLoLlama}`,
      ).not.toEqual([]);
    });
  }
});
