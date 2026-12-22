-- Progressive login back-off measures its window from the most recent
-- failure. Additive and nullable: existing rows keep count/lockedUntil and
-- fall back to updatedAt until their next failure stamps this column.
ALTER TABLE "LoginAttempt" ADD COLUMN "lastFailureAt" TIMESTAMP(3);
