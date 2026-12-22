import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../infrastructure/database/prisma.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, hasPermission } from "../../middleware/rbac.js";
import { validate } from "../../middleware/validate.js";
import { forbidden, notFound, unprocessable } from "../../shared/errors/index.js";
import { ok } from "../../middleware/context.js";
import { refNo, calcProcurement } from "../../shared/utils/money.js";
import { notify } from "../../providers/notification/service.js";
import { audit } from "../../middleware/audit.js";
import { actorRegionLimit, isTerritoryScopedRole } from "../../lib/territory.js";
import { assertMayActOnProcurementOffer } from "../../lib/separationOfDuties.js";
import { getAuth } from "../../shared/auth-context.js";
import { acceptIdempotencyKeyHeader } from "../../middleware/idempotency.js";
import { createOfferOnce } from "./service.js";

export const procurementRouter = Router();
procurementRouter.use(requireAuth);

const submitSchema = z.object({
  farmId: z.string().min(5),
  cropName: z.string().trim().min(2).max(80),
  quantityKg: z.number().positive().max(1_000_000),
  moisturePct: z.number().min(0).max(60).optional(),
  qualityGrade: z.enum(["A", "B", "C"]),
  notes: z.string().trim().max(1000).optional(),
  // PLT-12: client idempotency key (the Idempotency-Key header lands here too).
  clientRequestId: z.string().min(8).max(100).optional(),
});

const CATALOGUE_BASE_PAISA_PER_KG: Record<string, number> = {
  RICE: 3200, WHEAT: 2800, JUTE: 5500, MUSTARD: 6000, MAIZE: 2200, POTATO: 1500,
};

procurementRouter.post(
  "/offers",
  acceptIdempotencyKeyHeader,
  validate({ body: submitSchema }),
  async (req, res, next) => {
    try {
      const b = req.body as z.infer<typeof submitSchema>;
      const farm = await prisma.farm.findFirst({ where: { id: b.farmId, ownerId: getAuth(req).userId } });
      if (!farm) throw forbidden("Farm not found in your account");

      const key = b.cropName.toUpperCase();
      const basePricePerKgPaisa = CATALOGUE_BASE_PAISA_PER_KG[key];
      if (!basePricePerKgPaisa) {
        throw unprocessable(`Crop '${b.cropName}' is not in the procurement catalogue. Supported: ${Object.keys(CATALOGUE_BASE_PAISA_PER_KG).join(", ")}`);
      }

      // Auditable price calculation
      const calc = calcProcurement({
        quantityKg: b.quantityKg,
        basePricePerKgPaisa,
        grade: b.qualityGrade,
        moisturePct: b.moisturePct,
      });

      const { row: po, replayed } = await createOfferOnce({
          clientRequestId: b.clientRequestId,
          poNo: refNo("PRC"),
          userId: getAuth(req).userId,
          farmId: farm.id,
          cropName: key,
          quantityKg: b.quantityKg,
          moisturePct: b.moisturePct,
          qualityGrade: b.qualityGrade,
          basePricePerKgPaisa,
          deductionsPaisa: calc.deductionsPaisa,
          netPayablePaisa: calc.netPayablePaisa,
          notes: b.notes,
      });
      if (replayed) {
        // The replay reports the STORED offer's money, not a recomputation from
        // this request's body (net = gross − deductions, money.ts).
        ok(res, { ...po, calculation: { grossPaisa: po.netPayablePaisa + po.deductionsPaisa, deductionsPaisa: po.deductionsPaisa, netPayablePaisa: po.netPayablePaisa } });
        return;
      }
      const calculation = { grossPaisa: calc.grossPaisa, deductionsPaisa: calc.deductionsPaisa, netPayablePaisa: calc.netPayablePaisa };

      await notify({
        userId: getAuth(req).userId,
        type: "PROCUREMENT",
        titleBn: `ফসলের অফার গৃহীত (${po.poNo})`,
        titleEn: `Crop offer submitted (${po.poNo})`,
        bodyBn: "গুণগত যাচাইয়ের পর ক্রয়াদেশ জারি হবে।",
        bodyEn: "A purchase order will be issued after quality check.",
        refType: "PROCUREMENT_ORDER",
        refId: po.id,
      });

      ok(res, { ...po, calculation }, 201);
    } catch (e) {
      next(e);
    }
  }
);

