import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import AdmZip from "adm-zip";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "../helpers/db";
import { createChallenge } from "../helpers/factories";
import { PACKAGE_FORMAT, type PlazaPackage } from "@/lib/plaza-package";
import { applyImport, planImport } from "@/lib/plazas";

const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const flagFor = (plaza: number, id: string, salt = "") =>
  `scesinoel{${sha(Buffer.from(`${plaza}/${id}${salt}`)).slice(0, 32)}}`;

/** One artifact (one file per seat) and one service, for the given seats. */
function makePackage(plazas = [1, 2]): PlazaPackage {
  return {
    prefix: "scesinoel",
    plazas,
    challenges: [
      {
        id: "forense-01",
        kind: "artifact",
        title: "Evidencia",
        description: "Revisa la evidencia.",
        category: "forensics",
        difficulty: "easy",
        points: 100,
      },
      {
        id: "web-01",
        kind: "service",
        title: "Portal",
        description: "Entra al portal.",
        category: "web",
        difficulty: "medium",
        points: 200,
      },
    ],
    assignments: plazas.flatMap((plaza) => {
      const data = Buffer.from(`evidencia de la plaza ${plaza}`);
      return [
        {
          plaza,
          challengeId: "forense-01",
          flag: flagFor(plaza, "forense-01"),
          files: [
            {
              name: "evidencia.txt",
              size: data.length,
              sha256: sha(data),
              data,
            },
          ],
        },
        {
          plaza,
          challengeId: "web-01",
          flag: flagFor(plaza, "web-01"),
          files: [],
        },
      ];
    }),
  };
}

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "plazas-"));
  process.env.PLAZAS_DIR = dir;
  await prisma.gameConfig.create({
    data: { startTime: new Date(), flagPrefix: "scesinoel" },
  });
});

afterEach(async () => {
  delete process.env.PLAZAS_DIR;
  await rm(dir, { recursive: true, force: true });
});

async function counts() {
  return {
    challenges: await prisma.challenge.count(),
    plazas: await prisma.plaza.count(),
    flags: await prisma.plazaFlag.count(),
    files: await prisma.plazaFile.count(),
  };
}

