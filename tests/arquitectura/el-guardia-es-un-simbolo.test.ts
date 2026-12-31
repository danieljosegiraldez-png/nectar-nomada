/**
 * **El guardia es un SÍMBOLO, no un nombre.** `PENDING_IMPLEMENTATIONS/007`,
 * escalón 2 — decisión de Daniel del 2026-10-04.
 *
 * **Qué cierra.** `analizar.mjs` reconoce un guardia por convención de nombre, y
 * la ficha dice el precio: *«una función que no hace nada con ese nombre cuenta
 * como guardia»*. Esto resuelve cada llamada hasta la **declaración real** de su
 * símbolo —siguiendo los alias de `import`— y comprueba que toda operación que
 * la convención llama «guardia directo» **alcance de verdad** el servicio de
 * autorización.
 *
 * **No sustituye la clasificación: la verifica.** La allowlist y las tres
 * compuertas se apoyan en las clases de `analizar.mjs`; cambiarlas de substrato
 * sería otro cambio con otra discusión. Esta compuerta sólo falla cuando la
 * convención **miente**.
 *
 * **El coste, medido el 2026-10-04 y no supuesto** —era la decisión que la ficha
 * dejaba al dueño—: `~16-23 s` y `~1,8 GB`, con las **19.996** llamadas del árbol
 * resueltas al **100 %**. Tres mediciones del mismo número diferían 25×: 8 s
 * medía un solo archivo, 208 s medía bajo presión de memoria. La buena es ésta,
 * en proceso limpio.
 *
 * Hermético: lee el árbol, no la base.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { analizar } from "../../scripts/inventario/analizar.mjs";
import { modelosDelEsquema } from "../../scripts/inventario/esquema.mjs";
import { alcanzadas, autorizacionPorSimbolo, clave, escriturasSinPermisoDeEscritura } from "../../scripts/inventario/simbolos.mjs";
import declaracion from "../../docs/arquitectura/permiso-por-dominio.json";

const RAIZ = new URL("../..", import.meta.url).pathname.replace(/\/$/, "");
const IGNORA = /node_modules|\.next|generated|\.git/;

function archivos(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(join(RAIZ, dir))) {
    const rel = `${dir}/${e}`;
    if (IGNORA.test(rel)) continue;
    if (statSync(join(RAIZ, rel)).isDirectory()) archivos(rel, out);
    else if (/\.tsx?$/.test(rel)) out.push(rel);
  }
  return out;
}

const rutas = [...archivos("app"), ...archivos("lib")];
const fuentes = new Map(rutas.map((f) => [f, readFileSync(join(RAIZ, f), "utf8")]));
const filas = analizar(fuentes, modelosDelEsquema(readFileSync(join(RAIZ, "prisma/schema.prisma"), "utf8")));
const S = autorizacionPorSimbolo({ raiz: RAIZ });
const k = (f: { archivo: string; nombre: string }) => clave(f.archivo, f.nombre);

/** Toda clave que el grafo conoce, como origen o como destino de una llamada. */
const conocidas = new Set<string>([...S.aristas.keys(), ...[...S.aristas.values()].flatMap((v) => [...v])]);

