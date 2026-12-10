/**
 * La entrada «Recetas» del menú — decisión de Daniel del 2026-12-10: «sí, una entrada de menú: quien puede escribir recetas ve el
 * acceso a Recetas, y quien no puede no lo ve».
 *
 * **El hueco que cierra (cuerpo de #715, punto 3).** El Coffee Process Manager escribe y publica recetas (`lot:approve_exception`,
 * `exigeAutoriaDeReceta`) y NO lleva `lot:manage` ni `lot:view` (V13). Las dos puertas que llevaban a Recetas —la sección «Beneficio»
 * del menú y el botón «Recetas de proceso» de `/lots`— piden permisos de lote, así que ese perfil sólo llegaba tecleando `/recipes`.
 *
 * **Qué decide la entrada: `puedeCrearRecetaEnAlguna`, el MISMO predicado con el que `/recipes` pinta «Nueva receta»** (y con el que
 * `listRecipes` deja entrar a quien escribe recetas sin ver ninguna todavía). No se copia la regla. Lo único que se añade es un filtro
 * previo que NO decide: sin la clave `lot:approve_exception` en ninguna asignación, ningún `can()` de la autoría puede decir que sí, así
 * que el predicado —caro: decenas de consultas por página— no se pregunta. Por eso la prueba de paridad lleva a quien TIENE la clave y
 * aun así no puede escribir en ninguna parte (el Process Manager de una organización sin lotes): es el caso en que «tiene la clave»
 * y «puede escribir recetas» dicen cosas distintas, y la entrada tiene que seguir a la segunda.
 *
 * **Lo que la medición dijo de quien opera lotes, y se fija aquí para que nadie lo amplíe sin decirlo:** `/recipes` SÍ le deja entrar
 * (`listRecipes` acepta a quien opera algún lote) y llega por «Recetas de proceso» de `/lots`; la entrada del menú NO es para él, porque
 * la decisión dice «quien puede escribir recetas».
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
// El predicado REAL, envuelto sólo para contar quién lo llama: `menuDeLaCuenta` lo importa de aquí. `listRecipes` lo llama por dentro del
// módulo y esa llamada no pasa por el envoltorio, así que la cuenta mide sólo lo que el menú pregunta.
vi.mock("../../lib/traceability/processTargets", async (original) => {
  const real = await original<typeof import("../../lib/traceability/processTargets")>();
  return { ...real, puedeCrearRecetaEnAlguna: vi.fn(real.puedeCrearRecetaEnAlguna) };
});

import RootLayout from "../../app/layout";
import RecipesPage from "../../app/recipes/page";
import { prisma } from "../../lib/db";
import { menuDeLaCuenta } from "../../lib/menuDeLaCuenta";
import { permissionKeysAnywhere } from "../../lib/rbac/service";
import { puedeCrearRecetaEnAlguna } from "../../lib/traceability/processTargets";
import { assertDefinedWhere } from "../helpers/assertDefinedWhere";
import { fabricaDeCuentas } from "../helpers/cuentasDeAutoria";

const RUN = `entradamenu-${Date.now()}`;
const cuentas = fabricaDeCuentas("EntradaMenu");
const organizaciones: string[] = [];

/** Coffee Process Manager en la finca A: escribe sus recetas y NO lleva `lot:manage` ni `lot:view`. */
let gestor: string;
/** Project Viewer en la finca A: ve sus lotes, no los opera ni escribe recetas. */
let visor: string;
/** Farm Operator en la finca A: opera sus lotes y no escribe recetas. */
let capataz: string;
/** Coffee Process Manager en la finca S, una organización SIN lotes: tiene la clave y no puede escribir recetas en ninguna parte. */
let gestorSinLotes: string;
/** Farm Operator y Coffee Process Manager en la finca A (V14): opera y escribe. */
let ambos: string;

async function finca(etiqueta: string, conLote: boolean): Promise<string> {
  const org = await prisma.organization.create({ data: { name: `ENTRADAMENU ${etiqueta} ${RUN}`, organizationType: "farm" } });
  organizaciones.push(org.id);
  const lugar = await prisma.location.create({
    data: { name: `TEST-ENTRADAMENU-${randomUUID()}`, locationType: "site", classification: "internal", organizationId: org.id },
  });
  if (conLote) {
    await prisma.lot.create({
      data: { lotCode: `ENTRADAMENU-${etiqueta}-${RUN}`, lotType: "cherry", organizationId: org.id, locationId: lugar.id, classification: "internal" },
    });
  }
  return lugar.id;
}

