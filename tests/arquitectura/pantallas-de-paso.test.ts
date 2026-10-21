/**
 * Parte 2a, tarea 13 — las pantallas de paso, atadas por la fuente: cada formulario que elige un paso usa el selector; la lectura de cierre llega por las
 * TRES puertas que terminan una corrida; los nombres de campo de la receta Libre son los que lee su parser; cada eje del vocabulario tiene su campo y su
 * rótulo; cada tipo de aviso de recepción —y su forma reducida— tiene su texto y quien lo pinte; y la ficha ofrece lo que esta tarea reescribe sólo a quien
 * puede registrar.
 *
 * Hermético: sólo lee archivos. **Su límite, dicho:** comprueba que la pieza está ahí y que los nombres casan, no que la pantalla la use bien; eso lo miden las
 * pruebas de render (`pantallasDePaso`, `paginaDelProceso`, `paginasDeEmpezar`) y las de las acciones (`accionesDePaso`). Lo que pide el RULING T13C-1 (2) —que
 * el filtro de ejes por tipo, el índice por fila y el botón de quitar de la Libre, y el filtro por tipo y la llave del manejo de fermentación, tengan quien los
 * ate— se reparte así: lo que se puede MEDIR renderizando, se mide renderizando (`FilaDeLaLibre`, en `pantallasDePaso.test.ts`); lo que sólo se ve en el
 * cableado entre el estado y el componente (que `PasosPlaneados` dé a cada fila su índice, y que el manejo use `pasosDelTipo(pasos, tipo)` con `key={tipo}`),
 * se ata aquí, **leyendo el código sin comentarios**: un comentario que nombre la pieza no la deja en verde. Cada prueba lleva su control.
 *
 * **Lo que este guardia NO prueba, dicho:** el ESTADO de las pantallas —añadir una fila a la Libre, quitarla, elegir su tipo, elegir «Libre» en el desplegable de
 * receta, escribir el motivo— no se prueba renderizando: no hay jsdom ni testing-library, y un render estático no alcanza lo que un `useState` hace después. Lo que se ata
 * aquí es la CONEXIÓN —que el desplegable mueva el estado, que cada fila reciba su índice y sus manejadores, que cada id llegue al formulario que es—, leyendo el código sin
 * comentarios; lo que sí se puede medir pintando (una fila con su tipo ya elegido, lo que «Libre» despliega) se mide en `pantallasDePaso.test.ts`.
 *
 * Sobre los tres selectores de receta: esta tarea NO los cambia (Ruling T13A-2: ya rotulan con `rotuloDeVersion`, y `tests/recetas/rotuloDeVersion.test.ts`, del
 * PR-A, es quien lo ata), así que aquí no hay una segunda prueba que exija otra función.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import { EJES_POR_TIPO_DE_PASO } from "../../lib/recetas/vocabulario";
import { sinComentarios } from "../helpers/sinComentarios";

const raiz = new URL("../..", import.meta.url).pathname;
const leer = (ruta: string) => readFileSync(join(raiz, ruta), "utf8");
/** De la primera aparición de `desde` a la primera de `hasta` que le sigue (o al final). Lanza si `desde` no está: un guardia ciego no debe pasar. */
function bloque(fuente: string, desde: string, hasta: string): string {
  const i = fuente.indexOf(desde);
  if (i < 0) throw new Error(`no encuentro «${desde}»: el guardia quedó ciego`);
  const j = fuente.indexOf(hasta, i + desde.length);
  return fuente.slice(i, j < 0 ? undefined : j);
}
const nombresEn = (fuente: string, patron: RegExp) => new Set([...fuente.matchAll(patron)].map((m) => m[1]!));
/** Los campos ocultos de un trozo de código (con los comentarios ya quitados): el `name` y la expresión de su `value={…}`, en orden. Uno de `value="literal"` no cuenta (no lleva un id). */
function camposOcultos(codigo: string): { nombre: string; valor: string }[] {
  const campos: { nombre: string; valor: string }[] = [];
  for (const m of codigo.matchAll(/<input\b([\s\S]*?)\/>/g)) {
    const atributos = m[1]!;
    if (!/\btype="hidden"/.test(atributos)) continue;
    const nombre = /\bname="(\w+)"/.exec(atributos)?.[1];
    const valor = /\bvalue=\{([^}]*)\}/.exec(atributos)?.[1];
    if (nombre !== undefined && valor !== undefined) campos.push({ nombre, valor: valor.trim() });
  }
  return campos;
}
/** Lo que lleva como `value` el campo oculto `nombre`: una expresión por cada aparición (lo normal es una sola). */
const valoresOcultos = (codigo: string, nombre: string) => camposOcultos(codigo).filter((c) => c.nombre === nombre).map((c) => c.valor);
/** La expresión que recibe la prop `nombre={…}` en una llamada JSX, o `undefined` si no la lleva. */
const propDe = (llamada: string, nombre: string) => new RegExp(`\\b${nombre}=\\{([^}]*)\\}`).exec(llamada)?.[1]?.trim();
/**
 * Las llamadas JSX a `<nombre …>` de un código (ya sin comentarios): de cada `<nombre` al `/>` —o al `>`— que cierra SU etiqueta de apertura, contando llaves, de modo que
 * un `/>` o un `>` dentro de una expresión `{…}` (o de una cadena entre comillas) no la corta. Lanza si no hay ninguna o si una no cierra: un guardia ciego no debe pasar.
 * (Ronda R3 de T13D: `bloque(código, "<Nombre", "/>")` se corta en el primer `/>`, aunque sea el de una prop.)
 */
