vi.mock("next-auth", () => ({
  getServerSession: vi.fn(),
}));

import { describe, expect, it, vi } from "vitest";
import { POST as createChallengeApi } from "@/app/api/admin/challenges/route";
import { PUT as updateChallengeApi } from "@/app/api/admin/challenges/[id]/route";
import {
  PATCH as patchContainer,
  PUT as putContainer,
} from "@/app/api/admin/challenges/[id]/container/route";
import { GET as listChallenges } from "@/app/api/challenges/route";
import { issueTeamFlag } from "@/lib/team-flag";
import {
  DELETE as stopInstance,
  POST as startInstance,
} from "@/app/api/challenges/[id]/instance/route";
import { POST as submit } from "@/app/api/submissions/route";
import { RATE_LIMIT_MS } from "@/lib/rate-limit";
import { CACHE_KEYS, invalidate } from "@/lib/cache";
import { prisma } from "../helpers/db";
import {
  createAdminUser,
  createChallenge,
  createUserWithTeam,
  mockSession,
  setGameConfig,
} from "../helpers/factories";

const params = (id: string) => ({ params: Promise.resolve({ id }) });

const staticFlagChallenge = (c: { id: string; flag: string | null }) => ({
  id: c.id,
  flag: c.flag,
  containerConfig: null,
});

const jsonReq = (url: string, method: string, body: unknown) =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

const submissionReq = (challengeId: string, flag: string) =>
  jsonReq("/api/submissions", "POST", { challengeId, flag });

