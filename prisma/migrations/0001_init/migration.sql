-- CreateTable
CREATE TABLE "uploads" (
    "id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hash" TEXT NOT NULL,
    "rows_total" INTEGER NOT NULL DEFAULT 0,
    "rows_inserted" INTEGER NOT NULL DEFAULT 0,
    "rows_skipped_duplicates" INTEGER NOT NULL DEFAULT 0,
    "rows_failed" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "uploads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "case_events" (
    "id" TEXT NOT NULL,
    "case_ref" TEXT,
    "workstream" TEXT,
    "task" TEXT,
    "category" TEXT,
    "status" TEXT,
    "team_manager" TEXT,
    "colleague" TEXT,
    "submitter_name" TEXT,
    "submitter_email" TEXT,
    "completed_at" TIMESTAMP(3) NOT NULL,
    "completed_date" DATE NOT NULL,
    "completed_hour" INTEGER NOT NULL,
    "source_upload_id" TEXT NOT NULL,
    "dedupe_key" TEXT NOT NULL,
    "raw_row_json" JSONB,

    CONSTRAINT "case_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "aht_targets" (
    "id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "workstream" TEXT,
    "aht_minutes" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "aht_targets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "uploads_hash_key" ON "uploads"("hash");

-- CreateIndex
CREATE UNIQUE INDEX "case_events_dedupe_key_key" ON "case_events"("dedupe_key");

-- CreateIndex
CREATE INDEX "case_events_completed_date_idx" ON "case_events"("completed_date");

-- CreateIndex
CREATE INDEX "case_events_completed_hour_idx" ON "case_events"("completed_hour");

-- CreateIndex
CREATE INDEX "case_events_colleague_idx" ON "case_events"("colleague");

-- CreateIndex
CREATE INDEX "case_events_category_idx" ON "case_events"("category");

-- CreateIndex
CREATE INDEX "case_events_workstream_idx" ON "case_events"("workstream");

-- CreateIndex
CREATE INDEX "aht_targets_category_idx" ON "aht_targets"("category");

-- CreateIndex
CREATE INDEX "aht_targets_is_active_idx" ON "aht_targets"("is_active");

-- AddForeignKey
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_source_upload_id_fkey" FOREIGN KEY ("source_upload_id") REFERENCES "uploads"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
