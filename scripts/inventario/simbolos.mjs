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
 * "manage"])`, `can(view) || can(manage)` y un ternario se satisfacen con la
 * primera que pase, así que si una es de lectura, eso es lo que se exige. Sumarlas
 * escondería el `view` detrás del `manage`.
 *
 * Lo que no se puede leer sale como `?`, que **no** cuenta como escritura.
 *
 * **Límites conocidos.** Dos `can` unidos con De Morgan (`!a && !b`) o en dos `if`
 * seguidos se suman como si ambos fueran obligatorios; y un permiso comprobado
 * mirando el conjunto de claves (`keys.has("lot:view")`) no se ve.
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
    if (d && ts.isParameter(d)) return { k: "par", fn: d.parent, i: d.parent.parameters.indexOf(d), prop, elementos: false };
    if (!d || !esConstante(d) || !d.initializer) return DESCONOCIDO;
    e = desnudo(d.initializer);
  }
  if (!ts.isObjectLiteralExpression(e)) return DESCONOCIDO;
  for (const p of e.properties) {
    if (ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === prop) {
      return valores(checker, p.initializer, false, hondo + 1);
    }
  }
  return DESCONOCIDO;
}

/** La cadena de `||` más externa que contiene la llamada, o `null`. */
function cadenaO(nodo) {
  let o = null;
  for (let x = nodo; x.parent; x = x.parent) {
    const p = x.parent;
    if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.BarBarToken) o = p;
    else if (!ts.isParenthesizedExpression(p) && !ts.isAwaitExpression(p)) break;
  }
  return o;
}

/**
 * Propaga los requisitos por las llamadas hasta que no cambian. Devuelve, por
 * unidad, el conjunto de «recurso:acción» que **seguro** exige.
 */
function permisosPorUnidad(checker, sitios, canes, { lectura }) {
  const ids = new Map();
  const id = (n) => (ids.has(n) ? ids.get(n) : ids.set(n, ids.size).get(n));
  const firma = (v) => (v.k === "lit" ? `L${v.v.join("|")}` : v.k === "par" ? `P${id(v.fn)}.${v.i}.${v.prop}.${v.elementos}` : "?");

  const deUnidad = new Map();   // unidad -> Map(clave, requisito sin parámetros)
  const deFuncion = new Map();  // nodo de función -> Map(clave, requisito con algún parámetro SUYO)
  let cambio = true;

  /** La función más interna entre las que todavía deciden algo de este requisito. */
  const duena = (r) => {
    const fns = [r.res, r.act].filter((v) => v.k === "par").map((v) => v.fn);
    if (!fns.length) return null;
    return fns.sort((a, b) => (b.end - b.pos) === (a.end - a.pos) ? 0 : (a.end - a.pos) - (b.end - b.pos))[0];
  };
  const anota = (r, unidad) => {
    const fn = duena(r);
    const mapa = fn ? deFuncion : deUnidad;
    const llave = fn ?? unidad;
    if (!mapa.has(llave)) mapa.set(llave, new Map());
    const k = `${firma(r.res)} ${firma(r.act)} ${r.o ? id(r.o) : ""}`;
    if (!mapa.get(llave).has(k)) { mapa.get(llave).set(k, r); cambio = true; }
  };

  const sustituye = (v, fn, args) => {
    if (v.k !== "par" || v.fn !== fn) return v;
    if (args.slice(0, v.i + 1).some((a) => ts.isSpreadElement(a))) return DESCONOCIDO;
    const expr = args[v.i] ?? fn.parameters[v.i]?.initializer;
    if (!expr) return DESCONOCIDO;
    return v.prop ? propiedadDe(checker, expr, v.prop) : valores(checker, expr, v.elementos);
  };

  for (const c of canes) {
    anota({
      res: c.res ? valores(checker, c.res) : DESCONOCIDO,
      act: c.act ? valores(checker, c.act) : DESCONOCIDO,
      o: cadenaO(c.nodo),
    }, c.unidad);
  }
  while (cambio) {
    cambio = false;
    for (const s of sitios) {
      const o = cadenaO(s.nodo);
      for (const r of deUnidad.get(s.hacia)?.values() ?? []) {
        if (s.hacia !== s.de || o) anota({ ...r, o: o ?? r.o }, s.de);
      }
      if (!s.fn) continue;
      for (const r of [...(deFuncion.get(s.fn)?.values() ?? [])]) {
        anota({ res: sustituye(r.res, s.fn, s.args), act: sustituye(r.act, s.fn, s.args), o: o ?? r.o }, s.de);
      }
    }
  }

  const permisos = new Map();
  for (const [unidad, mapa] of deUnidad) {
    const grupos = new Map();
    let n = 0;
    for (const r of mapa.values()) {
      for (const recurso of r.res.k === "lit" ? r.res.v : ["?"]) {
        const g = r.o ? `${recurso} o${id(r.o)}` : `${recurso} ${n++}`;
        if (!grupos.has(g)) grupos.set(g, { recurso, acciones: new Set() });
        for (const a of r.act.k === "lit" ? r.act.v : ["?"]) grupos.get(g).acciones.add(a);
      }
    }
    const out = new Set();
    for (const { recurso, acciones } of grupos.values()) {
      const debiles = [...acciones].filter((a) => lectura.includes(a));
      for (const a of debiles.length ? debiles : acciones) out.add(`${recurso}:${a}`);
    }
    permisos.set(unidad, out);
  }
  return permisos;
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
 * debido lo juzga la otra compuerta—. Si no exige ninguna, o sólo de lectura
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
  const cubierta = (unidad) => {
    const todos = [...(S.permisos.get(unidad) ?? [])];
    const delDominio = todos.filter((p) => p.startsWith(`${permiso}:`));
    return (delDominio.length ? delDominio : todos).some((p) => {
      const accion = p.slice(p.indexOf(":") + 1);
      return accion !== "?" && !ACCIONES_DE_LECTURA.includes(accion);
    });
  };

  const sueltas = [];
  for (const f of filas) {
    if (!f.escribe.some((m) => gobernados.has(m))) continue;
    const operacion = clave(f.archivo, f.nombre);
    const vistas = new Set([operacion]);
    const porSubir = [[operacion]];
    while (porSubir.length) {
      const camino = porSubir.shift();
      const unidad = camino[camino.length - 1];
      if (cubierta(unidad)) continue;
      const arriba = [...(llamadores.get(unidad) ?? [])];
      if (!arriba.length || S.entradas.has(unidad)) { sueltas.push({ operacion, camino }); break; }
      for (const c of arriba) {
        if (!vistas.has(c)) { vistas.add(c); porSubir.push([...camino, c]); }
      }
    }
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

  const permisos = permisosPorUnidad(checker, sitios, canes, { lectura: ACCIONES_DE_LECTURA });

  return { aristas, puertas, autorizan, recursos, permisos, entradas, archivos: propios.length, llamadas, resueltas };
}
