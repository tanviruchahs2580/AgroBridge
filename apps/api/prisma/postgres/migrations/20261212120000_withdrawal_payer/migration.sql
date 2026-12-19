-- DOM-5: MARK_PAID overwrote decidedBy/decidedAt, so after payout the approver
-- survived only in a purgeable audit row. The payer gets its own columns and
-- decidedBy/decidedAt keep the approve/reject decision. Additive, nullable; rows
-- already PAID keep the payer in decidedBy (their approver is in the audit log).
ALTER TABLE "Withdrawal" ADD COLUMN "paidBy" TEXT;
ALTER TABLE "Withdrawal" ADD COLUMN "paidAt" TIMESTAMP(3);
