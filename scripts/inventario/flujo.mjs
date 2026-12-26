/**
 * **Qué permiso está garantizado en cada punto del código** (ficha 005).
 *
 * La compuerta por acción pregunta si a una escritura se puede llegar sin haber
 * exigido una acción de escritura. Eso es una propiedad de los **caminos**, así
 * que se recorre el código como corre: sentencia a sentencia, llevando lo que ya
 * está garantizado, y en cada escritura y en cada llamada se apunta. La primera
 * versión miraba los antepasados de cada `can` para adivinar si era obligatorio,
 * y dos revisiones seguidas le encontraron caminos que no veía.
 *
 * **Lo garantizado es una lista de cláusulas**: de cada una basta un átomo
 * —«recurso : acción»— y hacen falta todas. `[]` es «nada», `null` es «ahí no se
 * llega». Dos cosas seguidas se suman (`y`); dos caminos que confluyen garantizan
 * sólo lo que garantizan los dos (`o`).
 *
 * De cada función se sabe qué queda garantizado cuando termina (`d`), cuando
 * devuelve algo verdadero (`t`) y cuando devuelve algo falso (`f`). Un `can`
 * suelto no garantiza nada: hay que mirar lo que contestó.
 *
 * **Lo que no se sabe no debe sumar.** Una promesa que nadie espera no ha
 * comprobado nada; lo que corre a la vez en un `Promise.all` no ve lo que
 * comprueba su vecino; lo que se le pasa a una función de fuera puede no
 * llamarse; y una función que se usa como valor puede llamarla cualquiera. Es la
 * intención, no una prueba: la lista de abajo dice dónde no se cumple.
 *
 * Una cláusula puede llevar además dos átomos que no son permisos, y que resuelve
 * quien llama: **una pregunta sobre un parámetro** (`si input.cama != null`), para
 * que varios `if` que se complementan no parezcan dejar un hueco, y **la llamada
 * a un parámetro** (`puede(…)`), para que un helper que recibe la comprobación
 * exija lo que ella exija.
 *
 * **Lo que no ve** (cada línea medida con un caso el 2026-12-26). Da verde y no debería:
 *  - un `for` (también `for…of`) se da por recorrido al menos una vez, así que
 *    exigir por cada elemento de una lista que puede venir vacía cuenta como exigir;
 *  - no mira SOBRE QUÉ se pide el permiso: pedirlo sobre un lote y escribir otro
 *    pasa (el recurso lo juzga la otra compuerta; el objeto, ninguna);
 *  - si el objeto por el que se pregunta se cambia a través de otro nombre
 *    (`const o = i; o.a = null`) o dentro de otra función que lo recibe, no se entera;
 *  - una `async` pasada donde se pide `void`, a una función que devuelve lo que
 *    ésta le da y a la que nadie espera;
 *  - no ve escrituras anidadas (`create: { hijos: … }`), ni `$executeRaw`, ni la
 *    que se hace con el método en una variable, con `.call` o con un nombre calculado.
 * Da rojo y no debería:
 *  - el sí o no guardado antes de mirarlo: en una bandera `let`, en un objeto,
 *    desestructurado de un `Promise.all` o pasado como argumento a quien lanza;
 *  - `const p = exige(); await p;`;
 *  - una función guardada en un objeto y llamada por su propiedad;
 *  - la que se guarda en un `let`, comparte sentencia `const` con otra o va
 *    envuelta en algo que no es el `cache` de React;
 *  - una función de dentro que se llama a sí misma y recibe la acción, o que se
 *    guarda como valor aunque sea después de exigir;
 *  - una escritura dentro de lo que se le pasa a la función que exige el permiso;
 *  - un `switch` que cubre todos los casos y no tiene `default`;
 *  - una acción que depende de una bandera con la que luego se sale, o que viene
 *    del valor por omisión de un parámetro desestructurado;
 *  - si algo del recurso del dominio está garantizado, tiene que ser de escritura,
 *    aunque otro recurso ya dé una.
 * Y la partición —`view` y `export` miran, todo lo demás escribe— es una elección
 * del código, no una decisión del dueño.
 */
import ts from "typescript";
import { escriturasEnNodo } from "./analizar.mjs";

export const clave = (archivo, nombre) => `${archivo}:${nombre}`;

/** Las acciones que sólo miran. */
export const ACCIONES_DE_LECTURA = ["view", "export"];
const esDeEscritura = (accion) => accion !== "?" && !ACCIONES_DE_LECTURA.includes(accion);

// ——— Qué declara un identificador y qué puede valer una expresión ———

export const desnudo = (e) => {
  let x = e;
  while (x && (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) ||
               ts.isNonNullExpression(x))) x = x.expression;
  return x;
};

export function declaracionDe(checker, id) {
  let s = checker.getSymbolAtLocation(id);
  if (!s) return null;
  if (s.flags & ts.SymbolFlags.Alias) {
    try { s = checker.getAliasedSymbol(s); } catch { return null; }
  }
  return s.valueDeclaration ?? s.declarations?.[0] ?? null;
}

const esConstante = (d) => ts.isVariableDeclaration(d) && !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const);
const esFuncionLiteral = (e) => !!e && (ts.isArrowFunction(e) || ts.isFunctionExpression(e));
/** `cache` de React devuelve lo que le pasan; de cualquier otro envoltorio no se sabe qué hace. */
const esCacheDeReact = (e) => ts.isIdentifier(e.expression) && e.expression.text === "cache" &&
  e.getSourceFile().statements.some((st) => ts.isImportDeclaration(st) && st.moduleSpecifier.text === "react");

/**
 * La función que hay detrás de una declaración: ella misma, o la de su inicializador
 * (`const f = () => …`). Con `let` no se sabe cuál es la que habrá al llamarla.
 */
export function funcionDe(d) {
  if (!d) return null;
  if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) return d;
  if (ts.isVariableDeclaration(d) && !esConstante(d)) return null;
  let e = desnudo(d.initializer);
  if (e && ts.isCallExpression(e) && e.arguments.length === 1 && esCacheDeReact(e)) e = desnudo(e.arguments[0]);
  return esFuncionLiteral(e) ? e : null;
}
/** Un nombre que guarda lo que sale de envolver una función sigue siendo una función para quien lo usa. */
const envuelveUnaFuncion = (d) => {
  const e = desnudo(d?.initializer);
  return !!e && ts.isCallExpression(e) && e.arguments.some((a) => esFuncionLiteral(desnudo(a)));
};

/** `a`, `"a"` o `1`. Una clave calculada no se sabe cuál es. */
const claveDe = (n) => (n && (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n)) ? n.text : null);
const calculada = (p) => ts.isSpreadAssignment(p) || (p.name && ts.isComputedPropertyName(p.name));
const DESCONOCIDO = { k: "?" };
const literales = (v) => ({ k: "lit", v: [...new Set(v)].sort() });

/** Aquello sobre lo que `n` escribe, si escribe: `a = …`, `a++`, `delete a.b`, `for (a of …)`. */
const blancoDe = (n) => {
  const K = ts.SyntaxKind;
  if (ts.isBinaryExpression(n)) {
    return n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment ? n.left : null;
  }
  if (ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) {
    return n.operator === K.PlusPlusToken || n.operator === K.MinusMinusToken ? n.operand : null;
  }
  if (ts.isDeleteExpression(n)) return n.expression;
  if ((ts.isForOfStatement(n) || ts.isForInStatement(n)) && !ts.isVariableDeclarationList(n.initializer)) return n.initializer;
  return null;
};
const algunNodo = (n, cumple) => cumple(n) || !!ts.forEachChild(n, (h) => algunNodo(h, cumple) || undefined);

/** A un nombre se le puede volver a asignar, y entonces ya no vale lo que se leyó al declararlo. */
function reasignado(checker, declaracion, ambito = declaracion.parent) {
  const es = (x) => ts.isIdentifier(x) && (declaracionDe(checker, x) === declaracion ||
    (ts.isShorthandPropertyAssignment(x.parent) &&
      checker.getShorthandAssignmentValueSymbol(x.parent)?.valueDeclaration === declaracion));
  return algunNodo(ambito, (n) => {
    const b = desnudo(blancoDe(n));
    if (!b) return false;
    // `[a] = …` y `({ a } = …)` también asignan.
    return ts.isArrayLiteralExpression(b) || ts.isObjectLiteralExpression(b) ? algunNodo(b, es) : es(b);
  });
}

