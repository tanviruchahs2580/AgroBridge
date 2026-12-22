import { randomUUID } from "node:crypto";
import { prisma } from "../../infrastructure/database/prisma.js";
import { hasPermission } from "../../middleware/rbac.js";
import { audit } from "../../middleware/audit.js";
import type { UploadedFile } from "../../middleware/multipart.js";
import { badRequest, conflict, forbidden, notFound } from "../../shared/errors/index.js";
import {
  ACCEPTED_IMAGE_MIME_TYPES,
  contentTypeOfStoredImage,
  imageContentType,
  imageExtension,
  sniffImageFormat,
  stripImageMetadata,
} from "../../shared/utils/image.js";
import { getStorageProvider } from "../../providers/storage/index.js";
import { removeStoredUpload } from "../../providers/storage/cleanup.js";
import { notify } from "../../providers/notification/service.js";

export interface Actor {
  userId: string;
  role: string;
}

/** 4 MB keeps the whole multipart body under the platform's 4.5 MB request cap. */
export const DISEASE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;
const CROP_GUESS_MAX_CHARS = 120;

const PENDING_REVIEW_NOTE =
  "ছবিটি কৃষি বিশেষজ্ঞের পর্যালোচনার জন্য পাঠানো হয়েছে। ফলাফল পাওয়ার আগে কোনো ওষুধ প্রয়োগ করবেন না। / Your photo has been queued for agronomist review. Do not apply any treatment until results arrive.";

/** Reviewers (`disease:review`) see every case; everyone else only their own. */
function caseScope(actor: Actor, id: string) {
  return hasPermission(actor.role, "disease:review") ? { id } : { id, userId: actor.userId };
}

/**
 * A farmer submits a photo. Without a trained classifier the case is queued
 * PENDING_REVIEW for an agronomist and is never presented as a confirmed
 * diagnosis. The stored bytes are the sniffed format with location/device
 * metadata removed; a file that cannot be parsed is refused, not stored.
 */
export async function submitDiseaseCase(
  actor: Actor,
  input: { image: UploadedFile | null; cropCycleId?: string; cropGuess?: string },
) {
  const { image, cropCycleId, cropGuess } = input;
  if (!image) throw badRequest("Field 'image' is required");
  if (!ACCEPTED_IMAGE_MIME_TYPES.has(image.declaredMimeType)) throw badRequest("Only JPEG/PNG/WebP images accepted");
  const format = sniffImageFormat(image.data);
  if (!format) throw badRequest("File content is not a valid image");

  let ownedCropCycleId: string | undefined;
  if (cropCycleId) {
    const cycle = await prisma.cropCycle.findFirst({
      where: { id: cropCycleId, plot: { farm: { ownerId: actor.userId } } },
      select: { id: true },
    });
    if (!cycle) throw forbidden("Invalid cropCycleId for this farmer");
    ownedCropCycleId = cycle.id;
  }
  if (cropGuess && cropGuess.length > CROP_GUESS_MAX_CHARS) throw badRequest("cropGuess too long");

  let clean: Buffer;
  try {
    clean = stripImageMetadata(format, image.data);
  } catch {
    throw badRequest(`Malformed ${format} image — metadata could not be verified and removed`);
  }

  const fileName = `${randomUUID()}${imageExtension(format)}`;
  const imagePath = `uploads/disease/${fileName}`;
  await getStorageProvider().save(fileName, clean, imageContentType(format));

  // If the row cannot be written the stored bytes would be unreferenced:
  // remove them (best effort, queued for retry by the helper) and surface the
  // original error.
  const kase = await prisma.diseaseCase
    .create({
      data: {
        userId: actor.userId,
        cropCycleId: ownedCropCycleId,
        imagePath,
        cropGuess,
        status: "PENDING_REVIEW",
        confidence: null,
        diagnosis: null,
        recommendation: PENDING_REVIEW_NOTE,
      },
    })
    .catch(async (e: unknown) => {
      await removeStoredUpload(imagePath, `disease-case-create-failed:${actor.userId}`);
      throw e;
    });

  await notify({
    userId: actor.userId,
    type: "DISEASE_REVIEW",
    titleBn: "রোগ পর্যালোচনার অনুরোধ গৃহীত",
    titleEn: "Disease review request received",
    bodyBn: "আপনার ছবি বিশেষজ্ঞ পর্যালোচনার জন্য সারিতে আছে।",
    bodyEn: "Your image is queued for expert review.",
    refType: "DISEASE_CASE",
    refId: kase.id,
  });
  return kase;
}

export function listOwnCases(actor: Actor) {
  return prisma.diseaseCase.findMany({ where: { userId: actor.userId }, orderBy: { createdAt: "desc" }, take: 50 });
}

export async function getCase(actor: Actor, id: string) {
  const kase = await prisma.diseaseCase.findFirst({ where: caseScope(actor, id) });
  if (!kase) throw notFound("Disease case");
  return kase;
}

/**
 * The stored photo. A non-owner without `disease:review` gets 404, so the
 * route is no existence oracle. A reviewer reading someone else's photo is a
 * privileged read of personal data and is audited.
 */
export async function readCaseImage(actor: Actor, id: string): Promise<{ bytes: Buffer; contentType: string }> {
  const kase = await prisma.diseaseCase.findFirst({ where: caseScope(actor, id), select: { imagePath: true, userId: true } });
  if (!kase) throw notFound("Disease case");
  if (kase.userId !== actor.userId) {
    await audit({
      actorId: actor.userId,
      action: "DISEASE_IMAGE_VIEWED",
      entityType: "DiseaseCase",
      entityId: id,
      meta: { ownerUserId: kase.userId },
    });
  }
  const bytes = await getStorageProvider().get(kase.imagePath);
  if (!bytes) throw notFound("Image");
  return { bytes, contentType: contentTypeOfStoredImage(kase.imagePath) };
}

export interface CaseReview {
  diagnosis: string;
  severity: "LOW" | "MODERATE" | "HIGH";
  recommendation: string;
}

/** Reviewing is final; the conditional update lets exactly one reviewer win a race. */
export async function reviewCase(reviewer: Actor, id: string, review: CaseReview) {
  const kase = await prisma.diseaseCase.findUnique({ where: { id }, select: { id: true, userId: true } });
  if (!kase) throw notFound("Disease case");

  const claimed = await prisma.diseaseCase.updateMany({
    where: { id: kase.id, status: "PENDING_REVIEW" },
    data: {
      diagnosis: review.diagnosis,
      severity: review.severity,
      recommendation: review.recommendation,
      status: "REVIEWED",
      reviewedBy: reviewer.userId,
      reviewedAt: new Date(),
    },
  });
  if (claimed.count !== 1) {
    const current = await prisma.diseaseCase.findUniqueOrThrow({ where: { id: kase.id }, select: { status: true } });
    throw conflict(`Case already ${current.status}`);
  }
  const updated = await prisma.diseaseCase.findUniqueOrThrow({ where: { id: kase.id } });

  await audit({
    actorId: reviewer.userId,
    action: "DISEASE_REVIEWED",
    entityType: "DiseaseCase",
    entityId: kase.id,
    meta: { severity: review.severity },
  });
  await notify({
    userId: kase.userId,
    type: "DISEASE_REVIEW",
    titleBn: "কৃষিবিদ আপনার ছবি পর্যালোচনা করেছেন",
    titleEn: "An agronomist has reviewed your photo",
    refType: "DISEASE_CASE",
    refId: kase.id,
  });
  return updated;
}
