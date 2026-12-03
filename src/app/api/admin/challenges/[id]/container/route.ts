import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateDockerfile } from "@/lib/dockerfile";
import { isFlagContent } from "@/lib/team-flag";
import {
  deleteInstance,
  getBuild,
  probeInstance,
  startBuild,
} from "@/lib/orchestrator";
import { readFile } from "fs/promises";
import path from "path";
import { PUBLIC_DIR, storedFileName } from "@/lib/uploads";

interface ContainerConfigResponse {
  dockerfile: string;
  flagContent: string | null;
  ttlMinutes: number | null;
  buildState: string;
  buildId: string | null;
  imageDigest: string | null;
  buildLog: string | null;
  pendingState: string | null;
  pendingDigest: string | null;
  pendingLog: string | null;
  testContainerId: string | null;
  testState: string | null;
  testAccessUrl: string | null;
  testExpiresAt: string | null;
}

interface ChallengeFileInfo {
  id: string;
  name: string;
  path: string;
  size: number;
  storedName: string;
}

function toResponse(config: {
  dockerfile: string;
  flagContent: string | null;
  ttlMinutes: number | null;
  buildState: string;
  buildId: string | null;
  imageDigest: string | null;
  buildLog: string | null;
  pendingState: string | null;
  pendingDigest: string | null;
  pendingLog: string | null;
  testContainerId: string | null;
  testState: string | null;
  testAccessUrl: string | null;
  testExpiresAt: Date | null;
}): ContainerConfigResponse {
  return {
    dockerfile: config.dockerfile,
    flagContent: config.flagContent,
    ttlMinutes: config.ttlMinutes,
    buildState: config.buildState,
    buildId: config.buildId,
    imageDigest: config.imageDigest,
    buildLog: config.buildLog,
    pendingState: config.pendingState,
    pendingDigest: config.pendingDigest,
    pendingLog: config.pendingLog,
    testContainerId: config.testContainerId,
    testState: config.testState,
    testAccessUrl: config.testAccessUrl,
    testExpiresAt: config.testExpiresAt?.toISOString() ?? null,
  };
}

// PUT /api/admin/challenges/[id]/container — save the Dockerfile and kick off a build
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const challenge = await prisma.challenge.findUnique({ where: { id } });
  if (!challenge) {
    return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
  }

  let body: { dockerfile?: string; flagContent?: string | null };
  try {
    body = (await request.json()) as {
      dockerfile?: string;
      flagContent?: string | null;
    };
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  if (
    body.flagContent !== undefined &&
    body.flagContent !== null &&
    !isFlagContent(body.flagContent)
  ) {
    return NextResponse.json(
      {
        error:
          "flagContent must be letters, digits, - and _ (or null to clear)",
      },
      { status: 400 },
    );
  }

  const validation = validateDockerfile(body.dockerfile ?? "");
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.errors.join("; ") },
      { status: 400 },
    );
  }

  // Rolling rebuild (#4): if an image is already active (imageDigest),
  // keep it serving while the new build runs; only a first build moves
  // buildState out of READY.
  const previous = await prisma.containerConfig.findUnique({
    where: { challengeId: id },
  });
  const hasActiveImage = previous?.imageDigest != null;

  const flagContentData =
    body.flagContent !== undefined ? { flagContent: body.flagContent } : {};

  let config = await prisma.containerConfig.upsert({
    where: { challengeId: id },
    create: {
      challengeId: id,
      dockerfile: body.dockerfile as string,
      buildState: "QUEUED",
      ...flagContentData,
    },
    update: hasActiveImage
      ? {
          dockerfile: body.dockerfile as string,
          pendingState: "BUILDING",
          pendingDigest: null,
          pendingLog: null,
          ...flagContentData,
        }
      : {
          dockerfile: body.dockerfile as string,
          buildState: "QUEUED",
          buildId: null,
          buildLog: null,
          pendingState: null,
          pendingDigest: null,
          pendingLog: null,
          ...flagContentData,
        },
  });

  // Gather the challenge's uploaded files so the Dockerfile can COPY them.
  const fileRows = await prisma.challengeFile.findMany({
    where: { challengeId: id },
  });
  const buildFiles: Array<{ name: string; data: Buffer }> = [];
  for (const row of fileRows) {
    let data: Buffer;
    try {
      // row.path is stored relative to public/ (see the download route).
      data = await readFile(path.join(PUBLIC_DIR, row.path));
    } catch {
      config = await prisma.containerConfig.update({
        where: { challengeId: id },
        data: hasActiveImage
          ? {
              pendingState: "FAILED",
              pendingLog: `missing file on disk: ${row.name}`,
            }
          : {
              buildState: "FAILED",
              buildLog: `missing file on disk: ${row.name}`,
            },
      });
      return NextResponse.json(
        { config: toResponse(config), warnings: validation.warnings },
        { status: 500 },
      );
    }
    buildFiles.push({ name: storedFileName(row), data });
  }

  const started = await startBuild(
    body.dockerfile as string,
    `ctfrbt/${id}`,
    buildFiles,
  );
  if ("error" in started) {
    config = await prisma.containerConfig.update({
      where: { challengeId: id },
      data: hasActiveImage
        ? { pendingState: "FAILED", pendingLog: started.error }
        : { buildState: "FAILED", buildLog: started.error },
    });
    return NextResponse.json(
      { config: toResponse(config), warnings: validation.warnings },
      { status: 502 },
    );
  }

  config = await prisma.containerConfig.update({
    where: { challengeId: id },
    data: hasActiveImage
      ? { buildId: started.buildId }
      : { buildState: "BUILDING", buildId: started.buildId },
  });

  return NextResponse.json({
    config: toResponse(config),
    warnings: validation.warnings,
  });
}