function llamadas(codigo: string, nombre: string): string[] {
  const encontradas: string[] = [];
  for (const m of codigo.matchAll(new RegExp(`<${nombre}(?![\\w.:-])`, "g"))) {
    let profundidad = 0;
    let fin = -1;
    for (let i = m.index!; i < codigo.length; i++) {
      const c = codigo[i]!;
      if (c === "{") profundidad++;
      else if (c === "}") profundidad--;
      else if (profundidad === 0 && (c === '"' || c === "'")) {
        i = codigo.indexOf(c, i + 1);
        if (i < 0) break;
      } else if (profundidad === 0 && c === "/" && codigo[i + 1] === ">") {
        fin = i + 2;
        break;
      } else if (profundidad === 0 && c === ">") {
        fin = i + 1;
        break;
      }
    }
    if (fin < 0) throw new Error(`la etiqueta <${nombre}…> no cierra: el guardia quedó ciego`);
    encontradas.push(codigo.slice(m.index!, fin));
  }
  if (encontradas.length === 0) throw new Error(`no encuentro ninguna llamada a <${nombre}: el guardia quedó ciego`);
  return encontradas;
}
/** El código de `export function nombre(` hasta el `export function` siguiente (o el final del archivo): un formulario de `ProcesoDelLote.tsx` o `MeasurementForm.tsx`. */
const delFormulario = (codigo: string, nombre: string) => bloque(codigo, `export function ${nombre}(`, "\nexport function ");

const TRACE = "app/components/traceability";
const PAGINA_FICHA = "app/lots/[id]/page.tsx";
const PAGINA_PROCESO = "app/lots/[id]/process/page.tsx";

