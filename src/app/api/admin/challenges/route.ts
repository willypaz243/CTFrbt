import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { storeChallengeFiles } from "@/lib/challenge-files";
import { prisma } from "@/lib/prisma";
import { invalidate, CACHE_KEYS } from "@/lib/cache";
import { isValidChallengeLink, isValidPoints } from "@/lib/validation";
import { rm } from "fs/promises";
import {
  checkUploadLimits,
  fileToInfo,
  parseFileVisibility,
  uploadDirFor,
  type FileVisibility,
} from "@/lib/uploads";
import { isFlagContent } from "@/lib/team-flag";

// GET /api/admin/challenges — List all challenges (admin)
export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const challenges = await prisma.challenge.findMany({
    include: {
      flags: true,
      files: true,
      hints: true,
      unlockConditions: true,
      containerConfig: true,
      _count: {
        select: { submissions: { where: { isCorrect: true } } },
      },
    },
    orderBy: [{ category: "asc" }, { createdAt: "asc" }],
  });

  return NextResponse.json({
    challenges: challenges.map((challenge) => ({
      ...challenge,
      files: challenge.files.map(fileToInfo),
    })),
  });
}

interface ChallengeCreateInput {
  title?: string;
  description?: string;
  points?: number;
  flag?: string;
  multipleFlags?: boolean;
  dynamicFlags?: boolean;
  category?: string;
  difficulty?: string;
  isActive?: boolean;
  isLocked?: boolean;
  link?: string;
  solveExplanation?: string;
  flags?: Array<{ flag: string; points: number }>;
  hints?: Array<{ content: string; cost: number }>;
  mode?: string;
}

// POST /api/admin/challenges — Create a new challenge
export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    const isMultipart = contentType.includes("multipart/form-data");

    let body: ChallengeCreateInput;
    let uploads: File[] = [];
    let fileVisibility: FileVisibility = "ATTACHMENT";

    if (isMultipart) {
      const form = await request.formData();
      const field = (k: string): string | undefined => {
        const v = form.get(k);
        return typeof v === "string" && v.length > 0 ? v : undefined;
      };
      const pointsRaw = field("points");
      body = {
        title: field("title"),
        description: field("description"),
        points: pointsRaw !== undefined ? Number(pointsRaw) : undefined,
        flag: field("flag"),
        category: field("category"),
        difficulty: field("difficulty"),
        link: field("link"),
        dynamicFlags: form.get("dynamicFlags") === "true",
        mode: field("mode"),
      };
      uploads = (form.getAll("file") as Array<File | string>).filter(
        (f): f is File => f instanceof File,
      );
      const purpose = parseFileVisibility(form.get("purpose"));
      if (!purpose) {
        return NextResponse.json(
          { error: "purpose must be ATTACHMENT or BUILD" },
          { status: 400 },
        );
      }
      fileVisibility = purpose;
      const hintsRaw = form.get("hints");
      if (typeof hintsRaw === "string" && hintsRaw.length > 0) {
        try {
          const parsed = JSON.parse(hintsRaw);
          if (
            !Array.isArray(parsed) ||
            !parsed.every(
              (h) =>
                typeof h === "object" &&
                h !== null &&
                typeof (h as { content?: unknown }).content === "string" &&
                typeof (h as { cost?: unknown }).cost === "number",
            )
          ) {
            return NextResponse.json(
              { error: "hints must be an array of { content, cost }" },
              { status: 400 },
            );
          }
          body.hints = parsed as Array<{ content: string; cost: number }>;
        } catch {
          return NextResponse.json(
            { error: "hints must be valid JSON" },
            { status: 400 },
          );
        }
      }
    } else {
      body = (await request.json()) as ChallengeCreateInput;
    }

    const {
      title,
      description,
      points,
      flag,
      multipleFlags,
      dynamicFlags,
      mode,
      category,
      difficulty,
      isActive,
      isLocked,
      link,
      solveExplanation,
      flags,
      hints,
    } = body;

    if (
      !title ||
      !description ||
      points === undefined ||
      !category ||
      !difficulty
    ) {
      return NextResponse.json(
        {
          error:
            "title, description, points, category, and difficulty are required",
        },
        { status: 400 },
      );
    }

    if (!isValidPoints(points)) {
      return NextResponse.json(
        { error: "points must be a non-negative integer" },
        { status: 400 },
      );
    }

    if (
      (flags?.length &&
        !flags.every((f: { points: unknown }) => isValidPoints(f.points))) ||
      (hints?.length &&
        !hints.every((h: { cost: unknown }) => isValidPoints(h.cost)))
    ) {
      return NextResponse.json(
        { error: "flag points and hint costs must be non-negative integers" },
        { status: 400 },
      );
    }

    if (!isValidChallengeLink(link)) {
      return NextResponse.json(
        { error: "link must be an http(s) URL" },
        { status: 400 },
      );
    }

    if (dynamicFlags !== undefined && typeof dynamicFlags !== "boolean") {
      return NextResponse.json(
        { error: "dynamicFlags must be a boolean" },
        { status: 400 },
      );
    }

    if (dynamicFlags) {
      if (multipleFlags) {
        return NextResponse.json(
          { error: "dynamicFlags cannot be used with multipleFlags" },
          { status: 400 },
        );
      }
      if (mode !== "dynamic") {
        return NextResponse.json(
          {
            error: "dynamicFlags is only available on dynamic challenges",
          },
          { status: 400 },
        );
      }
      if (flag && !isFlagContent(flag)) {
        return NextResponse.json(
          {
            error:
              "dynamicFlags requires the flag to be content: letters, digits, - and _",
          },
          { status: 400 },
        );
      }
    }

    const challenge = await prisma.challenge.create({
      data: {
        title,
        description,
        points: Number(points),
        flag: multipleFlags ? null : flag,
        multipleFlags: Boolean(multipleFlags),
        dynamicFlags: Boolean(dynamicFlags),
        category,
        difficulty,
        isActive: isActive !== false,
        isLocked: Boolean(isLocked),
        link: link || null,
        solveExplanation: solveExplanation || null,
        flags:
          multipleFlags && flags?.length
            ? {
                create: flags.map((f: { flag: string; points: number }) => ({
                  flag: f.flag,
                  points: Number(f.points),
                })),
              }
            : undefined,
        hints: hints?.length
          ? {
              create: hints.map((h: { content: string; cost: number }) => ({
                content: h.content,
                cost: Number(h.cost),
              })),
            }
          : undefined,
      },
      include: { flags: true, hints: true },
    });

    if (uploads.length > 0) {
      const limitError = checkUploadLimits(uploads, 0, 0);
      if (limitError) {
        await prisma.challenge.delete({ where: { id: challenge.id } });
        return NextResponse.json({ error: limitError }, { status: 400 });
      }

      try {
        await storeChallengeFiles(challenge.id, uploads, fileVisibility);
      } catch (uploadError) {
        await prisma.challenge
          .delete({ where: { id: challenge.id } })
          .catch(() => {});
        await rm(uploadDirFor(challenge.id), {
          recursive: true,
          force: true,
        }).catch(() => {});
        console.error("Challenge file upload error:", uploadError);
        return NextResponse.json(
          { error: "Internal server error" },
          { status: 500 },
        );
      }
    }

    invalidate(CACHE_KEYS.CHALLENGES);
    return NextResponse.json({ challenge }, { status: 201 });
  } catch (error) {
    console.error("Challenge creation error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
