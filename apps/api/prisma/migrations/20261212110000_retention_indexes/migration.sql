-- PLT-7: indexes for the daily retention job's filters. Each table it purges
-- was filtered on a column no index led with, so every delete was a full scan
-- holding the table's write lock inside a request-time-limited function.
-- (AuditLog, AiUsageLog and PendingUploadPurge already lead with createdAt.)
--
-- Plain CREATE INDEX: each takes its table's write lock while it builds. The
-- tables are the growth tables the job keeps bounded, so the build cost is
-- the size of one retention window. Rollback: drop the seven indexes below;
-- nothing reads them except the planner.
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");
CREATE INDEX "RefreshToken_revokedAt_idx" ON "RefreshToken"("revokedAt");
CREATE INDEX "OtpChallenge_expiresAt_idx" ON "OtpChallenge"("expiresAt");
CREATE INDEX "OtpChallenge_consumedAt_idx" ON "OtpChallenge"("consumedAt");
CREATE INDEX "AnalyticsEvent_createdAt_idx" ON "AnalyticsEvent"("createdAt");
CREATE INDEX "Notification_createdAt_idx" ON "Notification"("createdAt");
CREATE INDEX "AdvisoryQuery_createdAt_idx" ON "AdvisoryQuery"("createdAt");
