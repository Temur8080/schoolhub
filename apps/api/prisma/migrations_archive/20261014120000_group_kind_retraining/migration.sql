-- CreateEnum
CREATE TYPE "GroupKind" AS ENUM ('STANDARD', 'RETRAINING');

-- AlterTable
ALTER TABLE "Group" ADD COLUMN "kind" "GroupKind" NOT NULL DEFAULT 'STANDARD';

-- CreateIndex
CREATE INDEX "Group_kind_idx" ON "Group"("kind");
