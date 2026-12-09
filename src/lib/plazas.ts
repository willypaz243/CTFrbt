// Relative imports: scripts/plazas-import.ts runs this file outside Next.
import { createHash, randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma, type Prisma } from "./prisma";
import type { PackageChallenge, PlazaPackage } from "./plaza-package";

type Tx = Prisma.TransactionClient;

/** Challenge ids become folder names: keep them plain. */
const SOURCE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/**
 * Where seat files live: outside public/, so they are only ever served by a
 * route that checks who is asking. `PLAZAS_DIR` overrides it (a volume in
 * production).
 */
export function plazasDir(): string {
  return path.resolve(
    process.env.PLAZAS_DIR ?? path.join(process.cwd(), "storage", "plazas"),
  );
}

/** Path of a seat file, relative to {@link plazasDir}. */
export function plazaFilePath(plaza: number, sourceId: string, name: string) {
  return path.posix.join(`p${String(plaza).padStart(4, "0")}`, sourceId, name);
}

/** What an import does. It only adds: nothing imported before changes. */
export interface ImportPlan {
  /** Reasons that forbid the import. There is no way to force it. */
  blockers: string[];
  /** Challenges created hidden, for an admin to review and activate. */
  newChallenges: string[];
  /** Challenges imported before: their text is left as it is. */
  keptChallenges: string[];
  newPlazas: number;
  keptPlazas: number;
  newFlags: number;
  keptFlags: number;
  newFiles: number;
  keptFiles: number;
  /** Files already imported but missing or damaged on disk: written again. */
  repairedFiles: number;
}

interface Work {
  plan: ImportPlan;
  challenges: PackageChallenge[];
  plazas: number[];
  flags: { plaza: number; sourceId: string; flag: string }[];
  rows: {
    plaza: number;
    sourceId: string;
    name: string;
    path: string;
    size: number;
    sha256: string;
  }[];
  writes: { path: string; data: Buffer; isNew: boolean }[];
}

const sha256 = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");

function resolveInside(dir: string, relative: string): string {
  const full = path.resolve(dir, relative);
  if (!full.startsWith(dir + path.sep)) {
    throw new Error(`Ruta fuera de la carpeta de plazas: ${relative}`);
  }
  return full;
}

async function intactOnDisk(dir: string, relative: string, hash: string) {
  try {
    return sha256(await readFile(resolveInside(dir, relative))) === hash;
  } catch {
    return false;
  }
}