// PATCH /api/admin/challenges/[id]/container — set/clear the instance TTL (#7)
// and/or the flag content (FIX-1.1) without touching the Dockerfile or
// triggering a build.
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const config = await prisma.containerConfig.findUnique({
    where: { challengeId: id },
  });
  if (!config) {
    return NextResponse.json(
      { error: "Challenge has no container config" },
      { status: 404 },
    );
  }

  let body: { ttlMinutes?: number | null; flagContent?: string | null };
  try {
    body = (await request.json()) as {
      ttlMinutes?: number | null;
      flagContent?: string | null;
    };
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Expected a JSON object" },
      { status: 400 },
    );
  }
  const { ttlMinutes, flagContent } = body;
  if (ttlMinutes === undefined && flagContent === undefined) {
    return NextResponse.json(
      { error: "ttlMinutes or flagContent is required" },
      { status: 400 },
    );
  }
  if (
    ttlMinutes !== undefined &&
    ttlMinutes !== null &&
    (!Number.isInteger(ttlMinutes) ||
      ttlMinutes <= 0 ||
      ttlMinutes > 2147483647)
  ) {
    return NextResponse.json(
      { error: "ttlMinutes must be a positive integer or null" },
      { status: 400 },
    );
  }
  if (flagContent !== undefined && flagContent !== null) {
    if (typeof flagContent !== "string" || !isFlagContent(flagContent)) {
      return NextResponse.json(
        {
          error:
            "flagContent must be letters, digits, - and _ (or null to clear)",
        },
        { status: 400 },
      );
    }
  }

  const data: { ttlMinutes?: number | null; flagContent?: string | null } = {};
  if (ttlMinutes !== undefined) data.ttlMinutes = ttlMinutes;
  if (flagContent !== undefined) data.flagContent = flagContent;

  const updated = await prisma.containerConfig.update({
    where: { challengeId: id },
    data,
  });

  return NextResponse.json({ config: toResponse(updated) });
}

// GET /api/admin/challenges/[id]/container — current config + build state
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const config = await prisma.containerConfig.findUnique({
    where: { challengeId: id },
  });
  if (!config) {
    return NextResponse.json(
      { error: "Challenge has no container config" },
      { status: 404 },
    );
  }

  // Refresh a non-terminal build from the orchestrator. While an image is
  // active, a failing build only marks the *pending* build — the old
  // image keeps serving (rolling rebuild, #4).
  if (
    config.buildId &&
    (config.buildState === "QUEUED" ||
      config.buildState === "BUILDING" ||
      config.pendingState === "BUILDING")
  ) {
    const result = await getBuild(config.buildId);
    if (result === null) {
      // The orchestrator lost track of the build (e.g. restarted).
      await prisma.containerConfig.update({
        where: { challengeId: id },
        data: config.imageDigest
          ? {
              pendingState: "FAILED",
              pendingLog: "build state lost (orchestrator restarted)",
            }
          : {
              buildState: "FAILED",
              buildLog: "build state lost (orchestrator restarted)",
            },
      });
    } else if (result.state === "READY") {
      // Al READY, imageDigest = pendingDigest: the new image becomes the
      // active one; running instances keep their own digest.
      await prisma.containerConfig.update({
        where: { challengeId: id },
        data: {
          buildState: "READY",
          imageDigest: result.digest,
          pendingDigest: result.digest,
          pendingState: null,
          pendingLog: null,
          buildLog: result.log.slice(-20_000),
        },
      });
    } else if (result.state === "FAILED") {
      await prisma.containerConfig.update({
        where: { challengeId: id },
        data: config.imageDigest
          ? {
              pendingState: "FAILED",
              pendingLog: result.log.slice(-20_000),
            }
          : {
              buildState: "FAILED",
              imageDigest: null,
              buildLog: result.log.slice(-20_000),
            },
      });
    }
  }

  // Reconcile the test instance: expired TTL, gone container, or exited.
  if (
    config.testContainerId &&
    (config.testState === "STARTING" ||
      config.testState === "RUNNING" ||
      config.testState === "EXITED")
  ) {
    const expired =
      config.testExpiresAt !== null && config.testExpiresAt < new Date();
    const probe = expired ? null : await probeInstance(config.testContainerId);
    const inst = probe?.kind === "found" ? probe.info : null;
    if (probe?.kind === "unreachable") {
      // No answer from the orchestrator: leave the test instance as it is.
    } else if (expired) {
      await deleteInstance(config.testContainerId);
      await prisma.containerConfig.update({
        where: { challengeId: id },
        data: {
          testState: "EXPIRED",
          testContainerId: null,
          testAccessUrl: null,
          testExpiresAt: null,
        },
      });
    } else if (inst === null || inst.state === "EXITED") {
      // Gone (or crashed): remove it — a test instance never lingers.
      if (inst) await deleteInstance(config.testContainerId);
      await prisma.containerConfig.update({
        where: { challengeId: id },
        data: {
          testState: "STOPPED",
          testContainerId: null,
          testAccessUrl: null,
          testExpiresAt: null,
        },
      });
    }
  }

  const fresh = await prisma.containerConfig.findUnique({
    where: { challengeId: id },
  });
  const fileRows = await prisma.challengeFile.findMany({
    where: { challengeId: id },
    orderBy: { name: "asc" },
  });
  const files: ChallengeFileInfo[] = fileRows.map((row) => ({
    id: row.id,
    name: row.name,
    path: row.path,
    size: row.size,
    storedName: storedFileName(row),
  }));
  return NextResponse.json({ config: toResponse(fresh!), files });
}
