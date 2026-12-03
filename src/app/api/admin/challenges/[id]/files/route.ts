import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { storeChallengeFiles } from "@/lib/challenge-files";
import { prisma } from "@/lib/prisma";
import { invalidate, CACHE_KEYS } from "@/lib/cache";
import {
  checkUploadLimits,
  fileToInfo,
  parseFileVisibility,
  type ChallengeFileInfo,
} from "@/lib/uploads";

// GET /api/admin/challenges/[id]/files — list the challenge's files
// (?visibility=ATTACHMENT|BUILD narrows the list to one panel)
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const requested = new URL(request.url).searchParams.get("visibility");
  const visibility =
    requested === null ? undefined : parseFileVisibility(requested);
  if (visibility === null) {
    return NextResponse.json(
      { error: "visibility must be ATTACHMENT or BUILD" },
      { status: 400 },
    );
  }

  const challenge = await prisma.challenge.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!challenge) {
    return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
  }

  const files = await prisma.challengeFile.findMany({
    where: { challengeId: id, ...(visibility && { visibility }) },
    orderBy: { name: "asc" },
  });
  return NextResponse.json({ files: files.map(fileToInfo) });
}

// POST /api/admin/challenges/[id]/files — upload one or more files
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const challenge = await prisma.challenge.findUnique({
    where: { id },
    select: { id: true },
  });
  if (!challenge) {
    return NextResponse.json({ error: "Challenge not found" }, { status: 404 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "multipart form required" },
      { status: 400 },
    );
  }
  const uploads = (form.getAll("file") as Array<File | string>).filter(
    (f): f is File => f instanceof File,
  );
  if (uploads.length === 0) {
    return NextResponse.json({ error: "file is required" }, { status: 400 });
  }

  const visibility = parseFileVisibility(form.get("purpose"));
  if (!visibility) {
    return NextResponse.json(
      { error: "purpose must be ATTACHMENT or BUILD" },
      { status: 400 },
    );
  }

  const existing = await prisma.challengeFile.findMany({
    where: { challengeId: id },
    select: { size: true },
  });
  const existingTotal = existing.reduce((sum, f) => sum + f.size, 0);
  const limitError = checkUploadLimits(uploads, existing.length, existingTotal);
  if (limitError) {
    return NextResponse.json({ error: limitError }, { status: 400 });
  }

  let files: ChallengeFileInfo[];
  try {
    const rows = await storeChallengeFiles(id, uploads, visibility);
    files = rows.map(fileToInfo);
  } catch (uploadError) {
    console.error("Challenge file upload error:", uploadError);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }

  invalidate(CACHE_KEYS.CHALLENGES);
  return NextResponse.json({ files }, { status: 201 });
}
