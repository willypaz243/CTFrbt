// Relative imports: scripts/plazas-import.ts runs this file outside Next.
import { createHash } from "node:crypto";
import AdmZip from "adm-zip";

/**
 * Reads a package made by the SCESI Noel generator (`exportar`): one seat
 * ("plaza") per participant, each with its own flag and files per challenge.
 * The checks mirror the generator's `comprobar`, so a package that passes
 * there passes here. Error messages never contain a flag.
 */

export const PACKAGE_FORMAT = "scesinoel-generador/1";
const MANIFEST = "manifiesto.json";
const PREFIX_RE = /^[A-Za-z0-9_]{1,32}$/;
const SYMLINK = 0o120000;
const FILE_TYPE_MASK = 0o170000;

export class PlazaPackageError extends Error {
  constructor(reason: string) {
    super(`Paquete no válido: ${reason}`);
    this.name = "PlazaPackageError";
  }
}

export type ChallengeKind = "artifact" | "service";

export interface PackageChallenge {
  id: string;
  kind: ChallengeKind;
  title: string;
  description: string;
  category: string;
  difficulty: string;
  points: number;
}

export interface PackageFile {
  name: string;
  size: number;
  sha256: string;
  data: Buffer;
}

export interface PackageAssignment {
  plaza: number;
  challengeId: string;
  flag: string;
  files: PackageFile[];
}

export interface PlazaPackage {
  prefix: string;
  plazas: number[];
  challenges: PackageChallenge[];
  assignments: PackageAssignment[];
}

