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
 * dice qué escrituras no cubre ningún permiso de escritura (ficha 005;
 * `scripts/inventario/flujo.mjs`). Sus casos también van aquí: en el árbol real no
 * hay hoy ninguna escritura sin cubrir, así que sólo contra el árbol esa regla no
 * se distingue de una que no mira. Los de `lib/hostiles.ts` son los caminos con
 * los que dos revisiones tumbaron la primera versión.
 *
 * Hermético: no lee la base. El Program es de siete archivos, no el del árbol.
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
export async function puerta(u: string, accion: "manage" | "view") {
  if (!(await can(u, accion, "lot", {}, "internal"))) throw new Error("no");
}
export async function conOmision(u: string, accion: "manage" | "view" = "manage") { await puerta(u, accion); }
export async function algunaDe(u: string, acciones: ("manage" | "view")[]) {
  for (const a of acciones) if (await can(u, a, "lot", {}, "internal")) return true;
  return false;
}
async function exigeAlguna(u: string, acciones: ("manage" | "view")[]) {
  if (!(await algunaDe(u, acciones))) throw new Error("no");
}
export async function porLiteral(u: string) { await puerta(u, "manage"); }
export async function porPropiedad(u: string) { await puerta(u, PERMISO.action); }
export async function porObjeto(u: string) { await exige(u, PERMISO); }
export async function porOmision(u: string) { await conOmision(u); }
export async function omisionPisada(u: string) { await conOmision(u, "view"); }
export async function porBucle(u: string) {
  for (const a of ["view", "manage"] as const) if (await can(u, a, "lot", {}, "internal")) return;
  throw new Error("no");
}
export async function porO(u: string) { return (await can(u, "view", "lot", {}, "internal")) || (await can(u, "manage", "lot", {}, "internal")); }
export async function porListaDeUna(u: string) { await exigeAlguna(u, ["manage"]); }
export async function porListaDeDos(u: string) { await exigeAlguna(u, ["manage", "view"]); }
export async function sinMirar(u: string) { await can(u, "manage", "lot", {}, "internal"); await algunaDe(u, ["manage"]); }
export async function porLet(u: string) { let a: "manage" | "view" = "manage"; a = "view"; await puerta(u, a); }
export async function dosRecursos(u: string) {
  await puerta(u, "view");
  if (!(await can(u, "manage", "sample", {}, "internal"))) throw new Error("no");
}
export async function conIndefinido(u: string) { await conOmision(u, undefined); }
export async function spreadPisa(u: string, o: { action?: "view" }) { await exige(u, { resourceType: "lot", action: "manage", ...o }); }
export async function spreadAntes(u: string, o: { nota?: string }) { await exige(u, { ...o, resourceType: "lot", action: "manage" }); }
export async function oConIlegible(u: string) { let a: "manage" | "view" = "manage"; a = "view"; return (await can(u, "manage", "lot", {}, "internal")) || (await can(u, a, "lot", {}, "internal")); }
export async function porTurnos(u: string) {
  if (await can(u, "view", "lot", {}, "internal")) return true;
  return can(u, "manage", "lot", {}, "internal");
}
export async function negadosConY(u: string) {
  if (!(await can(u, "view", "lot", {}, "internal")) && !(await can(u, "manage", "lot", {}, "internal"))) throw new Error("no");
}
export async function negadosConO(u: string) {
  if (!(await can(u, "view", "lot", {}, "internal")) || !(await can(u, "manage", "lot", {}, "internal"))) throw new Error("no");
}
export async function lasDosConY(u: string) { return (await can(u, "view", "lot", {}, "internal")) && (await can(u, "manage", "lot", {}, "internal")); }
export async function dosRamas(u: string, x: boolean) { if (x) { await puerta(u, "view"); } else { await puerta(u, "manage"); } }
export async function extraEnRama(u: string, forzar: boolean) { await puerta(u, "view"); if (forzar) { await puerta(u, "manage"); } }
export async function extraTrasBandera(u: string, forzar: boolean) {
  if (forzar && !(await can(u, "manage", "lot", {}, "internal"))) throw new Error("no");
}
export async function segun(u: string, a: "manage" | "view") {
  const ok = a === "manage" ? await can(u, "manage", "lot", {}, "internal") : await can(u, a, "lot", {}, "internal");
  if (!ok) throw new Error("no");
}
export async function segunVer(u: string) { await segun(u, "view"); }
export async function segunGestionar(u: string) { await segun(u, "manage"); }
export async function segunLasDos(u: string) { await segun(u, "view"); await segun(u, "manage"); }
export async function reasignada(u: string, a: "manage" | "view") { a = "view"; await puerta(u, a); }
export async function conReasignada(u: string) { await reasignada(u, "manage"); }
export async function soloFiltra(u: string, ids: string[]) {
  await puerta(u, "view");
  return ids.filter(async (i) => await can(u, "manage", "lot", i, "internal"));
}
export async function callbackEnRama(u: string, ids: string[], x: boolean) {
  await puerta(u, "view");
  if (x) await Promise.all(ids.map(async () => { await puerta(u, "manage"); }));
}
export async function segunQue(u: string, esEquipo: boolean, a: "manage" | "view") {
  if (esEquipo) { await puerta(u, a); return; }
  if (!(await can(u, "manage", "sample", {}, "internal"))) throw new Error("no");
}
export async function segunQueVer(u: string, e: boolean) { await segunQue(u, e, "view"); }
export async function segunQueSiempre(u: string) { await segunQue(u, true, "manage"); }
export async function segunQueNunca(u: string) { await segunQue(u, false, "view"); }
export async function atajoAntes(u: string, x: string) { if (!x) return; await puerta(u, "manage"); }
export async function cubiertaPorAtajo(u: string, x: string) { await atajoAntes(u, x); await puerta(u, "view"); }
export async function negativaAntes(u: string, x: string) { if (!x) return false; await puerta(u, "manage"); return true; }
export async function miraLaNegativa(u: string, x: string) { if (!(await negativaAntes(u, x))) throw new Error("no"); }
export async function ignoraLaNegativa(u: string, x: string) { await negativaAntes(u, x); }
export async function exitoAlPasar(u: string, a: "manage" | "view") {
  if (await can(u, a, "lot", {}, "internal")) return;
  if (await can(u, "manage", "sample", {}, "internal")) return;
  throw new Error("no");
}
export async function porExitoVer(u: string) { await exitoAlPasar(u, "view"); }
export async function porExitoGestionar(u: string) { await exitoAlPasar(u, "manage"); }`);
escribir("lib/escrituras.ts", `
import { porLiteral, puerta, dosRecursos, porLet, extraEnRama } from "./acciones";
import { can } from "./rbac/service";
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
export async function puertaFloja(u: string) { await puerta(u, "view"); await ayudanteConUnHueco(); }
export async function conExtraEnRama(u: string, forzar: boolean) { await extraEnRama(u, forzar); await prisma.lot.update({}); }
export async function todasLasRamasEscriben(u: string, a?: string) { if (a) { await porLiteral(u); } await prisma.lot.create({}); }
export async function ramaQueSoloLee(u: string, a?: string) { if (a) { await puerta(u, "view"); } await prisma.lot.create({}); }
export async function cicloIda(n: number): Promise<void> { await prisma.lot.update({}); if (n > 0) await cicloVuelta(n - 1); }
export async function cicloVuelta(n: number): Promise<void> { await cicloIda(n); }
export async function porAlias(u: string) { await puerta(u, "view"); const lotes = prisma.lot; await lotes.update({}); }
export async function porDesestructurado(u: string) { await puerta(u, "view"); const { lot } = prisma; await lot.delete({}); }
export async function porCorchete(u: string) { await puerta(u, "view"); await prisma["lot"].create({}); }
export async function ramaDelDominioSoloLee(u: string, a?: string) { await puerta2(u, "sample"); if (a) { await puerta(u, "view"); } await prisma.lot.create({}); }
export async function ramaDelDominioVeYEscribe(u: string, a?: string) { await puerta2(u, "sample"); if (a) { await puerta(u, "view"); await porLiteral(u); } await prisma.lot.create({}); }
async function puerta2(u: string, r: "sample") { if (!(await can(u, "manage", r, {}, "internal"))) throw new Error("no"); }
export async function guardadaPorAtajo(u: string, x: string) { if (!x) return; await porLiteral(u); }
export async function trasElAtajo(u: string, x: string) { await puerta(u, "view"); await guardadaPorAtajo(u, x); await prisma.lot.create({}); }`);
// Una `$transaction` del propio programa: llamarse así no dice que corra lo que recibe.
escribir("lib/base.ts", `export async function $transaction(cb: () => void, si?: boolean) { if (si) cb(); }`);
escribir("lib/hostiles.ts", `
import { can } from "./rbac/service";
import * as base from "./base";
declare const prisma: any;
type E = { a?: string | null; b?: string | null; soloNota?: boolean; destinos?: string[] };
async function exige(u: string, a: "manage" | "view", r = "lot") {
  if (!(await can(u, a, r, {}, "internal"))) throw new Error("no");
}
async function gestiona(u: string) { return can(u, "manage", "lot", {}, "internal"); }
async function ve(u: string) { return can(u, "view", "lot", {}, "internal"); }

