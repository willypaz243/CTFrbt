-- Plazas from the generator package: per-seat flags and files (scripts/plazas-import.ts).

-- AlterTable
ALTER TABLE "Challenge" ADD COLUMN     "sourceId" TEXT;

-- CreateTable
CREATE TABLE "Plaza" (
    "number" INTEGER NOT NULL,
    "teamId" TEXT,
    "assignedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Plaza_pkey" PRIMARY KEY ("number")
);

-- CreateTable
CREATE TABLE "PlazaFlag" (
    "plazaNumber" INTEGER NOT NULL,
    "challengeId" TEXT NOT NULL,
    "flag" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlazaFlag_pkey" PRIMARY KEY ("plazaNumber","challengeId")
);

-- CreateTable
CREATE TABLE "PlazaFile" (
    "id" TEXT NOT NULL,
    "plazaNumber" INTEGER NOT NULL,
    "challengeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlazaFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Plaza_teamId_key" ON "Plaza"("teamId");

-- CreateIndex
CREATE UNIQUE INDEX "PlazaFlag_flag_key" ON "PlazaFlag"("flag");

-- CreateIndex
CREATE INDEX "PlazaFlag_challengeId_idx" ON "PlazaFlag"("challengeId");

-- CreateIndex
CREATE UNIQUE INDEX "PlazaFile_path_key" ON "PlazaFile"("path");

-- CreateIndex
CREATE INDEX "PlazaFile_challengeId_idx" ON "PlazaFile"("challengeId");

-- CreateIndex
CREATE UNIQUE INDEX "PlazaFile_plazaNumber_challengeId_name_key" ON "PlazaFile"("plazaNumber", "challengeId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "Challenge_sourceId_key" ON "Challenge"("sourceId");

-- AddForeignKey
ALTER TABLE "Plaza" ADD CONSTRAINT "Plaza_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlazaFlag" ADD CONSTRAINT "PlazaFlag_plazaNumber_fkey" FOREIGN KEY ("plazaNumber") REFERENCES "Plaza"("number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlazaFlag" ADD CONSTRAINT "PlazaFlag_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlazaFile" ADD CONSTRAINT "PlazaFile_plazaNumber_fkey" FOREIGN KEY ("plazaNumber") REFERENCES "Plaza"("number") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlazaFile" ADD CONSTRAINT "PlazaFile_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "Challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