describe("FIX-1.1 dynamic flags toggle", () => {
  it("validates a legacy static flag exactly when the toggle is off", async () => {
    await setGameConfig(
      new Date(Date.now() - 60_000),
      new Date(Date.now() + 3 * 3600_000),
    );
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge({ flag: "flag{legacy-static}" });
    mockSession(user);

    const ok = await submit(submissionReq(challenge.id, "flag{legacy-static}"));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ correct: true, points: 100 });

    await new Promise((r) => setTimeout(r, RATE_LIMIT_MS + 100));

    const bad = await submit(submissionReq(challenge.id, "flag{legacy-stati}"));
    expect(bad.status).toBe(200);
    expect(await bad.json()).toMatchObject({ correct: false });

    const rows = await prisma.submission.findMany({
      where: { challengeId: challenge.id },
      select: { isCorrect: true },
    });
    expect(rows.filter((r) => r.isCorrect)).toHaveLength(1);
  }, 20_000);

  it("keeps a legacy static flag exact after the prefix is configured", async () => {
    await prisma.gameConfig.create({
      data: {
        startTime: new Date(Date.now() - 60_000),
        endTime: new Date(Date.now() + 3 * 3600_000),
        flagPrefix: "scesinoel",
      },
    });
    const { user } = await createUserWithTeam();
    const challenge = await createChallenge({ flag: "flag{legacy-static}" });
    mockSession(user);

    const res = await submit(
      submissionReq(challenge.id, "flag{legacy-static}"),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ correct: true, points: 100 });
  });

  describe("admin toggle and content validation", () => {
    function mockBuild() {
      vi.spyOn(globalThis, "fetch").mockImplementation(
        async () =>
          new Response(JSON.stringify({ buildId: "build1234567890ab" }), {
            status: 202,
            headers: { "Content-Type": "application/json" },
          }),
      );
    }

    const baseForm = {
      title: "Toggled",
      description: "d",
      points: 100,
      category: "web",
      difficulty: "easy",
      mode: "dynamic",
    };

    it("rejects the toggle on a static create", async () => {
      mockSession(await createAdminUser());

      const res = await createChallengeApi(
        jsonReq("/api/admin/challenges", "POST", {
          ...baseForm,
          mode: "static",
          flag: "web1",
          dynamicFlags: true,
        }),
      );
      expect(res.status).toBe(400);
      const stored = await prisma.challenge.findFirst({
        where: { title: "Toggled" },
      });
      expect(stored?.dynamicFlags).toBeFalsy();
    });

    it("persists dynamicFlags on create", async () => {
      mockSession(await createAdminUser());

      const res = await createChallengeApi(
        jsonReq("/api/admin/challenges", "POST", {
          ...baseForm,
          flag: "web1",
          dynamicFlags: true,
        }),
      );
      expect(res.status).toBe(201);
      const { challenge } = await res.json();
      expect(challenge.dynamicFlags).toBe(true);
      const stored = await prisma.challenge.findUnique({
        where: { id: challenge.id },
      });
      expect(stored?.dynamicFlags).toBe(true);
    });

    it("accepts the toggle with no content (random-only flags)", async () => {
      mockSession(await createAdminUser());

      const res = await createChallengeApi(
        jsonReq("/api/admin/challenges", "POST", {
          ...baseForm,
          dynamicFlags: true,
        }),
      );
      expect(res.status).toBe(201);
      const { challenge } = await res.json();
      expect(challenge.flag).toBeNull();
      expect(challenge.dynamicFlags).toBe(true);
    });

    it("rejects the toggle together with multipleFlags", async () => {
      mockSession(await createAdminUser());

      const res = await createChallengeApi(
        jsonReq("/api/admin/challenges", "POST", {
          ...baseForm,
          multipleFlags: true,
          flags: [{ flag: "flag{a}", points: 50 }],
          dynamicFlags: true,
        }),
      );
      expect(res.status).toBe(400);
    });

    it("rejects the toggle when the static flag is not clean content", async () => {
      mockSession(await createAdminUser());

      const res = await createChallengeApi(
        jsonReq("/api/admin/challenges", "POST", {
          ...baseForm,
          flag: "flag{x}",
          dynamicFlags: true,
        }),
      );
      expect(res.status).toBe(400);
    });

    it("creates a dynamic challenge from the multipart form with a braced flag", async () => {
      mockSession(await createAdminUser());

      const fd = new FormData();
      for (const [key, value] of Object.entries({
        ...baseForm,
        flag: "flag{a}",
        flagContent: "flag{a}",
      }))
        fd.append(key, String(value));

      const res = await createChallengeApi(
        new Request("http://localhost/api/admin/challenges", {
          method: "POST",
          body: fd,
        }),
      );
      expect(res.status).toBe(201);
      const { challenge } = await res.json();
      expect(challenge.flag).toBe("flag{a}");
    });

    it("persists dynamicFlags on a dynamic update and rejects toggling a static", async () => {
      mockSession(await createAdminUser());
      const dynamic = await createChallenge({ flag: "web2" });
      await prisma.containerConfig.create({
        data: {
          challengeId: dynamic.id,
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          buildState: "READY",
          imageDigest: "sha256:abc123",
        },
      });
      const legacy = await createChallenge({ flag: "flag{legacy}" });

      const ok = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${dynamic.id}`, "PUT", {
          dynamicFlags: true,
        }),
        params(dynamic.id),
      );
      expect(ok.status).toBe(200);
      expect(
        (await prisma.challenge.findUnique({ where: { id: dynamic.id } }))
          ?.dynamicFlags,
      ).toBe(true);

      const off = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${dynamic.id}`, "PUT", {
          dynamicFlags: false,
        }),
        params(dynamic.id),
      );
      expect(off.status).toBe(200);
      expect(
        (await prisma.challenge.findUnique({ where: { id: dynamic.id } }))
          ?.dynamicFlags,
      ).toBe(false);

      const bad = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${legacy.id}`, "PUT", {
          dynamicFlags: true,
        }),
        params(legacy.id),
      );
      expect(bad.status).toBe(400);
      expect(
        (await prisma.challenge.findUnique({ where: { id: legacy.id } }))
          ?.dynamicFlags,
      ).toBe(false);
    });

    it("keeps a legacy static toggle on and allows turning it off", async () => {
      mockSession(await createAdminUser());
      const legacyOn = await createChallenge({
        flag: "web3",
        dynamicFlags: true,
      });

      const edit = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${legacyOn.id}`, "PUT", {
          title: "Renamed",
        }),
        params(legacyOn.id),
      );
      expect(edit.status).toBe(200);

      const off = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${legacyOn.id}`, "PUT", {
          dynamicFlags: false,
        }),
        params(legacyOn.id),
      );
      expect(off.status).toBe(200);
      expect(
        (await prisma.challenge.findUnique({ where: { id: legacyOn.id } }))
          ?.dynamicFlags,
      ).toBe(false);
    });

    it("rejects toggling on a static challenge with no flag (content-free)", async () => {
      mockSession(await createAdminUser());
      const bare = await createChallenge({ flag: null });

      const res = await updateChallengeApi(
        jsonReq(`/api/admin/challenges/${bare.id}`, "PUT", {
          dynamicFlags: true,
        }),
        params(bare.id),
      );
      expect(res.status).toBe(400);
      expect(
        (await prisma.challenge.findUnique({ where: { id: bare.id } }))
          ?.dynamicFlags,
      ).toBe(false);
    });

    it("persists flagContent on the container config and rejects bad charset", async () => {
      mockSession(await createAdminUser());
      const challenge = await createChallenge();

      mockBuild();
      const res = await putContainer(
        jsonReq("/api/admin/challenges/x/container", "PUT", {
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          flagContent: "myflag",
        }),
        params(challenge.id),
      );
      expect(res.status).toBe(200);
      const stored = await prisma.containerConfig.findUnique({
        where: { challengeId: challenge.id },
      });
      expect(stored?.flagContent).toBe("myflag");

      mockBuild();
      const res2 = await putContainer(
        jsonReq("/api/admin/challenges/x/container", "PUT", {
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          flagContent: "my flag",
        }),
        params(challenge.id),
      );
      expect(res2.status).toBe(400);
      expect(
        (
          await prisma.containerConfig.findUnique({
            where: { challengeId: challenge.id },
          })
        )?.flagContent,
      ).toBe("myflag");
    });

    it("updates flagContent without starting a rebuild", async () => {
      mockSession(await createAdminUser());
      const challenge = await createChallenge();
      await prisma.containerConfig.create({
        data: {
          challengeId: challenge.id,
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          flagContent: "oldflag",
          buildState: "READY",
          imageDigest: "sha256:abc123",
        },
      });

      const buildCalls: string[] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
        buildCalls.push(String(input));
        return new Response("stub", { status: 500 });
      });

      const res = await patchContainer(
        jsonReq("/api/admin/challenges/x/container", "PATCH", {
          flagContent: "newflag",
        }),
        params(challenge.id),
      );
      expect(res.status).toBe(200);
      expect((await res.json()).config.flagContent).toBe("newflag");

      const stored = await prisma.containerConfig.findUnique({
        where: { challengeId: challenge.id },
      });
      expect(stored?.flagContent).toBe("newflag");
      expect(stored?.buildState).toBe("READY");
      expect(stored?.pendingState).toBeNull();
      expect(buildCalls).toEqual([]);

      const bad = await patchContainer(
        jsonReq("/api/admin/challenges/x/container", "PATCH", {
          flagContent: "bad flag!",
        }),
        params(challenge.id),
      );
      expect(bad.status).toBe(400);

      const cleared = await patchContainer(
        jsonReq("/api/admin/challenges/x/container", "PATCH", {
          flagContent: null,
        }),
        params(challenge.id),
      );
      expect(cleared.status).toBe(200);
      expect(
        (
          await prisma.containerConfig.findUnique({
            where: { challengeId: challenge.id },
          })
        )?.flagContent,
      ).toBeNull();
      vi.restoreAllMocks();
    });
  });

  describe("team flag issuance", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    it("issues the team flag once and persists it in TeamFlag", async () => {
      await withPrefix();
      const { user, team } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      mockSession(user);

      const row = await issueTeamFlag(staticFlagChallenge(challenge), team.id);
      expect(row.flag).toMatch(/^scesinoel\{web1-[a-f0-9]{16}\}$/);

      const stored = await prisma.teamFlag.findUnique({
        where: {
          challengeId_teamId: { challengeId: challenge.id, teamId: team.id },
        },
      });
      expect(stored?.flag).toBe(row.flag);
    });

    it("returns the same flag on repeated issuance (no rotation)", async () => {
      await withPrefix();
      const { user, team } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      mockSession(user);

      const first = await issueTeamFlag(
        staticFlagChallenge(challenge),
        team.id,
      );
      const second = await issueTeamFlag(
        staticFlagChallenge(challenge),
        team.id,
      );
      expect(second.flag).toBe(first.flag);
      expect(
        await prisma.teamFlag.count({ where: { challengeId: challenge.id } }),
      ).toBe(1);
    });
  });

  describe("submissions on a toggled static challenge", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    it("scores the team's own generated flag", async () => {
      await withPrefix();
      const { user, team } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      mockSession(user);

      const issued = await issueTeamFlag(
        staticFlagChallenge(challenge),
        team.id,
      );

      const res = await submit(submissionReq(challenge.id, issued.flag));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ correct: true, points: 100 });
    });

    it("rejects another team's flag and logs the steal signal", async () => {
      await withPrefix();
      const alice = await createUserWithTeam();
      const bob = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });

      const aliceIssued = await issueTeamFlag(
        staticFlagChallenge(challenge),
        alice.team.id,
      );

      mockSession(bob.user);
      const res = await submit(submissionReq(challenge.id, aliceIssued.flag));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ correct: false });

      const log = await prisma.activityLog.findFirst({
        where: { teamId: bob.team.id, type: "FOREIGN_FLAG_SUBMIT" },
      });
      expect(log?.description).toContain(alice.team.id);
    });

    it("returns 409 when the team has no flag row yet", async () => {
      await withPrefix();
      const { user } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      mockSession(user);

      const res = await submit(
        submissionReq(challenge.id, "scesinoel{web1-deadbeef}"),
      );
      expect(res.status).toBe(409);
      expect(
        await prisma.submission.count({ where: { challengeId: challenge.id } }),
      ).toBe(0);
    });
  });

  describe("dynamic challenge with the toggle on", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    async function createReadyConfig(
      challengeId: string,
      flagContent: string | null,
    ) {
      return prisma.containerConfig.create({
        data: {
          challengeId,
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          flagContent,
          buildState: "READY",
          imageDigest: "sha256:abc123",
        },
      });
    }

    async function startTeamInstance(
      challengeId: string,
    ): Promise<Record<string, string>> {
      const name = "stub";
      const calls: string[] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          if (typeof init?.body === "string") calls.push(init.body);
          if (url.pathname.endsWith("/instances")) {
            return new Response(
              JSON.stringify({
                containerId: name,
                name,
                state: "RUNNING",
                routes: [
                  { containerPort: 80, hostPort: 24321, protocol: "tcp" },
                ],
              }),
              {
                status: 201,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          return new Response("not found", { status: 404 });
        },
      );
      const res = await startInstance(
        new Request(`http://localhost/api/challenges/${challengeId}/instance`, {
          method: "POST",
        }),
        params(challengeId),
      );
      expect(res.status).toBe(200);
      const create = calls
        .map((body) => JSON.parse(body) as { env?: Record<string, string> })
        .find((parsed) => parsed.env?.FLAG);
      vi.restoreAllMocks();
      expect(create).toBeDefined();
      return create!.env!;
    }

    it("injects content-prefixed per-team flag as env and persists it in TeamFlag", async () => {
      await withPrefix();
      const { user, team } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "unused-legacy",
        dynamicFlags: true,
      });
      await createReadyConfig(challenge.id, "myflag");
      mockSession(user);

      const env = await startTeamInstance(challenge.id);

      expect(env.FLAG).toMatch(/^scesinoel\{myflag-[a-f0-9]{16}\}$/);
      const row = await prisma.teamFlag.findUnique({
        where: {
          challengeId_teamId: { challengeId: challenge.id, teamId: team.id },
        },
      });
      expect(row?.flag).toBe(env.FLAG);

      const res = await submit(submissionReq(challenge.id, env.FLAG));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ correct: true, points: 100 });
    });

    it("issues a content-free per-team flag when flagContent is null", async () => {
      await withPrefix();
      const { user } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "unused-legacy",
        dynamicFlags: true,
      });
      await createReadyConfig(challenge.id, null);
      mockSession(user);

      const env = await startTeamInstance(challenge.id);

      expect(env.FLAG).toMatch(/^scesinoel\{[a-f0-9]{16}\}$/);
    });

    it("keeps the flag across restarts (no rotation)", async () => {
      await withPrefix();
      const { user } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "unused-legacy",
        dynamicFlags: true,
      });
      await createReadyConfig(challenge.id, "myflag");
      mockSession(user);

      const first = await startTeamInstance(challenge.id);
      await stopInstance(
        new Request(
          `http://localhost/api/challenges/${challenge.id}/instance`,
          { method: "DELETE" },
        ),
        params(challenge.id),
      );
      const second = await startTeamInstance(challenge.id);

      expect(second.FLAG).toBe(first.FLAG);
      expect(
        await prisma.teamFlag.count({ where: { challengeId: challenge.id } }),
      ).toBe(1);
    });
  });

  describe("dynamic challenge with the toggle off", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    async function createReadyConfig(
      challengeId: string,
      flagContent: string | null,
    ) {
      return prisma.containerConfig.create({
        data: {
          challengeId,
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          flagContent,
          buildState: "READY",
          imageDigest: "sha256:abc123",
        },
      });
    }

    async function startTeamInstance(
      challengeId: string,
    ): Promise<Record<string, string>> {
      const name = "stub";
      const calls: string[] = [];
      vi.spyOn(globalThis, "fetch").mockImplementation(
        async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          if (typeof init?.body === "string") calls.push(init.body);
          if (url.pathname.endsWith("/instances")) {
            return new Response(
              JSON.stringify({
                containerId: name,
                name,
                state: "RUNNING",
                routes: [
                  { containerPort: 80, hostPort: 24321, protocol: "tcp" },
                ],
              }),
              {
                status: 201,
                headers: { "Content-Type": "application/json" },
              },
            );
          }
          return new Response("not found", { status: 404 });
        },
      );
      const res = await startInstance(
        new Request(`http://localhost/api/challenges/${challengeId}/instance`, {
          method: "POST",
        }),
        params(challengeId),
      );
      expect(res.status).toBe(200);
      const create = calls
        .map((body) => JSON.parse(body) as { env?: Record<string, string> })
        .find((parsed) => parsed.env?.FLAG);
      vi.restoreAllMocks();
      expect(create).toBeDefined();
      return create!.env!;
    }

    it("injects the same global flag into every team's container", async () => {
      await withPrefix();
      const alice = await createUserWithTeam();
      const bob = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "unused-legacy",
        dynamicFlags: false,
      });
      await createReadyConfig(challenge.id, "myflag");

      mockSession(alice.user);
      const envA = await startTeamInstance(challenge.id);
      mockSession(bob.user);
      const envB = await startTeamInstance(challenge.id);

      expect(envA.FLAG).toBe("scesinoel{myflag}");
      expect(envB.FLAG).toBe("scesinoel{myflag}");
      expect(
        await prisma.teamFlag.count({ where: { challengeId: challenge.id } }),
      ).toBe(0);
    });

    it("validates the global flag for both teams", async () => {
      await withPrefix();
      const alice = await createUserWithTeam();
      const bob = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "unused-legacy",
        dynamicFlags: false,
      });
      await createReadyConfig(challenge.id, "myflag");

      mockSession(alice.user);
      await startTeamInstance(challenge.id);
      const resA = await submit(
        submissionReq(challenge.id, "scesinoel{myflag}"),
      );
      expect(resA.status).toBe(200);
      expect(await resA.json()).toMatchObject({ correct: true, points: 100 });

      mockSession(bob.user);
      await startTeamInstance(challenge.id);
      const resB = await submit(
        submissionReq(challenge.id, "scesinoel{myflag}"),
      );
      expect(resB.status).toBe(200);
      expect(await resB.json()).toMatchObject({ correct: true, points: 100 });
    });
  });

  describe("legacy instance flag before the toggle was enabled", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    async function seedLegacyInstance(challengeId: string, teamId: string) {
      const legacyFlag = `scesinoel{${teamId}-904032fdd8a0b05a}`;
      await prisma.challengeInstance.create({
        data: {
          challengeId,
          teamId,
          state: "RUNNING",
          flag: legacyFlag,
          containerId: `ctfrbt-${challengeId}-${teamId}`,
          imageDigest: "sha256:abc123",
          startCount: 1,
        },
      });
      return legacyFlag;
    }

    it("keeps validating the pre-fix instance flag", async () => {
      await withPrefix();
      const { user, team } = await createUserWithTeam();
      const challenge = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      await prisma.containerConfig.create({
        data: {
          challengeId: challenge.id,
          dockerfile: "FROM alpine:3.20\nEXPOSE 80\n",
          buildState: "READY",
          imageDigest: "sha256:abc123",
        },
      });
      const legacyFlag = await seedLegacyInstance(challenge.id, team.id);
      mockSession(user);

      const res = await submit(submissionReq(challenge.id, legacyFlag));
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ correct: true, points: 100 });
      expect(
        await prisma.teamFlag.count({ where: { challengeId: challenge.id } }),
      ).toBe(0);
    });
  });

  describe("player payload", () => {
    async function withPrefix() {
      await prisma.gameConfig.create({
        data: {
          startTime: new Date(Date.now() - 60_000),
          endTime: new Date(Date.now() + 3 * 3600_000),
          flagPrefix: "scesinoel",
        },
      });
    }

    it("leaks no flag values in the player payload", async () => {
      await withPrefix();
      const { user } = await createUserWithTeam();
      const toggled = await createChallenge({
        flag: "web1",
        dynamicFlags: true,
      });
      const legacy = await createChallenge({ flag: "flag{legacy-static}" });
      mockSession(user);
      invalidate(CACHE_KEYS.CHALLENGES);

      const res = await listChallenges();
      expect(res.status).toBe(200);
      const body = await res.json();
      const all = (
        Object.values(body.challengesByCategory) as Array<
          Array<{ id: string; dynamicFlags?: boolean }>
        >
      ).flat();
      expect(
        all.find((c) => c.id === toggled.id)?.dynamicFlags,
      ).toBeUndefined();
      expect(all.find((c) => c.id === legacy.id)?.dynamicFlags).toBeUndefined();
      expect(JSON.stringify(body)).not.toContain("web1");
      expect(JSON.stringify(body)).not.toContain("flag{legacy-static}");
    });
  });
});