describe("el guardia se resuelve hasta su símbolo", () => {
  /**
   * **La fila patrón, y va primero.** Las dos mitades se identifican por
   * `archivo:nombre`, y los nombres los calculan DOS funciones distintas:
   * `unidades()` en `analizar.mjs` y `unidadDe()` en `simbolos.mjs`. Si
   * divergen, el cruce da cero y el verde de abajo no significa nada.
   */
  it("las claves de los dos lados casan", () => {
    const casan = filas.filter((f) => S.aristas.has(k(f))).length;
    expect(filas.length, "el inventario no puede salir vacío").toBeGreaterThan(100);
    expect(
      casan,
      `sólo ${casan} de ${filas.length} claves existen en el grafo: ` +
        "unidades() y unidadDe() divergieron y nada de este archivo mide"
    ).toBe(filas.length);
  });

  /**
   * El control de las puertas del navegador: si `"use server"` dejara de
   * reconocerse, la regla de la acción se volvería más permisiva sin ponerse roja.
   */
  it("las acciones de servidor se reconocen como invocables", () => {
    expect(S.entradas.has("app/actions/bandejasDelSecado.ts:bajarBandejaAction")).toBe(true);
    expect(S.entradas.has("lib/traceability/drying.ts:endDryingRun")).toBe(false);
  });

  it("la resolución alcanza el 100 % de las llamadas, o no sabemos qué no vio", () => {
    expect(S.llamadas).toBeGreaterThan(1000);
    expect(S.resueltas, `${S.llamadas - S.resueltas} llamadas sin resolver`).toBe(S.llamadas);
  });

  /**
   * **El defecto que este escalón existe para cerrar.** Hoy sale 0, y eso es un
   * hecho medido, no una esperanza: las 396 operaciones que la convención llama
   * «guardia directo» alcanzan todas el servicio de autorización.
   *
   * Si alguna aparece, lo que hay es un nombre que promete y no cumple: una
   * función llamada `require…Access` que no llega al servicio. Eso no se
   * justifica en la allowlist — se arregla.
   */
  it("ninguna operación es «guardia directo» por el nombre sin alcanzar el servicio", () => {
    const directas = filas.filter((f) => f.clase === "guardia directo");
    expect(directas.length, "sin «guardia directo» no hay nada que verificar").toBeGreaterThan(50);
    const mienten = directas.filter((f) => !S.autorizan.has(k(f))).map(k);
    expect(
      mienten,
      "la convención de nombres las cuenta como guardia y el comprobador de tipos dice " +
        "que no alcanzan lib/rbac/service.ts. Un nombre que promete y no cumple se arregla, " +
        "no se justifica en la allowlist."
    ).toEqual([]);
  });

  /**
   * **La inversa NO es un fallo, y se fija como hecho.** Son operaciones que
   * autorizan de verdad y la convención no ve, así que alguien tuvo que
   * justificarlas a mano. Medido el 2026-10-04: **dos**, y sus propias razones
   * en la allowlist dicen por qué —«que el detector no reconoce porque está a
   * dos saltos», «el detector no lo reconoce como guardia»—. El comprobador de
   * tipos sostiene ahora esas dos frases.
   *
   * **Desde la tarea 11 de la Parte 2a (2026-10-14) son TRES.** La tercera es
   * `cerrarCorridaEnTransaccion` (`lib/traceability/drying.ts`): recibe principal y no
   * nombra ningún guardia, pero llama a `marcarLecturasDeCierre`, que llama a
   * `exigeVerLosLotes`, que llama a `requireLotAccess` (R5: `view` sobre el lote de cada
   * lectura que no es el de la corrida). Estáticamente alcanza el servicio de
   * autorización; en una corrida todas las lecturas candidatas son del lote que ya
   * autorizó su puerta, así que ese `view` no se ejerce ahí. Su clase no cambia (sigue
   * «recibe principal, sin guardia visible», con su razón en el allowlist) y la
   * justificación a mano ya existía: esta prueba sólo registra el hecho.
   *
   * **Desde el 2026-12-10 son CUATRO.** La cuarta es `escribeRecetasEnAlguna`
   * (`lib/traceability/processTargets.ts`), la pregunta de la entrada «Recetas» del
   * menú: recibe principal, no nombra ningún guardia y llega al servicio por
   * `puedeAutoriaDeReceta` → `exigeAutoriaDeReceta` → `can()`, que es justo lo que
   * decide su booleano. Su razón está en el allowlist.
   *
   * Si el número crece, la convención se está quedando atrás y conviene saberlo;
   * si baja, alguien las acercó al servicio. Las tres puertas se excluyen porque
   * «alcanzar» es trivial para ellas.
   */
  it("y las que autorizan sin que el nombre lo vea están contadas", () => {
    const sinClase = filas.filter((f) => !f.clase.startsWith("guardia"));
    const callan = sinClase.filter((f) => S.autorizan.has(k(f)) && !S.puertas.has(k(f))).map(k);
    expect(callan.sort()).toEqual([
      "lib/equipos/bandejas.ts:registrarBandejas",
      "lib/equipos/modosDeInstrumento.ts:declararModoDeInstrumento",
      "lib/traceability/drying.ts:cerrarCorridaEnTransaccion",
      "lib/traceability/processTargets.ts:escribeRecetasEnAlguna",
    ]);
  });

  /**
   * **Lo que la convención no podía distinguir y el símbolo sí**, los tres casos
   * medidos el 2026-10-04. Los `exige*` son el ejemplo bueno: hay **50** en el
   * árbol y la mayoría son **validadores**, así que meterlos en la convención
   * habría marcado 36 operaciones como guardadas por la fuerza de un validador
   * de fechas. Con símbolos no hay nada que enumerar.
   */
  it.each([
    ["un guardia en español llega al servicio", "lib/equipos/equipos.ts:exigePermiso", true],
    ["y otro también", "lib/traceability/entregasDeCosecha.ts:exigePoderAnotar", true],
    ["un validador con el mismo prefijo NO", "lib/traceability/ritmo.ts:exigeFecha", false],
    ["y el homónimo de can() tampoco", "lib/rbac/resolve.ts:can", false],
  ])("%s", (_etiqueta, llave, esperado) => {
    // **El control de existencia, y hace falta.** La primera versión de este caso
    // puso `exigeFecha` en `intervenciones.ts` cuando vive en `ritmo.ts`, y pasó
    // en verde: una aserción de «no autoriza» sobre una clave que NO EXISTE da
    // `false` por el motivo equivocado. Sin esta línea, un error de ruta se lee
    // como un guardia que discrimina.
    expect(conocidas.has(llave), `${llave} no existe en el grafo: la aserción no mide`).toBe(true);
    expect(S.autorizan.has(llave)).toBe(esperado);
  });
});


