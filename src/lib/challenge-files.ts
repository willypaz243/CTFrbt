import { existsSync } from "fs";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import {
  sanitizeUploadName,
  uploadDirFor,
  type FileVisibility,
} from "@/lib/uploads";

/** Persisted `ChallengeFile` fields callers need after a store. */
export interface StoredChallengeFile {
  id: string;
  name: string;
  path: string;
  size: number;
  visibility: string;
}

/**
 * Stores uploaded files for a challenge: writes each one flat inside the
 * challenge's upload directory (collisions get a `-2`, `-3`, ... suffix on the
 * stored name, keeping the original name for display) and creates the matching
 * `ChallengeFile` row.
 *
 * @param challengeId - Challenge that owns the files.
 * @param uploads - Incoming uploads, keyed by their original file name.
 * @param visibility - Visibility stored for every file of the batch.
 * @returns The created rows, in upload order.
 */
export async function storeChallengeFiles(
  challengeId: string,
  uploads: File[],
  visibility: FileVisibility,
): Promise<StoredChallengeFile[]> {
  const dir = uploadDirFor(challengeId);
  await mkdir(dir, { recursive: true });

  const rows: StoredChallengeFile[] = [];
  for (const upload of uploads) {
    const cleanName = sanitizeUploadName(upload.name);
    let storedName = cleanName;
    const ext = path.extname(cleanName);
    const base = path.basename(cleanName, ext);
    let counter = 2;
    while (existsSync(path.join(dir, storedName))) {
      storedName = `${base}-${counter}${ext}`;
      counter += 1;
    }
    await writeFile(
      path.join(dir, storedName),
      Buffer.from(await upload.arrayBuffer()),
    );
    rows.push(
      await prisma.challengeFile.create({
        data: {
          name: upload.name,
          path: `uploads/${challengeId}/${storedName}`,
          size: upload.size,
          challengeId,
          visibility,
        },
      }),
    );
  }
  return rows;
}