/** Writes through a temporary name, so a file is never seen half written. */
async function writeAtomically(dir: string, relative: string, data: Buffer) {
  const full = resolveInside(dir, relative);
  await mkdir(path.dirname(full), { recursive: true, mode: 0o700 });
  const temporary = `${full}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(temporary, data, { mode: 0o600 });
    await rename(temporary, full);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function inspect(tx: Tx, pkg: PlazaPackage, dir: string): Promise<Work> {
  const blockers: string[] = [];

  const config = await tx.gameConfig.findFirst({
    orderBy: { createdAt: "desc" },
  });
  const eventPrefix = config?.flagPrefix ?? "flag";
  if (eventPrefix !== pkg.prefix) {
    blockers.push(
      `El prefijo del paquete (${pkg.prefix}) no es el del evento (${eventPrefix}): cámbialo en el admin antes de importar`,
    );
  }
  for (const challenge of pkg.challenges) {
    if (!SOURCE_ID_RE.test(challenge.id)) {
      blockers.push(
        `El reto ${challenge.id} tiene un id que no sirve como carpeta`,
      );
    }
  }

  const existing = await tx.challenge.findMany({
    where: { sourceId: { in: pkg.challenges.map((c) => c.id) } },
    select: { id: true, sourceId: true },
  });
  const dbId = new Map(existing.map((c) => [c.sourceId!, c.id]));
  const sourceOf = new Map(existing.map((c) => [c.id, c.sourceId!]));

  const knownPlazas = new Set(
    (
      await tx.plaza.findMany({
        where: { number: { in: pkg.plazas } },
        select: { number: true },
      })
    ).map((p) => p.number),
  );

  const flagRows = await tx.plazaFlag.findMany({
    where: {
      OR: [
        { challengeId: { in: existing.map((c) => c.id) } },
        { flag: { in: pkg.assignments.map((a) => a.flag) } },
      ],
    },
    select: { plazaNumber: true, challengeId: true, flag: true },
  });
  const flagOf = new Map<string, string>();
  const ownerOf = new Map<string, string>();
  for (const row of flagRows) {
    const key = `${row.plazaNumber}/${sourceOf.get(row.challengeId) ?? row.challengeId}`;
    flagOf.set(key, row.flag);
    ownerOf.set(row.flag, key);
  }

  const fileRows = await tx.plazaFile.findMany({
    where: { challengeId: { in: existing.map((c) => c.id) } },
    select: {
      plazaNumber: true,
      challengeId: true,
      name: true,
      sha256: true,
      path: true,
    },
  });
  const filesOf = new Map<string, Map<string, (typeof fileRows)[number]>>();
  for (const row of fileRows) {
    const key = `${row.plazaNumber}/${sourceOf.get(row.challengeId)}`;
    if (!filesOf.has(key)) filesOf.set(key, new Map());
    filesOf.get(key)!.set(row.name, row);
  }

  const work: Work = {
    plan: {
      blockers,
      newChallenges: pkg.challenges
        .filter((c) => !dbId.has(c.id))
        .map((c) => c.id),
      keptChallenges: pkg.challenges
        .filter((c) => dbId.has(c.id))
        .map((c) => c.id),
      newPlazas: pkg.plazas.filter((p) => !knownPlazas.has(p)).length,
      keptPlazas: knownPlazas.size,
      newFlags: 0,
      keptFlags: 0,
      newFiles: 0,
      keptFiles: 0,
      repairedFiles: 0,
    },
    challenges: pkg.challenges.filter((c) => !dbId.has(c.id)),
    plazas: pkg.plazas.filter((p) => !knownPlazas.has(p)),
    flags: [],
    rows: [],
    writes: [],
  };

  for (const assignment of pkg.assignments) {
    const { plaza, challengeId: sourceId, flag } = assignment;
    const key = `${plaza}/${sourceId}`;
    const current = flagOf.get(key);
    const owner = ownerOf.get(flag);
    if (current !== undefined && current !== flag) {
      blockers.push(
        `La plaza ${plaza} ya tiene otra flag para el reto ${sourceId}`,
      );
    } else if (owner !== undefined && owner !== key) {
      blockers.push(
        `Una flag del reto ${sourceId} ya pertenece a otra plaza o reto`,
      );
    } else if (current === flag) {
      work.plan.keptFlags += 1;
    } else {
      work.plan.newFlags += 1;
      work.flags.push({ plaza, sourceId, flag });
    }

    const stored = filesOf.get(key) ?? new Map();
    const incoming = new Set(assignment.files.map((f) => f.name));
    if (
      stored.size > 0 &&
      [...stored.keys()].some((name) => !incoming.has(name))
    ) {
      blockers.push(
        `La plaza ${plaza} del reto ${sourceId} ya tiene otros archivos`,
      );
    }
    for (const file of assignment.files) {
      const row = stored.get(file.name);
      const relative = plazaFilePath(plaza, sourceId, file.name);
      if (row && row.sha256 !== file.sha256) {
        blockers.push(
          `Un archivo de la plaza ${plaza} del reto ${sourceId} cambió`,
        );
      } else if (row) {
        work.plan.keptFiles += 1;
        if (!(await intactOnDisk(dir, row.path, row.sha256))) {
          work.plan.repairedFiles += 1;
          work.writes.push({ path: row.path, data: file.data, isNew: false });
        }
      } else {
        work.plan.newFiles += 1;
        work.rows.push({
          plaza,
          sourceId,
          name: file.name,
          path: relative,
          size: file.size,
          sha256: file.sha256,
        });
        work.writes.push({ path: relative, data: file.data, isNew: true });
      }
    }
  }
  return work;
}

/** What {@link applyImport} would do, without changing anything. */
export async function planImport(pkg: PlazaPackage): Promise<ImportPlan> {
  return (await inspect(prisma, pkg, plazasDir())).plan;
}

/**
 * Imports a checked package: all of it or nothing. Plazas, flags and files
 * imported before are kept as they are; a package that would change any of
 * them is refused.
 *
 * @returns The plan that was applied, or one with blockers if nothing was.
 */
export async function applyImport(pkg: PlazaPackage): Promise<ImportPlan> {
  const dir = plazasDir();
  const created: string[] = [];
  try {
    return await prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('plazas-import'))`;
        const work = await inspect(tx, pkg, dir);
        if (work.plan.blockers.length > 0) return work.plan;

        // Files first: a row never points to a file that is not there.
        for (const write of work.writes) {
          if (write.isNew) created.push(write.path);
          await writeAtomically(dir, write.path, write.data);
        }

        const ids = new Map(
          (
            await tx.challenge.findMany({
              where: { sourceId: { in: pkg.challenges.map((c) => c.id) } },
              select: { id: true, sourceId: true },
            })
          ).map((c) => [c.sourceId!, c.id]),
        );
        for (const challenge of work.challenges) {
          const row = await tx.challenge.create({
            data: {
              sourceId: challenge.id,
              title: challenge.title,
              description: challenge.description,
              category: challenge.category,
              difficulty: challenge.difficulty,
              points: challenge.points,
              dynamicFlags: true,
              isActive: false,
            },
            select: { id: true },
          });
          ids.set(challenge.id, row.id);
        }
        await tx.plaza.createMany({
          data: work.plazas.map((number) => ({ number })),
        });
        await tx.plazaFlag.createMany({
          data: work.flags.map((f) => ({
            plazaNumber: f.plaza,
            challengeId: ids.get(f.sourceId)!,
            flag: f.flag,
          })),
        });
        await tx.plazaFile.createMany({
          data: work.rows.map((r) => ({
            plazaNumber: r.plaza,
            challengeId: ids.get(r.sourceId)!,
            name: r.name,
            path: r.path,
            size: r.size,
            sha256: r.sha256,
          })),
        });
        return work.plan;
      },
      // 80 seats × several files: well past Prisma's 5 s default.
      { maxWait: 30_000, timeout: 300_000 },
    );
  } catch (error) {
    await Promise.all(
      created.map((relative) =>
        rm(resolveInside(dir, relative), { force: true }),
      ),
    );
    throw error;
  }
}
