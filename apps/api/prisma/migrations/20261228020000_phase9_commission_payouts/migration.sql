-- AlterTable
ALTER TABLE "users" ADD COLUMN "commission_bps" INTEGER NOT NULL DEFAULT 1000;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN "platform_fee" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "promoter_net" INTEGER NOT NULL DEFAULT 0;

-- Order lunas lama tidak dipotong komisi.
UPDATE "orders" SET "promoter_net" = "total" WHERE "status" = 'paid';

-- CreateTable
CREATE TABLE "promoter_payouts" (
    "id" UUID NOT NULL,
    "promoter_id" UUID NOT NULL,
    "amount" INTEGER NOT NULL,
    "note" TEXT,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "promoter_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "promoter_payouts_promoter_id_created_at_idx" ON "promoter_payouts"("promoter_id", "created_at");

-- AddForeignKey
ALTER TABLE "promoter_payouts" ADD CONSTRAINT "promoter_payouts_promoter_id_fkey" FOREIGN KEY ("promoter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promoter_payouts" ADD CONSTRAINT "promoter_payouts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
