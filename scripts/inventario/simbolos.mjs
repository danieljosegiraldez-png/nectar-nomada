/**
 * **Escalón 2 de `PENDING_IMPLEMENTATIONS/007`: el guardia como SÍMBOLO, no como
 * nombre.**
 *
 * `analizar.mjs` reconoce un guardia por convención de nombre
 * (`require\w*(Access|Admin|Override)|can|…`), y la ficha dice qué cuesta eso:
 * *«una función que no hace nada con ese nombre cuenta como guardia»*. Esto lo
 * cierra por el único camino que lo cierra — un `ts.Program` con comprobador de
 * tipos— y **no sustituye la clasificación: la verifica**. Es deliberado: la
 * allowlist y las tres compuertas se apoyan en las clases de `analizar.mjs`, y
 * cambiarlas de substrato sería otro cambio con otra discusión.
 *
 * **Qué hace.** Resuelve cada llamada hasta la **declaración real** de su
 * símbolo —siguiendo los alias de `import`, que es lo que distingue el `can` de
 * `lib/rbac/service.ts` del homónimo de `lib/rbac/resolve.ts`— y calcula qué
 * funciones **alcanzan** el servicio de autorización, directa o
 * transitivamente.
 *
 * **El coste, medido el 2026-10-04 sobre este árbol**, porque era la decisión
 * que la ficha dejaba al dueño: `createProgram` 4,1 s, el recorrido con
 * resolución de las **19.996** llamadas 3,8 s, **~8 s en total y ~1,9 GB**. Las
 * 19.996 resuelven al **100 %**. Por eso vive detrás de `--simbolos` y de su
 * propia compuerta, en vez de encarecer las tres que ya existen.
 *
 * **Y lo que arregla gratis**, medido el mismo día: la casa tiene guardias en
 * español que la convención no ve —`exigePoderAnotar`, `exigeReportarEnJornada`,
 * `exigePermiso`— y 50 funciones `exige*` de las que la mayoría son
 * **validadores**. Meterlas todas en la convención habría marcado 36
 * operaciones como guardadas por la fuerza de un validador de fechas. Con
 * símbolos no hay nada que enumerar: los tres que autorizan alcanzan el
 * servicio y `exigeFecha`, `exigeNombre`, `exigePct` y `exigeEnteroContado` no.
 */
import ts from "typescript";

/** El servicio de autorización, y las tres puertas por las que se pasa. */
export const SERVICIO = "lib/rbac/service.ts";
export const RAICES = ["can", "resolvedPermissionKeys", "permissionKeysAnywhere"];

export const clave = (archivo, nombre) => `${archivo}:${nombre}`;

/**
 * La unidad de **nivel superior** que contiene un nodo — la misma que enumera
 * `unidades()` en `analizar.mjs`, o las claves no casarían y el cruce daría
 * cero en silencio.
 *
 * **Subir sólo hasta la primera declaración que aparezca no sirve**, y costó una
 * medición: en `exigePermiso` la llamada vive en
 * `const ok = … ? … : await can(…)`, así que se atribuía a la variable local
 * `ok` y la función quedaba sin su arista. El efecto era un detector que decía
 * que `exigePermiso` no autoriza — teniendo el `can` dos líneas más abajo. Hay
 * que subir hasta la sentencia cuyo padre es el archivo.
 */
export function unidadDe(nodo) {
  let st = nodo;
  while (st.parent && !ts.isSourceFile(st.parent)) st = st.parent;
  if (ts.isFunctionDeclaration(st)) return st.name?.text ?? "default";
  if (ts.isVariableStatement(st)) {
    const d = st.declarationList.declarations[0];
    return d && ts.isIdentifier(d.name) ? d.name.text : "(desestructurado)";
  }
  if (ts.isClassDeclaration(st)) {
    const cl = st.name?.text ?? "(clase anónima)";
    for (let x = nodo; x && x !== st; x = x.parent) {
      if (ts.isConstructorDeclaration(x)) return `${cl}.constructor`;
      if (ts.isClassStaticBlockDeclaration(x)) return `${cl}.(static)`;
      if ((ts.isMethodDeclaration(x) || ts.isPropertyDeclaration(x) ||
           ts.isGetAccessor(x) || ts.isSetAccessor(x)) && x.name) {
        return `${cl}.${ts.isIdentifier(x.name) ? x.name.text : x.name.getText()}`;
      }
    }
    return cl;
  }
  if (ts.isExportAssignment(st)) return "default";
  return "(nivel superior)";
}

