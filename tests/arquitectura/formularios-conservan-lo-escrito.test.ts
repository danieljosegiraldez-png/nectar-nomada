/**
 * Cada formulario con `useActionState` se remonta con la respuesta de SU acción (`key={vuelta}`) — el guardia que cierra las tres tandas del arreglo «un formulario
 * rechazado se vacía» (decisión de Daniel del 2026-12-10; el defecto, en `CLAUDE.md`; el patrón y su porqué, en `lib/formularios/loEnviado.ts` y
 * `app/components/useVueltaDeLaAccion.ts`).
 *
 * **Para qué, si cada tanda ya tiene su prueba de ida y vuelta.** Esas pruebas atan lo que cada formulario SABE hacer; ninguna puede decir lo que pasa
 * DESPUÉS: el día que alguien copie un formulario de estos y le quite el remonte, o añada un `useActionState` al lado de los que hay, sus pruebas siguen en verde
 * porque nadie las escribió para él. Aquí se recorre cada componente de los 16 archivos que las tres tandas tocaron, y el de los nidos trampa (ADR-202), y se exige que, si llama a `useActionState`,
 * llame a `useVueltaDeLaAccion` con SU estado y que cada `<form>` ligado a esa acción lleve `key={esa vuelta}` —sin ella React 19 reinicia el formulario al
 * terminar la acción, también cuando la acción lo rechazó—, salvo los que están declarados EXENTOS, cada uno con su razón.
 *
 * **Lo que mira y su límite, dicho.** Lee la fuente sin comentarios (`sinComentarios`): comprueba la CONEXIÓN —que la vuelta sea la del estado de la acción de ESE
 * `<form>`—, no que cada campo se repinte; eso lo miden las pruebas de ida y vuelta de cada tanda. Un `<form>` que no sabe leer (una acción que no es el
 * despachador de ningún `useActionState` del componente, un `useActionState` sin la forma `const [estado, acción] = …`) lo cuenta como problema, no lo calla. Y
 * mira estos 17 archivos, no todo `app/`: los demás formularios con `useActionState` siguen sin arreglo —decisión de Daniel: primero receta y beneficio— y sin
 * guardia; el control de abajo cuenta las 34 llamadas de los 17 y cae diciendo cuántas vio si el número cambia, que es lo que obliga a decidir qué hacer con una
 * nueva.
 *
 * Hermética: sólo lee archivos.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sinComentarios } from "../helpers/sinComentarios";

/** Los 16 archivos de las tres tandas, el de los nidos trampa, y cuántas llamadas a `useActionState` lleva cada uno. */
const ARCHIVOS: Record<string, number> = {
  // Tanda 1 · beneficio (15)
  "app/beneficio/ajustes/Concesiones.tsx": 2,
  "app/beneficio/ajustes/FormularioBeneficio.tsx": 1,
  "app/beneficio/bandejas/Formularios.tsx": 4,
  "app/components/beneficio/ArmarLoteForm.tsx": 1,
  "app/components/beneficio/MermaForm.tsx": 2,
  "app/components/beneficio/PedidoForm.tsx": 2,
  "app/components/beneficio/RecibirCerezaForm.tsx": 3,
  // Tanda 2 · proceso (9, con el piloto)
  "app/components/traceability/ProcesoDelLote.tsx": 6,
  "app/components/traceability/ConvertirLibre.tsx": 1,
  "app/components/traceability/FormularioDePaso.tsx": 1,
  "app/components/traceability/MeasurementForm.tsx": 1,
  // Tanda 3 · fermentación y secado (7)
  "app/components/traceability/BandejasDelSecado.tsx": 3,
  "app/components/traceability/DryingForm.tsx": 1,
  "app/components/traceability/FermentationForm.tsx": 1,
  "app/components/traceability/ManejoDeFermentacionForm.tsx": 1,
  "app/components/traceability/TerminarFermentacionForm.tsx": 1,
  // Nidos trampa · ADR-202 (3)
  "app/components/apiary/NidosTrampaForms.tsx": 3,
};
const TOTAL_DE_LLAMADAS = 34;