procurementRouter.get("/", async (req, res, next) => {
  try {
    // Queue visibility: admins see all; a territory-scoped manager sees its own
    // region (and, until a region is assigned, everything — a configuration
    // omission that actorRegionLimit logs and ODL-007 owns); farmers see only
    // their own offers. The predicate lives in lib/territory so this list and the
    // mutation guards cannot drift apart about who counts as scoped.
    // F-08: the inline `["ADMIN","SUPER_ADMIN"]` list is replaced by the declared
    // `procurement:read:any` capability, held by exactly the same two roles, so
    // the granted set is identical. The permission decides the SCOPE here rather
    // than gating the route: this route serves both a buyer's own offers and the
    // admin/finance all-rows queue, so a route-level gate would 403 the buyer.
    // tests/permission-migration-equivalence asserts the 13-role access matrix is
    // unchanged by this swap (same proof as payments:read:any).
    const role = getAuth(req).role;
    let where: Record<string, unknown>;
    if (hasPermission(role, "procurement:read:any")) {
      where = {};
    } else if (isTerritoryScopedRole(role)) {
      const region = await actorRegionLimit(getAuth(req).userId, role);
      where = region ? { user: { region } } : {};
    } else {
      where = { userId: getAuth(req).userId };
    }
    const pos = await prisma.procurementOrder.findMany({
      where,
      include: { farm: { select: { name: true } }, user: { select: { fullName: true, phone: true, region: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    ok(res, pos);
  } catch (e) {
    next(e);
  }
});

// Review workflow: SUBMITTED -> QC -> PURCHASE_ORDER -> COLLECTED -> PAID
const reviewSchema = z.object({
  action: z.enum(["QC_PASS", "ISSUE_PO", "COLLECT", "REJECT"]),
  qcNotes: z.string().trim().max(1000).optional(),
});

procurementRouter.post("/:id/review", requirePermission("procurement:review"), validate({ body: reviewSchema }), async (req, res, next) => {
  try {
    const po = await prisma.procurementOrder.findUnique({ where: { id: req.params.id } });
    if (!po) throw notFound("Procurement order");
    // Who may act on this offer: the actor's region, and never their own offer
    // (the grade/moisture that fix the payout are self-declared and QC never
    // re-measures them, so a self-review would be self-dealing).
    await assertMayActOnProcurementOffer({ userId: getAuth(req).userId, role: getAuth(req).role }, po.userId);
    const { action, qcNotes } = req.body as z.infer<typeof reviewSchema>;

    const transitions: Record<string, { from: string[]; to: string }> = {
      QC_PASS: { from: ["SUBMITTED"], to: "QC" },
      ISSUE_PO: { from: ["QC"], to: "PURCHASE_ORDER" },
      COLLECT: { from: ["PURCHASE_ORDER"], to: "COLLECTED" },
      REJECT: { from: ["SUBMITTED", "QC", "PURCHASE_ORDER"], to: "REJECTED" },
    };
    const t = transitions[action];
    if (!t.from.includes(po.status)) {
      throw unprocessable(`Cannot ${action} from status ${po.status}`);
    }

    // Transactional conditional transition: prevents two reviewers racing
    // past each other (check-then-write TOCTOU).
    const updated = await prisma.$transaction(async (tx: import("@prisma/client").Prisma.TransactionClient) => {
      const claimed = await tx.procurementOrder.updateMany({
        where: { id: po.id, status: { in: t.from } },
        data: { status: t.to, qcNotes: qcNotes ?? po.qcNotes },
      });
      if (claimed.count !== 1) throw unprocessable(`Cannot ${action} from status ${po.status}`);
      return tx.procurementOrder.findUniqueOrThrow({ where: { id: po.id } });
    });

    await notify({
      userId: po.userId,
      type: "PROCUREMENT",
      titleBn: `ক্রয়াদেশ আপডেট (${po.poNo})`,
      titleEn: `Procurement update (${po.poNo})`,
      bodyBn: `বর্তমান অবস্থা: ${t.to}`,
      bodyEn: `Status: ${t.to}`,
      refType: "PROCUREMENT_ORDER",
      refId: po.id,
    });
    // Status transitions move money downstream (QC -> PO -> COLLECT -> payout),
    // so every step is auditable.
    await audit({
      actorId: getAuth(req).userId,
      action: `PROCUREMENT_${action}`,
      entityType: "ProcurementOrder",
      entityId: po.id,
      meta: { from: po.status, to: t.to, qcNotes },
    });
    ok(res, updated);
  } catch (e) {
    next(e);
  }
});
