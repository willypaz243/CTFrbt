vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as listChallenges } from "@/app/api/challenges/route";
import { GET as downloadFile } from "@/app/api/files/[fileId]/route";
import { CACHE_KEYS, invalidate } from "@/lib/cache";
import { createAccount } from "@/lib/participants";
import { applyAssign } from "@/lib/plazas-assign";
import { plazaFilePath } from "@/lib/plazas";
import { prisma } from "../helpers/db";
import {
  createAdminUser,
  mockSession,
  setGameConfig,
} from "../helpers/factories";

let dir: string;

beforeEach(async () => {
  // The seats live in a subfolder, so "../" has somewhere real to point.
  dir = path.join(
    await mkdtemp(path.join(tmpdir(), "plazas-download-")),
    "plazas",
  );
  await mkdir(dir);
  process.env.PLAZAS_DIR = dir;
  await prisma.eventSettings.update({
    where: { id: 1 },
    data: { mode: "INDIVIDUAL" },
  });
});

afterEach(async () => {
  delete process.env.PLAZAS_DIR;
  await rm(path.dirname(dir), { recursive: true, force: true });
});

const started = () =>
  setGameConfig(
    new Date(Date.now() - 60_000),
    new Date(Date.now() + 3_600_000),
  );

/** One imported challenge, two seats with their own file, both assigned. */
async function twoSeats(
  challenge: { isActive?: boolean; isLocked?: boolean } = {},
) {
  const created = await prisma.challenge.create({
    data: {
      sourceId: "forense-01",
      title: "Forense",
      description: "Reto importado.",
      points: 100,
      category: "forensics",
      difficulty: "easy",
      dynamicFlags: true,
      isActive: challenge.isActive ?? true,
      isLocked: challenge.isLocked ?? false,
    },
  });
  const files: string[] = [];
  for (const number of [1, 2]) {
    const relative = plazaFilePath(number, "forense-01", "captura.pcap");
    await mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
    await writeFile(path.join(dir, relative), `datos de la plaza ${number}`);
    const plaza = await prisma.plaza.create({
      data: {
        number,
        flags: {
          create: {
            challengeId: created.id,
            flag: `scesinoel{plaza-${number}}`,
          },
        },
        files: {
          create: {
            challengeId: created.id,
            name: "captura.pcap",
            path: relative,
            size: 18,
            sha256: "x",
          },
        },
      },
      include: { files: true },
    });
    files.push(plaza.files[0].id);
  }
  const ana = await createAccount({ alias: "ana", name: "ana", password: "x" });
  const beto = await createAccount({
    alias: "beto",
    name: "beto",
    password: "x",
  });
  await applyAssign();
  return { challengeId: created.id, files, ana, beto };
}

async function listed(challengeId: string) {
  invalidate(CACHE_KEYS.CHALLENGES);
  const body = await (await listChallenges()).json();
  const all = (
    Object.values(body.challengesByCategory ?? {}) as Array<
      Array<{
        id: string;
        isWaiting: boolean;
        files: Array<{ id: string; name: string }>;
      }>
    >
  ).flat();
  return all.find((c) => c.id === challengeId);
}

const listedFiles = async (challengeId: string) =>
  (await listed(challengeId))?.files ?? [];

const download = (fileId: string) =>
  downloadFile(new Request("http://localhost/api/files/x"), {
    params: Promise.resolve({ fileId }),
  });

describe("plazas download", () => {
  it("lists and serves each participant only their own seat's file", async () => {
    await started();
    const { challengeId, files, ana, beto } = await twoSeats();

    mockSession(ana);
    expect(await listedFiles(challengeId)).toEqual([
      { id: files[0], name: "captura.pcap", size: 18 },
    ]);
    expect((await listed(challengeId))?.isWaiting).toBe(false);
    const own = await download(files[0]);
    expect(own.status).toBe(200);
    expect(await own.text()).toBe("datos de la plaza 1");
    expect(own.headers.get("Content-Disposition")).toBe(
      'attachment; filename="captura.pcap"',
    );
    expect((await download(files[1])).status).toBe(404);

    mockSession(beto);
    expect((await listedFiles(challengeId)).map((f) => f.id)).toEqual([
      files[1],
    ]);
    expect(await (await download(files[1])).text()).toBe("datos de la plaza 2");
  });

  it("gives nothing to a participant without a seat", async () => {
    await started();
    const { challengeId, files } = await twoSeats();
    const late = await createAccount({
      alias: "tarde",
      name: "tarde",
      password: "x",
    });
    mockSession(late);
    expect(await listedFiles(challengeId)).toEqual([]);
    expect((await listed(challengeId))?.isWaiting).toBe(true);
    expect((await download(files[0])).status).toBe(404);
  });

  it("never serves a free seat, not even to an account without a team", async () => {
    await started();
    const { challengeId } = await twoSeats();
    const relative = plazaFilePath(3, "forense-01", "captura.pcap");
    await mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
    await writeFile(path.join(dir, relative), "datos de la plaza 3");
    const free = await prisma.plaza.create({
      data: {
        number: 3,
        files: {
          create: {
            challengeId,
            name: "captura.pcap",
            path: relative,
            size: 19,
            sha256: "x",
          },
        },
      },
      include: { files: true },
    });
    const loner = await prisma.user.create({
      data: { alias: "suelto", name: "suelto", password: "x" },
    });
    mockSession(loner);
    expect((await download(free.files[0].id)).status).toBe(404);
  });

  it("lets an admin download any seat's file", async () => {
    const { files } = await twoSeats({ isActive: false });
    mockSession(await createAdminUser());
    expect(await (await download(files[1])).text()).toBe("datos de la plaza 2");
  });

  it("follows the challenge rules: hidden, locked, before the start", async () => {
    const hidden = await twoSeats({ isActive: false });
    await started();
    mockSession(hidden.ana);
    expect((await download(hidden.files[0])).status).toBe(404);

    await prisma.challenge.update({
      where: { id: hidden.challengeId },
      data: { isActive: true, isLocked: true },
    });
    expect(await listedFiles(hidden.challengeId)).toEqual([]);
    expect((await download(hidden.files[0])).status).toBe(403);

    await prisma.challenge.update({
      where: { id: hidden.challengeId },
      data: { isLocked: false },
    });
    await prisma.gameConfig.deleteMany();
    await setGameConfig(new Date(Date.now() + 3_600_000));
    expect((await download(hidden.files[0])).status).toBe(403);
  });

  it("refuses a stored path that leaves the plazas directory", async () => {
    await started();
    const { files, ana } = await twoSeats();
    await prisma.plazaFile.update({
      where: { id: files[0] },
      data: { path: "../fuera.txt" },
    });
    await writeFile(path.join(dir, "..", "fuera.txt"), "no");
    mockSession(ana);
    expect((await download(files[0])).status).toBe(404);
  });
});
