/**
 * La entrada «Recetas» del menú — decisión de Daniel del 2026-12-10: «sí, una entrada de menú: quien puede escribir recetas ve el
 * acceso a Recetas, y quien no puede no lo ve».
 *
 * **El hueco que cierra (cuerpo de #715, punto 3).** El Coffee Process Manager escribe y publica recetas (`lot:approve_exception`,
 * `exigeAutoriaDeReceta`) y NO lleva `lot:manage` ni `lot:view` (V13). Las dos puertas que llevaban a Recetas —la sección «Beneficio»
 * del menú y el botón «Recetas de proceso» de `/lots`— piden permisos de lote, así que ese perfil sólo llegaba tecleando `/recipes`.
 *
 * **Qué decide la entrada: `escribeRecetasEnAlguna` (`lib/traceability/processTargets.ts`), que pregunta la regla REAL de autoría,
 * `puedeAutoriaDeReceta`, sin copiarla.** Lo único que decide por su cuenta es DÓNDE preguntarla: en las organizaciones que alcanzan las
 * asignaciones de la cuenta que llevan la clave, y sólo si en ellas hay algo que escribir (lotes, o recetas que no sean Libres). Y un
 * filtro previo que NO decide: sin la clave en ninguna asignación ningún `can()` de la autoría puede decir que sí, así que no se pregunta.
 * La prueba de paridad compara la entrada con la regla real preguntada en TODAS las organizaciones de esta prueba y en la plataforma, sin
 * esa selección: si la selección dejara fuera una organización donde la regla dice que sí —o si la regla cambiara sin que la selección se
 * entere—, la paridad cae.
 *
 * **Por qué «donde hay algo que escribir», medido:** el Process Manager de una organización sin lotes ni recetas tiene la autoría (la regla no
 * pide lotes) y `/recipes` lo devuelve a `/lots`; el de una organización sin lotes CON recetas entra y las escribe. Lo fijan las dos pruebas
 * de esa frontera.
 *
 * **Lo que la medición dijo de quien opera lotes, y se fija aquí para que nadie lo amplíe sin decirlo:** `/recipes` SÍ le deja entrar
 * (`listRecipes` acepta a quien opera algún lote) y llega por «Recetas de proceso» de `/lots`; la entrada del menú NO es para él, porque
 * la decisión dice «quien puede escribir recetas».
 *
 * **Y lo que cuesta, porque la cabecera se pinta en cada página.** Las consultas se cuentan con el log de Prisma: el cliente de esta prueba
 * es el de `lib/db.ts` con `log: query` (el mock de abajo), y la fila patrón —`organization.count()` cuenta 1— dice que el contador mide.
 *
 * Se renderizan de verdad la cabecera (`app/layout.tsx`) y `/recipes` (`app/recipes/page.tsx`) contra la base, con los textos reales de
 * `messages/es.json`. Sólo se simulan la sesión, la redirección, las fuentes y los componentes de la cabecera que no deciden el menú.
 *
 * **Base:** necesita la semilla (los perfiles del catálogo), así que va en el grupo `base-sembrada`. **Limpieza:** `afterAll`, que
 * DESCUBRE lo de esta corrida por su `RUN` en vez de heredarlo del `beforeAll`, y cuenta después que no quede nada.
 */
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import es from "../../messages/es.json";

const sesion = vi.hoisted(() => ({ cuenta: null as string | null }));
const consultas = vi.hoisted(() => ({ n: 0 }));