describe("las pantallas de paso", () => {
  it("los cuatro formularios de registro eligen su paso con ElegirPaso", () => {
    const formularios: Record<string, string> = {
      "FermentationForm.tsx": leer(`${TRACE}/FermentationForm.tsx`),
      "DryingForm.tsx": leer(`${TRACE}/DryingForm.tsx`),
      "IntervencionForm (ProcesoDelLote.tsx)": bloque(leer(`${TRACE}/ProcesoDelLote.tsx`), "export function IntervencionForm(", "/**\n * Cerrar el proceso"),
      "ManejoDeFermentacionForm.tsx": leer(`${TRACE}/ManejoDeFermentacionForm.tsx`),
    };
    // Control: el análisis leyó los cuatro y ninguno vino vacío.
    expect(Object.keys(formularios)).toHaveLength(4);
    for (const [nombre, fuente] of Object.entries(formularios)) {
      expect(fuente.length, `${nombre} vino vacío`).toBeGreaterThan(200);
      expect(sinComentarios(fuente), `${nombre} no usa <ElegirPaso`).toContain("<ElegirPaso");
    }
  });

  it("el manejo de una fermentación sólo ofrece los pasos del tipo elegido, y reinicia el selector al cambiar de tipo", () => {
    const fuente = sinComentarios(leer(`${TRACE}/ManejoDeFermentacionForm.tsx`));
    expect(fuente).toContain("pasosDelTipo(pasos, tipo)");
    expect(fuente).toContain("<ElegirPaso key={tipo}");
    // Control: el detector distingue lo escrito de lo comentado — un comentario que nombra las dos piezas no las deja en verde.
    const soloEnUnComentario = sinComentarios("// pasosDelTipo(pasos, tipo) y <ElegirPaso key={tipo}\nconst x = 1;");
    expect(soloEnUnComentario).not.toContain("pasosDelTipo(pasos, tipo)");
    expect(soloEnUnComentario).not.toContain("<ElegirPaso key={tipo}");
  });

  it("PasosPlaneados da a cada fila su ÍNDICE (pasos[i][campo]) y quien la quita, sin comentarios que lo finjan", () => {
    const fuente = sinComentarios(leer(`${TRACE}/PasosPlaneados.tsx`));
    // El nombre de campo de una fila lleva el índice de la fila, y el parser (`libreDelFormulario`) recorre esos índices en orden.
    expect(fuente).toContain("`pasos[${indice}][${campo}]`");
    expect(fuente).toMatch(/<FilaDeLaLibre[^>]*indice=\{i\}/);
    // Quitar una fila es quitar ESA fila (por su clave), no la última ni todas.
    expect(fuente).toContain(".filter((f) => f.clave !== clave)");
    // Control: el detector distingue lo escrito de lo comentado.
    expect(sinComentarios("// `pasos[${indice}][${campo}]`\nconst x = 1;")).not.toContain("pasos[${indice}]");
  });

  it("PasosPlaneados entrega a cada fila lo suyo —la fila, los vocabularios, si hay varias, y los manejadores poner y quitar—: la conexión, no el estado (ronda de arreglo de T13D, hallazgo 4c)", () => {
    const fuente = sinComentarios(leer(`${TRACE}/PasosPlaneados.tsx`));
    // Hasta el `/>` de la llamada: un `[^>]*` se cortaría en el `>` de `filas.length > 1`.
    const llamada = bloque(fuente, "<FilaDeLaLibre", "/>");
    // `FilaDeLaLibre` no tiene estado propio: lo que la fila hace al cambiar un campo o al quitarse es lo que `PasosPlaneados` le pasa. Pasarle un manejador vacío
    // (`poner={() => {}}`, `quitar={() => {}}`) deja la fila viva y muda: se ve igual, y nada del primer render lo delata.
    for (const prop of ["fila={fila}", "opciones={opciones}", "hayVarias={filas.length > 1}", "poner={poner}", "quitar={quitar}"]) {
      expect(llamada, `PasosPlaneados no pasa ${prop} a FilaDeLaLibre`).toContain(prop);
    }
    // Control del análisis: el detector ve la llamada entera aun con el `>` de la comparación, y distingue un manejador vacío de uno conectado.
    const control = bloque('<FilaDeLaLibre key={f.clave} hayVarias={filas.length > 1} poner={() => {}} quitar={quitar} />', "<FilaDeLaLibre", "/>");
    expect(control).toContain("quitar={quitar}");
    expect(control).not.toContain("poner={poner}");
  });

  it("AbrirProcesoForm despliega la Libre con SU elección y SU motivo, y el campo del motivo se llama como lo lee el parser", () => {
    const fuente = sinComentarios(leer(`${TRACE}/ProcesoDelLote.tsx`));
    const abrir = bloque(fuente, "export function AbrirProcesoForm(", "export function IntervencionForm(");
    // El desplegable de receta es controlado y su cambio mueve el estado `receta`: sin eso «Libre» no se puede elegir y la Libre no se despliega nunca.
    expect(abrir).toMatch(/name="processRecipeVersionId" value=\{receta\} onChange=\{\(e\) => setReceta\(e\.target\.value\)\}/);
    // Quien despliega la Libre recibe SU elección, SUS vocabularios y SU motivo (con el que lo guarda): el componente en sí lo mide `pantallasDePaso.test.ts`.
    expect(abrir).toContain("<PasosYMotivoDeLaLibre seleccionada={receta} libre={libre} motivo={motivoDeLibre} onMotivo={setMotivoDeLibre} />");
    // El campo del motivo se llama como lo lee `libreDelFormulario` (la acción de abrir lo lee por ahí): un nombre distinto lo dejaría sin llegar al servicio.
    const nombreDelCampo = /<textarea\b[^>]*\bname="(\w+)"/;
    const enLaPantalla = nombreDelCampo.exec(bloque(fuente, "export function PasosYMotivoDeLaLibre(", "export function AbrirProcesoForm("))?.[1];
    const enElParser = /motivoDeLibre: enBlanco\(formData\.get\("(\w+)"\)\)/.exec(leer("lib/recetas/pasosDelFormulario.ts"))?.[1];
    expect(enElParser, "el análisis no encontró el campo del motivo en libreDelFormulario: el guardia quedó ciego").toBeDefined();
    expect(enLaPantalla, "el análisis no encontró el <textarea> del motivo en ProcesoDelLote.tsx: el guardia quedó ciego").toBeDefined();
    expect(enLaPantalla, `la pantalla manda el motivo como «${enLaPantalla}» y el parser lee «${enElParser}»`).toBe(enElParser);
    // Control del análisis: el patrón lee el nombre que hay, sea cual sea, y no uno fijo.
    expect(nombreDelCampo.exec('<textarea id="x" name="motivoLibre" rows={2} />')?.[1]).toBe("motivoLibre");
  });

  it("la lectura de cierre llega por las tres puertas que terminan una corrida", () => {
    const puertas: Record<string, string> = {
      "terminar fermentación (TerminarFermentacionForm.tsx)": leer(`${TRACE}/TerminarFermentacionForm.tsx`),
      "terminar secado (la ficha, endDryingFormAction)": bloque(leer(PAGINA_FICHA), "<form action={endDryingFormAction}", "</form>"),
      "bajar la última bandeja (BandejasDelSecado.tsx)": bloque(leer(`${TRACE}/BandejasDelSecado.tsx`), 'name="esUltima"', "</form>"),
    };
    expect(Object.keys(puertas)).toHaveLength(3);
    for (const [nombre, fuente] of Object.entries(puertas)) {
      const codigo = sinComentarios(fuente);
      expect(codigo, `${nombre} no ofrece <LecturasDeCierre`).toContain("<LecturasDeCierre");
      // Y le pasa lecturas de verdad: pintar la sección con una lista vacía escrita a mano (`lecturas={[]}`) la deja en pantalla diciendo «no hay lecturas que marcar»
      // aunque las haya — el flip de la parte D lo destapó: el guardia sólo miraba que la pieza estuviera.
      expect(codigo, `${nombre} pinta <LecturasDeCierre con una lista vacía escrita a mano`).toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
    }
    // Control del análisis: el detector distingue una lista de verdad de una vacía.
    expect('<LecturasDeCierre idBase="x" lecturas={lecturas} />').toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
    expect('<LecturasDeCierre idBase="x" lecturas={[]} />').not.toMatch(/<LecturasDeCierre[^>]*\blecturas=\{(?!\[\])/);
  });

  it("las lecturas de cierre de la última bandeja llevan un id base PROPIO de cada fila (bandeja-<id>): con uno fijo, las filas repetirían ids y el for de sus etiquetas", () => {
    const ultima = sinComentarios(bloque(leer(`${TRACE}/BandejasDelSecado.tsx`), 'name="esUltima"', "</form>"));
    expect(ultima, "las lecturas de la última bandeja no llevan el id base de su fila").toContain(
      "<LecturasDeCierre idBase={`bandeja-${f.id}`} lecturas={lecturasDeCierre} />",
    );
    // Control del análisis: el detector distingue el id de la fila de uno constante.
    expect('<LecturasDeCierre idBase="bandeja" lecturas={lecturasDeCierre} />').not.toContain("idBase={`bandeja-${f.id}`}");
  });

  it("la ficha no pide los pasos del manejo cuando la cobertura falló: un linaje de más de 64 generaciones se dice con su texto en vez de reventar", () => {
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    // La condición (lo que hay entre la asignación y el `?` del ternario), no cualquier mención de `errorDeCobertura` en la ficha.
    const condicion = bloque(ficha, "const pasosDelManejo =", "?");
    expect(condicion, "los pasos del manejo se piden aunque la cobertura haya fallado").toContain("errorDeCobertura === null");
    // Control del análisis: el detector distingue una condición que lo lleva de una que no.
    expect(bloque("const pasosDelManejo =\n  puedeRegistrar && activeFermentation && errorDeCobertura === null\n  ? await x : null;", "const pasosDelManejo =", "?")).toContain("errorDeCobertura === null");
    expect(bloque("const pasosDelManejo =\n  puedeRegistrar && activeFermentation\n  ? await x : null;", "const pasosDelManejo =", "?")).not.toContain("errorDeCobertura === null");
  });

  it("la casilla de cierre se llama como la leen las acciones", () => {
    expect(leer(`${TRACE}/LecturasDeCierre.tsx`)).toContain('name="lecturasDeCierre"');
    expect(leer("lib/recetas/pasosDelFormulario.ts")).toContain('formData.getAll("lecturasDeCierre")');
  });

  it("los nombres de campo de las filas de la Libre son exactamente los que lee libreDelFormulario", () => {
    const delFormulario = new Set([
      ...nombresEn(leer(`${TRACE}/PasosPlaneados.tsx`), /nombre\("(\w+)"\)/g),
      ...nombresEn(leer(`${TRACE}/PasosPlaneados.tsx`), /campo: "(\w+)"/g),
    ]);
    const delParser = nombresEn(leer("lib/recetas/pasosDelFormulario.ts"), /campo\("(\w+)"\)/g);
    // Control: el análisis encontró los doce campos, y no dos listas vacías que se «igualan».
    expect(delParser.size).toBeGreaterThanOrEqual(12);
    expect([...delFormulario].sort()).toEqual([...delParser].sort());
  });

  it("cada eje del vocabulario tiene su campo en la Libre y su rótulo en los dos idiomas (las adiciones son del editor)", () => {
    const ejes = [...new Set(Object.values(EJES_POR_TIPO_DE_PASO).flat())].filter((e) => e !== "adiciones").sort();
    expect(ejes.length).toBeGreaterThanOrEqual(8);
    const componente = leer(`${TRACE}/PasosPlaneados.tsx`);
    for (const eje of ejes) {
      expect(componente, `el eje ${eje} no tiene campo en PasosPlaneados.tsx`).toContain(`"${eje}"`);
      for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
        const texto = (mensajes.Traceability as Record<string, string>)[`libreEje_${eje}`];
        expect(texto, `falta Traceability.libreEje_${eje} en ${idioma}.json`).toBeTruthy();
      }
    }
  });

  it("la sección de la ficha a la que vuelven los errores de terminar un secado existe, y la ficha pinta el TEXTO de la clave que vuelve —nunca el código crudo de la URL—", () => {
    expect(leer(PAGINA_FICHA)).toContain('id="procesamiento"');
    expect(leer("app/actions/traceability.ts")).toContain("#procesamiento");
    // La ficha valida la clave contra las listas con texto propio, traduce ESA clave y pinta el resultado en la sección; el parámetro tal cual no se pinta nunca (lo escribe cualquiera).
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    expect(ficha).toContain("claveValidaDeLaFicha(codigoError)");
    expect(ficha).toContain('t(claveDeErrorEnLaUrl as "error_proceso_sin_proceso_abierto")');
    expect(ficha).toMatch(/\{mensajeDeErrorDelPaso \? <p[^>]*role="alert"[^>]*>\{mensajeDeErrorDelPaso\}<\/p> : null\}/);
    expect(ficha, "la ficha pinta el parámetro de la URL tal cual").not.toMatch(/>\s*\{codigoError\}\s*</);
    // Control del análisis: el patrón ve una línea escrita así y no una que pinta el código crudo.
    expect('{mensajeDeErrorDelPaso ? <p className="nn-error" role="alert">{mensajeDeErrorDelPaso}</p> : null}').toMatch(/\{mensajeDeErrorDelPaso \? <p[^>]*role="alert"[^>]*>\{mensajeDeErrorDelPaso\}<\/p> : null\}/);
    expect('<p role="alert">{codigoError}</p>').toMatch(/>\s*\{codigoError\}\s*</);
  });

  it("la ficha lee los pasos del manejo y las lecturas de cierre de sus dos corridas, con la autorización de leer el lote", () => {
    const ficha = leer(PAGINA_FICHA);
    expect(ficha).toContain('pasosParaElegir(user.userAccountId, lot.id, "fermentationIntervention")');
    expect(ficha).toContain("lecturasParaMarcar(user.userAccountId, lot.id, donde)");
    expect(ficha).toContain("pasos={pasosDelManejo}");
    expect(ficha).toContain("lecturas={lecturasParaCerrarFermentacion}");
    expect(ficha).toContain("lecturasDeCierre={lecturasParaCerrarSecado}");
  });

  it("la ficha ata cada formulario a SU corrida y pide las lecturas de cada corrida al registro de ESA corrida, sin comentarios que lo finjan", () => {
    // La ficha no la renderiza ninguna prueba (1.600 líneas, veinte dependencias) y todos los ids son `string`: `tsc` tampoco ve un id cruzado. Lo único que lo ata es esta
    // lectura del código (ronda de arreglo de T13D, hallazgo 2: poner `lot.id` como `fermentationRunId`, pedir las lecturas de la fermentación como `dryingRun` o con `lot.id`, o
    // pasarle al fin del secado las lecturas de la fermentación sobrevivían a las 3.779 pruebas).
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    // Los dos formularios de la fermentación abierta: la corrida es la ABIERTA, no el lote, y cada uno recibe lo suyo.
    expect(ficha, "el manejo de la fermentación no recibe su corrida y sus pasos").toMatch(
      /<ManejoDeFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+pasos=\{pasosDelManejo\}\s*\/>/,
    );
    expect(ficha, "terminar la fermentación no recibe su corrida y sus lecturas").toMatch(
      /<TerminarFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+lecturas=\{lecturasParaCerrarFermentacion\}\s*\/>/,
    );
    // Las lecturas que se ofrecen al cerrar cada corrida salen del registro de ESA corrida —su tabla y su id—, y no se intercambian de variable.
    expect(bloque(ficha, "const lecturasParaCerrarFermentacion =", ";\n"), "las lecturas de la fermentación no se piden a su corrida").toContain(
      'lecturasDe({ registro: "fermentationRun", registroId: activeFermentation.id })',
    );
    expect(bloque(ficha, "const lecturasParaCerrarSecado =", ";\n"), "las lecturas del secado no se piden a su corrida").toContain(
      'lecturasDe({ registro: "dryingRun", registroId: activeDrying.id })',
    );
    // El fin del secado pinta las lecturas del SECADO (exactamente esa lista, no la de la fermentación ni una vacía).
    expect(ficha, "terminar el secado no pinta las lecturas del secado").toMatch(/<LecturasDeCierre idBase="sec" lecturas=\{lecturasParaCerrarSecado\}\s*\/>/);
    // Control del análisis: el patrón distingue la corrida de la fermentación del lote y una lista de la otra.
    const manejo = /<ManejoDeFermentacionForm\s+lotId=\{lot\.id\}\s+fermentationRunId=\{activeFermentation\.id\}\s+pasos=\{pasosDelManejo\}\s*\/>/;
    expect("<ManejoDeFermentacionForm lotId={lot.id} fermentationRunId={activeFermentation.id} pasos={pasosDelManejo} />").toMatch(manejo);
    expect("<ManejoDeFermentacionForm lotId={lot.id} fermentationRunId={lot.id} pasos={pasosDelManejo} />").not.toMatch(manejo);
    const secado = /<LecturasDeCierre idBase="sec" lecturas=\{lecturasParaCerrarSecado\}\s*\/>/;
    expect('<LecturasDeCierre idBase="sec" lecturas={lecturasParaCerrarFermentacion} />').not.toMatch(secado);
  });

  describe("los campos ocultos que llevan el id de una corrida, de una bandeja o de un equipo: cada uno lleva el de SU corrida o SU fila, no el del lote ni el de otra", () => {
    // Ronda R2 de T13D, hallazgo 2 (la misma clase que el hallazgo 2 de la R1). Ninguna prueba renderiza la ficha ni los formularios de las bandejas, y todos esos ids son
    // `string`: `tsc` no ve un `value={lot.id}` donde iba `value={activeDrying.id}`, y el servicio recibiría el id de un lote como si fuera una corrida (o el de una bandeja
    // como si fuera un equipo). Se ata cada campo a la variable que debe ser, leyendo el código sin comentarios. Son 13 sitios, enumerados con `grep` sobre los cinco archivos
    // que los escriben o los alimentan: 5 en la ficha (2 campos y 3 props), 4 en las bandejas, 2 en los formularios de la fermentación y 2 en el de la medición.
    // Fuera quedan, a propósito: los `lotId` (el id del lote, no de una corrida), `esUltima` (un literal), los campos de la medición que no son de una corrida
    // (`storageAssignmentId`, `samplingEventId`, `instrumentId`) y los cuatro `lotProcessId` de `ProcesoDelLote.tsx` (la página del proceso, no la ficha ni las bandejas).

    it("control del análisis: lee el value de cada campo oculto y de cada prop, lee un id cruzado COMO cruzado, y no cuenta lo comentado, lo que no está oculto ni un literal", () => {
      expect(valoresOcultos('<input type="hidden" name="dryingRunId" value={activeDrying.id} />', "dryingRunId")).toEqual(["activeDrying.id"]);
      // Un id cruzado se LEE como cruzado: es lo que hace caer a las aserciones de abajo (el control que tiene que salir distinto).
      expect(valoresOcultos('<input type="hidden" name="dryingRunId" value={lot.id} />', "dryingRunId")).toEqual(["lot.id"]);
      // Con los atributos en otro orden y repartidos en varias líneas, también.
      expect(valoresOcultos('<input\n  value={f.id}\n  name="dryingRunTrayId"\n  type="hidden"\n/>', "dryingRunTrayId")).toEqual(["f.id"]);
      // Dentro de un condicional, como en la medición.
      expect(valoresOcultos('{dryingRunId ? <input type="hidden" name="dryingRunId" value={dryingRunId} /> : null}', "dryingRunId")).toEqual(["dryingRunId"]);
      // No cuentan: un campo comentado (la aserción se hace sobre el código sin comentarios), uno que no está oculto, uno de valor literal, ni el de otro nombre.
      expect(valoresOcultos(sinComentarios('{/* <input type="hidden" name="dryingRunId" value={activeDrying.id} /> */}'), "dryingRunId")).toEqual([]);
      expect(valoresOcultos('<input type="text" name="dryingRunId" value={activeDrying.id} />', "dryingRunId")).toEqual([]);
      expect(valoresOcultos('<input type="hidden" name="esUltima" value="1" />', "esUltima")).toEqual([]);
      expect(valoresOcultos('<input type="hidden" name="lotId" value={lot.id} />', "dryingRunId")).toEqual([]);
      // Una prop: lee la expresión entera (también la que lleva `?.` y `??`), y una ausente es `undefined`.
      expect(propDe("<Bandejas lotId={lot.id} dryingRunId={activeDrying.id} />", "dryingRunId")).toBe("activeDrying.id");
      expect(propDe("<Medicion dryingRunId={activeDrying?.id ?? null} />", "dryingRunId")).toBe("activeDrying?.id ?? null");
      expect(propDe("<Bandejas lotId={lot.id} />", "dryingRunId")).toBeUndefined();
    });

    it("la ficha: el giro y el fin del secado mandan la corrida ABIERTA, y las bandejas y la medición reciben el id de la corrida que les toca", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      const giro = bloque(ficha, "<form action={recordDryingTurnFormAction}", "</form>");
      const finDelSecado = bloque(ficha, "<form action={endDryingFormAction}", "</form>");
      expect(valoresOcultos(giro, "dryingRunId"), "el giro del secado no manda la corrida abierta").toEqual(["activeDrying.id"]);
      expect(valoresOcultos(finDelSecado, "dryingRunId"), "terminar el secado no manda la corrida abierta").toEqual(["activeDrying.id"]);
      // Las props con que la ficha llama a quienes escriben el id en un campo oculto (las de los dos formularios de la fermentación las ata el guardia de arriba).
      expect(propDe(bloque(ficha, "<BandejasDelSecado", "/>"), "dryingRunId"), "las bandejas no reciben la corrida del secado abierto").toBe("activeDrying.id");
      const medicion = bloque(ficha, "<MeasurementForm", "/>");
      expect(propDe(medicion, "fermentationRunId"), "la medición no recibe la fermentación abierta").toBe("activeFermentation?.id ?? null");
      expect(propDe(medicion, "dryingRunId"), "la medición no recibe el secado abierto").toBe("activeDrying?.id ?? null");
    });

    it("BandejasDelSecado: bajar manda la bandeja de SU fila (también la última), mover el equipo de SU fila y cargar la corrida que recibe", () => {
      const bandejas = sinComentarios(leer(`${TRACE}/BandejasDelSecado.tsx`));
      const bajar = bloque(bandejas, '<form action={accionBajar} style={{ display: "inline" }}>', "</form>");
      const bajarLaUltima = bloque(bandejas, '<form action={accionBajar} className="nn-form"', "</form>");
      const mover = bloque(bandejas, "<form action={accionMover}", "</form>");
      const cargar = bloque(bandejas, "<form action={accionCargar}", "</form>");
      expect(valoresOcultos(bajar, "dryingRunTrayId"), "bajar una bandeja no manda la bandeja de su fila").toEqual(["f.id"]);
      expect(valoresOcultos(bajarLaUltima, "dryingRunTrayId"), "bajar la última bandeja no manda la bandeja de su fila").toEqual(["f.id"]);
      expect(valoresOcultos(mover, "equipmentId"), "mover no manda el equipo de su fila").toEqual(["f.equipmentId"]);
      expect(valoresOcultos(cargar, "dryingRunId"), "cargar una bandeja no manda la corrida que recibe el componente").toEqual(["dryingRunId"]);
    });

    it("los formularios de la fermentación mandan la corrida que reciben: el manejo y el fin", () => {
      for (const formulario of ["ManejoDeFermentacionForm.tsx", "TerminarFermentacionForm.tsx"]) {
        const codigo = sinComentarios(leer(`${TRACE}/${formulario}`));
        expect(valoresOcultos(codigo, "fermentationRunId"), `${formulario} no manda la corrida que recibe`).toEqual(["fermentationRunId"]);
      }
    });

    it("MeasurementForm: la fermentación y el secado de la medición llevan la corrida que recibe cada uno, no la del otro", () => {
      const medicion = sinComentarios(leer(`${TRACE}/MeasurementForm.tsx`));
      expect(valoresOcultos(medicion, "fermentationRunId"), "la medición no manda la fermentación que recibe").toEqual(["fermentationRunId"]);
      expect(valoresOcultos(medicion, "dryingRunId"), "la medición no manda el secado que recibe").toEqual(["dryingRunId"]);
    });
  });

  describe("los ids que la R2 dejó sueltos (ronda R3 de T13D): el proceso y el lote de cada formulario de la página del proceso, el lote de cada campo oculto y los ids de la medición", () => {
    // Ronda R3 de T13D, hallazgo 3 (la misma clase que los hallazgos 2 de la R1 y de la R2: un id oculto, o la prop que lo alimenta, cuyo valor puede ser OTRO id `string` y compila).
    // La R2 ató los 13 sitios de ids de corrida y declaró fuera, a propósito, los de esta ronda; la re-revisión midió que `value={lotId}` donde iba `lotProcessId`,
    // `lotProcessId={lot.id}` en la llamada, `<BandejasDelSecado lotId={activeDrying.id}` o `storageAssignmentId={lot.id}` compilan (`tsc` 0 bytes) y dejaban todo en verde.
    // Cada sitio se ata a la variable que debe ser, leyendo el código sin comentarios. El CIERRE de la clase —que un campo nuevo sin clasificar haga caer la prueba por su nombre—
    // es el describe de abajo («cierre de la clase»); aquí están las aserciones de cada sitio con su mensaje.

    it("control del análisis: `llamadas` corta cada etiqueta en SU `/>` aunque una prop lleve otro dentro, y no confunde un componente con otro de nombre parecido", () => {
      const codigo =
        '<A x={<B y={1} />} loteId={lot.id} /><AB loteId={otro.id} /><A\n  loteId={uno.id}\n  filas={filas.map((f) => ({ ...f, d: f.desde > 0 ? 1 : 2 }))}\n  etiqueta="a>b"\n  procesoId={abierto.id}\n/>';
      const encontradas = llamadas(codigo, "A");
      // Dos llamadas a «A» (la segunda repartida en varias líneas) y ninguna a «AB».
      expect(encontradas).toHaveLength(2);
      // La primera NO se corta en el `/>` de la prop `x`: llega a su propio cierre y lleva su `loteId`.
      expect(propDe(encontradas[0]!, "loteId")).toBe("lot.id");
      // La segunda lleva el `>` de una expresión y el de una cadena sin cortarse, y llega a su última prop.
      expect(propDe(encontradas[1]!, "loteId")).toBe("uno.id");
      expect(propDe(encontradas[1]!, "procesoId")).toBe("abierto.id");
      // Sin ninguna llamada, o con una etiqueta que no cierra, lanza (un guardia ciego no pasa).
      expect(() => llamadas(codigo, "NoExiste")).toThrow(/ciego/);
      expect(() => llamadas("<A x={1}", "A")).toThrow(/ciego/);
    });

    it("ProcesoDelLote.tsx: cada formulario del proceso manda el proceso (lotProcessId) y el lote (lotId) que recibe, y el de abrir y el de devolver a secado mandan el lote", () => {
      const proceso = sinComentarios(leer(`${TRACE}/ProcesoDelLote.tsx`));
      for (const formulario of ["IntervencionForm", "CerrarProcesoForm", "CambiarObjetivoForm", "CambiarIntencionForm"]) {
        const codigo = delFormulario(proceso, formulario);
        expect(valoresOcultos(codigo, "lotProcessId"), `${formulario} no manda el proceso que recibe`).toEqual(["lotProcessId"]);
        expect(valoresOcultos(codigo, "lotId"), `${formulario} no manda el lote que recibe`).toEqual(["lotId"]);
      }
      for (const formulario of ["AbrirProcesoForm", "DevolverASecadoForm"]) {
        const codigo = delFormulario(proceso, formulario);
        expect(valoresOcultos(codigo, "lotId"), `${formulario} no manda el lote que recibe`).toEqual(["lotId"]);
        expect(valoresOcultos(codigo, "lotProcessId"), `${formulario} manda un proceso que no recibe`).toEqual([]);
      }
    });

    it("la página del proceso: cada formulario recibe el proceso ABIERTO (abierto.id) y el lote de la página (lot.id)", () => {
      const pagina = sinComentarios(leer(PAGINA_PROCESO));
      for (const formulario of ["IntervencionForm", "CerrarProcesoForm", "CambiarObjetivoForm", "CambiarIntencionForm"]) {
        const [llamada, ...otras] = llamadas(pagina, formulario);
        expect(otras, `${formulario} se llama más de una vez`).toEqual([]);
        expect(propDe(llamada!, "lotProcessId"), `${formulario} no recibe el proceso abierto`).toBe("abierto.id");
        expect(propDe(llamada!, "lotId"), `${formulario} no recibe el lote de la página`).toBe("lot.id");
      }
      for (const formulario of ["AbrirProcesoForm", "DevolverASecadoForm"]) {
        const [llamada, ...otras] = llamadas(pagina, formulario);
        expect(otras, `${formulario} se llama más de una vez`).toEqual([]);
        expect(propDe(llamada!, "lotId"), `${formulario} no recibe el lote de la página`).toBe("lot.id");
      }
    });

    it("la ficha: las bandejas y la medición reciben el lote (lot.id), y la medición el almacenamiento ACTUAL (currentStorage)", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      const [bandejas] = llamadas(ficha, "BandejasDelSecado");
      expect(propDe(bandejas!, "lotId"), "las bandejas no reciben el lote de la ficha").toBe("lot.id");
      const [medicion] = llamadas(ficha, "MeasurementForm");
      expect(propDe(medicion!, "lotId"), "la medición no recibe el lote de la ficha").toBe("lot.id");
      expect(propDe(medicion!, "storageAssignmentId"), "la medición no recibe el almacenamiento actual del lote").toBe("currentStorage?.id ?? null");
    });

    it("los campos ocultos lotId llevan el lote y no el id de una corrida: la ficha (el giro y el fin del secado), las bandejas (bajar, la última, mover y cargar), los dos formularios de la fermentación y la medición", () => {
      const ficha = sinComentarios(leer(PAGINA_FICHA));
      expect(valoresOcultos(bloque(ficha, "<form action={recordDryingTurnFormAction}", "</form>"), "lotId"), "el giro del secado no manda el lote").toEqual(["lot.id"]);
      expect(valoresOcultos(bloque(ficha, "<form action={endDryingFormAction}", "</form>"), "lotId"), "terminar el secado no manda el lote").toEqual(["lot.id"]);
      const bandejas = sinComentarios(leer(`${TRACE}/BandejasDelSecado.tsx`));
      const formulariosDeBandejas: Record<string, string> = {
        "bajar una bandeja": bloque(bandejas, '<form action={accionBajar} style={{ display: "inline" }}>', "</form>"),
        "bajar la última": bloque(bandejas, '<form action={accionBajar} className="nn-form"', "</form>"),
        mover: bloque(bandejas, "<form action={accionMover}", "</form>"),
        cargar: bloque(bandejas, "<form action={accionCargar}", "</form>"),
      };
      for (const [cual, codigo] of Object.entries(formulariosDeBandejas)) {
        expect(valoresOcultos(codigo, "lotId"), `${cual} no manda el lote que recibe el componente`).toEqual(["lotId"]);
      }
      for (const archivo of ["ManejoDeFermentacionForm.tsx", "TerminarFermentacionForm.tsx", "MeasurementForm.tsx"]) {
        expect(valoresOcultos(sinComentarios(leer(`${TRACE}/${archivo}`)), "lotId"), `${archivo} no manda el lote que recibe`).toEqual(["lotId"]);
      }
    });

    it("MeasurementForm: el almacenamiento, la inspección de la pasada, el instrumento y su modo llevan cada uno SU variable, y no la de otro", () => {
      // `storageAssignmentId` es una prop (la alimenta la ficha, atada arriba); los otros tres son el estado del formulario (`instrumentId` y `modoId` salen de un
      // `<select>` y de las props `instrumentoInicial`/`modoInicial`; `inspeccionDeLaPasada` de otro `<select>` o de lo que devuelve la acción). Cruzarlos compila —todos
      // son `string`— y el servidor recibiría el id de un instrumento como el de un modo, o el de una zona como el de la inspección.
      const medicion = sinComentarios(leer(`${TRACE}/MeasurementForm.tsx`));
      expect(valoresOcultos(medicion, "storageAssignmentId"), "la medición no manda el almacenamiento que recibe").toEqual(["storageAssignmentId"]);
      expect(valoresOcultos(medicion, "samplingEventId"), "la medición no manda la inspección de la pasada").toEqual(["inspeccionDeLaPasada"]);
      expect(valoresOcultos(medicion, "instrumentId"), "la medición no manda el instrumento elegido").toEqual(["instrumentId"]);
      expect(valoresOcultos(medicion, "instrumentModeId"), "la medición no manda el modo elegido").toEqual(["modoId"]);
    });
  });

  it("la ficha ofrece los formularios de registro que esta tarea reescribe —manejo y fin de fermentación, fin de secado— y lee lo que les hace falta sólo si quien mira puede registrar (R17)", () => {
    const ficha = leer(PAGINA_FICHA);
    // Lo que se lee para ofrecerlos: las tres lecturas nuevas piden `puedeRegistrar` en su propia condición.
    for (const asignacion of ["const pasosDelManejo =", "const lecturasParaCerrarFermentacion =", "const lecturasParaCerrarSecado ="]) {
      expect(bloque(ficha, asignacion, ";\n"), `${asignacion} se lee sin mirar puedeRegistrar`).toContain("puedeRegistrar");
    }
    // Los formularios: cada etiqueta tiene `puedeRegistrar ?` en las cuatro líneas de antes (la ventana de `accion-que-no-puedes-no-se-ofrece`).
    const condicionado = (fuente: string, etiqueta: string): boolean => {
      const lineas = fuente.split("\n");
      const i = lineas.findIndex((l) => l.includes(etiqueta));
      if (i < 0) throw new Error(`no encuentro «${etiqueta}»: el guardia quedó ciego`);
      return /puedeRegistrar\s*\?/.test(lineas.slice(Math.max(0, i - 4), i).join("\n"));
    };
    // Control del análisis: distingue un formulario con condición delante de uno sin ella.
    expect(condicionado("{puedeRegistrar ? (\n<>\n<Formulario />", "<Formulario")).toBe(true);
    expect(condicionado("<p>nada</p>\n<Formulario />", "<Formulario")).toBe(false);
    for (const etiqueta of ["<ManejoDeFermentacionForm", "<TerminarFermentacionForm", "<form action={endDryingFormAction}"]) {
      expect(condicionado(ficha, etiqueta), `${etiqueta} se ofrece sin mirar puedeRegistrar`).toBe(true);
    }
  });

  it("la ficha ya no llama a las dos acciones viejas sin estado (el manejo y el fin de una fermentación pasan por sus componentes)", () => {
    const ficha = sinComentarios(leer(PAGINA_FICHA));
    expect(ficha).not.toContain("recordFermentationInterventionFormAction");
    expect(ficha).not.toContain("endFermentationFormAction");
    expect(ficha).toContain("<ManejoDeFermentacionForm");
    expect(ficha).toContain("<TerminarFermentacionForm");
    // Control: el detector ve una llamada escrita.
    expect(sinComentarios("<form action={endFermentationFormAction}>")).toContain("endFermentationFormAction");
  });

  describe("los avisos de recepción: cinco tipos, la forma reducida de una recepción que no se ve, y quien los pinta", () => {
    /** Los tipos, leídos de la fuente del módulo (importarlo traería la base a una prueba hermética: `pantallasDePaso.test.ts` hace lo mismo). */
    const lista = /export const TIPOS_DE_AVISO_DE_RECEPCION = \[([^\]]*)\] as const/.exec(leer("lib/recetas/recepcion.ts"))?.[1] ?? "";
    const TIPOS = [...lista.matchAll(/"(\w+)"/g)].map((m) => m[1]!);
    /** Los dos que nacen de una recepción: los únicos que tienen forma reducida (`AvisoReducido` en `paraLasPantallas.ts`). */
    const CON_FORMA_REDUCIDA = ["recepcion_sin_brix", "brix_fuera_de_la_banda"];

    it("control: la lista de tipos se leyó de la fuente (son los cinco de PE-77/78) y la forma reducida es de los dos que nacen de una recepción", () => {
      expect(TIPOS).toEqual(["sin_recepcion", "recepcion_sin_brix", "brix_fuera_de_la_banda", "receta_sin_paso_de_recepcion", "paso_de_recepcion_sin_banda"]);
      // La declaración entera (sus miembros llevan `;` por dentro): hasta la primera línea en blanco que le sigue.
      const reducido = bloque(sinComentarios(leer("lib/recetas/paraLasPantallas.ts")), "export type AvisoReducido", "\n\n");
      const usados = [...reducido.matchAll(/tipo: "(\w+)"/g)].map((m) => m[1]!).sort();
      expect(usados).toEqual([...CON_FORMA_REDUCIDA].sort());
    });

    it("cada tipo tiene su texto en los dos idiomas, sin enseñar su código, y los dos con forma reducida tienen además el suyo", () => {
      for (const tipo of TIPOS) {
        for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
          const texto = (mensajes.Traceability as Record<string, string>)[`avisoRecepcion_${tipo}`];
          expect(texto, `falta Traceability.avisoRecepcion_${tipo} en ${idioma}.json`).toBeTruthy();
          expect(texto, `${idioma}: el texto de ${tipo} enseña el código crudo`).not.toContain(tipo);
        }
      }
      for (const tipo of CON_FORMA_REDUCIDA) {
        for (const [idioma, mensajes] of [["es", es], ["en", en]] as const) {
          const texto = (mensajes.Traceability as Record<string, string>)[`avisoRecepcionReducido_${tipo}`];
          expect(texto, `falta Traceability.avisoRecepcionReducido_${tipo} en ${idioma}.json`).toBeTruthy();
          expect(texto, `${idioma}: el texto reducido de ${tipo} enseña el código crudo`).not.toContain(tipo);
        }
      }
    });

    it("la página del proceso pinta cada uno de los cinco tipos y las dos formas reducidas (una clave sin quien la pinte es un aviso que nadie dice)", () => {
      const pagina = sinComentarios(leer(PAGINA_PROCESO));
      for (const tipo of TIPOS) expect(pagina, `la página no pinta avisoRecepcion_${tipo}`).toContain(`"avisoRecepcion_${tipo}"`);
      for (const tipo of CON_FORMA_REDUCIDA) expect(pagina, `la página no pinta avisoRecepcionReducido_${tipo}`).toContain(`"avisoRecepcionReducido_${tipo}"`);
      // Control: el detector distingue una clave escrita de una comentada.
      expect(sinComentarios('// t("avisoRecepcion_sin_recepcion")\nconst x = 1;')).not.toContain('"avisoRecepcion_sin_recepcion"');
    });
  });

  it("el mucílago que queda de la Libre se elige con el selector de seis tramos, y ya no se llama «quitado»", () => {
    const componente = leer(`${TRACE}/PasosPlaneados.tsx`);
    expect(componente).toContain("<SelectorDeMucilago");
    expect(componente).toContain("TRAMOS_DE_MUCILAGO.map");
    expect(componente).not.toContain("mucilagoQuitadoPct");
    expect(leer("lib/recetas/pasosDelFormulario.ts")).not.toContain("mucilagoQuitadoPct");
  });
});
