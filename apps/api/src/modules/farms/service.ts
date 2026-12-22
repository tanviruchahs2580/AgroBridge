import { prisma } from "../../infrastructure/database/prisma.js";
import { badRequest } from "../../shared/errors/index.js";
import { afterCursor, splitPage } from "../../shared/utils/cursor.js";

/**
 * Farm read use cases that page (DOM-13). The farm itself is already
 * authorised by the caller (`assertFarmAccess`); these functions only list
 * inside that farm, and refuse a cursor that is not a row of the same farm.
 */

export async function listPlotsPage(farmId: string, take: number, cropCyclesPerPlot: number, cursor?: string) {
  if (cursor && !(await prisma.plot.findFirst({ where: { id: cursor, farmId }, select: { id: true } }))) {
    throw badRequest("Invalid cursor");
  }
  const rows = await prisma.plot.findMany({
    where: { farmId },
    take: take + 1,
    ...afterCursor(cursor),
    include: { cropCycles: { orderBy: { plantedAt: "desc" }, take: cropCyclesPerPlot } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  return splitPage(rows, take);
}

export async function listEventsPage(farmId: string, take: number, cursor?: string) {
  if (cursor && !(await prisma.farmEvent.findFirst({ where: { id: cursor, farmId }, select: { id: true } }))) {
    throw badRequest("Invalid cursor");
  }
  const rows = await prisma.farmEvent.findMany({
    where: { farmId },
    take: take + 1,
    ...afterCursor(cursor),
    include: { plot: { select: { name: true } }, cropCycle: { select: { cropName: true } } },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }],
  });
  return splitPage(rows, take);
}