/**
 * **¿Es el guardia EL DEBIDO?** `PENDING_IMPLEMENTATIONS/005`, la propiedad que
 * le quedaba — decisión de Daniel del 2026-10-04.
 *
 * El escalón 2 de la 007 cierra que **haya** un guardia de verdad. Esto cierra
 * otra cosa: que el permiso que exige **corresponda al dato que toca**. La 005
 * dice que eso *«no lo da ningún inventario, porque no es una forma que se pueda
 * reconocer — hay que decir, por dominio, qué permiso corresponde a qué dato, y
 * comprobarlo»*. La declaración está en
 * `docs/arquitectura/permiso-por-dominio.json`; esto la comprueba.
 *
 * **Por qué vive en ESTE archivo y no en el suyo.** Un `ts.Program` cuesta ~1,8 GB
 * y ~20 s, y esta máquina tiene un OOM registrado en `CLAUDE.md` de un día en que
 * dos pasos cayeron con el mismo 134. Dos archivos de prueba serían dos Programs
 * en dos trabajadores de vitest a la vez. Comparten el de arriba a propósito.
 *
 * **Y la 005 rechazó un token universal para todo Prisma** —el `AuthzContext`, en
 * compuerta 2, «el coste no vale la garantía»—. Esto es la otra vía que ella misma
 * sugiere: por dominio, empezando por el de más consecuencia, que es el lote.
 */
/**
 * **Se recorren TODOS los dominios.** Hasta el 2026-10-11 esto leía sólo
 * `declaracion.dominios[0]`, y el JSON decía que añadir un dominio «no toca la
 * compuerta»: el segundo habría quedado sin vigilar y en verde. Medido al declarar
 * `location`: con la versión vieja, quitar una de sus excepciones dejaba las 12
 * pruebas de este archivo en verde.
 */
it("ningún modelo lo gobiernan dos dominios", () => {
  const vistos = new Map<string, string>();
  const repetidos: string[] = [];
  for (const d of declaracion.dominios) {
    for (const m of d.gobierna) {
      if (vistos.has(m)) repetidos.push(`${m}: «${vistos.get(m)}» y «${d.permiso}»`);
      vistos.set(m, d.permiso);
    }
  }
  expect(repetidos, "un modelo con dos dueños exige dos permisos a la vez").toEqual([]);
});

