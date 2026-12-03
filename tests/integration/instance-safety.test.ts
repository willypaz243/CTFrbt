vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/challenges/[id]/instance/route";
import { GET as download } from "@/app/api/files/[fileId]/route";
import { prisma } from "../helpers/db";
import {
  createChallenge,
  createUserWithTeam,
  mockSession,
  setGameConfig,
} from "../helpers/factories";

const params = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (id: string, method: "GET" | "POST") =>
  new Request(`http://localhost/api/challenges/${id}/instance`, { method });
const HOUR = 3_600_000;

/** Records orchestrator calls; `fail` makes every call throw like a network cut. */
function mockOrchestrator(
  answer: (path: string, method: string) => Response | "fail",
) {
  const calls: { method: string; path: string }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      calls.push({ method, path });
      const result = answer(path, method);
      if (result === "fail") throw new TypeError("fetch failed");
      return result;
    },
  );
  return calls;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

async function dynamicChallenge(overrides = {}) {
  const challenge = await createChallenge(overrides);
  await prisma.containerConfig.create({
    data: {
      challengeId: challenge.id,
      dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
      buildState: "READY",
      imageDigest: "sha256:abc123",
    },
  });
  return challenge;
}

async function runningInstance() {
  const { user, team } = await createUserWithTeam();
  const challenge = await dynamicChallenge();
  mockSession(user);
  const name = `ctfrbt-${challenge.id}-${team.id}`;
  await prisma.challengeInstance.create({
    data: {
      challengeId: challenge.id,
      teamId: team.id,
      state: "RUNNING",
      containerId: name,
      accessUrl: "http://localhost:24321/",
      flag: "flag{keep}",
    },
  });
  return { challenge, team };
}

describe("instance starts follow the event rules", () => {
  afterEach(() => vi.restoreAllMocks());

  it("waits for the event to start", async () => {
    const { user } = await createUserWithTeam();
    const challenge = await dynamicChallenge();
    mockSession(user);
    await setGameConfig(new Date(Date.now() + HOUR));
    const calls = mockOrchestrator(() => json(500, {}));

    const res = await POST(req(challenge.id, "POST"), params(challenge.id));
    expect(res.status).toBe(403);
    expect(calls).toHaveLength(0);
    expect(await prisma.challengeInstance.count()).toBe(0);
  });

  it("refuses inactive and locked challenges", async () => {
    const { user } = await createUserWithTeam();
    mockSession(user);
    const calls = mockOrchestrator(() => json(500, {}));
    const inactive = await dynamicChallenge({ isActive: false });
    const locked = await dynamicChallenge({ isLocked: true });

    expect(
      (await POST(req(inactive.id, "POST"), params(inactive.id))).status,
    ).toBe(404);
    expect((await POST(req(locked.id, "POST"), params(locked.id))).status).toBe(
      403,
    );
    expect(calls).toHaveLength(0);
  });

  it("starts a single container when two starts arrive together", async () => {
    const { user, team } = await createUserWithTeam();
    const challenge = await dynamicChallenge();
    mockSession(user);
    const name = `ctfrbt-${challenge.id}-${team.id}`;
    const calls = mockOrchestrator(() =>
      json(201, {
        containerId: name,
        name,
        state: "RUNNING",
        routes: [{ containerPort: 80, hostPort: 24321, protocol: "tcp" }],
      }),
    );

    const codes = await Promise.all(
      [1, 2].map(
        async () =>
          (await POST(req(challenge.id, "POST"), params(challenge.id))).status,
      ),
    );
    expect(codes.sort()).toEqual([200, 409]);
    expect(
      calls.filter((c) => c.method === "POST" && c.path === "/instances"),
    ).toHaveLength(1);
  });
});

describe("an orchestrator that does not answer never removes an instance", () => {
  afterEach(() => vi.restoreAllMocks());

  for (const [name, answer] of [
    ["a network cut", () => "fail" as const],
    ["an engine error", () => json(502, { error: "engine down" })],
  ] as const) {
    it(`keeps it running after ${name}`, async () => {
      const { challenge, team } = await runningInstance();
      const calls = mockOrchestrator(answer);

      const res = await GET(req(challenge.id, "GET"), params(challenge.id));
      expect(res.status).toBe(200);
      const body = (await res.json()) as { instance: { state: string } };
      expect(body.instance.state).toBe("RUNNING");
      expect(calls.some((c) => c.method === "DELETE")).toBe(false);
      const stored = await prisma.challengeInstance.findFirstOrThrow({
        where: { teamId: team.id },
      });
      expect(stored).toMatchObject({
        state: "RUNNING",
        accessUrl: "http://localhost:24321/",
      });
    });
  }

  it("still stops an instance whose container is really gone", async () => {
    const { challenge } = await runningInstance();
    mockOrchestrator(() => json(404, { error: "instance not found" }));
    const res = await GET(req(challenge.id, "GET"), params(challenge.id));
    const body = (await res.json()) as { instance: { state: string } };
    expect(body.instance.state).toBe("STOPPED");
  });
});

describe("downloads wait for the event to start", () => {
  it("refuses a player before the start", async () => {
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge();
    const file = await prisma.challengeFile.create({
      data: {
        challengeId: challenge.id,
        name: "captura.pcap",
        path: `uploads/${challenge.id}/captura.pcap`,
        size: 10,
      },
    });
    mockSession(user);
    await setGameConfig(new Date(Date.now() + HOUR));
    const res = await download(new Request("http://localhost/api/files"), {
      params: Promise.resolve({ fileId: file.id }),
    });
    expect(res.status).toBe(403);
  });
});