/**
 * Qué cadenas puede valer una expresión. `elementos` pide las de **cada elemento**
 * de una lista (`for (const a of acciones)`). Devuelve `{k:"lit"}`, `{k:"par"}`
 * —lo decide quien llama— o `{k:"?"}`.
 */
function valores(checker, expr, elementos = false, hondo = 0) {
  const e = desnudo(expr);
  if (!e || hondo > 8) return DESCONOCIDO;
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return elementos ? DESCONOCIDO : literales([e.text]);
  if (ts.isArrayLiteralExpression(e)) {
    if (!elementos) return DESCONOCIDO;
    const partes = e.elements.map((x) => valores(checker, x, false, hondo + 1));
    return partes.length && partes.every((x) => x.k === "lit") ? literales(partes.flatMap((x) => x.v)) : DESCONOCIDO;
  }
  if (ts.isConditionalExpression(e)) {
    const a = valores(checker, e.whenTrue, elementos, hondo + 1);
    const b = valores(checker, e.whenFalse, elementos, hondo + 1);
    return a.k === "lit" && b.k === "lit" ? literales([...a.v, ...b.v]) : DESCONOCIDO;
  }
  if (ts.isPropertyAccessExpression(e)) return elementos ? DESCONOCIDO : propiedadDe(checker, e.expression, e.name.text, hondo + 1);
  if (!ts.isIdentifier(e)) return DESCONOCIDO;
  return deDeclaracion(checker, declaracionDe(checker, e), elementos, hondo);
}

function deDeclaracion(checker, d, elementos, hondo) {
  if (!d) return DESCONOCIDO;
  if (ts.isBindingElement(d) && !d.initializer && !d.dotDotDotToken && ts.isObjectBindingPattern(d.parent)) {
    const dueno = d.parent.parent, clave_ = d.propertyName ?? d.name;
    if (!ts.isIdentifier(clave_)) return DESCONOCIDO;
    // `({ accion }: Opciones)`: una propiedad de lo que pasen en esa posición.
    if (ts.isParameter(dueno)) {
      if (reasignado(checker, d, dueno.parent)) return DESCONOCIDO;
      return { k: "par", fn: dueno.parent, i: dueno.parent.parameters.indexOf(dueno), prop: clave_.text, elementos };
    }
    // `const { accion } = politica;`
    return esConstante(dueno) && dueno.initializer && !elementos
      ? propiedadDe(checker, dueno.initializer, clave_.text, hondo + 1) : DESCONOCIDO;
  }
  if (ts.isParameter(d)) {
    if (reasignado(checker, d) || retocado(checker, d)) return DESCONOCIDO;
    return { k: "par", fn: d.parent, i: d.parent.parameters.indexOf(d), prop: null, elementos };
  }
  if (!ts.isVariableDeclaration(d)) return DESCONOCIDO;
  const lista = d.parent;
  if (lista && ts.isVariableDeclarationList(lista) && ts.isForOfStatement(lista.parent)) {
    return elementos || reasignado(checker, d, lista.parent) ? DESCONOCIDO
      : valores(checker, lista.parent.expression, true, hondo + 1);
  }
  return esConstante(d) && d.initializer && !retocado(checker, d, d.getSourceFile())
    ? valores(checker, d.initializer, elementos, hondo + 1) : DESCONOCIDO;
}

/** `objeto.prop`, donde `objeto` es un literal, una constante o un parámetro. */
function propiedadDe(checker, objeto, prop, hondo = 0) {
  let e = desnudo(objeto);
  if (!e || hondo > 8) return DESCONOCIDO;
  if (ts.isIdentifier(e)) {
    const d = declaracionDe(checker, e);
    if (d && ts.isParameter(d)) {
      if (reasignado(checker, d) || retocado(checker, d)) return DESCONOCIDO;
      return { k: "par", fn: d.parent, i: d.parent.parameters.indexOf(d), prop, elementos: false };
    }
    if (!d || !esConstante(d) || !d.initializer || retocado(checker, d, d.getSourceFile())) return DESCONOCIDO;
    e = desnudo(d.initializer);
  }
  if (!ts.isObjectLiteralExpression(e)) return DESCONOCIDO;
  let hallado = DESCONOCIDO;
  for (const p of e.properties) {
    if (calculada(p)) hallado = DESCONOCIDO; // puede pisar lo anterior
    else if (claveDe(p.name) !== prop) continue;
    else if (ts.isPropertyAssignment(p)) hallado = valores(checker, p.initializer, false, hondo + 1);
    else if (ts.isShorthandPropertyAssignment(p)) {
      // El símbolo de `{ action }` es la propiedad; el que dice cuánto vale es otro.
      hallado = deDeclaracion(checker, checker.getShorthandAssignmentValueSymbol(p)?.valueDeclaration, false, hondo + 1);
    } else hallado = DESCONOCIDO;
  }
  return hallado;
}

const MUTAN = /^(push|unshift|splice|fill|copyWithin)$/;
const retocados = new WeakMap();
/**
 * ¿Se le cambia algo por dentro (`p.x = …`, `lista.push(x)`, `Object.assign(p, …)`)?
 * Entonces lo que se leyó al declararlo ya no vale.
 */
function retocado(checker, declaracion, ambito = declaracion.parent) {
  if (retocados.has(declaracion)) return retocados.get(declaracion);
  let si = false;
  const raiz = (e) => (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) ? raiz(desnudo(e.expression)) : e);
  const esElla = (e) => !!e && ts.isIdentifier(e) && declaracionDe(checker, e) === declaracion;
  const porDentro = (x) => (ts.isPropertyAccessExpression(x) || ts.isElementAccessExpression(x)) && esElla(raiz(x));
  (function walk(n) {
    const lado = desnudo(blancoDe(n));
    if (lado && !ts.isIdentifier(lado) && algunNodo(lado, porDentro)) si = true;
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const { expression: sobre, name } = n.expression;
      if (MUTAN.test(name.text) && esElla(raiz(desnudo(sobre)))) si = true;
      if (name.text === "assign" && ts.isIdentifier(sobre) && sobre.text === "Object" && esElla(desnudo(n.arguments[0]))) si = true;
    }
    if (!si) ts.forEachChild(n, walk);
  })(ambito);
  retocados.set(declaracion, si);
  return si;
}

/** `p` o `p.a.b`, con `p` un parámetro que no cambia: lo que se puede preguntar dos veces. */
function rutaDeParametro(checker, expr) {
  let e = desnudo(expr);
  const ruta = [];
  while (e && ts.isPropertyAccessExpression(e)) { ruta.unshift(e.name.text); e = desnudo(e.expression); }
  if (!e || !ts.isIdentifier(e) || e.text === "undefined") return null;
  const d = declaracionDe(checker, e);
  if (!d || !ts.isParameter(d) || reasignado(checker, d) || retocado(checker, d)) return null;
  return { fn: d.parent, i: d.parent.parameters.indexOf(d), ruta };
}

const PRUEBAS = {
  "vale": (v) => Boolean(v),
  "==null": (v) => v === null || v === undefined,
  "===null": (v) => v === null,
  "===undefined": (v) => v === undefined,
};

/** ¿Puede lo que se pasa venir vacío? */
const puedeFaltar = (checker, x) => {
  const t = checker.getTypeAtLocation(x), F = ts.TypeFlags;
  return (t.isUnion() ? t.types : [t]).some((p) => p.flags & (F.Undefined | F.Void | F.Any | F.Unknown | F.TypeParameter));
};