/**
 * Resuelve un identificador hasta la declaración **real** de su símbolo.
 *
 * El `getAliasedSymbol` no es un detalle: sin él, una llamada a `can()` resuelve
 * a la cláusula `import { can }` del archivo que la llama, no a la función. El
 * primer spike del 2026-10-04 dio «2 llamadas resueltas» apuntando a
 * `lib/traceability/lots.ts` — un resultado plausible de algo que no medía.
 */
function declaracionReal(checker, id) {
  let s = checker.getSymbolAtLocation(id);
  if (!s) return null;
  if (s.flags & ts.SymbolFlags.Alias) {
    try { s = checker.getAliasedSymbol(s); } catch { /* no resoluble: se queda el alias */ }
  }
  const d = s?.declarations?.[0];
  if (!d) return null;
  return { archivo: d.getSourceFile().fileName, nombre: s.getName() };
}

/**
 * El `resourceType` de una **constante objeto** de permiso, o `null`.
 *
 * `lib/equipos/modelos.ts` autoriza con `const GESTIONAR = { resourceType:
 * "equipment", action: "manage" } as const`, pasado a `requireCatalogoAccess`, que
 * hace `can(…, permiso.resourceType, …)`. Hasta el 2026-10-11 sólo se leía un
 * literal en el tercer argumento de `can`, así que esas operaciones salían «sin
 * permiso resuelto» aunque exigen `equipment:manage` (ficha 005, al declarar el
 * dominio de equipos). Sólo `const`: un `let` puede cambiar antes de la llamada.
 * Un **parámetro** —el `permiso` de `propiedad.ts`— no se resuelve aquí: lo
 * decide quien llama, y es en la llamada donde se lee.
 */
function recursoDeObjeto(checker, expr) {
  let e = expr;
  if (ts.isIdentifier(e)) {
    let s = checker.getSymbolAtLocation(e);
    if (s && s.flags & ts.SymbolFlags.Alias) {
      try { s = checker.getAliasedSymbol(s); } catch { return null; }
    }
    const d = s?.valueDeclaration;
    if (!d || !ts.isVariableDeclaration(d) || !d.initializer) return null;
    if (!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const)) return null;
    e = d.initializer;
  }
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e)) e = e.expression;
  if (!ts.isObjectLiteralExpression(e)) return null;
  for (const p of e.properties) {
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === "resourceType" &&
        ts.isStringLiteral(p.initializer)) return p.initializer.text;
  }
  return null;
}

/**
 * **La ACCIÓN, emparejada con su recurso** (ficha 005). El 2.º argumento de `can`
 * casi nunca está donde está el `can`: en `requireLotAccess(u, "manage", …)` el
 * literal lo pone **quien llama**. Así que esto sigue el valor por los parámetros:
 * cada `can` deja un requisito «recurso : acción» y, mientras alguno de los dos
 * sea un parámetro, cada llamada a esa función lo sustituye por su argumento —o
 * por el valor por omisión de la firma si no lo pasa—.
 *
 * **«Cualquiera de estas» cuenta como la más débil.** `for (const a of ["view",
 * "manage"])`, `can(view) || can(manage)`, un ternario de acciones, `if (can(a))
 * return true;` (o `return;`) seguido de otro `can`, y dos ramas que autorizan las
 * dos se satisfacen con la primera que pase: si una es de lectura, eso es lo que
 * se exige, y si una no se puede leer (`?`) tampoco cuenta como escritura.
 *
 * **Lo que puede no correr no es la puerta.** Va aparte, en `permisosEnRama`: lo
 * que se pide sólo en una rama, lo que se consulta dentro de un `filter`/`find`, y
 * **lo que viene detrás de un `return` al que se llega sin haber autorizado nada**
 * (`if (!x) return;`; `return false` y `return null` son negativas y no cuentan).
 * Sin esto último, consultar un permiso para elegir a dónde redirigir «cubría» la
 * acción entera.
 *
 * **Límites conocidos, medidos el 2026-12-25** rebajando a `view`, uno a uno, los
 * 48 literales de escritura que hay debajo de una operación que escribe un dominio
 * gobernado: 46 ponen la compuerta en rojo. Los dos que no, son requisitos ADEMÁS
 * del que ya cubre la escritura —`override_balance` al descuadrar el saldo, y
 * `sample:manage` al tostar desde una muestra—, y esta compuerta no los vigila.
 *
 * Tampoco ve: un `can` cuyo booleano sólo decide qué pintar (cuenta como
 * exigido); el de una flecha que nadie llama (cuenta); una función pasada por
 * referencia (no crea arista); dos funciones con el mismo nombre en un archivo (se
 * confunden); el permiso comprobado mirando el conjunto de claves
 * (`keys.has("lot:view")`); las escrituras con `$executeRaw`; y una entrada del
 * navegador declarada con `export { x }` o con `"use server"` dentro de la
 * función. Un bucle que exige TODAS sus acciones se lee como si bastara una
 * (falla de más, no de menos).
 */