/**
 * Los componentes que llaman a `useActionState` y NO se remontan, cada uno con su razón. La clave es `archivo › Componente`. Una exención se comprueba, no se
 * declara: el componente tiene que existir, seguir llamando a `useActionState` y no llevar ningún campo que el operario escriba o elija.
 */
const EXENTOS: Record<string, string> = {
  "app/beneficio/ajustes/Concesiones.tsx › FormularioQuitar":
    "sólo lleva los dos ids ocultos que pone la página (`beneficioId`, `assignmentId`) y el botón: no hay nada escrito que un rechazo pueda vaciar",
  "app/components/apiary/NidosTrampaForms.tsx › CorregirSistemaForm":
    "sólo lleva dos ocultos que pone la página (`hiveId`, `nidoTrampa`) y el botón: no hay nada escrito que un rechazo pueda vaciar",
};

// ── El análisis ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** El índice de la llave que cierra la que abre en `desde`, saltando cadenas. Lanza si no cierra: un guardia ciego no debe pasar. */
function cierreDeLlave(texto: string, desde: number): number {
  let profundidad = 0;
  for (let i = desde; i < texto.length; i++) {
    const c = texto[i]!;
    if (c === '"' || c === "'" || c === "`") {
      const fin = texto.indexOf(c, i + 1);
      if (fin === -1) break;
      i = fin;
    } else if (c === "{") profundidad++;
    else if (c === "}" && --profundidad === 0) return i;
  }
  throw new Error("una llave no cierra: el guardia quedó ciego");
}

/** La etiqueta de apertura entera de `<nombre …>`, desde `inicio` (donde está el `<`) hasta su `>`, sin cortarse en un `>` de dentro de una expresión o de una cadena. */
function aperturaDe(codigo: string, inicio: number, nombre: string): string {
  let i = inicio + 1 + nombre.length;
  while (i < codigo.length) {
    const c = codigo[i]!;
    if (c === "{") i = cierreDeLlave(codigo, i) + 1;
    else if (c === '"' || c === "'") {
      const fin = codigo.indexOf(c, i + 1);
      if (fin === -1) break;
      i = fin + 1;
    } else if (c === ">") return codigo.slice(inicio, i + 1);
    else i++;
  }
  throw new Error(`una etiqueta <${nombre} no cierra: el guardia quedó ciego`);
}

/**
 * Cada `<nombre …>` de un código, entero. No cuenta el que es sólo una cadena de JS (`"<form …>"`, con la comilla pegada al `<`): es texto, y contarlo dejaría que un
 * `<form>` sin `key` se escondiera detrás de uno escrito en una cadena.
 */
function etiquetas(codigo: string, nombre: string): string[] {
  const salida: string[] = [];
  for (const m of codigo.matchAll(new RegExp(`<${nombre}(?![\\w.:-])`, "g"))) {
    const antes = codigo[m.index! - 1];
    if (antes === '"' || antes === "'" || antes === "`") continue;
    salida.push(aperturaDe(codigo, m.index!, nombre));
  }
  return salida;
}