function fail(reason: string): never {
  throw new PlazaPackageError(reason);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Relative POSIX path with no `..`, no empty parts and nothing to normalize. */
function isSafePath(name: string): boolean {
  if (!name || name.includes("\\") || name.startsWith("/")) return false;
  return name
    .split("/")
    .every((part) => part !== "" && part !== "." && part !== "..");
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function readChallenge(raw: unknown): PackageChallenge {
  if (!isRecord(raw) || !isText(raw.id)) fail("un reto no tiene identificador");
  const id = raw.id;
  if (raw.tipo !== "artifact" && raw.tipo !== "service") {
    fail(`el reto ${id} tiene un tipo desconocido`);
  }
  for (const field of ["titulo", "descripcion", "categoria", "dificultad"]) {
    if (!isText(raw[field])) fail(`al reto ${id} le falta ${field}`);
  }
  // Only a number, or text with a number: Number() would also take true or [500].
  const points =
    typeof raw.puntos === "number"
      ? raw.puntos
      : isText(raw.puntos)
        ? Number(raw.puntos)
        : NaN;
  if (!Number.isInteger(points) || points < 0) {
    fail(`el reto ${id} no tiene puntos válidos`);
  }
  return {
    id,
    kind: raw.tipo,
    title: (raw.titulo as string).trim(),
    description: raw.descripcion as string,
    category: (raw.categoria as string).trim(),
    difficulty: (raw.dificultad as string).trim(),
    points,
  };
}

/**
 * Checks a generator package and returns its contents.
 *
 * @param zipData - The package bytes.
 * @throws {PlazaPackageError} When any check fails; nothing partial is returned.
 */
export function readPlazaPackage(zipData: Buffer): PlazaPackage {
  let entries: AdmZip.IZipEntry[];
  try {
    // adm-zip adds "temporary" folder entries for paths; they are not in the file.
    entries = new AdmZip(zipData)
      .getEntries()
      .filter((entry) => !(entry as { temporary?: boolean }).temporary);
  } catch {
    fail("no es un ZIP legible");
  }

  const names = entries.map((entry) => entry.entryName);
  if (new Set(names).size !== names.length) fail("tiene nombres repetidos");
  if (!names.every(isSafePath)) fail("tiene rutas que salen de su carpeta");
  if (
    entries.some(
      (entry) =>
        entry.isDirectory ||
        ((entry.header.attr >>> 16) & FILE_TYPE_MASK) === SYMLINK,
    )
  ) {
    fail("tiene carpetas o enlaces");
  }
  const byName = new Map(entries.map((entry) => [entry.entryName, entry]));
  const read = (name: string): Buffer => {
    try {
      return byName.get(name)!.getData();
    } catch {
      fail(`no se pudo leer ${name}`);
    }
  };

  let manifest: unknown;
  try {
    manifest = byName.has(MANIFEST)
      ? JSON.parse(read(MANIFEST).toString("utf8"))
      : undefined;
  } catch {
    manifest = undefined;
  }
  if (manifest === undefined) fail("falta el manifiesto o está dañado");
  if (!isRecord(manifest) || manifest.formato !== PACKAGE_FORMAT) {
    fail(`el formato no es ${PACKAGE_FORMAT}`);
  }

  const prefix = manifest.prefijo;
  if (typeof prefix !== "string" || !PREFIX_RE.test(prefix)) {
    fail("el prefijo no es válido");
  }
  const flagRe = new RegExp(`^${prefix}\\{[0-9a-f]{32}\\}$`);

  const plazas = manifest.plazas;
  if (
    !Array.isArray(plazas) ||
    plazas.length === 0 ||
    !plazas.every((p) => Number.isSafeInteger(p) && p > 0) ||
    new Set(plazas).size !== plazas.length
  ) {
    fail("la lista de plazas no es válida");
  }
  const plazaSet = new Set<number>(plazas);

  if (!Array.isArray(manifest.retos) || manifest.retos.length === 0) {
    fail("no trae retos");
  }
  const challenges = new Map<string, PackageChallenge>();
  for (const raw of manifest.retos) {
    const challenge = readChallenge(raw);
    if (challenges.has(challenge.id)) {
      fail(`el reto ${challenge.id} aparece dos veces`);
    }
    challenges.set(challenge.id, challenge);
  }

  const rows = manifest.asignaciones ?? [];
  if (!Array.isArray(rows)) fail("las asignaciones no son una lista");
  const seen = new Set<string>();
  const flags = new Set<string>();
  const expected = new Set([MANIFEST]);
  const assignments: PackageAssignment[] = [];
  for (const row of rows) {
    if (!isRecord(row)) fail("una asignación está dañada");
    const plaza = row.plaza as number;
    const challenge = challenges.get(row.reto as string);
    if (!plazaSet.has(plaza) || !challenge) {
      fail("una asignación no corresponde a ninguna plaza o reto");
    }
    const key = `${plaza}/${challenge.id}`;
    if (seen.has(key)) {
      fail(`el reto ${challenge.id} se asigna dos veces a la plaza ${plaza}`);
    }
    seen.add(key);

    const flag = row.flag;
    if (typeof flag !== "string" || !flagRe.test(flag)) {
      fail(`una flag del reto ${challenge.id} no tiene el formato del evento`);
    }
    if (flags.has(flag))
      fail(`una flag del reto ${challenge.id} está repetida`);
    flags.add(flag);

    const rawFiles = row.archivos;
    if (
      !Array.isArray(rawFiles) ||
      (challenge.kind === "artifact") !== rawFiles.length > 0
    ) {
      fail(
        `la plaza ${plaza} del reto ${challenge.id} no tiene los archivos esperados`,
      );
    }
    const files: PackageFile[] = [];
    for (const rawFile of rawFiles) {
      const name = isRecord(rawFile) ? rawFile.nombre : undefined;
      const path = isRecord(rawFile) ? rawFile.ruta : undefined;
      const folder = `plazas/p${String(plaza).padStart(4, "0")}/${challenge.id}`;
      if (
        typeof name !== "string" ||
        name.includes("/") ||
        !isSafePath(name) ||
        path !== `${folder}/${name}`
      ) {
        fail(`un archivo de la plaza ${plaza} tiene una ruta inesperada`);
      }
      if (name.includes(flag))
        fail("una flag aparece en el nombre de un archivo");
      if (!byName.has(path)) {
        fail(`falta un archivo de la plaza ${plaza} del reto ${challenge.id}`);
      }
      const data = read(path);
      const sha256 = createHash("sha256").update(data).digest("hex");
      if (data.length !== rawFile!.tamano || sha256 !== rawFile!.sha256) {
        fail(
          `un archivo de la plaza ${plaza} del reto ${challenge.id} está dañado`,
        );
      }
      expected.add(path);
      files.push({ name, size: data.length, sha256, data });
    }
    assignments.push({ plaza, challengeId: challenge.id, flag, files });
  }

  if (seen.size !== plazaSet.size * challenges.size) {
    fail("hay plazas sin alguno de los retos");
  }
  if (names.length !== expected.size || !names.every((n) => expected.has(n))) {
    fail("trae archivos que el manifiesto no menciona");
  }

  return {
    prefix,
    plazas: [...plazaSet].sort((a, b) => a - b),
    challenges: [...challenges.values()],
    assignments,
  };
}
