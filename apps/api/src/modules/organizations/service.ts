import { prisma } from "../../infrastructure/database/prisma.js";
import { conflict, notFound } from "../../shared/errors/index.js";

/**
 * Organisation membership use cases (no Express types).
 *
 * DOM-3: membership and farm links end together. A member who leaves, or is
 * removed, takes their farms out of the organisation in the same transaction;
 * otherwise the remaining org ADMINs kept read, write and delete over the farm
 * of someone who is no longer a member.
 */

/** Removes one membership and unlinks that user's farms from the organisation. */
export async function removeMemberAndUnlinkFarms(organizationId: string, userId: string): Promise<{ unlinkedFarms: number }> {
  return prisma.$transaction(async (tx) => {
    await tx.organizationMember.deleteMany({ where: { organizationId, userId } });
    const unlinked = await tx.farm.updateMany({ where: { organizationId, ownerId: userId }, data: { organizationId: null } });
    return { unlinkedFarms: unlinked.count };
  });
}

/**
 * The caller leaves an organisation. A non-member gets the missing-org 404
 * (DOM-16: no existence oracle); the last ADMIN cannot leave.
 */
export async function leaveOrganization(organizationId: string, userId: string): Promise<{ unlinkedFarms: number }> {
  const members = await prisma.organizationMember.findMany({ where: { organizationId }, select: { userId: true, role: true } });
  const own = members.find((m) => m.userId === userId);
  if (!own) throw notFound("Organization");
  if (own.role === "ADMIN" && members.filter((m) => m.role === "ADMIN").length <= 1) {
    throw conflict("An organisation must keep at least one admin; add another admin first");
  }
  return removeMemberAndUnlinkFarms(organizationId, userId);
}