/** Una pregunta sobre un parámetro de `fn`, vista desde una llamada: `true`, `false`, otra pregunta o `null` (no se sabe). */
function sustituyePregunta(checker, v, args) {
  if (!args || args.slice(0, v.i + 1).some((a) => ts.isSpreadElement(a))) return null;
  const sabido = (valor) => PRUEBAS[v.prueba](valor);
  const porOmision = v.fn.parameters[v.i]?.initializer;
  let e = desnudo(args[v.i]);
  if (!e || (ts.isIdentifier(e) && e.text === "undefined")) {
    e = desnudo(porOmision);
    if (!e) return sabido(undefined);
  } else if (porOmision && puedeFaltar(checker, e)) return null; // si viene vacío, llega el valor por omisión
  for (let paso = 0; paso <= v.ruta.length; paso++) {
    const enCaller = rutaDeParametro(checker, e);
    if (enCaller) return { ...enCaller, ruta: [...enCaller.ruta, ...v.ruta.slice(paso)], prueba: v.prueba };
    if (ts.isIdentifier(e)) {
      const d = declaracionDe(checker, e);
      if (!d || !esConstante(d) || !d.initializer || retocado(checker, d, d.getSourceFile())) return null;
      e = desnudo(d.initializer);
    }
    if (paso === v.ruta.length) break;
    if (!ts.isObjectLiteralExpression(e) || e.properties.some(calculada)) return null;
    const p = e.properties.find((x) => claveDe(x.name) === v.ruta[paso]);
    if (!p) return sabido(undefined);
    e = ts.isPropertyAssignment(p) ? desnudo(p.initializer) : ts.isShorthandPropertyAssignment(p) ? p.name : null;
    if (!e) return null;
  }
  const K = ts.SyntaxKind;
  if (e.kind === K.TrueKeyword) return sabido(true);
  if (e.kind === K.FalseKeyword) return sabido(false);
  if (e.kind === K.NullKeyword) return sabido(null);
  if (ts.isStringLiteral(e)) return sabido(e.text);
  if (ts.isNumericLiteral(e)) return sabido(Number(e.text));
  if (ts.isObjectLiteralExpression(e) || ts.isArrayLiteralExpression(e) || ts.isFunctionLike(e)) return sabido({});
  return null;
}

/** Lo que vale en `fn` un átomo que dependía de sus parámetros, visto desde una llamada con `args`. */
function sustituyeValor(checker, v, fn, args) {
  if (v.k !== "par" || v.fn !== fn) return v;
  if (!args || args.slice(0, v.i + 1).some((a) => ts.isSpreadElement(a))) return DESCONOCIDO;
  let expr = args[v.i];
  if (!expr || (ts.isIdentifier(expr) && expr.text === "undefined")) expr = fn.parameters[v.i]?.initializer;
  if (!expr) return DESCONOCIDO;
  return v.prop ? propiedadDe(checker, expr, v.prop) : valores(checker, expr, v.elementos);
}

// ——— Las cláusulas ———

const ids = new WeakMap();
let siguiente = 0;
const idDe = (n) => ids.get(n) ?? (ids.set(n, ++siguiente), siguiente);
const firma = (v) => (v.k === "lit" ? `L${v.v.join("|")}` : v.k === "par" ? `P${idDe(v.fn)}.${v.i}.${v.prop}.${v.elementos}` : "?");
const pregunta = (v) => `?${idDe(v.fn)}.${v.i}.${v.ruta.join(".")}|${v.prueba}`;
/** Un átomo es un permiso `{res, act}`, una pregunta `{si, pos}` o una llamada `{llama}`. */
const nombreDe = (a) => (a.si ? `${pregunta(a.si)}:${a.pos}` : a.llama ? `@${idDe(a.llama.fn)}.${a.llama.i}.${a.llama.que}.${a.llama.suelta}`
  : `${firma(a.res)} ${firma(a.act)}`);
const clausula = (atomos) => {
  const m = new Map(atomos.map((a) => [nombreDe(a), a]));
  return { k: [...m.keys()].sort().join(","), atomos: m };
};
/** «A o no A» no dice nada. */
const obvia = (c) => [...c.atomos.values()].some((a) => a.si && c.atomos.has(nombreDe({ si: a.si, pos: !a.pos })));
/** Una cláusula que contiene a otra ya está cumplida cuando la otra lo está. */
const reduce = (cs) => {
  const salida = [];
  for (const c of cs.filter((x) => !obvia(x)).sort((a, b) => a.atomos.size - b.atomos.size)) {
    if (!salida.some((d) => [...d.atomos.keys()].every((x) => c.atomos.has(x)))) salida.push(c);
  }
  return salida;
};
const NADA = Object.freeze([]);
/** Pasaron las dos cosas. */
const y = (a, b) => (a === null || b === null ? null : a === b || !b.length ? a : !a.length ? b : reduce([...a, ...b]));
/** Pasó una de las dos: sólo queda garantizado lo común. */
const o = (a, b) => {
  if (a === null) return b;
  if (b === null || a === b) return a;
  if (!a.length || !b.length) return NADA;
  if (a.length * b.length > 500) {
    const deB = new Set(b.map((c) => c.k));
    return a.filter((c) => deB.has(c.k)); // de menos, nunca de más
  }
  return reduce(a.flatMap((x) => b.map((z) => clausula([...x.atomos.values(), ...z.atomos.values()]))));
};
const llaveDe = (F) => (F === null ? "⊥" : F.map((c) => c.k).sort().join(";"));
const igual = (s) => ({ d: s, t: s, f: s });
/** Los `[recurso, acción]` con los que se puede cumplir una cláusula. */
const pares = (c) => [...c.atomos.values()].filter((a) => !a.si).flatMap((a) =>
  (a.res?.k === "lit" ? a.res.v : ["?"]).flatMap((res) => (a.act?.k === "lit" ? a.act.v : ["?"]).map((act) => [res, act])));

/**
 * Lo que una función deja exigido cuando sale bien, como `"recurso:acción"`: lo
 * garantizado al terminar o, si es una pregunta (`return can(…)`), al contestar
 * que sí. De cada «cualquiera de estas» queda la más débil.
 */
export function exigido(sumario) {
  // Lo que depende de un parámetro lo decide quien llama, no esta función.
  const firmes = (F) => (F ?? []).filter((c) => [...c.atomos.values()].every((a) =>
    !a.si && !a.llama && a.res.k !== "par" && a.act.k !== "par"));
  const d = firmes(sumario.d);
  const salida = new Set();
  for (const c of d.length ? d : firmes(sumario.t)) {
    const todos = pares(c);
    const leen = todos.filter(([, a]) => ACCIONES_DE_LECTURA.includes(a));
    const ilegibles = todos.filter(([, a]) => a === "?");
    for (const [res, act] of leen.length ? leen : ilegibles.length ? ilegibles : todos) salida.add(`${res}:${act}`);
  }
  return salida;
}

/** Componentes fuertemente conexos (Tarjan, sin recursión), primero los llamados. */
function componentes(nodos, vecinos) {
  const indice = new Map(), bajo = new Map(), pila = [], enPila = new Set(), salida = [];
  let n = 0;
  for (const raiz of nodos) {
    if (indice.has(raiz)) continue;
    const porVer = [{ u: raiz, hijos: null, i: 0 }];
    while (porVer.length) {
      const f = porVer[porVer.length - 1];
      if (!f.hijos) {
        indice.set(f.u, n); bajo.set(f.u, n); n++;
        pila.push(f.u); enPila.add(f.u);
        f.hijos = vecinos(f.u);
      }
      if (f.i < f.hijos.length) {
        const v = f.hijos[f.i++];
        if (!indice.has(v)) porVer.push({ u: v, hijos: null, i: 0 });
        else if (enPila.has(v)) bajo.set(f.u, Math.min(bajo.get(f.u), indice.get(v)));
        continue;
      }
      porVer.pop();
      const padre = porVer[porVer.length - 1];
      if (padre) bajo.set(padre.u, Math.min(bajo.get(padre.u), bajo.get(f.u)));
      if (bajo.get(f.u) === indice.get(f.u)) {
        const comp = [];
        let x;
        do { x = pila.pop(); enPila.delete(x); comp.push(x); } while (x !== f.u);
        salida.push(comp);
      }
    }
  }
  return salida;
}

const sentenciaDeArriba = (n) => {
  let x = n;
  while (x.parent && !ts.isSourceFile(x.parent)) x = x.parent;
  return x;
};

/**
 * Recorre todas las unidades de `fuentes` (`{ sf, rel }` de un mismo `Program`),
 * primero las llamadas. Devuelve, por unidad, su sumario `{d, t, f}`, las
 * escrituras que hace y las llamadas que hace, cada una con lo garantizado ahí.
 */