// El MISMO cliente que `lib/db.ts` —el adaptador `pg` sobre `DATABASE_URL`— con el log de consultas encendido, para contarlas.
vi.mock("../../lib/db", async () => {
  const { PrismaClient } = await import("../../generated/prisma/client");
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    log: [{ emit: "event", level: "query" }],
  });
  prisma.$on("query", () => {
    consultas.n += 1;
  });
  return { prisma };
});
vi.mock("../../lib/auth/session", () => ({
  getCurrentUser: async () => (sesion.cuenta ? { userAccountId: sesion.cuenta } : null),
}));
vi.mock("next/navigation", () => ({
  redirect: (ruta: string) => {
    throw new Error(`redirect:${ruta}`);
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));
vi.mock("next-intl/server", async () => {
  const { traductorDePrueba } = await import("../helpers/traductorDePrueba");
  return { getTranslations: async (espacio: string) => traductorDePrueba(espacio), getLocale: async () => "es" };
});
vi.mock("next-intl", () => ({ NextIntlClientProvider: ({ children }: { children: unknown }) => children }));
vi.mock("next/font/google", () => ({ Bodoni_Moda: () => ({ variable: "fuente-display" }), Archivo: () => ({ variable: "fuente-texto" }) }));
vi.mock("../../app/components/JornadaAbiertaBanner", () => ({ JornadaAbiertaBanner: () => null }));
vi.mock("../../app/components/LocaleSwitcher", () => ({ LocaleSwitcher: () => null }));
vi.mock("../../app/components/ServiceWorkerRegistration", () => ({ ServiceWorkerRegistration: () => null }));
vi.mock("../../app/components/AvisoDeVersionGuardada", () => ({ AvisoDeVersionGuardada: () => null }));
vi.mock("../../app/components/CerrarSesion", () => ({ CerrarSesion: () => null }));
// El predicado REAL, envuelto sólo para contar quién lo llama: `menuDeLaCuenta` lo importa de aquí.
vi.mock("../../lib/traceability/processTargets", async (original) => {
  const real = await original<typeof import("../../lib/traceability/processTargets")>();
  return { ...real, escribeRecetasEnAlguna: vi.fn(real.escribeRecetasEnAlguna) };
});

import RootLayout from "../../app/layout";
import RecipesPage from "../../app/recipes/page";
import { prisma } from "../../lib/db";
import { menuDeLaCuenta } from "../../lib/menuDeLaCuenta";
import { permissionKeysAnywhere } from "../../lib/rbac/service";
import { puedeAutoriaDeReceta } from "../../lib/recetas/autoria";
import { escribeRecetasEnAlguna } from "../../lib/traceability/processTargets";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { fabricaDeCuentas } from "../helpers/cuentasDeAutoria";

const RUN = `entradamenu-${Date.now()}`;
const cuentas = fabricaDeCuentas("EntradaMenu");
const organizaciones: string[] = [];
const recetas: string[] = [];

/** Coffee Process Manager en la finca A: escribe sus recetas y NO lleva `lot:manage` ni `lot:view`. */
let gestor: string;
/** Project Viewer en la finca A: ve sus lotes, no los opera ni escribe recetas. */
let visor: string;
/** Farm Operator en la finca A: opera sus lotes y no escribe recetas. */
let capataz: string;
/** Coffee Process Manager en la finca S, SIN lotes ni recetas: tiene la autoría ahí y no hay nada que escribir. */
let gestorSinLotes: string;
/** Coffee Process Manager en la finca R, SIN lotes pero CON una receta: la escribe (hallazgo 4 de la revisión). */
let gestorDeR: string;
/** Coffee Process Manager en una ubicación CONFIDENCIAL de R: lleva la clave, R es candidata, y la regla dice que no (no lleva `clear_confidential`). */
let gestorConfidencialDeR: string;
/** Coffee Process Manager en una ubicación SIN organización que cuelga del sitio de A: la autoría le llega a A subiendo. */
let gestorDelHijoDeA: string;
/** Coffee Process Manager en el sitio de P (sin lotes), del que cuelga la ubicación de D (con lote): la autoría le llega a D bajando. */
let gestorDeP: string;
/** Farm Operator y Coffee Process Manager en la finca A (V14): opera y escribe. */
let ambos: string;
let nombreDeLaRecetaDeR: string;

/** Una organización con su sitio (y un lote ahí si `conLote`). Devuelve el sitio. */
async function finca(etiqueta: string, conLote: boolean, opciones: { clasificacion?: "internal" | "confidential"; padre?: string } = {}) {
  const org = await prisma.organization.create({ data: { name: `ENTRADAMENU ${etiqueta} ${RUN}`, organizationType: "farm" } });
  organizaciones.push(org.id);
  const clasificacion = opciones.clasificacion ?? "internal";
  const lugar = await prisma.location.create({
    data: {
      name: `TEST-ENTRADAMENU-${randomUUID()}`,
      locationType: "site",
      classification: clasificacion,
      organizationId: org.id,
      parentLocationId: opciones.padre ?? null,
    },
  });
  if (conLote) {
    await prisma.lot.create({
      data: { lotCode: `ENTRADAMENU-${etiqueta}-${RUN}`, lotType: "cherry", organizationId: org.id, locationId: lugar.id, classification: clasificacion },
    });
  }
  return { orgId: org.id, lugarId: lugar.id };
}

/** Una ubicación más de `organizationId` (o sin organización), colgando de `padre`. */
async function ubicacion(organizationId: string | null, padre: string | null, clasificacion: "internal" | "confidential") {
  const l = await prisma.location.create({
    data: { name: `TEST-ENTRADAMENU-${randomUUID()}`, locationType: "site", classification: clasificacion, organizationId, parentLocationId: padre },
  });
  return l.id;
}

let fincaA: { orgId: string; lugarId: string };
let fincaR: { orgId: string; lugarId: string };
let fincaS: { orgId: string; lugarId: string };
const ubicacionesSinOrganizacion: string[] = [];

beforeAll(async () => {
  fincaA = await finca("A", true);
  fincaS = await finca("S", false);
  fincaR = await finca("R", false);
  const fincaP = await finca("P", false);
  await finca("D", true, { padre: fincaP.lugarId });
  nombreDeLaRecetaDeR = `ENTRADAMENU receta de R ${RUN}`;
  recetas.push((await prisma.processRecipe.create({ data: { name: nombreDeLaRecetaDeR, organizationId: fincaR.orgId }, select: { id: true } })).id);
  const confidencialDeR = await ubicacion(fincaR.orgId, null, "confidential");
  const hijoDeA = await ubicacion(null, fincaA.lugarId, "internal");
  ubicacionesSinOrganizacion.push(hijoDeA);

  gestor = await cuentas.cuenta("Coffee Process Manager", { locationId: fincaA.lugarId });
  visor = await cuentas.cuenta("Project Viewer", { locationId: fincaA.lugarId });
  capataz = await cuentas.cuenta("Farm Operator", { locationId: fincaA.lugarId });
  gestorSinLotes = await cuentas.cuenta("Coffee Process Manager", { locationId: fincaS.lugarId });
  gestorDeR = await cuentas.cuenta("Coffee Process Manager", { locationId: fincaR.lugarId });
  gestorConfidencialDeR = await cuentas.cuenta("Coffee Process Manager", { locationId: confidencialDeR });
  gestorDelHijoDeA = await cuentas.cuenta("Coffee Process Manager", { locationId: hijoDeA });
  gestorDeP = await cuentas.cuenta("Coffee Process Manager", { locationId: fincaP.lugarId });
  ambos = await cuentas.cuenta("Farm Operator", { locationId: fincaA.lugarId });
  const ambito = await prisma.scope.findFirstOrThrow({ where: { scopeType: "location", scopeRefId: fincaA.lugarId }, select: { id: true } });
  const perfil = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Coffee Process Manager" }, select: { id: true } });
  await prisma.assignment.create({ data: { userAccountId: ambos, scopeId: ambito.id, roleProfileId: perfil.id } });
});

afterAll(async () => {
  // Las cuentas primero (la fábrica borra sus asignaciones —también la que se añadió a mano— y los ámbitos que creó).
  await cuentas.limpiar();
  const delRun = (await prisma.organization.findMany({ where: assertDefinedWhere({ name: { contains: RUN } }), select: { id: true } })).map((o) => o.id);
  const orgs = [...new Set([...organizaciones, ...delRun])];
  // La receta antes que su organización (`process_recipe.organization_id` es RESTRICT).
  await prisma.processRecipe.deleteMany({ where: assertDefinedWhere({ OR: [{ id: { in: recetas } }, { name: { contains: RUN } }] }) });
  await prisma.lot.deleteMany({ where: assertDefinedWhere({ OR: [{ organizationId: { in: orgs } }, { lotCode: { contains: RUN } }] }) });
  // Primero lo que cuelga (las ubicaciones sin organización y la de D, hija de la de P), después el resto.
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: ubicacionesSinOrganizacion } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs }, parentLocationId: { not: null } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: { in: orgs } }) });
  expect(orgs.length, "control: la corrida sí creó organizaciones").toBeGreaterThan(0);
  expect(await prisma.organization.count({ where: { name: { contains: RUN } } })).toBe(0);
  expect(await prisma.processRecipe.count({ where: { name: { contains: RUN } } })).toBe(0);
  expect(await prisma.lot.count({ where: { lotCode: { contains: RUN } } })).toBe(0);
  expect(await prisma.location.count({ where: { OR: [{ organizationId: { in: orgs } }, { id: { in: ubicacionesSinOrganizacion } }] } })).toBe(0);
});