describe("plazas import", () => {
  it("creates hidden challenges, seats, flags and private files", async () => {
    const plan = await applyImport(makePackage());
    expect(plan.blockers).toEqual([]);
    expect(plan.newChallenges).toEqual(["forense-01", "web-01"]);
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 2,
      flags: 4,
      files: 2,
    });

    const challenge = await prisma.challenge.findUniqueOrThrow({
      where: { sourceId: "forense-01" },
    });
    expect(challenge).toMatchObject({
      title: "Evidencia",
      points: 100,
      isActive: false,
      dynamicFlags: true,
      flag: null,
    });
    const flag = await prisma.plazaFlag.findUniqueOrThrow({
      where: {
        plazaNumber_challengeId: { plazaNumber: 2, challengeId: challenge.id },
      },
    });
    expect(flag.flag).toBe(flagFor(2, "forense-01"));

    const file = await prisma.plazaFile.findFirstOrThrow({
      where: { plazaNumber: 1, challengeId: challenge.id },
    });
    expect(file.path).toBe("p0001/forense-01/evidencia.txt");
    const full = path.join(dir, file.path);
    expect((await readFile(full)).toString()).toBe("evidencia de la plaza 1");
    expect((await stat(full)).mode & 0o777).toBe(0o600);
    expect((await stat(path.dirname(full))).mode & 0o777).toBe(0o700);
  });

  it("only shows the plan without --apply", async () => {
    const plan = await planImport(makePackage());
    expect(plan).toMatchObject({ newPlazas: 2, newFlags: 4, newFiles: 2 });
    expect(await counts()).toEqual({
      challenges: 0,
      plazas: 0,
      flags: 0,
      files: 0,
    });
  });

  it("does nothing new when the same package comes again", async () => {
    await applyImport(makePackage());
    const plan = await applyImport(makePackage());
    expect(plan).toMatchObject({
      blockers: [],
      newChallenges: [],
      keptChallenges: ["forense-01", "web-01"],
      newPlazas: 0,
      keptPlazas: 2,
      newFlags: 0,
      keptFlags: 4,
      newFiles: 0,
      keptFiles: 2,
      repairedFiles: 0,
    });
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 2,
      flags: 4,
      files: 2,
    });
  });

  it("adds new seats and keeps the text an admin edited", async () => {
    await applyImport(makePackage([1, 2]));
    await prisma.challenge.update({
      where: { sourceId: "web-01" },
      data: { title: "Portal corregido", isActive: true },
    });
    const plan = await applyImport(makePackage([1, 2, 3]));
    expect(plan).toMatchObject({
      newPlazas: 1,
      keptPlazas: 2,
      newFlags: 2,
      newFiles: 1,
    });
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 3,
      flags: 6,
      files: 3,
    });
    const web = await prisma.challenge.findUniqueOrThrow({
      where: { sourceId: "web-01" },
    });
    expect(web).toMatchObject({ title: "Portal corregido", isActive: true });
  });

  it("refuses the whole package when a seat would get another flag", async () => {
    await applyImport(makePackage([1, 2]));
    const pkg = makePackage([1, 2, 3]);
    pkg.assignments[0].flag = flagFor(1, "forense-01", "otra");
    const plan = await applyImport(pkg);
    expect(plan.blockers).toEqual([
      "La plaza 1 ya tiene otra flag para el reto forense-01",
    ]);
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 2,
      flags: 4,
      files: 2,
    });
  });

  it("refuses a flag that already belongs to another seat", async () => {
    await applyImport(makePackage([1]));
    const pkg = makePackage([2]);
    pkg.assignments[1].flag = flagFor(1, "web-01");
    expect((await planImport(pkg)).blockers).toEqual([
      "Una flag del reto web-01 ya pertenece a otra plaza o reto",
    ]);
  });

  it("refuses a file that changed since it was imported", async () => {
    await applyImport(makePackage());
    const pkg = makePackage();
    const data = Buffer.from("otra evidencia");
    pkg.assignments[0].files[0] = {
      name: "evidencia.txt",
      size: data.length,
      sha256: sha(data),
      data,
    };
    expect((await applyImport(pkg)).blockers).toEqual([
      "Un archivo de la plaza 1 del reto forense-01 cambió",
    ]);
    const stored = await readFile(
      path.join(dir, "p0001/forense-01/evidencia.txt"),
    );
    expect(stored.toString()).toBe("evidencia de la plaza 1");
  });

  it("refuses a seat whose stored files are not in the package", async () => {
    await applyImport(makePackage());
    const pkg = makePackage();
    const data = Buffer.from("otro");
    pkg.assignments[0].files = [
      { name: "otro.txt", size: data.length, sha256: sha(data), data },
    ];
    expect((await planImport(pkg)).blockers).toEqual([
      "La plaza 1 del reto forense-01 ya tiene otros archivos",
    ]);
  });

  it("refuses a package with another prefix than the event", async () => {
    await prisma.gameConfig.deleteMany();
    const plan = await applyImport(makePackage());
    expect(plan.blockers).toEqual([
      "El prefijo del paquete (scesinoel) no es el del evento (flag): cámbialo en el admin antes de importar",
    ]);
    expect(await counts()).toEqual({
      challenges: 0,
      plazas: 0,
      flags: 0,
      files: 0,
    });
  });

  it("refuses challenge ids that cannot be folder names", async () => {
    const pkg = makePackage();
    pkg.challenges[1].id = "../web";
    for (const a of pkg.assignments) {
      if (a.challengeId === "web-01") a.challengeId = "../web";
    }
    expect((await planImport(pkg)).blockers).toEqual([
      "El reto ../web tiene un id que no sirve como carpeta",
    ]);
  });

  it("never writes outside the seats folder", async () => {
    // The package reader already refuses such names; this is the last guard.
    const pkg = makePackage([1]);
    pkg.assignments[0].files[0].name = "../../../fuera.txt";
    await expect(applyImport(pkg)).rejects.toThrow(
      "Ruta fuera de la carpeta de plazas",
    );
    await expect(stat(path.join(dir, "..", "fuera.txt"))).rejects.toThrow();
    expect(await counts()).toEqual({
      challenges: 0,
      plazas: 0,
      flags: 0,
      files: 0,
    });
  });

  it("writes again a file that went missing on disk", async () => {
    await applyImport(makePackage());
    await rm(path.join(dir, "p0002/forense-01/evidencia.txt"));
    await writeFile(path.join(dir, "p0001/forense-01/evidencia.txt"), "dañado");
    const plan = await applyImport(makePackage());
    expect(plan).toMatchObject({ keptFiles: 2, repairedFiles: 2, newFiles: 0 });
    const again = await readFile(
      path.join(dir, "p0002/forense-01/evidencia.txt"),
    );
    expect(again.toString()).toBe("evidencia de la plaza 2");
    const fixed = await readFile(
      path.join(dir, "p0001/forense-01/evidencia.txt"),
    );
    expect(fixed.toString()).toBe("evidencia de la plaza 1");
  });

  it("removes the files it wrote when the database part fails", async () => {
    // A row already holds the path the new file would get: the insert fails
    // after the file was written.
    const other = await createChallenge();
    await prisma.plaza.create({ data: { number: 99 } });
    await prisma.plazaFile.create({
      data: {
        plazaNumber: 99,
        challengeId: other.id,
        name: "x",
        path: "p0002/forense-01/evidencia.txt",
        size: 1,
        sha256: "0".repeat(64),
      },
    });
    await expect(applyImport(makePackage())).rejects.toThrow();
    expect(await prisma.plaza.count()).toBe(1);
    expect(await prisma.challenge.count()).toBe(1);
    await expect(
      stat(path.join(dir, "p0001/forense-01/evidencia.txt")),
    ).rejects.toThrow();
  });

  it("imports once when two imports run at the same time", async () => {
    const [a, b] = await Promise.all([
      applyImport(makePackage()),
      applyImport(makePackage()),
    ]);
    expect([a.newPlazas, b.newPlazas].sort()).toEqual([0, 2]);
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 2,
      flags: 4,
      files: 2,
    });
  });
});