export function recorreFlujo({ checker, fuentes, servicio, unidadDe }) {
  const relDe = new Map(fuentes.map(({ sf, rel }) => [sf.fileName, rel]));
  const puerta = clave(servicio, "can");
  /** Devuelven claves, no un sí o un no: mirarlas no se sigue (límite). */
  const ciegas = new Set([clave(servicio, "resolvedPermissionKeys"), clave(servicio, "permissionKeysAnywhere")]);

  /** unidad -> sus trozos: la sentencia de arriba y, si la hay, su función o su inicializador. */
  const unidades = new Map();
  const apunta = (u, parte) => (unidades.get(u) ?? unidades.set(u, []).get(u)).push(parte);
  for (const { sf, rel } of fuentes) {
    const de = (n) => clave(rel, unidadDe(n));
    for (const st of sf.statements) {
      if (ts.isFunctionDeclaration(st)) apunta(de(st), { st, fn: st });
      else if (ts.isVariableStatement(st)) {
        // `const a = …, b = …` es una sola unidad: no se sabe de cuál sería el sumario.
        const una = st.declarationList.declarations.length === 1;
        for (const d of st.declarationList.declarations) apunta(de(st), { st, fn: una ? funcionDe(d) : null, valor: d.initializer });
      } else if (ts.isClassDeclaration(st)) {
        // Cada miembro con SU nodo: lo que escribe un método no es de su vecino.
        for (const m of st.members) {
          if (ts.isFunctionLike(m)) apunta(de(m), { st, nodo: m, fn: m });
          else if (m.initializer) apunta(de(m), { st, nodo: m, fn: null, valor: m.initializer });
          else if (ts.isClassStaticBlockDeclaration(m)) apunta(de(m), { st, nodo: m, fn: null });
        }
      } else if (ts.isExportAssignment(st)) apunta(de(st), { st, fn: null, valor: st.expression });
      else if (!ts.isImportDeclaration(st) && !ts.isExportDeclaration(st) && !ts.isInterfaceDeclaration(st) &&
               !ts.isTypeAliasDeclaration(st) && !ts.isModuleDeclaration(st)) apunta(de(st), { st, fn: null });
    }
  }

  /** `const exige = guardia;` es la misma función con otro nombre. */
  const sinAlias = (d) => {
    let x = d;
    for (let paso = 0; paso < 8 && x && esConstante(x) && x.initializer && ts.isIdentifier(desnudo(x.initializer)); paso++) {
      x = declaracionDe(checker, desnudo(x.initializer)) ?? x;
    }
    return x;
  };

  const resueltas = new Map();
  /** A qué lleva un nombre que se llama (o se pasa) desde la sentencia `desde`. */
  const resuelve = (id, desde) => {
    if (resueltas.has(id)) return resueltas.get(id);
    let r = null;
    const d = sinAlias(declaracionDe(checker, id));
    const rel = d && relDe.get(d.getSourceFile().fileName);
    if (rel !== undefined && rel !== null) {
      const nombre = d.name && ts.isIdentifier(d.name) ? d.name.text : null;
      const k = clave(rel, nombre);
      const suya = sentenciaDeArriba(d);
      const deArriba = suya === d || (ts.isVariableStatement(suya) && suya.declarationList.declarations.includes(d));
      const fn = funcionDe(d);
      if (k === puerta) r = { can: true };
      else if (ciegas.has(k)) r = null;
      else if (!deArriba && suya === desde) r = fn ? { local: fn } : null;
      else {
        const u = clave(rel, unidadDe(d));
        r = unidades.has(u) ? { unidad: u, fn } : null;
      }
    }
    resueltas.set(id, r);
    return r;
  };

  const aristas = new Map();
  /** Unidades cuyo nombre se usa como valor: no se sabe quién más las llama. */
  const escapadas = new Set();
  /** `f(…)`, `espacio.f(…)` o `g(f)`: ahí el recorrido ya apunta la llamada. */
  const enLlamada = (n) => {
    let x = n, p = n.parent;
    if (ts.isPropertyAccessExpression(p) && p.name === x) { x = p; p = x.parent; }
    while (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || ts.isSatisfiesExpression(p)) { x = p; p = x.parent; }
    return ts.isCallExpression(p) && (p.expression === x || p.arguments.includes(x));
  };
  /** ¿Es `n` un nombre del que se lee el valor (y no el que se declara)? */
  const seLee = (n) => ts.isIdentifier(n) &&
    !(n.parent?.name === n && !ts.isShorthandPropertyAssignment(n.parent) && !ts.isPropertyAccessExpression(n.parent));
  /** Lo que declara el valor que se lee en `n`; en `{ save }`, el de `save` y no la propiedad. */
  const declaraElValor = (n) => {
    const p = n.parent;
    let s = ts.isShorthandPropertyAssignment(p) && p.name === n
      ? checker.getShorthandAssignmentValueSymbol(p) : checker.getSymbolAtLocation(n);
    if (s && s.flags & ts.SymbolFlags.Alias) {
      try { s = checker.getAliasedSymbol(s); } catch { return null; }
    }
    return s?.valueDeclaration ?? null;
  };
  /** La unidad que es la función nombrada por `n`, si `n` nombra una función de arriba. */
  const funcionNombrada = (n) => {
    const d = declaraElValor(n);
    const rel = d && relDe.get(d.getSourceFile().fileName);
    if (rel === undefined || rel === null || !(funcionDe(d) || envuelveUnaFuncion(d))) return null;
    const suya = sentenciaDeArriba(d);
    if (!(suya === d || (ts.isVariableStatement(suya) && suya.declarationList.declarations.includes(d)))) return null;
    const u = clave(rel, unidadDe(d));
    return unidades.has(u) ? u : null;
  };
  for (const [u, partes] of unidades) {
    const hacia = new Set();
    for (const { st } of partes) {
      (function walk(n) {
        if (ts.isTypeNode(n)) return;
        if (seLee(n) && !enLlamada(n)) {
          const escapada = funcionNombrada(n);
          if (escapada) escapadas.add(escapada);
        }
        if (ts.isCallExpression(n)) {
          const c = desnudo(n.expression);
          const id = ts.isIdentifier(c) ? c : ts.isPropertyAccessExpression(c) ? c.name : null;
          for (const x of [id, ...n.arguments.map(desnudo)]) {
            const r = x && ts.isIdentifier(x) ? resuelve(x, st) : null;
            if (r?.unidad) hacia.add(r.unidad);
          }
        }
        ts.forEachChild(n, walk);
      })(st);
    }
    aristas.set(u, hacia);
  }

  /** `const otro = f;`: un nombre nuevo, no un valor suelto; a `otro(…)` se le sigue. */
  const soloRenombra = (n) => {
    let x = n, p = n.parent;
    while (ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isNonNullExpression(p) || ts.isSatisfiesExpression(p)) { x = p; p = x.parent; }
    return esConstante(p) && p.initializer === x && ts.isIdentifier(p.name);
  };
  /** La función de dentro de `st` cuyo valor se toma en `n` para algo que no es llamarla. */
  const sueltaDeDentro = (n, st) => {
    if (!seLee(n) || enLlamada(n) || soloRenombra(n)) return null;
    const d = sinAlias(declaraElValor(n));
    if (!d || d === st || sentenciaDeArriba(d) !== st) return null;
    if (ts.isVariableStatement(st) && st.declarationList.declarations.includes(d)) return null;
    return funcionDe(d);
  };

  const sumarios = new Map();
  const escrituras = new Map();
  const sitios = new Map();
  const escritasPorSentencia = new Map();

  const recorre = (u) => {
    const misEscrituras = [], misSitios = [], apuntadas = new Set();
    let sumario = null;
    for (const { st, nodo = st, fn, valor } of unidades.get(u)) {
      if (!escritasPorSentencia.has(nodo)) escritasPorSentencia.set(nodo, escriturasEnNodo(nodo));
      const escribe = escritasPorSentencia.get(nodo);
      const ligados = new Map(), nombres = new Set();
      const locales = new Set(), visitadas = new Set(), enCurso = new Set(), recursivas = new Set();

      /** Corre el cuerpo de una función desde `s` y junta todas sus salidas. */
      const funcion = (f, s) => {
        visitadas.add(f);
        // Quien se llama a sí misma puede cambiarse los argumentos: a sus parámetros no se les da valor.
        if (enCurso.has(f)) recursivas.add(f);
        if (!f.body || enCurso.has(f)) return igual(s);
        enCurso.add(f);
        const marco = { salidas: [] };
        // Un valor por omisión corre sólo si falta el argumento: se mira lo que escribe y no suma garantía.
        for (const p of f.parameters ?? []) {
          if (p.initializer) expr(p.initializer, s);
          enPatron(p.name, s);
        }
        if (ts.isBlock(f.body)) {
          const fin = bloque(f.body.statements, s, marco);
          if (fin !== null) marco.salidas.push({ d: fin, t: null, f: fin });
        } else marco.salidas.push(expr(f.body, s, true));
        enCurso.delete(f);
        const junta = (k) => marco.salidas.reduce((x, salida) => o(x, salida[k]), null);
        return { d: junta("d"), t: junta("t"), f: junta("f") };
      };

      /** Lo que hay en un patrón (`{ x = f() }`) corre sólo si falta el dato: se mira, y no suma garantía. */
      const enPatron = (nombre, s) => {
        if (ts.isIdentifier(nombre)) return;
        for (const el of nombre.elements) {
          if (!ts.isBindingElement(el)) continue;
          if (el.propertyName && ts.isComputedPropertyName(el.propertyName)) expr(el.propertyName.expression, s);
          if (el.initializer) expr(el.initializer, s);
          enPatron(el.name, s);
        }
      };

      /** Lo que garantiza llamar a una unidad, con sus parámetros puestos. */
      const aUnidad = (destino, args, s, llamados) => {
        misSitios.push({ de: u, hacia: destino.unidad, estado: s, fn: destino.fn, args, llamados });
        const S = sumarios.get(destino.unidad);
        if (!S) return igual(s);
        const m = (F) => y(s, sustituye(F, destino.fn, args, llamados));
        return { d: m(S.d), t: m(S.t), f: m(S.f) };
      };

      /** Si `x` es un parámetro, llamarlo deja en manos de quien llama lo que signifique que conteste que sí. */
      const porParametro = (x, s, esperada = true) => {
        if (!ts.isIdentifier(x)) return null;
        const d = declaracionDe(checker, x);
        if (!d || !ts.isParameter(d) || reasignado(checker, d)) return null;
        const de = (que) => y(s, [clausula([{ llama: { fn: d.parent, i: d.parent.parameters.indexOf(d), que, suelta: !esperada } }])]);
        return { d: de("d"), t: de("t"), f: de("d") };
      };

      const enCadaSalida = (r, m) => ({ d: m(r.d), t: m(r.t), f: m(r.f) });

      /** Una función que se le pasa a otra para que la llame. */
      const retrollamada = (a, s) => {
        const x = desnudo(a);
        if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) return funcion(x, s);
        const r = ts.isIdentifier(x) ? resuelve(x, st) : null;
        if (r?.local) return funcion(r.local, s);
        if (r?.unidad) return aUnidad(r, null, s); // con qué argumentos la llamarán no se sabe
        return porParametro(x, s) ?? igual(expr(x, s).d);
      };

      const tieneThen = (t) => !!t.getProperty?.("then") || !!(t.isUnion?.() && t.types.some((x) => x.getProperty("then")));
      const esAsincrona = (x) => checker.getTypeAtLocation(x).getCallSignatures().some((f) => tieneThen(f.getReturnType()));
      /** Las que llaman a lo que se les pasa, y una vez por elemento como poco (ver los límites). */
      const RECORREN = /^(map|flatMap|forEach|reduce|reduceRight)$/;

      /**
       * Una llamada. `esperada`: alguien espera su promesa. `enLista`: sus promesas
       * van a un `Promise.all` que sí se espera. Una promesa que nadie espera
       * todavía no ha comprobado nada, y detrás de `?.` puede no llamarse nada.
       */
      const llamada = (n, s0, esperada, enLista) => {
        const r = llamadaCruda(n, s0, esperada, enLista);
        if (ts.isOptionalChain(n)) return igual(r.receptor);
        // Llamar a un generador no ejecuta su cuerpo: hasta que alguien lo recorra no ha comprobado nada.
        if (checker.getResolvedSignature(n)?.declaration?.asteriskToken) return igual(r.antes);
        // `redirect()` o `notFound()`: de ahí no se vuelve.
        if (checker.getTypeAtLocation(n).flags & ts.TypeFlags.Never) return igual(null);
        if (!esperada && tieneThen(checker.getTypeAtLocation(n))) return igual(r.antes);
        return r;
      };

      const llamadaCruda = (n, s0, esperada, enLista) => {
        const callee = desnudo(n.expression);
        const metodo = ts.isPropertyAccessExpression(callee) ? callee.name.text : null;
        const sobre = metodo !== null && ts.isIdentifier(callee.expression) ? callee.expression.text : null;
        const encadena = /^(then|catch|finally)$/.test(metodo ?? "") && n.arguments.length > 0;

        const combina = sobre === "Promise" && /^(all|allSettled|race|any)$/.test(metodo) && n.arguments.length ? metodo : null;
        if (combina) {
          const a = desnudo(n.arguments[0]);
          let d = s0;
          if (ts.isArrayLiteralExpression(a)) {
            // Arrancan a la vez: cada uno desde donde se estaba, y ninguno ve lo que comprueba otro.
            const partes = a.elements.map((el) => (ts.isSpreadElement(el)
              ? expr(el.expression, s0, true, combina === "all") : expr(el, s0, true)));
            if (combina === "all") d = partes.reduce((x, p) => y(x, p.d), s0);
          } else {
            const r = expr(a, s0, false, combina === "all");
            if (combina === "all") d = r.d;
          }
          // `allSettled` termina bien aunque la comprobación falle; con `race` y `any` basta que termine uno.
          return { d, t: d, f: d, antes: s0, receptor: s0 };
        }

        let receptor = igual(s0);
        // En `promesa.then(…)` lo que viene detrás corre cuando la promesa ya terminó.
        if (metodo !== null || ts.isElementAccessExpression(callee)) receptor = expr(callee.expression, s0, encadena);
        else if (!ts.isIdentifier(callee) && !ts.isFunctionLike(callee)) receptor = expr(callee, s0);
        const con = (r, antes) => ({ d: r.d, t: r.t, f: r.f, antes, receptor: receptor.d });

        // `promesa.catch(g)`: el fallo se traga, así que sólo queda lo que también garantice `g`.
        if (encadena && metodo === "catch") {
          const r = retrollamada(n.arguments[0], s0);
          return con({ d: o(receptor.d, r.d), t: o(receptor.t, r.t), f: o(receptor.f, r.f) }, s0);
        }
        // `promesa.finally(g)`: `g` corre también si la promesa falló.
        if (encadena && metodo === "finally") {
          retrollamada(n.arguments[0], s0);
          return con(receptor, s0);
        }
        if (encadena) {
          // Los argumentos se evalúan ANTES de que la promesa termine.
          let alLlamar = s0;
          for (const a of n.arguments) if (!esFuncionLiteral(desnudo(a))) alLlamar = expr(a, alLlamar).d;
          const bien = retrollamada(n.arguments[0], y(receptor.d, alLlamar));
          if (!n.arguments[1]) return con(bien, s0);
          const mal = retrollamada(n.arguments[1], s0);
          return con({ d: o(bien.d, mal.d), t: o(bien.t, mal.t), f: o(bien.f, mal.f) }, s0);
        }

        let s = receptor.d;
        /** `lista.filter(puede)`: se pregunta para elegir, no para exigir. */
        const filtro = metodo !== null && /^(filter|find|findIndex|findLast|findLastIndex|some|every)$/.test(metodo);
        const pasadas = [];
        if (ts.isFunctionLike(callee)) pasadas.push([-1, callee]); // `(async () => {…})()`
        n.arguments.forEach((a, i) => {
          const x = desnudo(a);
          if (ts.isArrowFunction(x) || ts.isFunctionExpression(x)) pasadas.push([i, x]);
          else {
            s = expr(ts.isSpreadElement(x) ? x.expression : x, s).d;
            const r = ts.isIdentifier(x) ? resuelve(x, st) : null;
            if (r?.local || (r?.unidad && r.fn) || porParametro(x, s)) pasadas.push([i, x]);
          }
        });
        const antes = s;

        const modelo = escribe.get(n);
        if (modelo !== undefined) { misEscrituras.push({ modelo, estado: s }); apuntadas.add(n); }

        const id = ts.isIdentifier(callee) ? callee : metodo !== null ? callee.name : null;
        const destino = id ? resuelve(id, st) : null;
        if (destino?.can) {
          const [, accion, recurso] = n.arguments;
          // Detrás de un `...lista` ya no se sabe cuál es el segundo argumento ni el tercero.
          const movido = n.arguments.slice(0, 3).some((a) => ts.isSpreadElement(a));
          const atomo = {
            res: recurso && !movido ? valores(checker, recurso) : DESCONOCIDO,
            act: accion && !movido ? valores(checker, accion) : DESCONOCIDO,
          };
          return con({ d: s, t: y(s, [clausula([atomo])]), f: s }, antes);
        }

        // Lo que se le pasa a una función del programa cuenta según su sumario; a las de fuera, sólo
        // si se sabe que la llaman: `$transaction`, y las que recorren una lista.
        const propia = !!(destino?.local || destino?.unidad) || !!porParametro(callee, s);
        const unaVez = metodo === "$transaction" || RECORREN.test(metodo ?? "") || (sobre === "Array" && metodo === "from");
        let devuelto = null;
        const llamados = new Map();
        // Sólo la función que va en SU sitio: `map(f, esto)` no llama a `esto`.
        const sitio = sobre === "Array" && metodo === "from" ? 1 : 0;
        for (const [i, p] of pasadas) {
          const r = retrollamada(p, s);
          llamados.set(i, { ...r, asincrona: esAsincrona(p) });
          // Una función `async` que recorre una lista sólo se espera si sus promesas van a `Promise.all`.
          const cuenta = i === -1 || (i === sitio && !propia && !filtro && unaVez &&
            (metodo === "$transaction" || enLista || !esAsincrona(p)));
          if (!cuenta) continue;
          devuelto = r;
          s = r.d;
        }
        if (destino?.local) {
          const [escritas, sitiadas] = [misEscrituras.length, misSitios.length];
          const r = funcion(destino.local, s);
          const puesto = (F) => sustituye(F, destino.local, recursivas.has(destino.local) ? null : n.arguments, llamados);
          // Lo que escribe y llama dentro se ve con los argumentos de ESTA llamada.
          for (let i = escritas; i < misEscrituras.length; i++) misEscrituras[i] = { ...misEscrituras[i], estado: puesto(misEscrituras[i].estado) };
          for (let i = sitiadas; i < misSitios.length; i++) misSitios[i] = { ...misSitios[i], estado: puesto(misSitios[i].estado) };
          return con(enCadaSalida(r, puesto), antes);
        }
        if (destino?.unidad) return con(aUnidad(destino, n.arguments, s, llamados), antes);
        const delParametro = porParametro(callee, s, esperada);
        if (delParametro) return con(delParametro, antes);
        if (metodo === "$transaction" && devuelto) return con({ d: s, t: y(s, devuelto.t), f: y(s, devuelto.f) }, antes);
        // `(async () => …)()` contesta lo que conteste su función.
        if (ts.isFunctionLike(callee) && devuelto) {
          return con(enCadaSalida(devuelto, (F) => sustituye(F, callee, n.arguments, llamados)), antes);
        }
        return con(igual(s), antes);
      };

      /** Preguntar por un parámetro reparte el camino en dos. */
      const segun = (v, prueba, s, pos = true) => ({
        d: s,
        t: y(s, [clausula([{ si: { ...v, prueba }, pos }])]),
        f: y(s, [clausula([{ si: { ...v, prueba }, pos: !pos }])]),
      });

      /** `x == null`, `x.y !== undefined`… con `x` un parámetro; si no, `null`. */
      const comparacion = (e, s) => {
        const K = ts.SyntaxKind;
        const op = e.operatorToken.kind;
        const flojo = op === K.EqualsEqualsToken || op === K.ExclamationEqualsToken;
        if (!flojo && op !== K.EqualsEqualsEqualsToken && op !== K.ExclamationEqualsEqualsToken) return null;
        const vacio = (x) => (x.kind === K.NullKeyword ? "null" : ts.isIdentifier(x) && x.text === "undefined" ? "undefined" : null);
        const [a, b] = [desnudo(e.left), desnudo(e.right)];
        const igualdad = op === K.EqualsEqualsToken || op === K.EqualsEqualsEqualsToken;
        // `(await puede()) === false` es `!(await puede())`, si lo comparado es un sí o no.
        const dicho = (x) => (x.kind === K.TrueKeyword ? true : x.kind === K.FalseKeyword ? false : null);
        const cual = dicho(b) ?? dicho(a);
        const otro = dicho(b) === null ? b : a;
        if (cual !== null && checker.getTypeAtLocation(otro).flags & ts.TypeFlags.BooleanLike) {
          const r = expr(otro, s);
          return cual === igualdad ? r : { d: r.d, t: r.f, f: r.t };
        }
        const que = vacio(b) ?? vacio(a);
        const v = que && rutaDeParametro(checker, vacio(b) ? a : b);
        if (!v) return null;
        return segun(v, flojo ? "==null" : `===${que}`, s, igualdad);
      };

      const expr = (nodo, s, esperada = false, enLista = false) => {
        if (s === null) return igual(null);
        const e = desnudo(nodo);
        const K = ts.SyntaxKind;
        if (ts.isAwaitExpression(e)) return expr(e.expression, s, true);
        if (e.kind === K.TrueKeyword) return { d: s, t: s, f: null };
        if (e.kind === K.FalseKeyword || e.kind === K.NullKeyword) return { d: s, t: null, f: s };
        if (ts.isIdentifier(e)) {
          if (e.text === "undefined") return { d: s, t: null, f: s };
          const l = nombres.has(e.text) ? ligados.get(declaracionDe(checker, e)) : null;
          if (l) return { d: s, t: y(s, l.t), f: y(s, l.f) };
          const v = rutaDeParametro(checker, e);
          return v ? segun(v, "vale", s) : igual(s);
        }
        if (ts.isPropertyAccessExpression(e)) {
          const v = rutaDeParametro(checker, e);
          if (v) return segun(v, "vale", s);
        }
        if (ts.isPrefixUnaryExpression(e) && e.operator === K.ExclamationToken) {
          const r = expr(e.operand, s);
          return { d: r.d, t: r.f, f: r.t };
        }
        if (ts.isBinaryExpression(e)) {
          const preguntado = comparacion(e, s);
          if (preguntado) return preguntado;
          const op = e.operatorToken.kind;
          // `[a = f()] = lista`: primero la derecha, y lo de la izquierda puede no correr.
          if (op === K.EqualsToken && (ts.isObjectLiteralExpression(e.left) || ts.isArrayLiteralExpression(e.left))) {
            const derecha = expr(e.right, s, esperada);
            expr(e.left, derecha.d);
            return derecha;
          }
          // `await (a || b)` espera a `a` si es una promesa; con `&&` o `,` nadie la espera.
          const a = expr(e.left, s, esperada && (op === K.BarBarToken || op === K.QuestionQuestionToken));
          if (op === K.AmpersandAmpersandToken) {
            const b = expr(e.right, a.t, esperada);
            return { d: o(a.f, b.d), t: b.t, f: o(a.f, b.f) };
          }
          if (op === K.BarBarToken) {
            const b = expr(e.right, a.f, esperada);
            return { d: o(a.t, b.d), t: o(a.t, b.t), f: b.f };
          }
          if (op === K.QuestionQuestionToken) {
            const b = expr(e.right, a.d, esperada);
            return { d: o(a.d, b.d), t: o(a.t, b.t), f: o(a.f, b.f) };
          }
          if (op === K.BarBarEqualsToken || op === K.AmpersandAmpersandEqualsToken || op === K.QuestionQuestionEqualsToken) {
            expr(e.right, a.d);
            return igual(a.d);
          }
          const b = expr(e.right, a.d);
          return op === K.EqualsToken ? b : igual(b.d);
        }
        if (ts.isConditionalExpression(e)) {
          const c = expr(e.condition, s), a = expr(e.whenTrue, c.t, esperada), b = expr(e.whenFalse, c.f, esperada);
          return { d: o(a.d, b.d), t: o(a.t, b.t), f: o(a.f, b.f) };
        }
        if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) {
          funcion(e, s);
          return igual(s);
        }
        if (ts.isCallExpression(e)) {
          // `Boolean(x)` contesta lo mismo que `x`.
          const booleano = ts.isIdentifier(e.expression) && e.expression.text === "Boolean" && e.arguments.length === 1 &&
            !relDe.has(declaracionDe(checker, e.expression)?.getSourceFile().fileName);
          return booleano ? expr(e.arguments[0], s) : llamada(e, s, esperada, enLista);
        }
        // `a?.[await x()]`: detrás de `?.` puede no evaluarse nada.
        if (ts.isElementAccessExpression(e) && e.questionDotToken) {
          const sin = expr(e.expression, s).d;
          expr(e.argumentExpression, sin);
          return igual(sin);
        }
        // Lo demás: sus partes, en orden.
        let actual = s;
        ts.forEachChild(e, (h) => {
          if (ts.isFunctionLike(h) && h.body) funcion(h, actual);
          else actual = expr(h, actual).d;
        });
        return igual(actual);
      };

      const bloque = (lista, s, marco) => lista.reduce((actual, x) => sentencia(x, actual, marco), s);

      /** Lo garantizado al pasar a la sentencia siguiente; `null` si de ésta no se pasa. */
      const sentencia = (x, s, marco) => {
        if (s === null) return null;
        if (ts.isExpressionStatement(x)) return expr(x.expression, s).d;
        if (ts.isVariableStatement(x)) {
          let actual = s;
          for (const d of x.declarationList.declarations) {
            if (!d.initializer || actual === null) continue;
            const ini = desnudo(d.initializer);
            if (ts.isArrowFunction(ini) || ts.isFunctionExpression(ini)) { locales.add(ini); continue; }
            const r = expr(d.initializer, actual);
            actual = r.d;
            enPatron(d.name, actual);
            if (ts.isIdentifier(d.name) && esConstante(d)) { ligados.set(d, r); nombres.add(d.name.text); }
          }
          return actual;
        }
        if (ts.isReturnStatement(x)) {
          // Devolver una promesa la deja en manos de quien espera a esta función.
          marco.salidas.push(x.expression ? expr(x.expression, s, true) : { d: s, t: null, f: s });
          return null;
        }
        if (ts.isThrowStatement(x)) { expr(x.expression, s); return null; }
        if (ts.isIfStatement(x)) {
          const c = expr(x.expression, s);
          return o(sentencia(x.thenStatement, c.t, marco),
            x.elseStatement ? sentencia(x.elseStatement, c.f, marco) : c.f);
        }
        if (ts.isBlock(x)) return bloque(x.statements, s, marco);
        if (ts.isTryStatement(x)) {
          const antes = marco.salidas.length;
          let fin = bloque(x.tryBlock.statements, s, marco);
          // Al `catch` se puede llegar antes de que nada del `try` haya pasado.
          if (x.catchClause) {
            if (x.catchClause.variableDeclaration) enPatron(x.catchClause.variableDeclaration.name, s);
            fin = o(fin, bloque(x.catchClause.block.statements, s, marco));
          }
          if (x.finallyBlock) {
            const hasta = marco.salidas.length;
            const siempre = bloque(x.finallyBlock.statements, s, marco);
            // Un `return` de dentro pasa por el `finally` antes de irse.
            for (let i = antes; i < hasta; i++) {
              const { d, t, f } = marco.salidas[i];
              marco.salidas[i] = { d: y(d, siempre), t: y(t, siempre), f: y(f, siempre) };
            }
            fin = fin === null || siempre === null ? null : y(fin, siempre);
          }
          return fin;
        }
        if (ts.isSwitchStatement(x)) {
          const d = expr(x.expression, s).d;
          const dentro = { ...marco, roturas: [] };
          let cae = null, porDefecto = false;
          for (const cl of x.caseBlock.clauses) {
            if (ts.isDefaultClause(cl)) porDefecto = true; else expr(cl.expression, d);
            cae = bloque(cl.statements, o(d, cae), dentro);
          }
          return [...dentro.roturas, cae].reduce(o, porDefecto ? null : d);
        }
        if (ts.isIterationStatement(x, false)) {
          let cabeza = s, condicion = null;
          if (ts.isForStatement(x)) {
            if (x.initializer) {
              cabeza = ts.isVariableDeclarationList(x.initializer)
                ? x.initializer.declarations.reduce((a, d) => (d.initializer ? expr(d.initializer, a).d : a), cabeza)
                : expr(x.initializer, cabeza).d;
            }
            condicion = x.condition ?? null;
          } else if (ts.isDoStatement(x) || ts.isWhileStatement(x)) condicion = x.expression;
          else {
            cabeza = expr(x.expression, cabeza).d;
            if (ts.isVariableDeclarationList(x.initializer)) for (const d of x.initializer.declarations) enPatron(d.name, cabeza);
          }
          // Al cuerpo de un `while` o un `for` se entra porque la condición contestó que sí.
          const alEntrar = condicion && !ts.isDoStatement(x) ? expr(condicion, cabeza) : null;
          const entrada = alEntrar ? alEntrar.t : cabeza;
          const dentro = { ...marco, etiquetaPropia: undefined, roturas: [], continuas: [] };
          if (marco.etiquetaPropia) dentro.seguirEn = new Map([...(marco.seguirEn ?? []), [marco.etiquetaPropia, dentro.continuas]]);
          // A la condición y al incremento se llega cayendo del cuerpo o por un `continue`.
          let vuelta = dentro.continuas.reduce(o, sentencia(x.statement, entrada, dentro));
          if (ts.isForStatement(x) && x.incrementor && vuelta !== null) vuelta = expr(x.incrementor, vuelta).d;
          if (condicion && vuelta !== null) vuelta = expr(condicion, vuelta).f;
          // Un `while` puede no entrar ni una vez. Un `for` se da por recorrido al menos una (ver los límites).
          const sinEntrar = ts.isWhileStatement(x) && condicion.kind !== ts.SyntaxKind.TrueKeyword ? alEntrar.f : null;
          return dentro.roturas.reduce(o, o(vuelta, sinEntrar)) ?? cabeza;
        }
        if (ts.isBreakStatement(x)) {
          (x.label ? marco.romperEn?.get(x.label.text) : marco.roturas)?.push(s);
          return null;
        }
        if (ts.isContinueStatement(x)) {
          (x.label ? marco.seguirEn?.get(x.label.text) : marco.continuas)?.push(s);
          return null;
        }
        if (ts.isLabeledStatement(x)) {
          // Un `break fuera;` puede salir de varios bucles a la vez: se recoge donde está la etiqueta.
          const saltos = [];
          const dentro = {
            ...marco,
            romperEn: new Map([...(marco.romperEn ?? []), [x.label.text, saltos]]),
            etiquetaPropia: ts.isIterationStatement(x.statement, false) ? x.label.text : undefined,
          };
          const fin = sentencia(x.statement, s, dentro);
          return saltos.reduce(o, fin);
        }
        if (ts.isFunctionDeclaration(x)) locales.add(x);
        return s;
      };

      if (fn) {
        const r = funcion(fn, NADA);
        sumario ??= r;
      } else if (valor) expr(valor, NADA);
      else sentencia(st, NADA, { salidas: [] });
      // Una función local a la que nadie llama aquí: sus escrituras no tienen nada delante.
      for (const l of locales) if (!visitadas.has(l)) funcion(l, NADA);
      // Y la que se usa como valor puede llamarla cualquiera, también antes de comprobar nada.
      (function sueltas(n) {
        if (ts.isTypeNode(n)) return;
        const f = sueltaDeDentro(n, st);
        if (f) funcion(f, NADA);
        ts.forEachChild(n, sueltas);
      })(nodo);
      // Una escritura que este recorrido no alcanzó no se da por cubierta.
      for (const [n, modelo] of escribe) if (!apuntadas.has(n)) misEscrituras.push({ modelo, estado: NADA });
    }
    if (sumario) sumarios.set(u, sumario);
    escrituras.set(u, misEscrituras);
    sitios.set(u, misSitios);
  };

  const sinEsperar = (c) => clausula([...c.atomos.values()].map((a) => (a.llama ? { llama: { ...a.llama, suelta: true } } : a)));

  /**
   * Lo garantizado dentro de `fn`, visto desde una llamada con `args`. `llamados`
   * da, por posición, lo que garantiza que conteste que sí la función pasada ahí.
   * Lo que no se sabe traducir se pierde: la cláusula entera, nunca un átomo suelto.
   */
  const sustituye = (F, fn, args, llamados) => {
    if (F === null || !fn || !F.length) return F;
    const salida = [];
    for (const c of F) {
      let varias = [[]];
      let perdida = false;
      for (const a of c.atomos.values()) {
        if (a.si) {
          const r = a.si.fn === fn ? sustituyePregunta(checker, a.si, args) : a.si;
          if (r === null || r === a.pos) perdida = true;
          else if (typeof r === "object") varias = varias.map((v) => [...v, { si: r, pos: a.pos }]);
        } else if (a.llama && a.llama.fn === fn) {
          const recibida = llamados?.get(a.llama.i);
          let T = recibida?.[a.llama.que];
          // Quien la recibió no la esperó: una función `async` no habrá comprobado nada todavía, y si
          // es otro parámetro que se va pasando, eso viaja con él.
          if (a.llama.suelta && recibida) T = recibida.asincrona ? [] : (T?.map(sinEsperar) ?? T);
          if (T === undefined || T?.length === 0) perdida = true;
          else if (T !== null) varias = T.flatMap((t) => varias.map((v) => [...v, ...t.atomos.values()]));
        } else if (a.llama) varias = varias.map((v) => [...v, a]);
        else {
          const nuevo = { res: sustituyeValor(checker, a.res, fn, args), act: sustituyeValor(checker, a.act, fn, args) };
          varias = varias.map((v) => [...v, nuevo]);
        }
        if (perdida || varias.length > 100) break;
      }
      if (perdida || varias.length > 100) continue;
      for (const v of varias) {
        if (!v.length) return null; // por aquí no se llega
        salida.push(clausula(v));
      }
    }
    return reduce(salida);
  };

  for (const comp of componentes(unidades.keys(), (u) => [...aristas.get(u)])) {
    const circular = comp.length > 1 || aristas.get(comp[0]).has(comp[0]);
    // En un círculo se empieza sin garantizar nada y se va subiendo.
    if (circular) for (const u of comp) sumarios.set(u, { d: NADA, t: NADA, f: NADA });
    for (let vuelta = 0, mueve = true; mueve && vuelta < (circular ? 2 * comp.length + 3 : 1); vuelta++) {
      mueve = false;
      for (const u of comp) {
        const antes = sumarios.get(u);
        recorre(u);
        const ahora = sumarios.get(u);
        if (antes && ahora && ["d", "t", "f"].some((k) => llaveDe(antes[k]) !== llaveDe(ahora[k]))) mueve = true;
      }
    }
  }

  return { aristas, escapadas, sumarios, escrituras, sitios, sustituye };
}

