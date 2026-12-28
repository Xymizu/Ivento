-- CreateTable
CREATE TABLE "event_notifications" (
    "id" UUID NOT NULL,
    "event_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notified_at" TIMESTAMPTZ(3),

    CONSTRAINT "event_notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "event_notifications_notified_at_idx" ON "event_notifications"("notified_at");

-- CreateIndex
CREATE UNIQUE INDEX "event_notifications_event_id_email_key" ON "event_notifications"("event_id", "email");

-- AddForeignKey
ALTER TABLE "event_notifications" ADD CONSTRAINT "event_notifications_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