/** Los atributos de primer nivel de una etiqueta de apertura: `nombre={expresión}` y `nombre="cadena"` (un `{...resto}` se salta; uno sin valor es `true`). */
function atributosDe(etiqueta: string): Map<string, string> {
  const salida = new Map<string, string>();
  let i = etiqueta.search(/\s/);
  while (i >= 0 && i < etiqueta.length) {
    const resto = etiqueta.slice(i);
    const blancos = /^\s+/.exec(resto);
    if (blancos) {
      i += blancos[0].length;
      continue;
    }
    if (resto.startsWith(">") || resto.startsWith("/>")) break;
    if (resto.startsWith("{")) {
      i = cierreDeLlave(etiqueta, i) + 1;
      continue;
    }
    const nombre = /^[\w:-]+/.exec(resto)?.[0];
    if (nombre === undefined) throw new Error(`no entiendo «${resto.slice(0, 30)}» en ${etiqueta.slice(0, 60)}: el guardia quedó ciego`);
    i += nombre.length;
    if (etiqueta[i] !== "=") {
      salida.set(nombre, "true");
      continue;
    }
    i += 1;
    const c = etiqueta[i];
    if (c === "{") {
      const fin = cierreDeLlave(etiqueta, i);
      salida.set(nombre, etiqueta.slice(i + 1, fin).trim());
      i = fin + 1;
    } else if (c === '"' || c === "'") {
      const fin = etiqueta.indexOf(c, i + 1);
      if (fin === -1) throw new Error(`una cadena no cierra en ${etiqueta.slice(0, 60)}: el guardia quedó ciego`);
      salida.set(nombre, etiqueta.slice(i + 1, fin));
      i = fin + 1;
    } else throw new Error(`no entiendo el valor de «${nombre}» en ${etiqueta.slice(0, 60)}: el guardia quedó ciego`);
  }
  return salida;
}