// ——— lo que no cubre
export async function mal_canSinMirar(u: string) { await can(u, "manage", "lot", {}, "internal"); await prisma.lot.update({}); }
export async function mal_elCatchExigeMenos(u: string) {
  try { await exige(u, "manage"); } catch (e) { if (!(e instanceof Error)) throw e; await exige(u, "view"); }
  await prisma.lot.update({});
}
export async function mal_catchVacio(u: string) {
  await exige(u, "view");
  try { await exige(u, "manage"); } catch {}
  await prisma.lot.update({});
}
export async function mal_catchDePromesa(u: string) {
  await exige(u, "view");
  await exige(u, "manage").catch(() => {});
  await prisma.lot.update({});
}
export async function mal_alternativaQueNoEsPermiso(u: string, i: E) {
  await exige(u, "view");
  if (!(i.a === null || (await gestiona(u)))) throw new Error("no");
  await prisma.lot.update({});
}
export async function mal_dosPreguntasGuardadas(u: string) {
  const lee = await ve(u);
  const escribe = await gestiona(u);
  if (!lee && !escribe) throw new Error("no");
  await prisma.lot.update({});
}
async function verOgestionar(u: string) { if (await ve(u)) return; await exige(u, "manage"); }
export async function mal_exitoSoloViendo(u: string) { await verOgestionar(u); await prisma.lot.update({}); }
async function devuelveAlPrimero(u: string, x: string) { if (await ve(u)) return x; if (await gestiona(u)) return x; throw new Error("no"); }
export async function mal_exitoDevolviendoValor(u: string, x: string) { await devuelveAlPrimero(u, x); await prisma.lot.update({}); }
async function escribeSiHayProyecto(u: string, p: string | null) { if (p) await exige(u, "manage"); await prisma.lot.update({}); }
export async function mal_ayudanteConRama(u: string, p: string | null) { await exige(u, "view"); await escribeSiHayProyecto(u, p); }
export async function mal_salidaDeSwitch(u: string, x: string) {
  await exige(u, "view");
  switch (x) { case "nota": await prisma.lot.update({}); return; }
  await exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_escribeYsale(u: string, i: E) {
  await exige(u, "view");
  if (!i.a) { await prisma.lot.update({}); return null; }
  await exige(u, "manage");
  return prisma.lot.update({});
}
export async function mal_salidaAnidada(u: string, i: E) {
  if (i.a !== undefined) {
    if (i.soloNota) { await exige(u, "view"); await prisma.lot.update({}); return; }
  }
  await exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_atajoQueEscribe(u: string, i: E) {
  if (i.soloNota) { await prisma.lot.update({}); return; }
  await exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_soloEnUnaRama(u: string, i: E) { if (i.a) await exige(u, "manage"); await prisma.lot.update({}); }
export async function mal_banderaDelante(u: string, i: E) {
  await exige(u, "view");
  if (!i.a && !(await gestiona(u))) throw new Error("no");
  if (i.a) await prisma.lot.update({});
}
export async function mal_otroDerecho(u: string, i: E) {
  const puede = i.a === u || (await gestiona(u));
  if (!puede) throw new Error("no");
  await prisma.lot.update({});
}
export async function mal_funcionDentroSinLlamar(u: string, i: E) {
  await exige(u, "view");
  async function mas() { await exige(u, "manage"); }
  if (i.soloNota) await mas();
  await prisma.lot.update({});
}
export async function mal_spreadCorreLasPosiciones(u: string) {
  const xs = [u, "view"] as const;
  await exige(...xs, "manage");
  await prisma.lot.update({});
}
export async function mal_nuloNoEsIndefinido(u: string, i: E) {
  if (i.a === null) await exige(u, "manage");
  if (i.a !== undefined) await exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_parametroCambiado(u: string, x: boolean) {
  if (x) await exige(u, "manage");
  x = false;
  if (!x) await exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_propiedadCambiada(u: string, i: E) {
  if (i.a) await exige(u, "manage");
  i.a = null;
  if (!i.a) await exige(u, "manage");
  await prisma.lot.update({});
}

// ——— saltos
export async function mal_switchSinDefecto(u: string, x: string) {
  await exige(u, "view");
  switch (x) { case "a": await exige(u, "manage"); break; }
  await prisma.lot.update({});
}
export async function mal_continueSaltaLaExigencia(u: string, i: E) {
  await exige(u, "view");
  for (const d of ["x"]) { if (i.a === d) continue; await exige(u, "manage"); }
  await prisma.lot.update({});
}
export async function mal_breakSaltaLaExigencia(u: string, i: E) {
  await exige(u, "view");
  for (const d of ["x"]) { if (i.a === d) break; await exige(u, "manage"); }
  await prisma.lot.update({});
}
export async function mal_breakConEtiqueta(u: string, i: E) {
  await exige(u, "view");
  fuera: for (const d of ["x"]) {
    for (const e of ["y"]) if (i.a === d + e) break fuera;
    await exige(u, "manage");
  }
  await prisma.lot.update({});
}
export async function mal_flechaDevueltaSinPermiso() {
  const escribe = async () => { await prisma.lot.update({}); };
  return escribe;
}

// ——— varios if que se complementan
async function porContexto(u: string, i: E, o: { exigir: boolean }) {
  if (i.a != null) await exige(u, "manage");
  if (i.b != null) await exige(u, "manage");
  if (o.exigir && i.a == null && i.b == null) await exige(u, "manage");
}
export async function bien_contextosComplementarios(u: string, i: E) { await porContexto(u, i, { exigir: true }); await prisma.lot.update({}); }
export async function mal_contextoSinExigir(u: string, i: E) { await porContexto(u, i, { exigir: false }); await prisma.lot.update({}); }
async function sinElRespaldo(u: string, i: E) {
  if (i.a != null) await exige(u, "manage");
  if (i.b != null) await exige(u, "manage");
}
export async function mal_contextoSinRespaldo(u: string, i: E) { await sinElRespaldo(u, i); await prisma.lot.update({}); }
async function siFalta(u: string, y: string | null) { if (y == null) await exige(u, "manage"); }
export async function mal_soloElRespaldo(u: string, i: E) { await siFalta(u, i.a!); await prisma.lot.update({}); }
export async function bien_complementoPorParametro(u: string, i: E) {
  await siFalta(u, i.a!);
  if (i.a != null) await exige(u, "manage");
  await prisma.lot.update({});
}

// ——— quien recibe la comprobación
async function alguno(pregunta: (t: string) => Promise<boolean>) {
  for (const t of ["x"]) if (await pregunta(t)) return true;
  return false;
}
async function conPregunta(u: string, a: "manage" | "view") {
  const puede = (t: string) => can(u, a, "lot", t, "internal");
  if (!(await alguno(puede))) throw new Error("no");
}
export async function bien_preguntaPasada(u: string) { await conPregunta(u, "manage"); await prisma.lot.update({}); }
export async function mal_preguntaPasadaDeVer(u: string) { await conPregunta(u, "view"); await prisma.lot.update({}); }
export async function mal_preguntaSinMirar(u: string) { await alguno((t) => can(u, "manage", "lot", t, "internal")); await prisma.lot.update({}); }
async function dosCapas(pregunta: (t: string) => Promise<boolean>) { if (!(await alguno(pregunta))) throw new Error("no"); }
export async function bien_dosCapas(u: string) { await dosCapas((t) => can(u, "manage", "lot", t, "internal")); await prisma.lot.update({}); }

// ——— lo que sí cubre
export async function bien_salidaIdempotente(u: string, x: string) {
  await exige(u, "view");
  const ya = await prisma.lot.findFirst({ where: { x } });
  if (ya) return ya;
  await exige(u, "manage");
  return prisma.lot.create({});
}
export async function bien_dosCaminosQueEscriben(u: string, i: E) {
  await exige(u, "view");
  if (i.a) { await exige(u, "manage"); await prisma.lot.update({}); }
  else if (i.b) { await exige(u, "manage"); await prisma.lot.create({}); }
}
async function verYgestionar(u: string) { await exige(u, "view"); await exige(u, "manage"); }
export async function bien_dosEnUnaRama(u: string, i: E) {
  if (i.a) await verYgestionar(u); else await exige(u, "manage");
  await prisma.lot.update({});
}
export async function bien_dosNegativas(u: string, i: E) {
  if (!(await ve(u)) || !i) return;
  if (!(await gestiona(u)) || i.soloNota) return;
  await prisma.lot.update({});
}
async function conObjeto({ u, accion }: { u: string; accion: "manage" | "view" }) { await exige(u, accion); }
export async function bien_parametroDesestructurado(u: string) { await conObjeto({ u, accion: "manage" }); await prisma.lot.update({}); }
async function conAbreviada(u: string, accion: "manage" | "view") { await conObjeto({ u, accion }); }
export async function bien_propiedadAbreviada(u: string) { await conAbreviada(u, "manage"); await prisma.lot.update({}); }
export async function bien_flechaDeDentro(u: string) {
  const pide = (a: "manage" | "view") => exige(u, a);
  await pide("manage");
  await prisma.lot.update({});
}
async function preguntaConTry(u: string) {
  try { await exige(u, "manage"); return true; }
  catch (e) { if (e instanceof Error) return false; throw e; }
}
export async function bien_preguntaConTry(u: string) { if (!(await preguntaConTry(u))) throw new Error("no"); await prisma.lot.update({}); }
export async function bien_preguntaConPromesa(u: string) {
  const si = await exige(u, "manage").then(() => true).catch(() => false);
  if (!si) throw new Error("no");
  await prisma.lot.update({});
}
export async function bien_dentroDeTransaccion(u: string) {
  await prisma.$transaction(async (tx: any) => { await exige(u, "manage"); await tx.lot.create({}); });
}

// ——— una comprobación que nadie espera, o que corre a la vez, todavía no ha comprobado nada
export async function mal_escrituraEnParalelo(u: string) {
  await exige(u, "view");
  await Promise.all([exige(u, "manage"), prisma.lot.update({})]);
}
export async function bien_exigirEnParalelo(u: string) {
  await Promise.all([exige(u, "manage"), exige(u, "view")]);
  await prisma.lot.update({});
}
export async function mal_sinEsperar(u: string) {
  await exige(u, "view");
  void exige(u, "manage");
  await prisma.lot.update({});
}
export async function mal_promesaComoBooleano(u: string) {
  const ok = can(u, "manage", "lot", {}, "internal");
  if (!ok) throw new Error("no");
  await prisma.lot.update({});
}
async function devuelveSinEsperar(u: string) { return exige(u, "manage"); }
export async function bien_devueltaSinAwait(u: string) { await devuelveSinEsperar(u); await prisma.lot.update({}); }
export async function mal_allSettledTragaElFallo(u: string) {
  await exige(u, "view");
  await Promise.allSettled([exige(u, "manage")]);
  await prisma.lot.update({});
}
export async function mal_forEachAsincrono(u: string) {
  await exige(u, "view");
  ["x"].forEach(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
export async function mal_mapSinEsperar(u: string) {
  await exige(u, "view");
  ["x"].map(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
export async function bien_mapEsperado(u: string) {
  await Promise.all(["x"].map(async () => { await exige(u, "manage"); }));
  await prisma.lot.update({});
}
export async function mal_finallyDePromesa(u: string) {
  await exige(u, "view");
  await exige(u, "manage").finally(async () => { await prisma.lot.update({}); });
}
async function quizaPorDefecto(activo = true) { if (activo) await exige("u", "manage"); }
export async function mal_thenConValorPorDefecto(u: string) {
  await exige(u, "view");
  await Promise.resolve(false).then(quizaPorDefecto);
  await prisma.lot.update({});
}

// ——— lo que se le pasa a otra función puede no llamarse
declare function despues(cb: () => Promise<void>): Promise<void>;
export async function mal_retrollamadaAUnaLibreria(u: string) {
  await exige(u, "view");
  await despues(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
async function quizaLlama(cb: () => Promise<void>, si?: boolean) { if (si) await cb(); }
export async function mal_retrollamadaCondicional(u: string, i: E) {
  await exige(u, "view");
  await quizaLlama(async () => { await exige(u, "manage"); }, i.soloNota);
  await prisma.lot.update({});
}
export async function mal_flechaCondicional(u: string, i: E) {
  await exige(u, "view");
  const corre = async (cb: () => Promise<void>) => { if (i.soloNota) await cb(); };
  await corre(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
async function siempreLlama(cb: () => Promise<void>) { await cb(); }
export async function bien_retrollamadaSiempre(u: string) {
  await siempreLlama(() => exige(u, "manage"));
  await prisma.lot.update({});
}
declare const registra: ((x: unknown) => void) | undefined;
export async function mal_argumentoDeLlamadaOpcional(u: string) {
  await exige(u, "view");
  registra?.(await exige(u, "manage"));
  await prisma.lot.update({});
}

// ——— lo que vale puede cambiar, o escribirse distinto
export async function mal_opcionCambiada(u: string, i: E) {
  await exige(u, "view");
  const o: { a: "manage" | "view" } = { a: "manage" };
  if (i.soloNota) o.a = "view";
  await exige(u, o.a);
  await prisma.lot.update({});
}
export async function mal_listaAmpliada(u: string) {
  await exige(u, "view");
  const acciones: ("manage" | "view")[] = ["manage"];
  acciones.push("view");
  for (const a of acciones) if (await can(u, a, "lot", {}, "internal")) { await prisma.lot.update({}); return; }
}
export async function mal_claveEntreComillas(u: string) {
  const mira = async (o: { salta: boolean }) => { if (!o.salta) await exige(u, "manage"); };
  await exige(u, "view");
  await mira({ "salta": true });
  await prisma.lot.update({});
}
export async function mal_accionTrasUnSpread(u: string) {
  const args = [u, "view"] as const;
  if (!(await can(...args, "lot", {}, "internal"))) throw new Error("no");
  await prisma.lot.update({});
}
export async function mal_escrituraEnValorPorDefecto(u: string) {
  await exige(u, "view");
  const guarda = async (pendiente = prisma.lot.update({})) => { await pendiente; };
  await guarda();
  await exige(u, "manage");
  await prisma.lot.update({});
}

// ——— más saltos
export async function mal_bloqueConEtiqueta(u: string, i: E) {
  await exige(u, "view");
  salta: { if (i.soloNota) break salta; await exige(u, "manage"); }
  await prisma.lot.update({});
}
export async function mal_continueAntesDeLaCondicion(u: string, i: E) {
  await exige(u, "view");
  let n = 0;
  do {
    if (i.soloNota) continue;
    await exige(u, "manage");
  } while ((await prisma.lot.update({}), ++n < 1));
}
export async function mal_continueAlDeFuera(u: string, i: E) {
  await exige(u, "view");
  fuera: do {
    do { if (i.soloNota) continue fuera; } while (i.a);
    await exige(u, "manage");
  } while (i.b);
  await prisma.lot.update({});
}
export async function bien_exigidoDentroDelWhile(u: string) {
  while (await gestiona(u)) { await prisma.lot.update({}); break; }
}
export async function bien_comparadoConFalse(u: string) {
  if ((await gestiona(u)) === false) throw new Error("no");
  await prisma.lot.update({});
}
export async function mal_comparadoAlReves(u: string) {
  if ((await gestiona(u)) === true) throw new Error("no");
  await prisma.lot.update({});
}
async function compruebaAlSalir(u: string) { try { return true; } finally { await exige(u, "manage"); } }
export async function bien_exigeEnElFinally(u: string) { if (await compruebaAlSalir(u)) await prisma.lot.update({}); }
export async function mal_escribeEnElFinally(u: string) {
  await exige(u, "view");
  try { await exige(u, "manage"); } finally { await prisma.lot.update({}); }
}

// ——— la escritura puede estar en un ayudante, y la recursión cambia lo que se pide
async function escribeSinMas() { await prisma.lot.update({}); }
export async function mal_ayudanteAntesDeExigir(u: string) {
  await exige(u, "view");
  await escribeSinMas();
  await exige(u, "manage");
  await prisma.lot.update({});
}
async function guardaElLote() { await prisma.lot.update({}); }
export async function bien_soloElAyudanteEscribe(u: string) { await exige(u, "manage"); await guardaElLote(); }
async function recursiva(a: "manage" | "view", otra: boolean): Promise<void> {
  if (otra) return recursiva("view", false);
  await exige("u", a);
  await prisma.lot.update({});
}
export async function mal_recursionCambiaLaAccion() { await recursiva("manage", true); }
export async function bien_flechaConAccion(u: string) {
  const guarda = async (a: "manage" | "view") => { await exige(u, a); await prisma.lot.update({}); };
  await guarda("manage");
}
export async function mal_flechaConAccionDeVer(u: string) {
  const guarda = async (a: "manage" | "view") => { await exige(u, a); await prisma.lot.update({}); };
  await guarda("view");
}

// ——— una función \`async\` donde se pide \`void\`: quien la llama no la espera
function corre(cb: () => void) { cb(); }
function reenvia(cb: () => void) { corre(cb); }
async function esperaLoVoid(cb: () => void) { await cb(); }
export async function mal_asincronaDondeSePideVoid(u: string) {
  await exige(u, "view");
  corre(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
export async function mal_asincronaReenviada(u: string) {
  await exige(u, "view");
  reenvia(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
export async function bien_voidPeroEsperada(u: string) {
  await esperaLoVoid(async () => { await exige(u, "manage"); });
  await prisma.lot.update({});
}
export async function bien_sincronaSiempreLlamada(u: string, i: E) {
  if (i.a != null) await exige(u, "manage");
  reenvia(() => { if (i.a == null) throw new Error("no"); });
  await prisma.lot.update({});
}

// ——— una retrollamada síncrona también puede sostener una garantía, y puede no llamarse
export async function mal_sincronaQueQuizaNoCorre(u: string, i: E) {
  await exige(u, "view");
  if (i.a != null) await exige(u, "manage");
  queueMicrotask(() => { if (i.a == null) throw new Error("no"); });
  await prisma.lot.update({});
}
export async function mal_transaccionPropiaQueQuizaNoCorre(u: string, i: E) {
  await exige(u, "view");
  if (i.a != null) await exige(u, "manage");
  await base.$transaction(() => { if (i.a == null) throw new Error("no"); }, i.soloNota);
  await prisma.lot.update({});
}

// ——— lo que este recorrido no alcanza no se da por cubierto
declare function entrega(x: unknown): Promise<void>;
export async function mal_escrituraEnUnaClaseDeDentro(u: string) {
  await exige(u, "view");
  class Borrador { async borra() { await prisma.lot.delete({}); } }
  await entrega(new Borrador());
  await exige(u, "manage");
  await prisma.lot.update({});
}

// ——— una función que se usa como valor: no se sabe quién más la llama
async function mal_borraPorReferencia() { await prisma.lot.delete({}); }
export async function usaLaReferencia(u: string) {
  await exige(u, "view");
  const acciones = { borra: mal_borraPorReferencia };
  await acciones.borra();
}
export async function bien_quienSiLaLlama(u: string) { await exige(u, "manage"); await mal_borraPorReferencia(); }
function puntua(x: number) { return x + 1; }
async function bien_guardaSoloPorNombre() { await prisma.lot.update({}); }
export async function bien_nombrarUnTipoNoEsUsarlaComoValor(u: string) {
  await exige(u, "manage");
  const n: ReturnType<typeof bien_guardaSoloPorNombre> | number = [1].map(puntua)[0];
  if (n) await bien_guardaSoloPorNombre();
}

// ——— lo que no vuelve no deja pasar
declare function fuera(x: string): never;
export async function bien_salidaConNever(u: string) {
  if (!(await gestiona(u))) fuera("/");
  await prisma.lot.update({});
}
export async function bien_catchConNever(u: string) {
  await exige(u, "manage").catch(() => fuera("/"));
  await prisma.lot.update({});
}

// ——— lo que destapó la revisión del 2026-12-26: cada caso cae al quitar su regla
async function compruebaTrasCambiar(u: string, p: { action: string }) {
  p.action = "view";
  if (!(await can(u, p.action, "lot", {}, "internal"))) throw new Error("no");
}
export async function mal_propiedadCambiadaPorQuienLaRecibe(u: string) { await compruebaTrasCambiar(u, { action: "manage" }); await prisma.lot.update({}); }
async function siPrendido(p: { on: boolean }) { if (p.on) await exige("u", "manage"); }
export async function mal_objetoApagadoAntesDePasarlo() { const p = { on: true }; p.on = false; await siPrendido(p); await prisma.lot.update({}); }
async function siQuedan(p: { n: number }) { if (p.n) await exige("u", "manage"); }
export async function mal_contadorBajadoAntesDePasarlo() { const p = { n: 1 }; p.n--; await siQuedan(p); await prisma.lot.update({}); }
async function pidePorPatron(a: "manage" | "view") { [a] = ["view"]; await exige("u", a); }
export async function mal_parametroReasignadoPorPatron() { await pidePorPatron("manage"); await prisma.lot.update({}); }
async function pideTrasElForOf(a: "manage" | "view") { for (a of ["view"] as const) {} await exige("u", a); }
export async function mal_parametroReasignadoPorForOf() { await pideTrasElForOf("manage"); await prisma.lot.update({}); }
export async function mal_variableDelForOfReasignada(u: string) {
  for (let a of ["manage"] as ("manage" | "view")[]) { a = "view"; await exige(u, a); await prisma.lot.update({}); }
}
async function guardaSalvo(u: string, salta = true) { if (!salta) await exige(u, "manage"); await prisma.lot.update({}); }
async function reenviaElSalto(u: string, salta?: boolean) { await guardaSalvo(u, salta); }
export async function mal_valorPorOmisionReenviado(u: string) { await reenviaElSalto(u); }
export async function mal_aliasDeUnaEscritoraDeDentro(u: string) {
  async function borra() { await prisma.lot.delete({}); }
  const otra = borra; await otra(); await exige(u, "manage"); await borra();
}
export async function mal_localGuardadaEnUnaLista(u: string) {
  async function vacia() { await prisma.lot.delete({}); }
  const lista = [vacia]; await lista[0]!(); await exige(u, "manage"); await vacia();
}
export async function mal_recursionDeDentroCambiaLaAccion() {
  async function guarda(a: "manage" | "view"): Promise<void> {
    if (a === "manage") return guarda("view");
    await exige("u", a);
    await prisma.lot.update({});
  }
  await guarda("manage");
}
export async function mal_letCambiaElGuardia(u: string) {
  let comprueba = async () => { await exige(u, "manage"); };
  comprueba = async () => {};
  await comprueba(); await prisma.lot.update({});
}
function sustituyeLaFuncion(f: () => Promise<void>) { return async () => {}; }
const noHaceNada = sustituyeLaFuncion(async () => { await exige("u", "manage"); });
export async function mal_envoltorioQueSeComeLaFuncion() { await noHaceNada(); await prisma.lot.update({}); }
const compruebaYa = async () => { await exige("u", "manage"); }, noComprueba = async () => {};
export async function mal_dosDeclaracionesEnUnaSentencia() { await noComprueba(); await prisma.lot.update({}); }
function deja<T>(f: T): T { return f; }
const mal_envueltaPorReferencia = deja(async function mal_envueltaPorReferencia() { await prisma.lot.delete({}); });
export async function bien_llamaALaEnvuelta(u: string) { await exige(u, "manage"); await mal_envueltaPorReferencia(); }
export async function usaLaEnvueltaComoValor(u: string) {
  await exige(u, "view");
  const acciones = { borra: mal_envueltaPorReferencia };
  await acciones.borra();
}
async function arrancaParaElThen() { await prisma.lot.update({}); return () => {}; }
export async function mal_argumentoDelThen(u: string) { await exige(u, "manage").then(await arrancaParaElThen()); }
async function arrancaParaElCatch() { await prisma.lot.update({}); return () => {}; }
export async function mal_argumentoDelCatch(u: string) { await exige(u, "manage").catch(await arrancaParaElCatch()); }
async function exigeSinDatos() { await exige("u", "manage"); }
export async function mal_segundoArgumentoDeMap() { await Promise.all([1].map((x) => x, exigeSinDatos)); await prisma.lot.update({}); }
export async function mal_promesaConY() { await ((gestiona("u") as Promise<boolean> | undefined) && prisma.lot.update({})); }
async function* compruebaAlRecorrer() { await exige("u", "manage"); }
export async function mal_generadorSinRecorrer() { compruebaAlRecorrer(); await prisma.lot.update({}); }
async function escribeDesdeElPatron() { await prisma.lot.update({}); }
export async function mal_llamadaEnValorPorOmisionDelPatron(u: string) {
  const { x = await escribeDesdeElPatron() } = {} as { x?: void };
  await exige(u, "manage"); await escribeDesdeElPatron(); void x;
}
async function escribeDesdeElFor() { await prisma.lot.update({}); }
export async function mal_llamadaEnElPatronDeUnFor(u: string) {
  for (const { x = await escribeDesdeElFor() } of [{}] as { x?: void }[]) void x;
  await exige(u, "manage"); await escribeDesdeElFor();
}
export async function mal_guardiaEnElPatronDeUnaAsignacion(u: string) {
  let x: unknown; [x = await exige(u, "manage")] = [1] as unknown[]; await prisma.lot.update({}); void x;
}
export async function mal_metodoPorCorchete(u: string) { await exige(u, "view"); await prisma.lot["update"]({}); }
export async function mal_whileQueQuizaNoEntra() { while (await gestiona("u")) { break; } await prisma.lot.update({}); }
export async function bien_whileSinFin(u: string) { while (true) { await exige(u, "manage"); break; } await prisma.lot.update({}); }
export async function bien_aliasDeUnGuardia(u: string) { const comprueba = exige; await comprueba(u, "manage"); await prisma.lot.update({}); }
export async function bien_accionDesestructurada(u: string) {
  const politica = { accion: "manage" }; const { accion } = politica;
  if (!(await can(u, accion, "lot", {}, "internal"))) throw new Error("no");
  await prisma.lot.update({});
}
export async function bien_booleanoDeLaRespuesta(u: string) { if (!Boolean(await gestiona(u))) return; await prisma.lot.update({}); }
export async function bien_funcionInmediata(u: string) { if (await (async () => gestiona(u))()) { await prisma.lot.update({}); } }
class Lotes { async guarda(u: string) { await exige(u, "manage"); await prisma.lot.update({}); } otro() {} }
export async function bien_metodoDeClaseConSuGuardia(u: string) { await new Lotes().guarda(u); }
export async function bien_arrayFromConGuardia(u: string) {
  await Promise.all(Array.from([1], async () => { await exige(u, "manage"); }));
  await prisma.lot.update({});
}
import { cache } from "react";
const exigeUnaVez = cache(async (u: string) => { await exige(u, "manage"); });
export async function bien_cacheDeReact(u: string) { await exigeUnaVez(u); await prisma.lot.update({}); }
async function pidePorAbreviado(accion: "manage" | "view") { ({ accion } = { accion: "view" }); await exige("u", accion); }
export async function mal_parametroReasignadoPorPatronAbreviado() { await pidePorAbreviado("manage"); await prisma.lot.update({}); }
async function siSigue(p: { on?: boolean }) { if (p.on) await exige("u", "manage"); }
export async function mal_propiedadBorradaAntesDePasarlo() { const p: { on?: boolean } = { on: true }; delete p.on; await siSigue(p); await prisma.lot.update({}); }
async function exigeAlgunaTrasAmpliar(u: string, acciones: ("manage" | "view")[]) {
  acciones.push("view");
  for (const a of acciones) if (await can(u, a, "lot", {}, "internal")) return;
  throw new Error("no");
}
export async function mal_listaAmpliadaPorQuienLaRecibe(u: string) { await exigeAlgunaTrasAmpliar(u, ["manage"]); await prisma.lot.update({}); }
async function exigeYDaManejador(u: string) { await exige(u, "manage"); return () => {}; }
export async function bien_guardiaEvaluadaAntesDelThen(u: string) {
  await ve(u).then(async () => { await prisma.lot.update({}); }, await exigeYDaManejador(u));
}
async function escribeDesdeElCatch() { await prisma.lot.update({}); }
export async function mal_llamadaEnElPatronDeUnCatch(u: string) {
  try { await ve(u); } catch ({ x = await escribeDesdeElCatch() }: any) { void x; }
  await exige(u, "manage"); await escribeDesdeElCatch();
}
async function escribeDesdeElParametro() { await prisma.lot.update({}); }
async function recibeConOmision({ x = escribeDesdeElParametro() }: { x?: Promise<void> }) { await x; }
export async function mal_llamadaEnElPatronDeUnParametro(u: string) { await recibeConOmision({}); await exige(u, "manage"); await escribeDesdeElParametro(); }
export async function bien_aliasDeUnaEscritoraDeDentro(u: string) {
  async function borra() { await prisma.lot.delete({}); }
  const otra = borra; await exige(u, "manage"); await otra();
}`);
escribir("lib/delServidor.ts", `"use server";
import { porLiteral } from "./acciones";
declare const prisma: any;
export async function invocableSinPermiso() { await prisma.lot.create({}); }
export async function invocableConPermiso(u: string) { await porLiteral(u); await invocableSinPermiso(); }
async function borraDeLaLista() { await prisma.lot.delete({}); }
async function pideAntes(u: string) { await porLiteral(u); await borraDeLaLista(); }
export { borraDeLaLista, pideAntes };`);

const S = autorizacionPorSimbolo({ raiz: RAIZ });
const permisos = (nombre: string) => [...(S.permisos.get(clave("lib/acciones.ts", nombre)) ?? [])].sort();
const recurso = (nombre: string) => [...(S.recursos.get(clave("lib/casos.ts", nombre)) ?? [])].sort();

afterAll(() => rmSync(RAIZ, { recursive: true, force: true }));

describe("el resolvedor lee el permiso de una constante objeto, y sólo de ella", () => {
  /** La fila patrón: si el Program no ve los archivos, todo lo de abajo saldría vacío por la razón equivocada. */
  it("el control: un literal en `can` se lee, como siempre", () => {
    expect(S.archivos).toBe(8);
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
    ["un bucle que sale con la primera: basta ver", "porBucle", ["lot:view"]],
    ["dos `can` unidos por ||: lo mismo", "porO", ["lot:view"]],
    ["una lista de una sola acción que entra por parámetro", "porListaDeUna", ["lot:manage"]],
    ["una lista con ver y escribir que entra por parámetro", "porListaDeDos", ["lot:view"]],
    ["preguntar y no mirar la respuesta no exige nada", "sinMirar", []],
    ["un `let` no se adivina", "porLet", ["lot:?"]],
    ["dos exigencias sobre dos recursos se quedan las dos, cada una con su acción", "dosRecursos", ["lot:view", "sample:manage"]],
    ["un `undefined` explícito activa el valor por omisión", "conIndefinido", ["lot:manage"]],
    ["un spread detrás puede pisar la acción y el recurso", "spreadPisa", ["?:?"]],
    ["un spread delante no pisa lo que se escribe después", "spreadAntes", ["lot:manage"]],
    ["`manage || <ilegible>` no cuenta como escribir", "oConIlegible", ["lot:?"]],
    ["`if (ver) return true; return gestionar` es «cualquiera»", "porTurnos", ["lot:view"]],
    ["`!ver && !gestionar` se pasa con una", "negadosConY", ["lot:view"]],
    ["`!ver || !gestionar` exige las dos", "negadosConO", ["lot:manage", "lot:view"]],
    ["`ver && gestionar` exige las dos", "lasDosConY", ["lot:manage", "lot:view"]],
    ["dos ramas que autorizan las dos son «cualquiera»", "dosRamas", ["lot:view"]],
    ["un permiso que sólo se pide en una rama no es obligatorio", "extraEnRama", ["lot:view"]],
    ["ni el que sólo se pide tras una bandera", "extraTrasBandera", []],
    ["un ternario que elige guardia exige lo que se le pasa", "segunVer", ["lot:view"]],
    ["y con la otra acción, la otra", "segunGestionar", ["lot:manage"]],
    ["exigir gestionar ya cumple «ver o gestionar»: queda una", "segunLasDos", ["lot:manage"]],
    ["un parámetro reasignado no vale lo que pasó quien llama", "conReasignada", ["lot:?"]],
    ["lo que se consulta para filtrar una lista no es la puerta", "soloFiltra", ["lot:view"]],
    ["lo que sólo se llama en una rama no se exige siempre", "callbackEnRama", ["lot:view"]],
    ["dos ramas sin saber cuál: basta la más floja", "segunQueVer", ["lot:view"]],
    ["con un `true` escrito, sólo esa rama", "segunQueSiempre", ["lot:manage"]],
    ["y con un `false`, sólo la otra", "segunQueNunca", ["sample:manage"]],
    ["lo que va tras un `return` sin comprobar nada no se exige siempre", "cubiertaPorAtajo", ["lot:view"]],
    ["quien mira la negativa (`return false`) hereda lo que había detrás", "miraLaNegativa", ["lot:manage"]],
    ["y quien no la mira, nada", "ignoraLaNegativa", []],
    ["`if (puede) return;` dos veces y un `throw`: basta una", "porExitoVer", ["lot:view"]],
    ["y si las dos son de escritura, basta una de las dos", "porExitoGestionar", ["lot:manage", "sample:manage"]],
  ])("%s", (_caso, nombre, esperado) => {
    expect(permisos(nombre)).toEqual(esperado);
  });

});

describe("una escritura queda cubierta por su permiso o por el de TODOS sus llamadores", () => {
  const fuentes = new Map(
    ["lib/acciones.ts", "lib/escrituras.ts", "lib/hostiles.ts", "lib/delServidor.ts"].map((f) => [f, readFileSync(join(RAIZ, f), "utf8")]),
  );
  const filas = analizar(fuentes, new Set(["lot"]));
  const sueltas = escriturasSinPermisoDeEscritura({ filas, S, permiso: "lot", gobierna: ["lot"] });
  const nombre = (k: string) => k.split(":").pop()!;
  const hostil = (k: string) => k.startsWith("lib/hostiles.ts:");

  it("el control: las lecturas no cuentan como escritura", () => {
    expect(filas.find((f) => f.nombre === "soloLee")?.escribe).toEqual([]);
    expect(filas.find((f) => f.nombre === "soloVer")?.escribe).toEqual(["lot"]);
  });

  it("señala justo las que nadie cubre", () => {
    expect(sueltas.filter((s) => !hostil(s.operacion)).map((s) => nombre(s.operacion)).sort()).toEqual([
      "ayudanteConUnHueco", // uno de sus dos llamadores sólo exige ver
      "borraDeLaLista", // exportada por lista desde un "use server": el navegador la invoca
      "cicloIda", // se llama con otra en círculo y no entra ningún permiso
      "conExtraEnRama", // el `manage` sólo se pide en una rama: la escritura va fuera
      "conLetIlegible", // lo que no se lee no cubre
      "conPermisoDeOtro", // `sample:manage` no cubre una escritura de lote que sólo exige `lot:view`
      "invocableSinPermiso", // el navegador la invoca sin pasar por quien sí lo exige
      "porAlias", // el delegado guardado en una variable sigue siendo el modelo
      "porCorchete",
      "porDesestructurado",
      "ramaDelDominioSoloLee", // el `sample:manage` obligatorio no tapa una rama que del lote sólo pide ver
      "ramaQueSoloLee",
      "soloVer",
      "todasLasRamasEscriben", // sin `a` no se comprueba nada: que la única rama exija escritura no basta
      "trasElAtajo", // el `manage` que hay detrás de un `return` temprano no la cubre
    ]);
  });

  /**
   * Cada caso de `lib/hostiles.ts` dice en su nombre lo que tiene que salir. El
   * camino sube desde donde se escribe, así que un `mal_` cuyo hueco está en un
   * ayudante aparece como el último de ese camino.
   */
  const halladas = new Set(sueltas.filter((s) => hostil(s.operacion)).map((s) => nombre(s.camino.at(-1)!)));
  const casos = [...readFileSync(join(RAIZ, "lib/hostiles.ts"), "utf8").matchAll(/function ((?:mal|bien)_\w+)/g)].map((m) => m[1]!);

  it("el control de los hostiles: hay casos de las dos clases", () => {
    expect(casos.filter((c) => c.startsWith("mal_")).length).toBeGreaterThan(20);
    expect(casos.filter((c) => c.startsWith("bien_")).length).toBeGreaterThan(12);
    expect([...halladas].filter((h) => !casos.includes(h))).toEqual([]);
  });

  it.each(casos)("%s", (caso) => {
    expect(halladas.has(caso)).toBe(caso.startsWith("mal_"));
  });

  it("y dice por qué camino se llega hasta nadie", () => {
    const hueco = sueltas.find((s) => nombre(s.operacion) === "ayudanteConUnHueco");
    expect(hueco?.camino.map(nombre)).toEqual(["ayudanteConUnHueco", "puertaFloja"]);
  });
});
