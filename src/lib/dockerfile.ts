/**
 * Dockerfile validation for dynamic challenges. Runs in the admin API
 * route, not in the orchestrator: the orchestrator only builds.
 */

export const MAX_DOCKERFILE_BYTES = 64 * 1024;

export interface DockerfileValidation {
  ok: boolean;
  errors: string[];
  warnings: string[];
}

export function validateDockerfile(content: string): DockerfileValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!content.trim()) {
    errors.push("Dockerfile is empty");
    return { ok: false, errors, warnings };
  }

  if (Buffer.byteLength(content, "utf8") > MAX_DOCKERFILE_BYTES) {
    errors.push("Dockerfile exceeds 64 KB");
  }
  if (!/^\s*FROM\s+\S+/im.test(content)) {
    errors.push("Dockerfile must contain a FROM instruction");
  }
  if (/\bFROM\s+\S+:latest\b/im.test(content)) {
    warnings.push("base image uses the :latest tag");
  }
  if (/^\s*USER\s+root\s*$/im.test(content)) {
    warnings.push("container runs as root");
  }

  // One port per instance (#16): the challenge must expose exactly one
  // TCP port; it is published on a random host port at start time.
  const exposePorts: string[] = [];
  for (const line of content.split("\n")) {
    const match = line.match(/^\s*EXPOSE\s+(.+)$/im);
    if (match) exposePorts.push(...match[1].trim().split(/\s+/));
  }
  if (exposePorts.length !== 1) {
    errors.push("Dockerfile must declare exactly one EXPOSE port");
  } else {
    const [rawPort, protocol] = exposePorts[0].split("/");
    if (!/^\d+$/.test(rawPort ?? "")) {
      errors.push("EXPOSE port must be numeric");
    } else if (Number(rawPort) < 1 || Number(rawPort) > 65535) {
      errors.push("EXPOSE port must be between 1 and 65535");
    }
    if (protocol !== undefined && protocol !== "tcp") {
      errors.push("EXPOSE port must be TCP");
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

/**
 * Sources of the local `COPY`/`ADD` instructions of a Dockerfile, relative to
 * the build context root.
 *
 * Line continuations are joined, comments and JSON-array forms handled, and
 * sources that do not come from the context are skipped: `--from=` stages,
 * remote `ADD http(s)://` urls, and the whole-context `COPY .`.
 *
 * @param content - Dockerfile text.
 * @returns Normalized source paths, in the order they appear.
 */
function copySources(content: string): string[] {
  const sources: string[] = [];
  for (const line of content.replace(/\\\r?\n/g, " ").split("\n")) {
    if (/^\s*#/.test(line)) continue;
    const args = line.match(/^\s*(?:COPY|ADD)\b(.*)$/i)?.[1]?.trim();
    if (!args) continue;
    if (args.startsWith("[")) {
      try {
        const parts = JSON.parse(args) as unknown;
        if (Array.isArray(parts) && parts.length >= 2)
          sources.push(...parts.slice(0, -1).map(String));
      } catch {
        // Malformed JSON: the builder reports it, nothing to cross-check.
      }
      continue;
    }
    const tokens = args.split(/\s+/);
    if (tokens.some((token) => /^--from=/i.test(token))) continue;
    const paths = tokens.filter((token) => !token.startsWith("--"));
    if (/^https?:\/\//i.test(paths[0] ?? "")) continue;
    if (paths.length < 2) continue;
    sources.push(...paths.slice(0, -1));
  }
  return sources
    .map((source) => source.replace(/^['"]|['"]$/g, "").replace(/^\.?\//, ""))
    .filter((source) => source !== "" && source !== "." && source !== "..");
}

/**
 * Cross-checks the Dockerfile's local `COPY`/`ADD` sources against the files
 * that are actually sent as the build context, so a missing file fails when
 * the Dockerfile is saved instead of in the builder log.
 *
 * @param content - Dockerfile text.
 * @param contextFiles - Flat names of the challenge's `BUILD` files.
 * @returns `errors` for sources absent from the context, `warnings` for
 *   context files no instruction copies.
 */
export function validateCopySources(
  content: string,
  contextFiles: string[],
): { errors: string[]; warnings: string[] } {
  const available = new Set(contextFiles);
  const copied = new Set<string>();
  const errors: string[] = [];
  for (const source of copySources(content)) {
    if (available.has(source)) {
      copied.add(source);
      continue;
    }
    const message = `Dockerfile copies "${source}", which is not in the build context`;
    if (!errors.includes(message)) errors.push(message);
  }
  const warnings = contextFiles
    .filter((name) => !copied.has(name))
    .map(
      (name) => `build context file "${name}" is not copied by the Dockerfile`,
    );
  return { errors, warnings };
}
