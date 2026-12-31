/**
 * Un meliponario de prueba, con otro al lado, y su limpieza (ADR-202).
 *
 * El operario tiene ámbito de PROYECTO, que es como están asignados los perfiles de esta casa; el
 * administrador, de plataforma, sólo para lo que lo exige. **La limpieza descubre lo que creó por el
 * `run`**, no por variables del fixture: si el montaje muere a mitad, se limpia igual.
 */
import { prisma } from "../../lib/db";
import { ambitoDePlataforma } from "./ambitoDePlataforma";
import { assertDefinedWhere } from "./assertDefinedWhere";

export interface MeliponarioDePrueba {
  organizationId: string;
  projectId: string;
  /** El que se prueba. */
  meliponarioId: string;
  /** Otro del mismo dueño: destino de traslados. */
  otroId: string;
  /** Un apiario de Apis del mismo dueño. */
  apiarioId: string;
  admin: string;
  /** Farm Operator con ámbito de proyecto. */
  operario: string;
  operarioPersonId: string;
  /** Apiary Colony Event Recorder con ámbito de proyecto: ve el sitio y no lo gestiona. */
  aprendiz: string;
}

/** Una persona con cuenta y un perfil en un ámbito. `desmontarMeliponario` la encuentra por el `run`. */
export async function cuenta(run: string, etiqueta: string, perfil: string, scopeId: string) {
  const persona = await prisma.person.create({
    data: { givenName: "TEST", familyName: etiqueta, displayName: `TEST ${etiqueta} (${run})`, locale: "es" },
  });
  const cuenta = await prisma.userAccount.create({ data: { personId: persona.id, authProvider: "credentials", status: "active" } });
  const rol = await prisma.roleProfile.findUniqueOrThrow({ where: { name: perfil } });
  await prisma.assignment.create({ data: { userAccountId: cuenta.id, roleProfileId: rol.id, scopeId } });
  return { userAccountId: cuenta.id, personId: persona.id };
}

export async function montarMeliponario(run: string): Promise<MeliponarioDePrueba> {
  const { id: organizationId } = await prisma.organization.create({
    data: { organizationType: "farm", name: `TEST Farm (${run})`, status: "approved", classification: "internal" },
  });
  const { id: projectId } = await prisma.project.create({
    data: { name: `TEST Proyecto (${run})`, status: "approved", classification: "internal" },
  });
  const sitio = async (nombre: string, locationType: "meliponary" | "apiary_site") =>
    (
      await prisma.location.create({
        data: { locationType, name: `TEST ${nombre} (${run})`, organizationId, status: "approved", classification: "internal" },
      })
    ).id;
  const meliponarioId = await sitio("Meliponario", "meliponary");
  const otroId = await sitio("Otro meliponario", "meliponary");
  const apiarioId = await sitio("Apiario", "apiary_site");

  const delProyecto = await prisma.scope.create({ data: { scopeType: "project", scopeRefId: projectId } });

  const admin = await cuenta(run, "Admin", "Platform Admin", await ambitoDePlataforma());
  const operario = await cuenta(run, "Operario", "Farm Operator", delProyecto.id);
  const aprendiz = await cuenta(run, "Aprendiz", "Apiary Colony Event Recorder", delProyecto.id);
  return {
    organizationId,
    projectId,
    meliponarioId,
    otroId,
    apiarioId,
    admin: admin.userAccountId,
    operario: operario.userAccountId,
    operarioPersonId: operario.personId,
    aprendiz: aprendiz.userAccountId,
  };
}

export async function desmontarMeliponario(run: string): Promise<void> {
  const ids = (filas: { id: string }[]) => filas.map((f) => f.id);
  const sitios = ids(await prisma.location.findMany({ where: { name: { contains: run } }, select: { id: true } }));
  const personas = ids(await prisma.person.findMany({ where: { displayName: { contains: run } }, select: { id: true } }));
  const cuentas = ids(await prisma.userAccount.findMany({ where: { personId: { in: personas } }, select: { id: true } }));
  const proyectos = ids(await prisma.project.findMany({ where: { name: { contains: run } }, select: { id: true } }));
  const cajas = ids(await prisma.hive.findMany({ where: { locationId: { in: sitios } }, select: { id: true } }));
  const colonias = ids(await prisma.colony.findMany({ where: { hiveId: { in: cajas } }, select: { id: true } }));

  await prisma.auditEvent.deleteMany({ where: assertDefinedWhere({ actorUserAccountId: { in: cuentas } }) });
  await prisma.inspection.deleteMany({ where: assertDefinedWhere({ colonyId: { in: colonias } }) });
  await prisma.colonyEvent.deleteMany({ where: assertDefinedWhere({ colonyId: { in: colonias } }) });
  await prisma.colony.deleteMany({ where: assertDefinedWhere({ hiveId: { in: cajas } }) });
  await prisma.hiveFitting.deleteMany({ where: assertDefinedWhere({ hiveId: { in: cajas } }) });
  await prisma.hivePlacement.deleteMany({ where: assertDefinedWhere({ hiveId: { in: cajas } }) });
  await prisma.hive.deleteMany({ where: assertDefinedWhere({ id: { in: cajas } }) });
  await prisma.neighbourConsultation.deleteMany({ where: assertDefinedWhere({ locationId: { in: sitios } }) });
  await prisma.pollinationCommitment.deleteMany({ where: assertDefinedWhere({ locationId: { in: sitios } }) });
  await prisma.fieldSession.deleteMany({ where: assertDefinedWhere({ locationId: { in: sitios } }) });
  await prisma.assignment.deleteMany({ where: assertDefinedWhere({ userAccountId: { in: cuentas } }) });
  await prisma.scope.deleteMany({ where: assertDefinedWhere({ scopeRefId: { in: [...proyectos, ...sitios] } }) });
  await prisma.location.deleteMany({ where: assertDefinedWhere({ id: { in: sitios } }) });
  await prisma.userAccount.deleteMany({ where: assertDefinedWhere({ id: { in: cuentas } }) });
  await prisma.person.deleteMany({ where: assertDefinedWhere({ id: { in: personas } }) });
  await prisma.project.deleteMany({ where: assertDefinedWhere({ id: { in: proyectos } }) });
  await prisma.organization.deleteMany({ where: assertDefinedWhere({ name: { contains: run } }) });
}
