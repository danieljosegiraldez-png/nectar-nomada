/**
 * **El resolvedor de permisos con entradas hostiles**, no sólo contra el árbol.
 *
 * `scripts/inventario/simbolos.mjs` lee qué permiso exige una operación. Desde el
 * 2026-10-11 lee también una **constante objeto** `{ resourceType: "…" }`: el
 * `GESTIONAR` de `lib/equipos/modelos.ts`, que dejaba ocho operaciones «sin permiso
 * resuelto» aunque exigen `equipment:manage` (ficha 005). Probarlo sólo contra el
 * árbol real lo deja sin probar en lo que el árbol no contiene: un `let`, un
 * parámetro, un objeto pasado a una función que no autoriza. Esos casos se
 * escriben aquí, en un proyecto de juguete con su propio `tsconfig`.
 *
 * Desde el 2026-12-23 lee además la **acción**, siguiéndola por los parámetros, y
 * dice qué escrituras no cubre ningún permiso de escritura (ficha 005). Sus casos
 * también van aquí: en el árbol real no hay hoy ninguna escritura sin cubrir, así
 * que sólo contra el árbol esa regla no se distingue de una que no mira.
 *
 * Hermético: no lee la base. El Program es de seis archivos, no el del árbol.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { analizar } from "../../scripts/inventario/analizar.mjs";
import { autorizacionPorSimbolo, clave, escriturasSinPermisoDeEscritura } from "../../scripts/inventario/simbolos.mjs";

const RAIZ = mkdtempSync(join(tmpdir(), "resolvedor-"));
function escribir(ruta: string, texto: string) {
  mkdirSync(join(RAIZ, ruta, ".."), { recursive: true });
  writeFileSync(join(RAIZ, ruta), texto);
}

escribir("tsconfig.json", JSON.stringify({
  compilerOptions: { strict: true, target: "ES2022", module: "ESNext", moduleResolution: "Bundler", noEmit: true },
  include: ["lib/**/*.ts"],
}));
escribir("lib/rbac/service.ts", `
export async function can(u: string, action: string, resourceType: string, target: unknown, c: string) {
  return Boolean(u && action && resourceType && target && c);
}`);
escribir("lib/guardia.ts", `
import { can } from "./rbac/service";
export interface Permiso { resourceType: string; action: string }
export async function exige(u: string, p: Permiso) {
  if (!(await can(u, p.action, p.resourceType, {}, "internal"))) throw new Error("sin_acceso");
}
export function formatea(p: Permiso) { return p.resourceType; }`);
escribir("lib/casos.ts", `
import { can } from "./rbac/service";
import { exige, formatea } from "./guardia";
const CONSTANTE = { resourceType: "equipment", action: "manage" } as const;
let VARIABLE = { resourceType: "lot", action: "manage" };
VARIABLE = { resourceType: "lot", action: "view" };
export async function conConstante(u: string) { await exige(u, CONSTANTE); }
export async function conLiteralEnLinea(u: string) { await exige(u, { resourceType: "sample", action: "view" }); }
export async function propiedadEnCan(u: string) { await can(u, CONSTANTE.action, CONSTANTE.resourceType, {}, "internal"); }
export async function literalEnCan(u: string) { await can(u, "view", "location", {}, "internal"); }
export async function conVariable(u: string) { await exige(u, VARIABLE); }
export async function conParametro(u: string, p: { resourceType: string; action: string }) { await exige(u, p); }
export function aUnFormateador() { return formatea(CONSTANTE); }`);

escribir("lib/acciones.ts", `
import { can } from "./rbac/service";
import { exige } from "./guardia";
const PERMISO = { resourceType: "lot", action: "manage" } as const;
export async function puerta(u: string, accion: "manage" | "view") { await can(u, accion, "lot", {}, "internal"); }
export async function conOmision(u: string, accion: "manage" | "view" = "manage") { await puerta(u, accion); }
export async function algunaDe(u: string, acciones: ("manage" | "view")[]) {
  for (const a of acciones) if (await can(u, a, "lot", {}, "internal")) return true;
  return false;
}
export async function porLiteral(u: string) { await puerta(u, "manage"); }
export async function porPropiedad(u: string) { await puerta(u, PERMISO.action); }
export async function porObjeto(u: string) { await exige(u, PERMISO); }
export async function porOmision(u: string) { await conOmision(u); }
export async function omisionPisada(u: string) { await conOmision(u, "view"); }
export async function porBucle(u: string) { for (const a of ["view", "manage"] as const) await can(u, a, "lot", {}, "internal"); }
export async function porO(u: string) { return (await can(u, "view", "lot", {}, "internal")) || (await can(u, "manage", "lot", {}, "internal")); }
export async function porListaDeUna(u: string) { await algunaDe(u, ["manage"]); }
export async function porListaDeDos(u: string) { await algunaDe(u, ["manage", "view"]); }
export async function porLet(u: string) { let a: "manage" | "view" = "manage"; a = "view"; await puerta(u, a); }
export async function dosRecursos(u: string) { await puerta(u, "view"); await can(u, "manage", "sample", {}, "internal"); }`);
escribir("lib/escrituras.ts", `
import { porLiteral, puerta, dosRecursos, porLet } from "./acciones";
declare const prisma: any;
export async function conPermiso(u: string) { await porLiteral(u); await prisma.lot.create({}); }
export async function soloVer(u: string) { await puerta(u, "view"); await prisma.lot.update({}); }
export async function soloLee(u: string) { await puerta(u, "view"); await prisma.lot.findMany(); }
export async function conLetIlegible(u: string) { await porLet(u); await prisma.lot.delete({}); }
export async function conPermisoDeOtro(u: string) { await dosRecursos(u); await prisma.lot.update({}); }
export async function ayudanteCubierto() { await prisma.lot.update({}); }
export async function suUnicaPuerta(u: string) { await porLiteral(u); await ayudanteCubierto(); }
export async function ayudanteConUnHueco() { await prisma.lot.update({}); }
export async function puertaBuena(u: string) { await porLiteral(u); await ayudanteConUnHueco(); }
export async function puertaFloja(u: string) { await puerta(u, "view"); await ayudanteConUnHueco(); }`);
escribir("lib/delServidor.ts", `"use server";
import { porLiteral } from "./acciones";
declare const prisma: any;
export async function invocableSinPermiso() { await prisma.lot.create({}); }
export async function invocableConPermiso(u: string) { await porLiteral(u); await invocableSinPermiso(); }`);

