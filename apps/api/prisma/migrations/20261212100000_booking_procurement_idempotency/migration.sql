-- PLT-12: bookings and procurement offers get the same client idempotency
-- backstop as orders, payments and withdrawals — a nullable key column and a
-- (userId, clientRequestId) unique index, so a retried POST replays the first
-- row instead of creating a second payable booking or crop offer.
--
-- The columns are new, so every existing row is NULL and NULLs never collide
-- in a unique index: no backfill and no pre-flight are needed. Each CREATE
-- INDEX takes its table's write lock while it builds (small tables).
--
-- CartItem.productId: the last unindexed foreign key (20261110130000 indexed
-- the others); the product-delete path and cart joins scan without it.
--
-- Rollback: DROP INDEX "Booking_userId_clientRequestId_key";
-- DROP INDEX "ProcurementOrder_userId_clientRequestId_key";
-- DROP INDEX "CartItem_productId_idx"; the nullable columns are ignored by
-- code without this migration, so leaving them in place is safe.
ALTER TABLE "Booking" ADD COLUMN "clientRequestId" TEXT;
ALTER TABLE "ProcurementOrder" ADD COLUMN "clientRequestId" TEXT;

CREATE UNIQUE INDEX "Booking_userId_clientRequestId_key" ON "Booking"("userId", "clientRequestId");
CREATE UNIQUE INDEX "ProcurementOrder_userId_clientRequestId_key" ON "ProcurementOrder"("userId", "clientRequestId");
CREATE INDEX "CartItem_productId_idx" ON "CartItem"("productId");
