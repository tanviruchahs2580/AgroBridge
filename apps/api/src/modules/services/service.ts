import type { Prisma } from "@prisma/client";
import { prisma } from "../../infrastructure/database/prisma.js";
import { createOnce } from "../../shared/utils/createOnce.js";

/**
 * Create a booking once per client key (PLT-12): a retried POST with the same
 * key replays the first booking instead of creating a second payable one.
 */
export function createBookingOnce(data: Prisma.BookingUncheckedCreateInput) {
  const { userId, clientRequestId } = data;
  return createOnce(
    clientRequestId ?? undefined,
    (key) => prisma.booking.findFirst({ where: { userId, clientRequestId: key } }),
    () => prisma.booking.create({ data }),
  );
}