/**
 * **Las escrituras de un dominio que ningún permiso de escritura cubre** (ficha 005).
 *
 * Una escritura queda cubierta si, **en ese punto**, está garantizada una acción
 * que no es de lectura: del recurso del dominio si algo de ese recurso está
 * garantizado, y si no, de cualquiera —cuál es el recurso debido lo juzga la otra
 * compuerta—. Si no lo está, se sube a cada sitio desde donde se llama a la
 * función, sumando lo garantizado allí, y **todos** tienen que cubrirla. Sin
 * quien la llame, o si la puede invocar el navegador, no hay quien la cubra.
 *
 * `filas` son las de `analizar`; `S`, lo que devuelve `autorizacionPorSimbolo`.
 * Devuelve `{ operacion, camino }`, donde `camino` sube desde la operación hasta
 * la unidad en la que nadie cubre.
 */
export function escriturasSinPermisoDeEscritura({ filas, S, permiso, gobierna, deEscritura = esDeEscritura }) {
  const gobernados = new Set(gobierna);
  const llegan = new Map();
  for (const lista of S.flujo.sitios.values()) {
    for (const s of lista) {
      if (!llegan.has(s.hacia)) llegan.set(s.hacia, []);
      llegan.get(s.hacia).push(s);
    }
  }
  const bastan = (cs) => {
    const suyas = cs.filter((c) => pares(c).some(([res]) => res === permiso));
    return (suyas.length ? suyas : cs).some((c) => pares(c).every(([, act]) => deEscritura(act)));
  };
  /** Cubierta si lo está conteste lo que conteste cada pregunta que quede sin resolver. */
  const cubierta = (F) => {
    if (F === null) return true;
    const preguntas = [...new Set(F.flatMap((c) => [...c.atomos.values()].filter((a) => a.si).map((a) => pregunta(a.si))))];
    if (preguntas.length > 10) return bastan(F.filter((c) => [...c.atomos.values()].every((a) => !a.si)));
    for (let caso = 0; caso < 2 ** preguntas.length; caso++) {
      const contesta = (a) => Boolean(caso & (1 << preguntas.indexOf(pregunta(a.si)))) === a.pos;
      const quedan = F.filter((c) => ![...c.atomos.values()].some((a) => a.si && contesta(a)))
        .map((c) => ({ atomos: new Map([...c.atomos].filter(([, a]) => !a.si)) }));
      if (quedan.some((c) => !c.atomos.size)) continue; // ese caso no puede darse
      if (!bastan(quedan)) return false;
    }
    return true;
  };
  const sube = (operacion, estado) => {
    const vistas = new Set([`${operacion} ${llaveDe(estado)}`]);
    const cola = [{ u: operacion, F: estado, camino: [operacion] }];
    let alguienCubre = false;
    while (cola.length) {
      const { u, F, camino } = cola.shift();
      if (cubierta(F)) { alguienCubre = true; continue; }
      const arriba = llegan.get(u) ?? [];
      // Llamarse a sí misma no es que alguien la llame, pero sí puede cambiar lo que pide.
      if (!arriba.some((s) => s.de !== u) || S.entradas.has(u) || S.flujo.escapadas.has(u)) return camino;
      for (const s of arriba) {
        const G = y(s.estado, S.flujo.sustituye(F, s.fn, s.args, s.llamados));
        const vista = `${s.de} ${llaveDe(G)}`;
        if (!vistas.has(vista)) { vistas.add(vista); cola.push({ u: s.de, F: G, camino: [...camino, s.de] }); }
      }
    }
    // Sin hueco y sin nadie que cubra es un círculo al que no entra ningún permiso.
    return alguienCubre ? null : [operacion];
  };

  // Se mira cada escritura, esté donde esté: `analizar` apunta la de un ayudante privado a
  // quien lo llama, y mirar sólo las de la propia operación dejaba la del ayudante sin juzgar.
  const escriben = new Map();
  for (const [u, lista] of S.flujo.escrituras) {
    const suyas = lista.filter((e) => gobernados.has(e.modelo));
    if (suyas.length) escriben.set(u, suyas);
  }
  const sueltas = [];
  for (const [u, suyas] of escriben) {
    for (const { estado } of suyas) {
      const camino = sube(u, estado);
      if (camino) { sueltas.push({ operacion: u, camino }); break; }
    }
  }
  // Lo que `analizar` ve escribir y aquí no aparece por ningún lado no se da por cubierto.
  for (const f of filas) {
    if (!f.escribe.some((m) => gobernados.has(m))) continue;
    const operacion = clave(f.archivo, f.nombre);
    if (!alcanzadas(S.flujo.aristas, operacion).some((u) => escriben.has(u))) sueltas.push({ operacion, camino: [operacion] });
  }
  return sueltas;
}

/** La unidad y todo lo que desde ella se llama. */
export function alcanzadas(aristas, desde) {
  const vistas = new Set([desde]);
  for (const u of vistas) for (const h of aristas.get(u) ?? []) vistas.add(h);
  return [...vistas];
}
