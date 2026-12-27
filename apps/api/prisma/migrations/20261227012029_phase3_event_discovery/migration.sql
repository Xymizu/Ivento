-- AlterTable
ALTER TABLE "events" ADD COLUMN     "category_label" TEXT,
ADD COLUMN     "city" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "faq" JSONB,
ADD COLUMN     "lineup" TEXT,
ADD COLUMN     "map_url" TEXT,
ADD COLUMN     "schedule" TEXT,
ADD COLUMN     "venue_address" TEXT;

-- CreateIndex
CREATE INDEX "events_city_starts_at_idx" ON "events"("city", "starts_at");

-- CreateIndex
CREATE INDEX "events_category_label_idx" ON "events"("category_label");