export const ACCIONES_DE_LECTURA = ["view", "export"];

const desnudo = (e) => {
  let x = e;
  while (x && (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) ||
               ts.isNonNullExpression(x))) x = x.expression;
  return x;
};
const DESCONOCIDO = { k: "?" };
const literales = (v) => ({ k: "lit", v: [...new Set(v)].sort() });

function declaracionDe(checker, id) {
  let s = checker.getSymbolAtLocation(id);
  if (!s) return null;
  if (s.flags & ts.SymbolFlags.Alias) {
    try { s = checker.getAliasedSymbol(s); } catch { return null; }
  }
  return s.valueDeclaration ?? s.declarations?.[0] ?? null;
}

/** La función que hay detrás de una declaración: ella misma, o la de su inicializador (`const f = () => …`). */
function funcionDe(d) {
  if (!d) return null;
  if (ts.isFunctionDeclaration(d) || ts.isMethodDeclaration(d)) return d;
  let e = desnudo(d.initializer);
  if (e && ts.isCallExpression(e) && e.arguments.length === 1) e = desnudo(e.arguments[0]);
  return e && (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) ? e : null;
}

const esConstante = (d) => ts.isVariableDeclaration(d) && !!(ts.getCombinedNodeFlags(d) & ts.NodeFlags.Const);

/** A un parámetro se le puede volver a asignar, y entonces ya no vale lo que pasó quien llama. */
function reasignado(checker, parametro) {
  let si = false;
  (function walk(n) {
    if (ts.isBinaryExpression(n) && n.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        n.operatorToken.kind <= ts.SyntaxKind.LastAssignment && ts.isIdentifier(n.left) &&
        declaracionDe(checker, n.left) === parametro) si = true;
    if (!si) ts.forEachChild(n, walk);
  })(parametro.parent);
  return si;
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
  const d = declaracionDe(checker, e);
  if (!d) return DESCONOCIDO;
  if (ts.isParameter(d)) {
    if (reasignado(checker, d)) return DESCONOCIDO;
    return { k: "par", fn: d.parent, i: d.parent.parameters.indexOf(d), prop: null, elementos };
  }
  if (!ts.isVariableDeclaration(d)) return DESCONOCIDO;
  const lista = d.parent;
  if (lista && ts.isVariableDeclarationList(lista) && ts.isForOfStatement(lista.parent)) {
    return elementos ? DESCONOCIDO : valores(checker, lista.parent.expression, true, hondo + 1);
  }
  return esConstante(d) && d.initializer ? valores(checker, d.initializer, elementos, hondo + 1) : DESCONOCIDO;
}

/** `objeto.prop`, donde `objeto` es un literal, una constante o un parámetro. */
function propiedadDe(checker, objeto, prop, hondo = 0) {
  let e = desnudo(objeto);
  if (!e || hondo > 8) return DESCONOCIDO;
  if (ts.isIdentifier(e)) {
    const d = declaracionDe(checker, e);
    if (d && ts.isParameter(d)) {
      if (reasignado(checker, d)) return DESCONOCIDO;
      return { k: "par", fn: d.parent, i: d.parent.parameters.indexOf(d), prop, elementos: false };
    }
    if (!d || !esConstante(d) || !d.initializer) return DESCONOCIDO;
    e = desnudo(d.initializer);
  }
  if (!ts.isObjectLiteralExpression(e)) return DESCONOCIDO;
  let hallado = DESCONOCIDO;
  for (const p of e.properties) {
    if (ts.isSpreadAssignment(p)) hallado = DESCONOCIDO; // puede pisar lo anterior
    else if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === prop) {
      hallado = valores(checker, p.initializer, false, hondo + 1);
    }
  }
  return hallado;
}

const esFuncion = (n) => ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) ||
                         ts.isArrowFunction(n) || ts.isFunctionExpression(n);
const niega = (e) => {
  const x = desnudo(e);
  return !!x && ((ts.isPrefixUnaryExpression(x) && x.operator === ts.SyntaxKind.ExclamationToken) ||
                 (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
                  niega(x.left) && niega(x.right)));
};
/** `lista.filter((x) => puede(x))`: se pregunta para elegir, no para exigir. */
const esFiltro = (n) => esFuncion(n) && ts.isCallExpression(n.parent) && n.parent.arguments.includes(n) &&
                        ts.isPropertyAccessExpression(n.parent.expression) && /^(filter|find|some)$/.test(n.parent.expression.name.text);