beforeEach(() => {
  sesion.cuenta = null;
  vi.mocked(escribeRecetasEnAlguna).mockClear();
});

async function pintar(jsx: ReactElement): Promise<string> {
  const flujo = await renderToReadableStream(jsx);
  await flujo.allReady;
  return await new Response(flujo).text();
}

/** Los enlaces de la navegación principal de la cabecera que ve `cuenta`, como `[href, texto]`. */
async function enlacesDeLaCabecera(cuenta: string): Promise<[string, string][]> {
  sesion.cuenta = cuenta;
  const html = await pintar(await RootLayout({ children: null }));
  const nav = /<nav class="nn-nav-links"[^>]*>([\s\S]*?)<\/nav>/.exec(html);
  if (!nav) throw new Error("la cabecera no tiene la navegación principal");
  return [...nav[1]!.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => [m[1]!, m[2]!.trim()]);
}

const destinos = async (cuenta: string): Promise<string[]> => (await menuDeLaCuenta(cuenta)).map((e) => e.href);

/** Cuántas consultas SQL lanza `fn`, según el log de Prisma. */
async function consultasDe(fn: () => Promise<unknown>): Promise<number> {
  consultas.n = 0;
  await fn();
  return consultas.n;
}

/**
 * La regla real, preguntada SIN la selección de candidatas del menú: la autoría de plataforma, o `puedeAutoriaDeReceta` en alguna de las
 * organizaciones de esta prueba donde hay algo que escribir. Son las únicas donde estas cuentas tienen ámbito, así que una autoría en una
 * organización ajena sólo podría venir de la plataforma, que se pregunta aparte.
 */
