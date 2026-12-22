import type { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma.js";
import { createOnce } from "../../shared/utils/createOnce.js";

/**
 * Create a procurement offer once per client key (PLT-12): a retried POST with
 * the same key replays the first offer instead of submitting a second one.
 */
export function createOfferOnce(data: Prisma.ProcurementOrderUncheckedCreateInput) {
  const { userId, clientRequestId } = data;
  return createOnce(
    clientRequestId ?? undefined,
    (key) => prisma.procurementOrder.findFirst({ where: { userId, clientRequestId: key } }),
    () => prisma.procurementOrder.create({ data }),
  );
}