describe.each(declaracion.dominios)("el permiso que exige una operación corresponde al dato que toca, dominio $permiso", (dominio) => {
  const gobernados = new Set(dominio.gobierna);
  const permiso = dominio.permiso;
  const declaradas = new Map(
    dominio.excepciones.map((e) => [clave(e.archivo, e.operacion), e] as const)
  );
  /** Las del dominio que llevan clase de guardia: las que tienen algo que verificar. */
  const delDominio = filas.filter(
    (f) => f.modelos.some((m) => gobernados.has(m)) && f.clase.startsWith("guardia")
  );

  it("la declaración nombra un dominio con modelos y el inventario lo alcanza", () => {
    /**
     * **«No vacío», no un tamaño.** Hasta el 2026-10-11 decía «más de 5 modelos» y «más de
     * 20 operaciones»: eran las cifras del dominio del lote, y la propiedad que protegían es
     * que el dominio no esté vacío. Los de especímenes y muestras tienen 2 y 3 modelos, con
     * 16 operaciones cada uno (decisión de Daniel de ese día).
     */
    expect(gobernados.size, "un dominio sin modelos no verifica nada").toBeGreaterThan(0);
    expect(delDominio.length, "si ninguna operación toca el dominio, el verde no mide").toBeGreaterThan(0);
    /**
     * **Cada modelo declarado tiene que EXISTIR en el esquema.** No es ceremonia:
     * la primera versión de esta declaración traía `lotClassification`,
     * `lotStorageMove` y `greenSample`, inventados leyendo la prosa de la ficha
     * 005 — ninguno es un modelo de Prisma. Un nombre inventado no gobierna nada
     * y el guardia pasaría en verde sobre un dominio vacío.
     */
    const delEsquema = modelosDelEsquema(readFileSync(join(RAIZ, "prisma/schema.prisma"), "utf8"));
    const inventados = [...gobernados].filter((m) => !delEsquema.has(m));
    expect(inventados, "no son modelos de prisma/schema.prisma: un nombre inventado no gobierna nada")
      .toEqual([]);
    const sinTocar = [...gobernados].filter((m) => !filas.some((f) => f.modelos.includes(m)));
    expect(sinTocar.length, `declarados y sin una sola operación que los toque: ${sinTocar.join(", ")}`)
      .toBeLessThan(gobernados.size / 2);
  });

  /**
   * **El guardia.** Toda operación que toque un modelo del dominio tiene que
   * exigir su permiso — o estar declarada con su razón. Medido el 2026-10-04:
   * 83 con clase de guardia, 70 exigen `lot`, y las 13 restantes están
   * declaradas una a una.
   */
  it("toda operación del dominio exige su permiso, o está declarada con su razón", () => {
    const sinExplicar = delDominio
      .filter((f) => !(S.recursos.get(k(f))?.has(permiso) ?? false))
      .filter((f) => !declaradas.has(k(f)))
      .map((f) => `${k(f)}  [${[...(S.recursos.get(k(f)) ?? [])].sort().join(", ") || "sin permiso resuelto"}]`);
    expect(
      sinExplicar,
      `toca un modelo que gobierna «${permiso}» y no lo exige. Si el permiso correcto es otro, ` +
        "decláralo en docs/arquitectura/permiso-por-dominio.json con su razón; si no, ponle el guardia debido."
    ).toEqual([]);
  });

  /**
   * **Y con la ACCIÓN debida** (ficha 005). Exigir el permiso del dominio no basta
   * si se exige para VER: ninguna operación puede escribir en sus modelos pidiendo
   * sólo lectura. El permiso puede ponerlo quien llama, pero entonces tienen que
   * ponerlo todos los que llaman. La regla y sus límites, en la cabecera de
   * `scripts/inventario/flujo.mjs`.
   *
   * Medido el 2026-12-23: cero en los cinco dominios, con 77 operaciones que
   * escriben. No hay lista de excepciones porque no hay ninguna que declarar.
   */
  it("toda escritura del dominio la cubre un permiso de escritura", () => {
    const sueltas = escriturasSinPermisoDeEscritura({ filas, S, permiso, gobierna: dominio.gobierna }).map((s) =>
      s.camino.map((u) => `${u}  [${[...(S.permisos.get(u) ?? [])].sort().join(", ") || "sin permiso"}]`).join("\n    <- "),
    );
    expect(
      sueltas,
      `escribe en un modelo que gobierna «${permiso}» y en este camino nadie exige más que lectura. ` +
        "Exige la acción de escritura en la operación, o en TODOS los que la llaman. Entre corchetes va " +
        "lo que cada una exige en alguna parte, no necesariamente antes de este punto.",
    ).toEqual([]);
  });

  /**
   * **El control de que lo de arriba puede fallar.** Con los permisos de verdad da
   * cero, y un cero así no se distingue del de una regla que no mira. Aquí ninguna
   * acción cuenta como escritura: tienen que salir todas las que escriben.
   */
  it("si ninguna acción contara como escritura, salen todas las que escriben", () => {
    const escriben = filas.filter((f) => f.escribe.some((m) => gobernados.has(m)));
    const sueltas = escriturasSinPermisoDeEscritura({ filas, S, permiso, gobierna: dominio.gobierna, deEscritura: () => false });
    expect(escriben.length, "si nada del dominio escribe, el verde de arriba no mide").toBeGreaterThan(0);
    // El informe nombra la unidad que escribe, que puede ser un ayudante de la operación.
    const nombradas = new Set(sueltas.map((s) => s.operacion));
    const sinSalir = escriben.map(k).filter((op) => !alcanzadas(S.flujo.aristas, op).some((u) => nombradas.has(u)));
    expect(sinSalir).toEqual([]);
  });

  /** Cada excepción dice por qué. Una sin razón es una bendición en blanco. */
  it("cada excepción declarada tiene su razón escrita", () => {
    for (const e of dominio.excepciones) {
      expect(e.razon?.trim(), `${e.archivo}:${e.operacion} sin razón`).toBeTruthy();
      expect(e.veredicto?.trim(), `${e.archivo}:${e.operacion} sin veredicto`).toBeTruthy();
    }
  });

  /**
   * **Detector de podredumbre**, el mismo que ya tiene la allowlist de acceso: una
   * excepción que ya no aplica —porque la operación desapareció, o porque ya exige
   * el permiso— se borra, no se queda bendiciendo algo que no existe.
   */
  it("ninguna excepción declarada sobra", () => {
    const vivas = new Set(delDominio.map(k));
    const fantasmas = [...declaradas.keys()].filter((llave) => !vivas.has(llave));
    expect(fantasmas, "la operación ya no toca el dominio o ya no existe: bórralas de la declaración")
      .toEqual([]);
    const yaLoExigen = [...declaradas.keys()].filter((llave) => S.recursos.get(llave)?.has(permiso) ?? false);
    expect(yaLoExigen, `ya exigen «${permiso}»: la excepción sobra`).toEqual([]);
  });
});