async function escribeDeVerdad(cuenta: string): Promise<boolean> {
  if (await puedeAutoriaDeReceta(cuenta, null)) return true;
  const conAlgoQueEscribir = await prisma.organization.findMany({
    where: { id: { in: organizaciones }, OR: [{ lots: { some: {} } }, { processRecipes: { some: { esLibre: false } } }] },
    select: { id: true },
  });
  for (const { id } of conAlgoQueEscribir) if (await puedeAutoriaDeReceta(cuenta, id)) return true;
  return false;
}

describe("la entrada «Recetas» del menú es de quien puede escribir recetas (Daniel, 2026-12-10)", () => {
  it("el Coffee Process Manager —sin lot:manage ni lot:view— ve «Recetas» en la cabecera, y lleva a /recipes", async () => {
    const llaves = await permissionKeysAnywhere(gestor);
    expect(llaves.has("lot:approve_exception"), "control: lleva la autoría").toBe(true);
    expect(llaves.has("lot:manage"), "control: no opera lotes").toBe(false);
    expect(llaves.has("lot:view"), "control: no ve lotes").toBe(false);

    const enlaces = await enlacesDeLaCabecera(gestor);
    expect(enlaces).toContainEqual(["/recipes", "Recetas"]);
    // Y es su única puerta: «Beneficio», de donde cuelga Recetas para quien opera, no le sale.
    expect(enlaces.map(([href]) => href)).not.toContain("/beneficio");
    expect(es.Nav.recipes, "el rótulo en español").toBe("Recetas");
    expect(en.Nav.recipes, "el rótulo en inglés").toBe("Recipes");
  });

  it("no sale para quien no puede escribir recetas: ni el visor ni el Farm Operator sin autoría", async () => {
    for (const [quien, cuenta] of [["visor", visor], ["capataz", capataz]] as const) {
      const enlaces = (await enlacesDeLaCabecera(cuenta)).map(([href]) => href);
      expect(enlaces, quien).not.toContain("/recipes");
      // Control: el menú se calculó para esa cuenta —los dos ven «Beneficio», que es de lotes—, no salió vacío.
      expect(enlaces, quien).toContain("/beneficio");
    }
  });

  it("/recipes se abre de verdad para ese Coffee Process Manager, con «Nueva receta»", async () => {
    sesion.cuenta = gestor;
    const texto = await pintar(await RecipesPage());
    expect(texto).toContain(es.Traceability.recipesTitle);
    expect(texto).toContain(es.Traceability.recipeNewButton);
    // Control: la página sí se niega a quien no opera lotes ni escribe recetas — la misma redirección de siempre.
    sesion.cuenta = visor;
    await expect(RecipesPage()).rejects.toThrow("redirect:/lots");
  });

  it("quien opera lotes sin autoría SÍ entra en /recipes (por «Recetas de proceso» de /lots), y el menú NO le añade la entrada", async () => {
    sesion.cuenta = capataz;
    const texto = await pintar(await RecipesPage());
    expect(texto).toContain(es.Traceability.recipesTitle);
    expect(texto, "no escribe recetas: no se le ofrece crear una").not.toContain(es.Traceability.recipeNewButton);
    expect(await destinos(capataz)).not.toContain("/recipes");
  });

  it("el Process Manager de una organización SIN lotes pero CON recetas ve la entrada, y /recipes le enseña las suyas (hallazgo 4)", async () => {
    expect(await enlacesDeLaCabecera(gestorDeR)).toContainEqual(["/recipes", "Recetas"]);
    sesion.cuenta = gestorDeR;
    const texto = await pintar(await RecipesPage());
    expect(texto, "la receta de su organización está en la lista").toContain(nombreDeLaRecetaDeR);
    expect(texto, "no hay lotes: no puede CREAR una, sólo escribir la que hay").not.toContain(es.Traceability.recipeNewButton);

    // Control: quien lleva la clave y NO tiene la autoría en R —su ámbito es una ubicación confidencial de R y el perfil no lleva
    // `clear_confidential`— no la ve, aunque R sea su candidata.
    expect((await permissionKeysAnywhere(gestorConfidencialDeR)).has("lot:approve_exception"), "control: lleva la clave").toBe(true);
    expect(await puedeAutoriaDeReceta(gestorConfidencialDeR, fincaR.orgId), "control: la regla dice que no").toBe(false);
    expect((await enlacesDeLaCabecera(gestorConfidencialDeR)).map(([href]) => href)).not.toContain("/recipes");
  });

  it("…y el de una organización sin lotes NI recetas, no: tiene la autoría, no hay nada que escribir y /recipes lo devuelve a /lots", async () => {
    expect(await puedeAutoriaDeReceta(gestorSinLotes, fincaS.orgId), "control: la regla sí le da la autoría en S").toBe(true);
    expect((await enlacesDeLaCabecera(gestorSinLotes)).map(([href]) => href)).not.toContain("/recipes");
    sesion.cuenta = gestorSinLotes;
    await expect(RecipesPage()).rejects.toThrow("redirect:/lots");
  });

  it("paridad: la entrada sale si y sólo si la regla real dice que sí en alguna parte, y entonces /recipes se abre", async () => {
    const casos = [
      ["gestor", gestor],
      ["visor", visor],
      ["capataz", capataz],
      ["gestorSinLotes", gestorSinLotes],
      ["gestorDeR", gestorDeR],
      ["gestorConfidencialDeR", gestorConfidencialDeR],
      ["gestorDelHijoDeA (la autoría sube a A)", gestorDelHijoDeA],
      ["gestorDeP (la autoría baja a D)", gestorDeP],
      ["ambos", ambos],
    ] as const;
    const veredictos: boolean[] = [];
    for (const [quien, cuenta] of casos) {
      const puede = await escribeDeVerdad(cuenta);
      veredictos.push(puede);
      expect((await destinos(cuenta)).includes("/recipes"), quien).toBe(puede);
      if (puede) {
        sesion.cuenta = cuenta;
        await expect(RecipesPage().then(pintar), `${quien}: la entrada lleva a una página que se abre`).resolves.toContain(es.Traceability.recipesTitle);
      }
    }
    // Control: hay síes y noes, o la paridad no mide nada.
    expect(veredictos).toContain(true);
    expect(veredictos).toContain(false);
    // Quien lleva los dos perfiles ve las dos puertas.
    expect(await destinos(ambos)).toEqual(expect.arrayContaining(["/beneficio", "/recipes"]));
  });

  it("a quien no lleva la clave de autoría no se le pregunta el predicado; a quien la lleva, una vez", async () => {
    await menuDeLaCuenta(visor);
    await menuDeLaCuenta(capataz);
    expect(vi.mocked(escribeRecetasEnAlguna), "sin la clave, cero preguntas").toHaveBeenCalledTimes(0);
    // Control: la cuenta sí ve las llamadas cuando las hay.
    await menuDeLaCuenta(gestor);
    expect(vi.mocked(escribeRecetasEnAlguna)).toHaveBeenCalledTimes(1);
  });
});

