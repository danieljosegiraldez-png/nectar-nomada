-- ADR-202 (2026-12-29): el sistema de la caja, para poder registrar nidos trampa.
-- docs/superpowers/specs/2026-12-26-nidos-trampa-design.md
--
-- Sin valor por omisión y sin rellenar lo existente: `null` es «sistema sin registrar», y esas cajas
-- siguen contando como colmenas normales. Ninguna fila de hoy cambia.

-- CreateEnum
CREATE TYPE "apiary"."HiveSystem" AS ENUM ('langstroth', 'nido_trampa');

-- AlterTable
ALTER TABLE "apiary"."hive" ADD COLUMN     "system" "apiary"."HiveSystem";
