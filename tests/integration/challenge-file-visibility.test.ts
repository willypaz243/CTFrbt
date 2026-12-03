vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { afterEach, describe, expect, it, vi } from "vitest";
import { rm } from "fs/promises";
import {
  GET as listChallengeFiles,
  POST as uploadFiles,
} from "@/app/api/admin/challenges/[id]/files/route";
import {
  GET as getContainer,
  PUT as putContainer,
} from "@/app/api/admin/challenges/[id]/container/route";
import { POST as postChallenge } from "@/app/api/admin/challenges/route";
import { GET as downloadFile } from "@/app/api/files/[fileId]/route";
import { GET as legacyDownload } from "@/app/api/downloads/[...path]/route";
import { GET as listChallenges } from "@/app/api/challenges/route";
import { CACHE_KEYS, invalidate } from "@/lib/cache";
import { uploadDirFor } from "@/lib/uploads";
import { prisma } from "../helpers/db";
import {
  createAdminUser,
  createChallenge,
  createUserWithTeam,
  mockSession,
  setGameConfig,
} from "../helpers/factories";

const params = (id: string) => ({ params: Promise.resolve({ id }) });

function uploadRequest(
  files: Array<{ name: string; content: string }>,
  purpose?: string,
) {
  const fd = new FormData();
  if (purpose !== undefined) fd.append("purpose", purpose);
  for (const file of files) {
    fd.append("file", new Blob([file.content]), file.name);
  }
  return new Request("http://localhost/api/admin/challenges/x/files", {
    method: "POST",
    body: fd,
  });
}

/** multipart `POST /api/admin/challenges`: the creation form's shape. */
/** `PUT /api/admin/challenges/[id]/container` with a Dockerfile payload. */
function putRequest(dockerfile: string) {
  return new Request("http://localhost/api/admin/challenges/x/container", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dockerfile }),
  });
}

function createRequest(
  fields: Record<string, string>,
  files: Array<{ name: string; content: string }>,
  purpose?: string,
) {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.append(key, value);
  if (purpose !== undefined) fd.append("purpose", purpose);
  for (const file of files) {
    fd.append("file", new Blob([file.content]), file.name);
  }
  return new Request("http://localhost/api/admin/challenges", {
    method: "POST",
    body: fd,
  });
}

/**
 * Creates a challenge through the multipart route and returns its id.
 * @param fields form fields; `title` is filled in when absent.
 * @param files files to attach to the creation request.
 * @param purpose optional `purpose` field.
 * @returns the created challenge's id.
 */