beforeAll(async () => {
  const lugarA = await finca("A", true);
  const lugarS = await finca("S", false);
  gestor = await cuentas.cuenta("Coffee Process Manager", { locationId: lugarA });
  visor = await cuentas.cuenta("Project Viewer", { locationId: lugarA });
  capataz = await cuentas.cuenta("Farm Operator", { locationId: lugarA });
  gestorSinLotes = await cuentas.cuenta("Coffee Process Manager", { locationId: lugarS });
  ambos = await cuentas.cuenta("Farm Operator", { locationId: lugarA });
  const ambito = await prisma.scope.findFirstOrThrow({ where: { scopeType: "location", scopeRefId: lugarA }, select: { id: true } });
  const perfil = await prisma.roleProfile.findUniqueOrThrow({ where: { name: "Coffee Process Manager" }, select: { id: true } });
  await prisma.assignment.create({ data: { userAccountId: ambos, scopeId: ambito.id, roleProfileId: perfil.id } });
});

afterAll(async () => {
  // Las cuentas primero (la fábrica borra sus asignaciones —también la que se añadió a mano— y los ámbitos que creó).
  await cuentas.limpiar();
  const delRun = (await prisma.organization.findMany({ where: assertDefinedWhere({ name: { contains: RUN } }), select: { id: true } })).map((o) => o.id);
  const orgs = [...new Set([...organizaciones, ...delRun])];
  await prisma.lot.deleteMany({ where: assertDefinedWhere({ OR: [{ organizationId: { in: orgs } }, { lotCode: { contains: RUN } }] }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ organizationId: { in: orgs } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ id: { in: orgs } }) });
  expect(orgs.length, "control: la corrida sí creó organizaciones").toBeGreaterThan(0);
  expect(await prisma.organization.count({ where: { name: { contains: RUN } } })).toBe(0);
  expect(await prisma.lot.count({ where: { lotCode: { contains: RUN } } })).toBe(0);
  expect(await prisma.location.count({ where: { organizationId: { in: orgs } } })).toBe(0);
});

beforeEach(() => {
  sesion.cuenta = null;
  vi.mocked(puedeCrearRecetaEnAlguna).mockClear();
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

  it("paridad: la entrada sale si y sólo si puedeCrearRecetaEnAlguna, también para quien tiene la clave y ninguna finca con lotes", async () => {
    const veredictos: boolean[] = [];
    for (const [quien, cuenta] of [["gestor", gestor], ["visor", visor], ["capataz", capataz], ["gestorSinLotes", gestorSinLotes], ["ambos", ambos]] as const) {
      const puede = await puedeCrearRecetaEnAlguna(cuenta);
      veredictos.push(puede);
      expect((await destinos(cuenta)).includes("/recipes"), quien).toBe(puede);
    }
    // Control: hay síes y noes, o la paridad no mide nada.
    expect(veredictos).toContain(true);
    expect(veredictos).toContain(false);
    // El caso que distingue «tiene la clave» de «puede escribir recetas»: la clave sola no abre la entrada.
    expect((await permissionKeysAnywhere(gestorSinLotes)).has("lot:approve_exception"), "control: tiene la clave").toBe(true);
    expect(await destinos(gestorSinLotes)).not.toContain("/recipes");
    // Quien lleva los dos perfiles ve las dos puertas.
    expect(await destinos(ambos)).toEqual(expect.arrayContaining(["/beneficio", "/recipes"]));
  });

  it("a quien no lleva la clave de autoría no se le pregunta el predicado caro; a quien la lleva, una vez", async () => {
    await menuDeLaCuenta(visor);
    await menuDeLaCuenta(capataz);
    expect(vi.mocked(puedeCrearRecetaEnAlguna), "sin la clave, cero preguntas").toHaveBeenCalledTimes(0);
    // Control: la cuenta sí ve las llamadas cuando las hay.
    await menuDeLaCuenta(gestor);
    expect(vi.mocked(puedeCrearRecetaEnAlguna)).toHaveBeenCalledTimes(1);
  });
});
