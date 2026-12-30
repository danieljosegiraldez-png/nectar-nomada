/**
 * Lo que un nido trampa no admite (ADR-202). Puro, sin `prisma` detrás.
 *
 * Aparte de `nidosTrampa.ts` a propósito: ese módulo lo importa cada lector que cuenta cajas, y con la
 * clase de error dentro parecería que todos ellos pueden lanzarla
 * (`tests/arquitectura/acciones-traducen-sus-errores.test.ts` sigue las importaciones).
 */
import { diaDelSitio } from "./sitioDeLaCaja";

/** El mensaje es un código; la frase la pone la acción. */
export class NidoTrampaInvalido extends Error {}

/**
 * Un día futuro no es una observación. «Hoy» es el del SITIO, con el respaldo de la casa si no declara
 * zona: desde las siete de la noche en Panamá, en UTC ya es mañana.
 */
export function exigeDiaNoFuturo(dia: Date, zona: string | null | undefined, ahora: Date): void {
  if (dia > diaDelSitio(ahora, zona)) throw new NidoTrampaInvalido("fecha_futura");
}