/** `if (puede) return true;` — y `if (puede) return;`: la condición sin negar es el éxito. */
const saleConExito = (st) => {
  const x = st.thenStatement && ts.isBlock(st.thenStatement) && st.thenStatement.statements.length === 1
    ? st.thenStatement.statements[0] : st.thenStatement;
  if (!x || !ts.isReturnStatement(x)) return false;
  return x.expression ? x.expression.kind === ts.SyntaxKind.TrueKeyword : !niega(st.expression);
};

/**
 * Cómo se llega a una llamada: `o` es el grupo de alternativas al que pertenece
 * (basta una de ellas) y `cond` dice que sólo corre en una rama que puede no
 * correr. `autoriza` son los nodos de llamada que acaban en `can`.
 */
function contextos(autoriza) {
  const yaMirado = new Map(); // memorizado: se pregunta en cada vuelta del punto fijo
  const contiene = (n) => {
    let si = yaMirado.get(n);
    if (si === undefined) {
      si = autoriza.has(n) || ts.forEachChild(n, (h) => contiene(h) || undefined) === true;
      yaMirado.set(n, si);
    }
    return si;
  };
  /** ¿Se autoriza algo pase lo que pase al ejecutar `n`? */
  const siempre = (n) => {
    if (!n) return false;
    if (ts.isBlock(n)) return n.statements.some(siempre);
    if (ts.isIfStatement(n)) return contiene(n.expression) || (siempre(n.thenStatement) && siempre(n.elseStatement));
    if (ts.isConditionalExpression(n)) return contiene(n.condition) || (siempre(n.whenTrue) && siempre(n.whenFalse));
    return contiene(n);
  };
  /** `if (c) { …autoriza…; return; }` sin `else`: lo que sigue es su otra rama. */
  const termina = (st) => {
    const x = st && ts.isBlock(st) ? st.statements.at(-1) : st;
    return !!x && ts.isReturnStatement(x);
  };
  const esBifurcacion = (st) => ts.isIfStatement(st) && !st.elseStatement && !contiene(st.expression) &&
                                termina(st.thenStatement) && siempre(st.thenStatement);
  /** ¿Autoriza también el camino que no entra en la rama? */
  const laOtraRama = (bloque, desde) => bloque.statements.slice(bloque.statements.indexOf(desde) + 1).some(siempre);
  /**
   * ¿Hay dentro un `return` al que se llegue sin haber autorizado nada, y que no sea
   * una negativa (`false`, `null`)? Quien llama sigue adelante tras él.
   */
  const puedeSalirBien = (n) => {
    if (!n || esFuncion(n)) return false;
    if (ts.isReturnStatement(n)) {
      return n.expression?.kind !== ts.SyntaxKind.FalseKeyword && n.expression?.kind !== ts.SyntaxKind.NullKeyword;
    }
    if (ts.isIfStatement(n) && contiene(n.expression)) return false; // lo que sale de ahí ya se comprobó
    if (ts.isBlock(n)) {
      for (const st of n.statements) {
        if (puedeSalirBien(st)) return true;
        if (siempre(st)) return false;
      }
      return false;
    }
    return ts.forEachChild(n, (h) => puedeSalirBien(h) || undefined) === true;
  };
  /** `if (c) return;`: se puede acabar bien sin llegar a lo que venga detrás. */
  const esAtajo = (st) => ts.isIfStatement(st) && !contiene(st.expression) && puedeSalirBien(st);
  /** `if (puede) return true;`: esa función responde «basta con una». */
  const porTurnos = new Map();
  const esPorTurnos = (fn) => {
    if (!porTurnos.has(fn)) {
      let si = false;
      (function walk(n) {
        if (ts.isIfStatement(n) && saleConExito(n) && contiene(n.expression)) si = true;
        ts.forEachChild(n, walk);
      })(fn);
      porTurnos.set(fn, si);
    }
    return porTurnos.get(fn);
  };

  const calculado = new Map();
  const calcula = (nodo) => {
    let o = null, cond = false, enCondicionOReturn = false, fn = null;
    for (let x = nodo; x.parent; x = x.parent) {
      const p = x.parent;
      if (ts.isBinaryExpression(p)) {
        const op = p.operatorToken.kind;
        const y = op === ts.SyntaxKind.AmpersandAmpersandToken;
        const negados = niega(p.left) && niega(p.right);
        if (op === ts.SyntaxKind.BarBarToken) { if (!negados) o = p; } // `!a || !b` exige las dos
        else if (y && negados) o = p; // `!a && !b` se pasa con una
        else if (x === p.right && ((y && !contiene(p.left)) || op === ts.SyntaxKind.QuestionQuestionToken)) cond = true;
      } else if (ts.isIfStatement(p)) {
        if (x === p.expression) { if (!fn && saleConExito(p)) enCondicionOReturn = true; }
        else if (siempre(x === p.thenStatement ? p.elseStatement : p.thenStatement)) o = p;
        else if (x === p.thenStatement && ts.isBlock(p.parent) && esBifurcacion(p) && laOtraRama(p.parent, p)) o = p;
        else cond = true;
      } else if (ts.isBlock(p)) {
        const previas = p.statements.slice(0, p.statements.indexOf(x));
        const antes = previas.find(esBifurcacion);
        if (antes && !cond && laOtraRama(p, antes)) o = antes;
        if (previas.some(esAtajo)) cond = true;
      } else if (ts.isConditionalExpression(p) && x !== p.condition) {
        if (siempre(x === p.whenTrue ? p.whenFalse : p.whenTrue)) o = p;
        else cond = true;
      } else if (ts.isReturnStatement(p)) enCondicionOReturn = enCondicionOReturn || !fn;
      else if (ts.isCaseClause(p) || ts.isDefaultClause(p) || ts.isCatchClause(p)) cond = true;
      // Un callback no corta el camino: la rama que lo envuelve también cuenta.
      if (esFuncion(p)) fn = fn ?? p;
      if (esFiltro(p)) cond = true;
      if (ts.isFunctionDeclaration(p)) break;
    }
    if (fn && enCondicionOReturn && esPorTurnos(fn)) o = fn;
    return { o, cond };
  };
  return (nodo) => {
    if (!calculado.has(nodo)) calculado.set(nodo, calcula(nodo));
    return calculado.get(nodo);
  };
}

