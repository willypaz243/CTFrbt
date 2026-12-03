import { describe, expect, it } from "vitest";
import {
  MAX_DOCKERFILE_BYTES,
  validateCopySources,
  validateDockerfile,
} from "@/lib/dockerfile";

describe("validateDockerfile", () => {
  it("rejects an empty Dockerfile", () => {
    const result = validateDockerfile("");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("Dockerfile is empty");
  });

  it("rejects a Dockerfile without a FROM instruction", () => {
    const result = validateDockerfile("RUN echo hi\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "Dockerfile must contain a FROM instruction",
    );
  });

  it("rejects a Dockerfile over the size limit", () => {
    const big = `FROM alpine\n# ${"x".repeat(MAX_DOCKERFILE_BYTES)}`;
    const result = validateDockerfile(big);
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("Dockerfile exceeds 64 KB");
  });

  it("accepts a minimal valid Dockerfile", () => {
    const result = validateDockerfile(
      "FROM alpine:3.20\nEXPOSE 80\nRUN echo ok\n",
    );
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("rejects a Dockerfile without any EXPOSE", () => {
    const result = validateDockerfile("FROM alpine\nRUN echo ok\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "Dockerfile must declare exactly one EXPOSE port",
    );
  });

  it("rejects a Dockerfile with two EXPOSE instructions", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE 80\nEXPOSE 443\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "Dockerfile must declare exactly one EXPOSE port",
    );
  });

  it("rejects a single EXPOSE with multiple ports", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE 80 443\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain(
      "Dockerfile must declare exactly one EXPOSE port",
    );
  });

  it("rejects a non-numeric EXPOSE port", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE abc\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("EXPOSE port must be numeric");
  });

  it("rejects an out-of-range EXPOSE port", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE 99999\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("EXPOSE port must be between 1 and 65535");
  });

  it("rejects a non-TCP EXPOSE protocol", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE 80/udp\n");
    expect(result.ok).toBe(false);
    expect(result.errors).toContain("EXPOSE port must be TCP");
  });

  it("accepts an explicit /tcp protocol suffix", () => {
    const result = validateDockerfile("FROM alpine\nEXPOSE 8080/tcp\n");
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it("warns when the base image uses :latest", () => {
    const result = validateDockerfile("FROM nginx:latest\nEXPOSE 80\n");
    expect(result.ok).toBe(true);
    expect(result.warnings).toContain("base image uses the :latest tag");
  });

  it("warns when the container runs as root", () => {
    const result = validateDockerfile("FROM alpine\nUSER root\nEXPOSE 80\n");
    expect(result.ok).toBe(true);
    expect(result.warnings).toContain("container runs as root");
  });
});

describe("validateCopySources", () => {
  it("accepts a COPY of a file in the build context", () => {
    const result = validateCopySources(
      "FROM alpine:3.20\nEXPOSE 22\nCOPY entrypoint.sh /\n",
      ["entrypoint.sh"],
    );
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });

  it("names the source when the file is not in the build context", () => {
    const result = validateCopySources(
      "FROM alpine:3.20\nEXPOSE 22\nCOPY entrypoint.sh /\n",
      [],
    );
    expect(result.errors).toEqual([
      'Dockerfile copies "entrypoint.sh", which is not in the build context',
    ]);
  });

  it("reports each missing source once", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY app.sh /\nRUN x\nCOPY app.sh /tmp/\n",
      [],
    );
    expect(result.errors).toHaveLength(1);
  });

  it("accepts a ./ prefix on the source", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY ./app.sh /app/\n",
      ["app.sh"],
    );
    expect(result.errors).toHaveLength(0);
  });

  it("validates every source of a multi-source COPY, not the destination", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY a.sh missing.sh /app/\n",
      ["a.sh"],
    );
    expect(result.errors).toEqual([
      'Dockerfile copies "missing.sh", which is not in the build context',
    ]);
  });

  it("follows a line continuation", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY a.sh \\\n  b.sh \\\n  /app/\n",
      ["a.sh"],
    );
    expect(result.errors).toEqual([
      'Dockerfile copies "b.sh", which is not in the build context',
    ]);
  });

  it("accepts the JSON array form", () => {
    const result = validateCopySources(
      'FROM alpine\nEXPOSE 80\nCOPY ["a.sh", "gone.sh", "/app/"]\n',
      ["a.sh"],
    );
    expect(result.errors).toEqual([
      'Dockerfile copies "gone.sh", which is not in the build context',
    ]);
  });

  it("is case insensitive on the instruction", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\ncopy gone.sh /app/\nAdd other.sh /app/\n",
      [],
    );
    expect(result.errors).toHaveLength(2);
  });

  it("ignores flags such as --chown", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY --chown=1000:1000 app.sh /app/\n",
      ["app.sh"],
    );
    expect(result.errors).toHaveLength(0);
  });

  it("skips a --from stage source", () => {
    const result = validateCopySources(
      "FROM alpine AS build\nEXPOSE 80\nFROM alpine\nCOPY --from=build /app /app\n",
      [],
    );
    expect(result.errors).toHaveLength(0);
  });

  it("skips a remote ADD url", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nADD https://example.com/x.tar.gz /app/\n",
      [],
    );
    expect(result.errors).toHaveLength(0);
  });

  it("skips the whole-context copy and commented lines", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\n# COPY gone.sh /app/\nCOPY . /app\n",
      ["app.sh"],
    );
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toEqual([
      'build context file "app.sh" is not copied by the Dockerfile',
    ]);
  });

  it("warns about context files the Dockerfile does not copy", () => {
    const result = validateCopySources(
      "FROM alpine\nEXPOSE 80\nCOPY app.sh /app/\n",
      ["app.sh", "extra.bin"],
    );
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toEqual([
      'build context file "extra.bin" is not copied by the Dockerfile',
    ]);
  });

  it("says nothing when the Dockerfile has no COPY", () => {
    const result = validateCopySources("FROM alpine\nEXPOSE 80\n", []);
    expect(result.errors).toHaveLength(0);
    expect(result.warnings).toHaveLength(0);
  });
});