describe("lo que cuesta la entrada: la cabecera se pinta en CADA página (hallazgo 1 de la revisión)", () => {
  it("fila patrón: el contador ve una consulta por consulta", async () => {
    expect(await consultasDe(() => prisma.organization.count())).toBe(1);
  });

  it("a quien no lleva la clave, la entrada no le cuesta ni una consulta: su menú cuesta lo que la resolución de claves", async () => {
    for (const [quien, cuenta] of [["visor", visor], ["capataz", capataz]] as const) {
      const claves = await consultasDe(() => permissionKeysAnywhere(cuenta));
      expect(claves, `${quien}: control, la resolución de claves sí consulta`).toBeGreaterThan(0);
      expect(await consultasDe(() => menuDeLaCuenta(cuenta)), quien).toBe(claves);
    }
  });

  it("el menú del Coffee Process Manager de finca NO crece al añadir organizaciones ajenas con lotes", async () => {
    // Hasta este arreglo crecía unas 26 consultas por cada organización con lotes de la plataforma (130 con 3, 364 con 12): preguntaba
    // `puedeCrearRecetaEnAlguna`, que recorre `listRecipeOrganizations`. Ahora sólo pregunta en las organizaciones de SUS asignaciones.
    const antes = await consultasDe(() => menuDeLaCuenta(gestor));
    expect(antes, "control: a quien lleva la clave sí se le pregunta la autoría").toBeGreaterThan(await consultasDe(() => permissionKeysAnywhere(gestor)));
    const conLotes = () => prisma.organization.count({ where: { id: { in: organizaciones }, lots: { some: {} } } });
    const conLotesAntes = await conLotes();
    for (const i of [1, 2, 3]) await finca(`ajena${i}`, true);
    expect(await conLotes(), "control: hay tres organizaciones ajenas con lotes más").toBe(conLotesAntes + 3);
    expect(await consultasDe(() => menuDeLaCuenta(gestor))).toBe(antes);
    expect(await destinos(gestor), "y sigue viendo la entrada").toContain("/recipes");
  });
});