async function createdChallengeId(
  fields: Record<string, string>,
  files: Array<{ name: string; content: string }>,
  purpose?: string,
): Promise<string> {
  const res = await postChallenge(
    createRequest(
      {
        title: `vis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        description: "d",
        points: "50",
        category: "misc",
        difficulty: "easy",
        flag: "flagstatic",
        ...fields,
      },
      files,
      purpose,
    ),
  );
  expect(res.status).toBe(201);
  const { challenge } = (await res.json()) as { challenge: { id: string } };
  cleanupDirs.push(uploadDirFor(challenge.id));
  return challenge.id;
}

/** Visibility of every file row of a challenge, by file name. */
async function visibilityByName(
  challengeId: string,
): Promise<Record<string, string>> {
  const rows = await prisma.challengeFile.findMany({
    where: { challengeId },
    select: { name: true, visibility: true },
  });
  return Object.fromEntries(rows.map((row) => [row.name, row.visibility]));
}

/** What POST /builds received: multipart part names, or the JSON payload. */
interface OrchestratorCall {
  parts: string[];
  jsonPayload: string | null;
}

/**
 * Stubs the orchestrator build endpoints and records the build-context payload.
 * @param call Record filled in with what POST /builds received.
 */
function mockOrchestrator(call: OrchestratorCall) {
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      if (url.pathname === "/builds") {
        const body = init?.body;
        if (typeof body === "string") call.jsonPayload = body;
        else call.parts = [...(body as FormData).keys()];
        return new Response(JSON.stringify({ buildId: "abcdef1234567890" }), {
          status: 202,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.pathname.startsWith("/builds/")) {
        return new Response(
          JSON.stringify({ state: "BUILDING", log: "", digest: null }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("not found", { status: 404 });
    },
  );
}

async function activeEvent() {
  return setGameConfig(
    new Date(Date.now() - 60_000),
    new Date(Date.now() + 3 * 3600_000),
  );
}

/** Files an unlocked player sees for a challenge in the list payload. */
async function playerFileIds(
  challengeId: string,
): Promise<Array<{ id: string; name: string }>> {
  invalidate(CACHE_KEYS.CHALLENGES);
  const res = await listChallenges();
  expect(res.status).toBe(200);
  const body = await res.json();
  const all = (
    Object.values(body.challengesByCategory) as Array<
      Array<{ id: string; files?: Array<{ id: string; name: string }> }>
    >
  ).flat();
  return all.find((c) => c.id === challengeId)?.files ?? [];
}

const downloadReq = () => new Request("http://localhost/api/files/x");

const cleanupDirs: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  for (const dir of cleanupDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

describe("FIX-2 challenge file visibility", () => {
  it("serves an upload without a purpose as a player attachment, as today", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const created = await uploadFiles(
      uploadRequest([{ name: "writeup.pdf", content: "attachment" }]),
      params(challenge.id),
    );
    expect(created.status).toBe(201);
    const [info] = (await created.json()).files;

    const row = await prisma.challengeFile.findUnique({
      where: { id: info.id as string },
    });
    expect(row?.visibility).toBe("ATTACHMENT");

    mockSession(user);
    expect((await playerFileIds(challenge.id)).map((f) => f.id)).toContain(
      info.id,
    );

    const res = await downloadFile(downloadReq(), {
      params: Promise.resolve({ fileId: info.id as string }),
    });
    expect(res.status).toBe(200);
  });

  it("stores an upload tagged purpose=BUILD as build context", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const created = await uploadFiles(
      uploadRequest(
        [{ name: "binary-with-flag.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(created.status).toBe(201);
    const [info] = (await created.json()).files;
    expect(info.visibility).toBe("BUILD");

    const row = await prisma.challengeFile.findUnique({
      where: { id: info.id as string },
    });
    expect(row?.visibility).toBe("BUILD");
  });

  it("keeps a BUILD file out of the player's challenge list", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "binary-with-flag.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(build.status).toBe(201);
    const buildId = (await build.json()).files[0].id as string;

    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);
    const handoutId = (await handout.json()).files[0].id as string;

    mockSession(user);
    const ids = (await playerFileIds(challenge.id)).map((f) => f.id);
    expect(ids).toContain(handoutId);
    expect(ids).not.toContain(buildId);
  });

  it("refuses a player download of a BUILD file and serves it to admins", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const created = await uploadFiles(
      uploadRequest(
        [{ name: "binary-with-flag.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(created.status).toBe(201);
    const buildId = (await created.json()).files[0].id as string;

    mockSession(user);
    const player = await downloadFile(downloadReq(), {
      params: Promise.resolve({ fileId: buildId }),
    });
    expect(player.status).toBe(403);

    mockSession(admin);
    const adminRes = await downloadFile(downloadReq(), {
      params: Promise.resolve({ fileId: buildId }),
    });
    expect(adminRes.status).toBe(200);
    expect(await adminRes.text()).toBe("scesinoel{secret}");
  });

  it("refuses a player's legacy /uploads download of a BUILD file", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "binary-with-flag.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    const buildInfo = (await build.json()).files[0];

    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    const handoutInfo = (await handout.json()).files[0];

    const legacy = (storedName: string) =>
      legacyDownload(
        new Request(`http://localhost/uploads/${challenge.id}/${storedName}`),
        {
          params: Promise.resolve({
            path: [challenge.id, storedName],
          }),
        },
      );

    mockSession(user);
    expect((await legacy(buildInfo.storedName as string)).status).toBe(403);
    const playerHandout = await legacy(handoutInfo.storedName as string);
    expect(playerHandout.status).toBe(200);
    expect(await playerHandout.text()).toBe("for players");
  });

  it("sends only BUILD files to the orchestrator as build context", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "server.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(build.status).toBe(201);
    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    const captured: OrchestratorCall = { parts: [], jsonPayload: null };
    mockOrchestrator(captured);

    const res = await putContainer(
      new Request("http://localhost/api/admin/challenges/x/container", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\nCOPY server.bin /app/\n",
        }),
      }),
      params(challenge.id),
    );
    expect(res.status).toBe(200);
    expect(captured.parts).toContain("server.bin");
    expect(captured.parts).not.toContain("handout.txt");
  });

  it("sends an empty build context when the challenge only has attachments", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    const captured: OrchestratorCall = { parts: [], jsonPayload: null };
    mockOrchestrator(captured);

    const res = await putContainer(
      new Request("http://localhost/api/admin/challenges/x/container", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
        }),
      }),
      params(challenge.id),
    );
    expect(res.status).toBe(200);
    expect(captured.jsonPayload).toContain("FROM alpine:3.20");
    expect(captured.jsonPayload).not.toContain("handout");
  });

  it("lists only BUILD files in the container panel payload", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "server.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(build.status).toBe(201);
    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    mockOrchestrator({ parts: [], jsonPayload: null });

    const saved = await putContainer(
      new Request("http://localhost/api/admin/challenges/x/container", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\nCOPY server.bin /app/\n",
        }),
      }),
      params(challenge.id),
    );
    expect(saved.status).toBe(200);

    const res = await getContainer(
      new Request("http://localhost/api/admin/challenges/x/container"),
      params(challenge.id),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.files.map((file: { name: string }) => file.name)).toEqual([
      "server.bin",
    ]);
  });

  it("filters the admin file list by visibility", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "server.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(build.status).toBe(201);
    const handout = await uploadFiles(
      uploadRequest([{ name: "handout.txt", content: "for players" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    const listedNames = async (query: string) => {
      const res = await listChallengeFiles(
        new Request(`http://localhost/api/admin/challenges/x/files${query}`),
        params(challenge.id),
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      return body.files.map((file: { name: string }) => file.name);
    };

    expect(await listedNames("?visibility=ATTACHMENT")).toEqual([
      "handout.txt",
    ]);
    expect(await listedNames("?visibility=BUILD")).toEqual(["server.bin"]);
    expect(await listedNames("")).toEqual(["handout.txt", "server.bin"]);

    const bad = await listChallengeFiles(
      new Request(
        "http://localhost/api/admin/challenges/x/files?visibility=SECRET",
      ),
      params(challenge.id),
    );
    expect(bad.status).toBe(400);
  });

  it("rejects an unknown purpose without storing anything", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const res = await uploadFiles(
      uploadRequest([{ name: "mystery.bin", content: "x" }], "SECRET"),
      params(challenge.id),
    );
    expect(res.status).toBe(400);

    expect(
      await prisma.challengeFile.findMany({
        where: { challengeId: challenge.id },
      }),
    ).toHaveLength(0);
  });

  it("stores creation-form uploads with the purpose the form sent", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    mockSession(admin);

    const dynamicId = await createdChallengeId(
      { mode: "dynamic" },
      [{ name: "entrypoint.sh", content: "#!/bin/sh\n" }],
      "BUILD",
    );
    expect(await visibilityByName(dynamicId)).toEqual({
      "entrypoint.sh": "BUILD",
    });

    const staticId = await createdChallengeId(
      { mode: "static" },
      [{ name: "handout.txt", content: "read me" }],
      "ATTACHMENT",
    );
    expect(await visibilityByName(staticId)).toEqual({
      "handout.txt": "ATTACHMENT",
    });
  });

  it("stores creation-form uploads as attachments when no purpose is sent", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    mockSession(admin);

    const id = await createdChallengeId({ mode: "dynamic" }, [
      { name: "legacy.bin", content: "x" },
    ]);
    expect(await visibilityByName(id)).toEqual({ "legacy.bin": "ATTACHMENT" });
  });

  it("rejects an unknown purpose at creation without storing the challenge", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    mockSession(admin);

    const res = await postChallenge(
      createRequest(
        {
          title: "purpo-bad",
          description: "d",
          points: "50",
          category: "misc",
          difficulty: "easy",
          mode: "dynamic",
        },
        [{ name: "entrypoint.sh", content: "#!/bin/sh\n" }],
        "SECRET",
      ),
    );
    expect(res.status).toBe(400);

    expect(
      await prisma.challenge.findFirst({ where: { title: "purpo-bad" } }),
    ).toBeNull();
    expect(
      await prisma.challengeFile.findMany({ where: { name: "entrypoint.sh" } }),
    ).toHaveLength(0);
  });

  it("rejects a Dockerfile that copies an attachment, with no build queued", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const handout = await uploadFiles(
      uploadRequest([{ name: "entrypoint.sh", content: "#!/bin/sh\n" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    const captured: OrchestratorCall = { parts: [], jsonPayload: null };
    mockOrchestrator(captured);

    const res = await putContainer(
      putRequest("FROM alpine:3.20\nEXPOSE 22\nCOPY entrypoint.sh /\n"),
      params(challenge.id),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain(
      'Dockerfile copies "entrypoint.sh", which is not in the build context',
    );
    expect(captured.jsonPayload).toBeNull();
    expect(
      await prisma.containerConfig.findUnique({
        where: { challengeId: challenge.id },
      }),
    ).toBeNull();
  });

  it("builds the same Dockerfile once the file is in the build context", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const handout = await uploadFiles(
      uploadRequest([{ name: "entrypoint.sh", content: "#!/bin/sh\n" }]),
      params(challenge.id),
    );
    expect(handout.status).toBe(201);

    const rejected = await putContainer(
      putRequest("FROM alpine:3.20\nEXPOSE 22\nCOPY entrypoint.sh /\n"),
      params(challenge.id),
    );
    expect(rejected.status).toBe(400);

    await prisma.challengeFile.update({
      where: { id: (await handout.json()).files[0].id as string },
      data: { visibility: "BUILD" },
    });

    const captured: OrchestratorCall = { parts: [], jsonPayload: null };
    mockOrchestrator(captured);

    const res = await putContainer(
      putRequest("FROM alpine:3.20\nEXPOSE 22\nCOPY entrypoint.sh /\n"),
      params(challenge.id),
    );
    expect(res.status).toBe(200);
    expect(captured.parts).toContain("entrypoint.sh");
    expect(
      await prisma.containerConfig.findUnique({
        where: { challengeId: challenge.id },
      }),
    ).not.toBeNull();
  });

  it("warns when a build context file is not copied by the Dockerfile", async () => {
    await activeEvent();
    const admin = await createAdminUser();
    const challenge = await createChallenge();
    cleanupDirs.push(uploadDirFor(challenge.id));

    mockSession(admin);
    const build = await uploadFiles(
      uploadRequest(
        [{ name: "server.bin", content: "scesinoel{secret}" }],
        "BUILD",
      ),
      params(challenge.id),
    );
    expect(build.status).toBe(201);

    mockOrchestrator({ parts: [], jsonPayload: null });

    const res = await putContainer(
      putRequest("FROM alpine:3.20\nEXPOSE 80\n"),
      params(challenge.id),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).warnings).toContain(
      'build context file "server.bin" is not copied by the Dockerfile',
    );
  });
});
