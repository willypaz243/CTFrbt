-- FIX-2: visibility de archivos de reto (ATTACHMENT = descarga de jugador,
-- BUILD = contexto de build del Dockerfile)

-- AlterTable
ALTER TABLE "ChallengeFile" ADD COLUMN     "visibility" TEXT NOT NULL DEFAULT 'ATTACHMENT';

-- Data migration: los archivos de un reto con config de contenedor son hoy
-- contexto de build (el build los copia todos), así que pasan a BUILD.
UPDATE "ChallengeFile" SET "visibility" = 'BUILD'
WHERE "challengeId" IN (SELECT "challengeId" FROM "ContainerConfig");
