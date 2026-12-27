-- CreateIndex
CREATE INDEX "orders_category_id_status_paid_at_idx" ON "orders"("category_id", "status", "paid_at");

-- CreateIndex
CREATE INDEX "orders_status_paid_at_idx" ON "orders"("status", "paid_at");

-- CreateIndex
CREATE INDEX "tickets_used_at_idx" ON "tickets"("used_at");