const S = autorizacionPorSimbolo({ raiz: RAIZ });
const permisos = (nombre: string) => [...(S.permisos.get(clave("lib/acciones.ts", nombre)) ?? [])].sort();
const recurso = (nombre: string) => [...(S.recursos.get(clave("lib/casos.ts", nombre)) ?? [])].sort();

afterAll(() => rmSync(RAIZ, { recursive: true, force: true }));

describe("el resolvedor lee el permiso de una constante objeto, y sólo de ella", () => {
  /** La fila patrón: si el Program no ve los archivos, todo lo de abajo saldría vacío por la razón equivocada. */
  it("el control: un literal en `can` se lee, como siempre", () => {
    expect(S.archivos).toBe(6);
    expect(recurso("literalEnCan")).toEqual(["location"]);
  });

  it.each([
    ["una constante pasada a un guardia", "conConstante", ["equipment"]],
    ["un objeto literal en línea pasado a un guardia", "conLiteralEnLinea", ["sample"]],
    ["la propiedad de una constante en el tercer argumento de `can`", "propiedadEnCan", ["equipment"]],
  ])("se lee: %s", (_caso, nombre, esperado) => {
    expect(recurso(nombre)).toEqual(esperado);
  });

  it.each([
    ["un `let`, que puede cambiar antes de la llamada", "conVariable"],
    ["un parámetro: lo decide quien llama", "conParametro"],
    ["una constante pasada a una función que NO autoriza", "aUnFormateador"],
  ])("NO se lee: %s", (_caso, nombre) => {
    expect(recurso(nombre)).toEqual([]);
  });
});

describe("el resolvedor lee la ACCIÓN aunque la ponga quien llama", () => {
  it.each([
    ["un literal que baja hasta `can` por un parámetro", "porLiteral", ["lot:manage"]],
    ["la propiedad de una constante", "porPropiedad", ["lot:manage"]],
    ["una constante entera pasada al guardia", "porObjeto", ["lot:manage"]],
    ["el valor por omisión de la firma, si quien llama no la pasa", "porOmision", ["lot:manage"]],
    ["lo que pasa quien llama, por encima de la omisión", "omisionPisada", ["lot:view"]],
    ["un bucle sobre una lista: se satisface con la primera, así que exige ver", "porBucle", ["lot:view"]],
    ["dos `can` unidos por ||: lo mismo", "porO", ["lot:view"]],
    ["una lista de una sola acción que entra por parámetro", "porListaDeUna", ["lot:manage"]],
    ["una lista con ver y escribir que entra por parámetro", "porListaDeDos", ["lot:view"]],
    ["un `let` no se adivina", "porLet", ["lot:?"]],
    ["dos exigencias sobre dos recursos se quedan las dos, cada una con su acción", "dosRecursos", ["lot:view", "sample:manage"]],
  ])("%s", (_caso, nombre, esperado) => {
    expect(permisos(nombre)).toEqual(esperado);
  });
});

describe("una escritura queda cubierta por su permiso o por el de TODOS sus llamadores", () => {
  const fuentes = new Map(
    ["lib/acciones.ts", "lib/escrituras.ts", "lib/delServidor.ts"].map((f) => [f, readFileSync(join(RAIZ, f), "utf8")]),
  );
  const filas = analizar(fuentes, new Set(["lot"]));
  const sueltas = escriturasSinPermisoDeEscritura({ filas, S, permiso: "lot", gobierna: ["lot"] });
  const nombre = (k: string) => k.split(":").pop();

  it("el control: las lecturas no cuentan como escritura", () => {
    expect(filas.find((f) => f.nombre === "soloLee")?.escribe).toEqual([]);
    expect(filas.find((f) => f.nombre === "soloVer")?.escribe).toEqual(["lot"]);
  });

  it("señala justo las que nadie cubre", () => {
    expect(sueltas.map((s) => nombre(s.operacion)).sort()).toEqual([
      "ayudanteConUnHueco", // uno de sus dos llamadores sólo exige ver
      "conLetIlegible", // lo que no se lee no cubre
      "conPermisoDeOtro", // `sample:manage` no cubre una escritura de lote que sólo exige `lot:view`
      "invocableSinPermiso", // el navegador la invoca sin pasar por quien sí lo exige
      "soloVer",
    ]);
  });

  it("y dice por qué camino se llega hasta nadie", () => {
    const hueco = sueltas.find((s) => nombre(s.operacion) === "ayudanteConUnHueco");
    expect(hueco?.camino.map(nombre)).toEqual(["ayudanteConUnHueco", "puertaFloja"]);
  });
});
