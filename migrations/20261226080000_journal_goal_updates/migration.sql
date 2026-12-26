-- CreateEnum
CREATE TYPE "GoalUpdateStatus" AS ENUM ('SUGGESTED', 'APPLIED', 'UNDONE', 'REPLACED');

-- AlterTable
ALTER TABLE "Note" ADD COLUMN     "readAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "readingDay" TEXT,
ADD COLUMN     "readings" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "GoalUpdate" (
    "id" TEXT NOT NULL,
    "noteId" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "day" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "quote" TEXT NOT NULL,
    "status" "GoalUpdateStatus" NOT NULL,
    "madeCheckIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoalUpdate_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GoalUpdate_noteId_idx" ON "GoalUpdate"("noteId");

-- CreateIndex
CREATE INDEX "GoalUpdate_goalId_day_idx" ON "GoalUpdate"("goalId", "day");

-- AddForeignKey
ALTER TABLE "GoalUpdate" ADD CONSTRAINT "GoalUpdate_noteId_fkey" FOREIGN KEY ("noteId") REFERENCES "Note"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalUpdate" ADD CONSTRAINT "GoalUpdate_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