describe("plazas-import command", () => {
  const run = promisify(execFile);

  function packageZip(): Buffer {
    const pkg = makePackage();
    const out = new AdmZip();
    const manifest = {
      formato: PACKAGE_FORMAT,
      prefijo: pkg.prefix,
      plazas: pkg.plazas,
      retos: pkg.challenges.map((c) => ({
        id: c.id,
        tipo: c.kind,
        titulo: c.title,
        descripcion: c.description,
        categoria: c.category,
        dificultad: c.difficulty,
        puntos: c.points,
      })),
      asignaciones: pkg.assignments.map((a) => ({
        plaza: a.plaza,
        reto: a.challengeId,
        flag: a.flag,
        archivos: a.files.map((f) => {
          const ruta = `plazas/p000${a.plaza}/${a.challengeId}/${f.name}`;
          out.addFile(ruta, f.data);
          return { nombre: f.name, ruta, sha256: f.sha256, tamano: f.size };
        }),
      })),
    };
    out.addFile("manifiesto.json", Buffer.from(JSON.stringify(manifest)));
    return out.toBuffer();
  }

  async function command(...args: string[]) {
    return run(
      process.execPath,
      ["--import", "tsx", "scripts/plazas-import.ts", ...args],
      { env: { ...process.env, PLAZAS_DIR: dir } },
    );
  }

  it("checks, shows the plan and imports only with --apply, never printing a flag", async () => {
    const zipPath = path.join(dir, "paquete.zip");
    await writeFile(zipPath, packageZip());

    const dry = await command(zipPath);
    expect(dry.stdout).toContain("Paquete correcto: 2 retos × 2 plazas");
    expect(dry.stdout).toContain("Para importar, repite con --apply");
    expect(await prisma.plaza.count()).toBe(0);

    const applied = await command(zipPath, "--apply");
    expect(applied.stdout).toContain("Listo: paquete importado.");
    expect(await counts()).toEqual({
      challenges: 2,
      plazas: 2,
      flags: 4,
      files: 2,
    });

    const again = await command(zipPath, "--apply");
    expect(again.stdout).toContain(
      "Ya estaba todo importado. No se cambió nada.",
    );

    for (const output of [dry, applied, again]) {
      expect(output.stdout + output.stderr).not.toContain("scesinoel{");
    }
  }, 60_000);

  it("explains a damaged package and changes nothing", async () => {
    const zipPath = path.join(dir, "paquete.zip");
    await writeFile(zipPath, "no soy un zip");
    const failed = await command(zipPath, "--apply").catch((error) => error);
    expect(failed.code).toBe(1);
    expect(failed.stderr).toContain("Paquete no válido: no es un ZIP legible");
    expect(await prisma.plaza.count()).toBe(0);
  }, 60_000);
});