/** Las funciones de primer nivel de un código (ya sin comentarios), cada una desde su declaración hasta la siguiente declaración de primer nivel. */
function funciones(codigo: string): { nombre: string; cuerpo: string }[] {
  const siguiente = /^(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function|const|let|var|interface|type|class|enum)\b/m;
  return [...codigo.matchAll(/^(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+(\w+)/gm)].map((m) => {
    const desde = m.index!;
    const fin = codigo.slice(desde + m[0].length).search(siguiente);
    return { nombre: m[1]!, cuerpo: codigo.slice(desde, fin === -1 ? undefined : desde + m[0].length + fin) };
  });
}

const llamadasAUseActionState = (codigo: string) => [...codigo.matchAll(/\buseActionState\(/g)].length;

interface Componente {
  nombre: string;
  llamadas: number;
  /** Lo que le falta para remontarse con cada respuesta de su acción; vacío si está bien. */
  problemas: string[];
  /** ¿Lleva algún campo que el operario escriba o elija (`<select>`, `<textarea>` o un `<input>` que no es `type="hidden"`)? */
  conCampos: boolean;
}

/**
 * Todos los componentes de un archivo (código ya sin comentarios) que llaman a `useActionState`. Por cada uno: cada `useActionState` tiene la forma `const [estado,
 * despachador, …] = …`, llama a `useVueltaDeLaAccion(estado)`, y cada `<form>` cuya acción es ese despachador lleva `key={esa vuelta}`. Y se queja de lo que no
 * sabe leer en vez de pasarlo.
 */
function analizar(codigo: string): { llamadas: number; componentes: Componente[]; problemasDelArchivo: string[] } {
  const llamadas = llamadasAUseActionState(codigo);
  const componentes: Componente[] = [];
  for (const { nombre, cuerpo } of funciones(codigo)) {
    const n = llamadasAUseActionState(cuerpo);
    if (n === 0) continue;
    const problemas: string[] = [];
    const pares = [...cuerpo.matchAll(/const\s+\[\s*(\w+)\s*,\s*(\w+)\s*(?:,\s*\w+\s*)?\]\s*=\s*useActionState\(/g)].map((m) => ({ estado: m[1]!, despachador: m[2]! }));
    if (pares.length !== n) problemas.push(`${n} llamadas a useActionState y sólo ${pares.length} con la forma «const [estado, acción] = …»: no se sabe a qué <form> pertenece cada una`);
    const vueltas = [...cuerpo.matchAll(/const\s+(\w+)\s*=\s*useVueltaDeLaAccion\(\s*(\w+)\s*\)/g)].map((m) => ({ vuelta: m[1]!, estado: m[2]! }));
    const formularios = etiquetas(cuerpo, "form").map((e) => atributosDe(e));
    const ligadoA = (accion: string | undefined, despachador: string) => accion !== undefined && new RegExp(`(?<![\\w$])${despachador}(?![\\w$])`).test(accion);
    for (const f of formularios) {
      const accion = f.get("action");
      const suyos = pares.filter((p) => ligadoA(accion, p.despachador));
      if (suyos.length !== 1) {
        problemas.push(`un <form action={${accion ?? "(sin action)"}}> cuya acción no es el despachador de UN useActionState del componente (${pares.map((p) => p.despachador).join(", ") || "ninguno"})`);
        continue;
      }
      const { estado, despachador } = suyos[0]!;
      const vuelta = vueltas.find((v) => v.estado === estado);
      if (vuelta === undefined) {
        problemas.push(`no llama a useVueltaDeLaAccion(${estado}), la vuelta del estado de ${despachador}`);
        continue;
      }
      const key = f.get("key");
      if (key !== vuelta.vuelta) problemas.push(`su <form action={${accion}}> ${key === undefined ? "no lleva key" : `lleva key={${key}}`} y tendría que llevar key={${vuelta.vuelta}}`);
    }
    for (const { despachador } of pares) {
      if (!formularios.some((f) => ligadoA(f.get("action"), despachador))) problemas.push(`ningún <form> lleva por acción su despachador ${despachador}: no se sabe qué remontar`);
    }
    const conCampos =
      etiquetas(cuerpo, "select").length > 0 ||
      etiquetas(cuerpo, "textarea").length > 0 ||
      etiquetas(cuerpo, "input").some((e) => atributosDe(e).get("type") !== "hidden");
    componentes.push({ nombre, llamadas: n, problemas, conCampos });
  }
  const problemasDelArchivo: string[] = [];
  const enFunciones = componentes.reduce((suma, c) => suma + c.llamadas, 0);
  if (enFunciones !== llamadas) problemasDelArchivo.push(`${llamadas} llamadas a useActionState en el archivo y sólo ${enFunciones} dentro de una \`function\` de primer nivel: las otras no se analizan`);
  return { llamadas, componentes, problemasDelArchivo };
}

/** Lo que está mal en un archivo: por componente (con su nombre) y por archivo. Las exenciones se aplican aquí; una exención que no se cumple es un problema. */
function problemasDe(ruta: string, codigo: string, exentos: Record<string, string>): string[] {
  const { componentes, problemasDelArchivo } = analizar(codigo);
  const problemas = [...problemasDelArchivo.map((p) => `${ruta}: ${p}`)];
  for (const c of componentes) {
    if (`${ruta} › ${c.nombre}` in exentos) {
      if (c.conCampos) problemas.push(`${ruta} › ${c.nombre}: está EXENTO por no llevar campos del operario, y ya los lleva`);
      continue;
    }
    for (const p of c.problemas) problemas.push(`${ruta} › ${c.nombre}: ${p}`);
  }
  return problemas;
}
/** Las exenciones que ya no tienen su componente (o su componente ya no llama a `useActionState`). */
function exentosHuerfanos(ruta: string, codigo: string, exentos: Record<string, string>): string[] {
  const vistos = new Set(analizar(codigo).componentes.map((c) => `${ruta} › ${c.nombre}`));
  return Object.keys(exentos).filter((k) => k.startsWith(`${ruta} › `) && !vistos.has(k));
}

const fuente = (ruta: string) => sinComentarios(readFileSync(ruta, "utf8"));

// ── Los 17 archivos ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe("los 17 archivos: todo componente con useActionState se remonta con la respuesta de su acción, o está exento con su razón", () => {
  for (const ruta of Object.keys(ARCHIVOS)) {
    it(`${ruta}: cada componente llama a useVueltaDeLaAccion con SU estado y cada <form> de su acción lleva esa key`, () => {
      const problemas = problemasDe(ruta, fuente(ruta), EXENTOS);
      // El mensaje nombra cada componente y lo que le falta: el diff de un arreglo largo no siempre cabe en lo que se imprime.
      expect(problemas, problemas.join(" | ")).toEqual([]);
    });
  }

  it("control: el guardia ve las 34 llamadas a useActionState de los 17 archivos —las cuenta, y cae diciendo cuántas vio—, y cada archivo las que debe", () => {
    const vistas = Object.fromEntries(Object.keys(ARCHIVOS).map((ruta) => [ruta, analizar(fuente(ruta)).llamadas]));
    const total = Object.values(vistas).reduce((suma, n) => suma + n, 0);
    expect(total, `el guardia vio ${total} llamadas a useActionState y esperaba ${TOTAL_DE_LLAMADAS}: un formulario nuevo o quitado; decide si se remonta o se exime`).toBe(TOTAL_DE_LLAMADAS);
    // Y archivo por archivo: el mismo total con una llamada de menos en uno y de más en otro no pasa.
    expect(vistas, "las llamadas a useActionState de cada archivo no son las que declara ARCHIVOS").toEqual(ARCHIVOS);
    expect(Object.keys(ARCHIVOS), "los archivos vigilados").toHaveLength(17);
    // Y los componentes que halló son los que llaman: ninguna llamada quedó fuera de una función reconocida (la otra mitad del control, por archivo).
    for (const ruta of Object.keys(ARCHIVOS)) {
      const a = analizar(fuente(ruta));
      expect(a.problemasDelArchivo, ruta).toEqual([]);
      expect(a.componentes.reduce((suma, c) => suma + c.llamadas, 0), `${ruta}: las llamadas dentro de los componentes no suman las del archivo`).toBe(a.llamadas);
    }
  });

  it("control: de los 34, dos están exentos y los otros 32 se remontan; cada exento existe todavía, llama a useActionState y no lleva campos del operario", () => {
    const exentas = Object.keys(EXENTOS);
    expect(exentas, "las exenciones declaradas").toHaveLength(2);
    for (const ruta of Object.keys(ARCHIVOS)) {
      expect(exentosHuerfanos(ruta, fuente(ruta), EXENTOS), `${ruta}: exenciones de un componente que ya no está`).toEqual([]);
    }
    for (const clave of exentas) {
      const [ruta, nombre] = clave.split(" › ") as [string, string];
      expect(ruta in ARCHIVOS, `${clave}: el archivo no es de los 17`).toBe(true);
      const componente = analizar(fuente(ruta)).componentes.find((c) => c.nombre === nombre);
      expect(componente, `${clave}: el componente exento ya no llama a useActionState (o ya no existe)`).toBeDefined();
      expect(componente!.conCampos, `${clave}: está exento por no llevar campos del operario, y ya los lleva`).toBe(false);
    }
    // Y los otros 32 son los que el análisis encontró SIN exención: 34 menos 2.
    const sinExencion = Object.keys(ARCHIVOS).flatMap((ruta) => analizar(fuente(ruta)).componentes.filter((c) => !(`${ruta} › ${c.nombre}` in EXENTOS)).map((c) => c.llamadas));
    expect(sinExencion.reduce((suma, n) => suma + n, 0), "las llamadas de los componentes sin exención").toBe(TOTAL_DE_LLAMADAS - 2);
  });
});

// ── El análisis, con entradas hostiles escritas a mano ───────────────────────────────────────────────────────────────────────────────────

describe("control del análisis: lo que dice «bien» y lo que dice «mal», con entradas escritas a mano (no sólo el árbol real)", () => {
  const BIEN = `
export function Uno({ lotId }: Props) {
  const [estado, accion] = useActionState(algoAction, {});
  const vuelta = useVueltaDeLaAccion(estado);
  return <form key={vuelta} action={accion} className="nn-form"><input type="hidden" name="lotId" value={lotId} /><input name="x" /></form>;
}
`;
  const problemas = (codigo: string, exentos: Record<string, string> = {}) => problemasDe("X.tsx", sinComentarios(codigo), exentos);

  it("un componente bien hecho no da problemas, y se ve su llamada", () => {
    expect(problemas(BIEN)).toEqual([]);
    expect(analizar(sinComentarios(BIEN))).toMatchObject({ llamadas: 1, componentes: [{ nombre: "Uno", llamadas: 1, conCampos: true }] });
  });

  it("sin la key: el problema nombra el componente y lo que le falta", () => {
    const sinKey = BIEN.replace("<form key={vuelta} action", "<form action");
    expect(problemas(sinKey)).toEqual(["X.tsx › Uno: su <form action={accion}> no lleva key y tendría que llevar key={vuelta}"]);
  });

  it("sin llamar a useVueltaDeLaAccion con su estado: el problema lo dice", () => {
    const sinVuelta = BIEN.replace("const vuelta = useVueltaDeLaAccion(estado);", "const vuelta = 0;");
    expect(problemas(sinVuelta)).toEqual(["X.tsx › Uno: no llama a useVueltaDeLaAccion(estado), la vuelta del estado de accion"]);
    // …y llamarla con el estado de OTRA acción tampoco cuenta.
    const conOtro = BIEN.replace("useVueltaDeLaAccion(estado)", "useVueltaDeLaAccion(otro)");
    expect(problemas(conOtro)).toEqual(["X.tsx › Uno: no llama a useVueltaDeLaAccion(estado), la vuelta del estado de accion"]);
  });

  it("lo comentado no cuenta: una key o una vuelta que sólo están en un comentario no salvan al componente", () => {
    const enComentario = BIEN.replace("<form key={vuelta} action={accion}", "{/* <form key={vuelta} action={accion}> */}<form action={accion}").replace(
      "const vuelta = useVueltaDeLaAccion(estado);",
      "// const vuelta = useVueltaDeLaAccion(estado);\n  const vuelta = 0;",
    );
    expect(problemas(enComentario).length).toBeGreaterThan(0);
    expect(problemas(enComentario)[0]).toContain("no llama a useVueltaDeLaAccion(estado)");
  });

  it("un <form …> escrito DENTRO de una cadena no se cuenta como un formulario: no esconde al real", () => {
    const real = BIEN.replace("<form key={vuelta} action", "<form action");
    const conCadena = real.replace("return <form", 'const falso = "<form key={vuelta} action={accion}>";\n  return <form');
    // Con la cadena y el `<form>` real sin key, el real sigue señalado; y la cadena sola, sin ningún `<form>` real, deja el despachador sin nadie.
    expect(problemas(conCadena)).toEqual(["X.tsx › Uno: su <form action={accion}> no lleva key y tendría que llevar key={vuelta}"]);
    const soloCadena = BIEN.replace(/return <form[\s\S]*<\/form>;/, 'return <p>{"<form key={vuelta} action={accion}>"}</p>;');
    expect(problemas(soloCadena)).toEqual(["X.tsx › Uno: ningún <form> lleva por acción su despachador accion: no se sabe qué remontar"]);
  });

  it("dos estados en un componente: cada <form> lleva la vuelta de SU acción —ni la de la otra, ni un prefijo del nombre (accion contra accionMover)—", () => {
    const DOS = `
export function Dos() {
  const [cargar, accion] = useActionState(aAction, {});
  const [bajar, accionMover] = useActionState(bAction, {});
  const vueltaDeCargar = useVueltaDeLaAccion(cargar);
  const vueltaDeBajar = useVueltaDeLaAccion(bajar);
  return <section><form key={vueltaDeCargar} action={accion}><input /></form><form key={vueltaDeBajar} action={accionMover}><input /></form></section>;
}
`;
    expect(problemas(DOS)).toEqual([]);
    // La key de uno atada a la vuelta del otro compila y remonta con la respuesta equivocada: es un problema.
    const cruzada = DOS.replace("<form key={vueltaDeCargar} action={accion}>", "<form key={vueltaDeBajar} action={accion}>");
    expect(problemas(cruzada)).toEqual(["X.tsx › Dos: su <form action={accion}> lleva key={vueltaDeBajar} y tendría que llevar key={vueltaDeCargar}"]);
    // Control del prefijo: `accion` no se confunde con `accionMover`; si se confundiera, el segundo <form> «usaría» dos despachadores y esto daría otro problema.
    expect(problemas(DOS.replace("key={vueltaDeBajar} action={accionMover}", "action={accionMover}"))).toEqual([
      "X.tsx › Dos: su <form action={accionMover}> no lleva key y tendría que llevar key={vueltaDeBajar}",
    ]);
  });

  it("una acción envuelta (como `action={(datos) => formAction(otra(datos))}`) se liga a su despachador; un `>` dentro de la expresión no corta la etiqueta", () => {
    const ENVUELTA = `
export function Envuelta() {
  const [state, formAction, pending] = useActionState(aAction, {});
  const vuelta = useVueltaDeLaAccion(state);
  return <form key={vuelta} action={(datos) => formAction(sinVacios(datos))} className="nn-form" style={{ maxWidth: 480 }}><button disabled={pending}>x</button></form>;
}
`;
    expect(problemas(ENVUELTA)).toEqual([]);
    expect(problemas(ENVUELTA.replace("<form key={vuelta} action", "<form action"))).toEqual([
      "X.tsx › Envuelta: su <form action={(datos) => formAction(sinVacios(datos))}> no lleva key y tendría que llevar key={vuelta}",
    ]);
  });

  it("lo que no sabe leer es un problema, no un verde: un useActionState sin la forma de dos nombres, un <form> con otra acción, uno que no está en una function", () => {
    expect(problemas(BIEN.replace("const [estado, accion] =", "const r ="))).toEqual([
      "X.tsx › Uno: 1 llamadas a useActionState y sólo 0 con la forma «const [estado, acción] = …»: no se sabe a qué <form> pertenece cada una",
      "X.tsx › Uno: un <form action={accion}> cuya acción no es el despachador de UN useActionState del componente (ninguno)",
    ]);
    expect(problemas(BIEN.replace("<form key={vuelta} action={accion}", "<form key={vuelta} action={otraAccion}"))).toEqual([
      "X.tsx › Uno: un <form action={otraAccion}> cuya acción no es el despachador de UN useActionState del componente (accion)",
      "X.tsx › Uno: ningún <form> lleva por acción su despachador accion: no se sabe qué remontar",
    ]);
    const flecha = BIEN.replace("export function Uno({ lotId }: Props) {", "export const Uno = ({ lotId }: Props) => {").replace(/\}\n$/, "};\n");
    expect(problemas(flecha)).toEqual(["X.tsx: 1 llamadas a useActionState en el archivo y sólo 0 dentro de una `function` de primer nivel: las otras no se analizan"]);
    // Una etiqueta que no cierra lanza («el guardia quedó ciego»): no se calla.
    expect(() => problemas("export function A() {\n  const [e, a] = useActionState(x, {});\n  return <form action={a;\n}")).toThrow(/ciego/);
  });

  it("las exenciones: se cumple si el componente sólo lleva ocultos; si gana un campo, o ya no existe, es un problema", () => {
    const QUITAR = `
export function Quitar({ id }: Props) {
  const [estado, accion] = useActionState(quitarAction, {});
  return <form action={accion}><input type="hidden" name="id" value={id} /><button>quitar</button></form>;
}
`;
    const exentos = { "X.tsx › Quitar": "sólo lleva un id oculto y el botón" };
    // Sin exención, un formulario sin remonte es un problema; con ella, no.
    expect(problemas(QUITAR)).toEqual(["X.tsx › Quitar: no llama a useVueltaDeLaAccion(estado), la vuelta del estado de accion"]);
    expect(problemas(QUITAR, exentos)).toEqual([]);
    expect(analizar(sinComentarios(QUITAR)).componentes[0]!.conCampos).toBe(false);
    // Gana un campo del operario: la exención deja de valer.
    const conCampo = QUITAR.replace("<button>", '<input name="razon" /><button>');
    expect(problemas(conCampo, exentos)).toEqual(["X.tsx › Quitar: está EXENTO por no llevar campos del operario, y ya los lleva"]);
    // Y una exención de un componente que no existe se ve como huérfana.
    expect(exentosHuerfanos("X.tsx", sinComentarios(QUITAR), { ...exentos, "X.tsx › Fantasma": "ya no está", "Y.tsx › Otro": "de otro archivo" })).toEqual(["X.tsx › Fantasma"]);
  });
});