/**
 * Lo que exige cada unidad, como lista de **cláusulas**: de cada una basta con un
 * átomo, y hacen falta todas. Una llamada **copia** en quien llama las cláusulas
 * de lo llamado, con los parámetros sustituidos; si la llamada está dentro de una
 * alternativa, sus átomos entran en esa alternativa.
 *
 * Copiar, en vez de marcar cada requisito con el nodo de su alternativa, es lo que
 * deja que dos llamadas al mismo guardia con acciones distintas sigan siendo dos
 * exigencias.
 *
 * De abajo arriba por el grafo, componente a componente, y las de cada unidad se
 * recalculan enteras en cada vuelta: una alternativa a medio juntar no se queda
 * guardada como exigencia.
 */
function permisosPorUnidad(checker, sitios, canes, { lectura, autoriza }) {
  const contextoDe = contextos(autoriza);
  const ids = new Map();
  const id = (n) => (ids.has(n) ? ids.get(n) : ids.set(n, ids.size).get(n));
  const firma = (v) => (v.k === "lit" ? `L${v.v.join("|")}` : v.k === "par" ? `P${id(v.fn)}.${v.i}.${v.prop}.${v.elementos}` : "?");
  const llaveDeAtomo = (a) => `${firma(a.res)} ${firma(a.act)}`;
  const llaveDe = (c) => `${c.cond} ${[...c.atomos.keys()].sort().join(",")}`;

  const sustituye = (v, fn, args) => {
    if (v.k !== "par" || v.fn !== fn) return v;
    if (args.slice(0, v.i + 1).some((a) => ts.isSpreadElement(a))) return DESCONOCIDO;
    let expr = args[v.i];
    if (!expr || (ts.isIdentifier(expr) && expr.text === "undefined")) expr = fn.parameters[v.i]?.initializer;
    if (!expr) return DESCONOCIDO;
    return v.prop ? propiedadDe(checker, expr, v.prop) : valores(checker, expr, v.elementos);
  };

  const porUnidad = (lista, unidad) => {
    const m = new Map();
    for (const x of lista) (m.get(unidad(x)) ?? m.set(unidad(x), []).get(unidad(x))).push(x);
    return m;
  };
  const canesDe = porUnidad(canes, (c) => c.unidad);
  const sitiosDe = porUnidad(sitios, (s) => s.de);
  const clausulas = new Map(); // unidad -> Map(llave, {atomos, cond})

  const calcula = (u) => {
    const grupos = new Map();
    const junta = (o, atomos, cond) => {
      const g = o ?? {};
      if (!grupos.has(g)) grupos.set(g, { atomos: new Map(), cond: true });
      const grupo = grupos.get(g);
      grupo.cond = grupo.cond && cond; // basta que una alternativa corra siempre
      for (const a of atomos) grupo.atomos.set(llaveDeAtomo(a), a);
    };
    for (const c of canesDe.get(u) ?? []) {
      const { o, cond } = contextoDe(c.nodo);
      junta(o, [{
        res: c.res ? valores(checker, c.res) : DESCONOCIDO,
        act: c.act ? valores(checker, c.act) : DESCONOCIDO,
      }], cond);
    }
    for (const s of sitiosDe.get(u) ?? []) {
      const aqui = contextoDe(s.nodo);
      for (const c of clausulas.get(s.hacia)?.values() ?? []) {
        let atomos = [...c.atomos.values()];
        // Una función de la propia unidad: sólo lo que dependa de SUS parámetros.
        if (s.hacia === u && !atomos.some((a) => a.res.fn === s.fn || a.act.fn === s.fn)) continue;
        if (s.fn) atomos = atomos.map((a) => ({ res: sustituye(a.res, s.fn, s.args), act: sustituye(a.act, s.fn, s.args) }));
        junta(aqui.o, atomos, c.cond || aqui.cond);
      }
    }
    return new Map([...grupos.values()].map((c) => [llaveDe(c), c]));
  };

  const unidades = new Set([...canesDe.keys(), ...sitiosDe.keys()]);
  const llamadas = (u) => (sitiosDe.get(u) ?? []).map((s) => s.hacia);
  for (const componente of componentes(unidades, llamadas)) {
    for (let vuelta = 0, mueve = true; mueve && vuelta < 10; vuelta++) {
      mueve = false;
      for (const u of componente) {
        const nueva = calcula(u);
        const antes = clausulas.get(u);
        if (!antes || antes.size !== nueva.size || [...nueva.keys()].some((k) => !antes.has(k))) mueve = true;
        clausulas.set(u, nueva);
      }
    }
  }

  const permisos = new Map();
  const permisosEnRama = new Map();
  for (const [unidad, suyas] of clausulas) {
    for (const { atomos, cond } of suyas.values()) {
      // Con un parámetro sin sustituir la decide quien llama, no esta unidad.
      if ([...atomos.values()].some((a) => a.res.k === "par" || a.act.k === "par")) continue;
      const pares = [...atomos.values()].flatMap((a) =>
        (a.res.k === "lit" ? a.res.v : ["?"]).flatMap((res) => (a.act.k === "lit" ? a.act.v : ["?"]).map((act) => [res, act])));
      const leen = pares.filter(([, a]) => lectura.includes(a));
      const ilegibles = pares.filter(([, a]) => a === "?");
      const destino = cond ? permisosEnRama : permisos;
      if (!destino.has(unidad)) destino.set(unidad, new Set());
      for (const [res, act] of leen.length ? leen : ilegibles.length ? ilegibles : pares) destino.get(unidad).add(`${res}:${act}`);
    }
  }
  return { permisos, permisosEnRama };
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

/** Lo que de una unidad puede invocar el navegador: exports de `"use server"` y de un `route.ts`. */
function entradasDe(sf, rel) {
  const primera = sf.statements[0];
  const delServidor = !!primera && ts.isExpressionStatement(primera) && ts.isStringLiteral(primera.expression) &&
                      primera.expression.text === "use server";
  if (!delServidor && !/(^|\/)route\.tsx?$/.test(rel)) return [];
  const exportada = (n) => (ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export) !== 0;
  return sf.statements
    .filter((st) => ts.isExportAssignment(st) ||
                    (ts.isVariableStatement(st) ? st.declarationList.declarations.some(exportada) : exportada(st)))
    .map((st) => clave(rel, unidadDe(st)));
}

/**
 * **Las escrituras de un dominio que ningún permiso de escritura cubre** (ficha 005).
 *
 * Una unidad queda cubierta si exige ELLA una acción que no es de lectura —del
 * recurso del dominio si exige alguno, y si no, de cualquiera: cuál es el recurso
 * debido lo juzga la otra compuerta—. Si todo lo que pide va en ramas, tienen que
 * ser de escritura **todas**. Aunque haya otro permiso obligado, si las ramas
 * piden del recurso del dominio y sólo para leer, no vale. Si no exige ninguna, o sólo de lectura
 * (comprobar que se puede VER lo que se cita es legítimo), se sube por sus
 * llamadores y **todos** deben quedar cubiertos. Sin llamadores, o si la puede
 * invocar el navegador, no hay quien la cubra.
 *
 * `filas` son las de `analizar`; `S`, lo que devuelve `autorizacionPorSimbolo`.
 * Devuelve `{ operacion, camino }`, donde `camino` sube desde la operación hasta
 * la unidad que nadie cubre.
 */
export function escriturasSinPermisoDeEscritura({ filas, S, permiso, gobierna }) {
  const gobernados = new Set(gobierna);
  const llamadores = new Map();
  for (const [de, hacia] of S.aristas) {
    for (const h of hacia) {
      if (h === de) continue;
      if (!llamadores.has(h)) llamadores.set(h, new Set());
      llamadores.get(h).add(de);
    }
  }
  const delDominio = (claves) => claves.filter((p) => p.startsWith(`${permiso}:`));
  const deEscritura = (p) => {
    const accion = p.slice(p.indexOf(":") + 1);
    return accion !== "?" && !ACCIONES_DE_LECTURA.includes(accion);
  };
  const cubierta = (unidad) => {
    const obligados = [...(S.permisos.get(unidad) ?? [])];
    const enRama = [...(S.permisosEnRama.get(unidad) ?? [])];
    if (delDominio(obligados).length) return delDominio(obligados).some(deEscritura);
    // Si una rama pide del recurso del dominio SÓLO lectura, un permiso obligado
    // sobre otro recurso no lo tapa. («Alguna» y no «todas»: en una rama, ver una
    // cosa puede ir junto a configurar otra, y aquí no se distingue.)
    if (delDominio(enRama).length && !delDominio(enRama).some(deEscritura)) return false;
    if (obligados.length) return obligados.some(deEscritura);
    const suyos = delDominio(enRama).length ? delDominio(enRama) : enRama;
    return suyos.length > 0 && suyos.every(deEscritura);
  };

  const sueltas = [];
  for (const f of filas) {
    if (!f.escribe.some((m) => gobernados.has(m))) continue;
    const operacion = clave(f.archivo, f.nombre);
    const vistas = new Set([operacion]);
    const porSubir = [[operacion]];
    let alguienCubre = false;
    let hueco = null;
    while (porSubir.length && !hueco) {
      const camino = porSubir.shift();
      const unidad = camino[camino.length - 1];
      if (cubierta(unidad)) { alguienCubre = true; continue; }
      const arriba = [...(llamadores.get(unidad) ?? [])];
      if (!arriba.length || S.entradas.has(unidad)) { hueco = camino; break; }
      for (const c of arriba) {
        if (!vistas.has(c)) { vistas.add(c); porSubir.push([...camino, c]); }
      }
    }
    // Sin hueco y sin nadie que cubra es un ciclo al que no entra ningún permiso.
    if (hueco || !alguienCubre) sueltas.push({ operacion, camino: hueco ?? [operacion] });
  }
  return sueltas;
}

/**
 * Construye el grafo de llamadas por símbolo y devuelve qué alcanza el servicio
 * de autorización.
 *
 * `raiz` es el directorio del proyecto. Devuelve claves **relativas** a él.
 */
export function autorizacionPorSimbolo({ raiz = process.cwd(), servicio = SERVICIO, raices = RAICES } = {}) {
  const prefijo = raiz.endsWith("/") ? raiz : `${raiz}/`;
  const cfgPath = ts.findConfigFile(raiz, ts.sys.fileExists, "tsconfig.json");
  if (!cfgPath) throw new Error(`No hay tsconfig.json bajo ${raiz}: sin él no hay Program que construir.`);
  const parsed = ts.parseJsonConfigFileContent(
    ts.readConfigFile(cfgPath, ts.sys.readFile).config, ts.sys, raiz
  );
  const program = ts.createProgram(parsed.fileNames, parsed.options);
  const checker = program.getTypeChecker();

  const propios = parsed.fileNames.filter(
    (f) => !f.includes("node_modules") && (f.includes("/app/") || f.includes("/lib/"))
  );
  if (propios.length === 0) {
    throw new Error("El Program no incluye ni un archivo de app/ o lib/: no se puede analizar nada.");
  }

  const aristas = new Map();
  /**
   * **El tercer argumento de `can(…)`, que es el que dice QUÉ se autoriza.**
   * `can(userAccountId, action, resourceType, target, classification)`. Medido el
   * 2026-10-04: de las **109** llamadas al `can` real, **103 lo pasan literal**
   * (94 %) y las 6 restantes son un acceso a propiedad. Esto es lo que convierte
   * «¿es el guardia debido?» en algo medible: el permiso que se exige, contra el
   * dato que se toca.
   */
  const recursoPropio = new Map();
  /** Una constante de permiso pasada a otra función: cuenta sólo si esa función autoriza. */
  const pasaPermiso = [];
  /** Cada llamada y cada `can`, para seguir la acción por los parámetros. */
  const sitios = [];
  const canes = [];
  const entradas = new Set();
  let llamadas = 0;
  let resueltas = 0;
  for (const f of propios) {
    const sf = program.getSourceFile(f);
    if (!sf) continue;
    const rel = f.replace(prefijo, "");
    for (const k of entradasDe(sf, rel)) entradas.add(k);
    (function walk(n) {
      const callee = ts.isCallExpression(n) ? n.expression
                   : ts.isTaggedTemplateExpression(n) ? n.tag : null;
      if (callee) {
        const id = ts.isIdentifier(callee) ? callee
                 : ts.isPropertyAccessExpression(callee) ? callee.name : null;
        if (id) {
          llamadas++;
          const d = declaracionReal(checker, id);
          if (d) {
            resueltas++;
            if (!d.archivo.includes("node_modules")) {
              const de = clave(rel, unidadDe(n));
              if (!aristas.has(de)) aristas.set(de, new Set());
              const hacia = clave(d.archivo.replace(prefijo, ""), d.nombre);
              aristas.get(de).add(hacia);
              if (ts.isCallExpression(n)) {
                if (hacia === clave(servicio, "can")) {
                  canes.push({ unidad: de, res: n.arguments[2], act: n.arguments[1], nodo: n });
                } else {
                  sitios.push({ de, hacia, fn: funcionDe(declaracionDe(checker, id)), args: n.arguments, nodo: n });
                }
              }
              if (hacia === clave(servicio, "can") && ts.isCallExpression(n)) {
                const arg = n.arguments[2];
                const r = !arg ? null
                        : ts.isStringLiteral(arg) ? arg.text
                        : ts.isPropertyAccessExpression(arg) && arg.name.text === "resourceType"
                          ? recursoDeObjeto(checker, arg.expression) : null;
                if (r) {
                  if (!recursoPropio.has(de)) recursoPropio.set(de, new Set());
                  recursoPropio.get(de).add(r);
                }
              } else if (ts.isCallExpression(n)) {
                for (const a of n.arguments) {
                  const r = recursoDeObjeto(checker, a);
                  if (r) pasaPermiso.push([de, hacia, r]);
                }
              }
            }
          }
        }
      }
      ts.forEachChild(n, walk);
    })(sf);
  }

  const puertas = new Set(raices.map((n) => clave(servicio, n)));
  // Cierre transitivo hacia atrás: quién llega a una puerta, directa o por saltos.
  const autorizan = new Set(puertas);
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const [de, hacia] of aristas) {
      if (autorizan.has(de)) continue;
      for (const h of hacia) {
        if (autorizan.has(h)) { autorizan.add(de); cambio = true; break; }
      }
    }
  }
  for (const [de, hacia, r] of pasaPermiso) {
    if (!autorizan.has(hacia)) continue;
    if (!recursoPropio.has(de)) recursoPropio.set(de, new Set());
    recursoPropio.get(de).add(r);
  }
  /**
   * **El permiso se hereda del envoltorio.** Sólo 83 unidades llaman a `can`
   * directamente, y hay 396 operaciones «guardia directo»: casi todas pasan por
   * un `requireLotAccess` o un `exigePermiso`, que es quien pasa el literal. Sin
   * propagar, el cruce sólo vería una quinta parte del árbol.
   */
  const recursos = new Map([...recursoPropio].map(([k, v]) => [k, new Set(v)]));
  for (let cambio = true; cambio; ) {
    cambio = false;
    for (const [de, hacia] of aristas) {
      for (const h of hacia) {
        const t = recursos.get(h);
        if (!t) continue;
        if (!recursos.has(de)) recursos.set(de, new Set());
        const antes = recursos.get(de).size;
        for (const x of t) recursos.get(de).add(x);
        if (recursos.get(de).size !== antes) cambio = true;
      }
    }
  }

  const autoriza = new Set([...canes.map((c) => c.nodo), ...sitios.filter((x) => autorizan.has(x.hacia)).map((x) => x.nodo)]);
  const { permisos, permisosEnRama } = permisosPorUnidad(checker, sitios, canes, { lectura: ACCIONES_DE_LECTURA, autoriza });

  return { aristas, puertas, autorizan, recursos, permisos, permisosEnRama, entradas, archivos: propios.length, llamadas, resueltas };
}
