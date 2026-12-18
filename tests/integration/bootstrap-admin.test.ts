import { execFile } from "node:child_process";
import { promisify } from "node:util";
import bcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { prisma } from "../helpers/db";
import { createUser, setGameConfig } from "../helpers/factories";

const run = promisify(execFile);

/**
 * Runs the script as the operator would. Prisma loads the repo `.env` on
 * import (dev mailpit config), but only for variables that are missing —
 * an empty MAIL_HOST wins and forces the "SMTP no configurado" path, so
 * the credentials come back printed, never emailed.
 */
async function command(...args: string[]) {
  const env = { ...process.env, MAIL_HOST: "" };
  try {
    const { stdout, stderr } = await run(
      process.execPath,
      ["--import", "tsx", "scripts/bootstrap-admin.ts", ...args],
      { env },
    );
    return { stdout, stderr, code: 0 };
  } catch (error) {
    const failure = error as {
      code?: number;
      stdout?: string;
      stderr?: string;
    };
    return {
      stdout: failure.stdout ?? "",
      stderr: failure.stderr ?? "",
      code: failure.code ?? 1,
    };
  }
}

/** The temp password the script prints when the email cannot be delivered. */
function printedPassword(stdout: string): string {
  const match = stdout.match(/Password:\s+(\S+)/);
  if (!match) throw new Error(`No password in output:\n${stdout}`);
  return match[1];
}

describe("bootstrap-admin command", () => {
  it("creates the admin and switches to individual; with no SMTP the credentials are printed and the exit is 1", async () => {
    const out = await command("organizer@ctf.dev");
    // The account is fine, but the email never left: exit 1 + printed
    // credentials so the organizer can deliver them by hand.
    expect(out.code).toBe(1);
    expect(out.stdout).toContain("Modo del evento: individual.");
    expect(out.stdout).toContain("Admin @admin creado.");
    expect(out.stderr).toContain("SMTP no configurado");

    const settings = await prisma.eventSettings.findUnique({
      where: { id: 1 },
    });
    expect(settings?.mode).toBe("INDIVIDUAL");

    const admin = await prisma.user.findUnique({ where: { alias: "admin" } });
    expect(admin).not.toBeNull();
    expect(admin?.isAdmin).toBe(true);
    expect(admin?.teamId).toBeNull();
    // Admins do not compete: individual mode must not give them a unit.
    expect(await prisma.team.count()).toBe(0);
    expect(
      await bcrypt.compare(printedPassword(out.stdout), admin?.password ?? ""),
    ).toBe(true);

    const modeLog = await prisma.activityLog.findFirst({
      where: { type: "EVENT_MODE_CHANGED" },
    });
    expect(modeLog).not.toBeNull();
  });

  it("rejects invalid arguments without touching anything", async () => {
    const noEmail = await command();
    expect(noEmail.code).toBe(2);
    expect(noEmail.stderr).toContain("Uso: db:bootstrap");

    const badEmail = await command("no-es-email");
    expect(badEmail.code).toBe(2);

    const badAlias = await command("ok@ctf.dev", "--alias", "ab");
    expect(badAlias.code).toBe(2);

    const unknown = await command("ok@ctf.dev", "--force");
    expect(unknown.code).toBe(2);

    expect(await prisma.user.count()).toBe(0);
    const settings = await prisma.eventSettings.findUnique({
      where: { id: 1 },
    });
    expect(settings?.mode).toBe("TEAMS");
  });

  it("leaves an existing admin untouched and points at --resend", async () => {
    await command("organizer@ctf.dev");
    const before = await prisma.user.findUniqueOrThrow({
      where: { alias: "admin" },
    });

    const second = await command("otro@ctf.dev");
    expect(second.code).toBe(0);
    expect(second.stdout).toContain("El admin @admin ya existe.");
    expect(second.stdout).toContain("--resend");
    // Nothing new is generated: no second password is printed.
    expect(second.stdout).not.toContain("Password:");

    const after = await prisma.user.findUniqueOrThrow({
      where: { alias: "admin" },
    });
    expect(after.password).toBe(before.password);
  });

  it("--resend regenerates the password and closes the sessions", async () => {
    const first = await command("organizer@ctf.dev");
    const oldPassword = printedPassword(first.stdout);
    const admin = await prisma.user.findUniqueOrThrow({
      where: { alias: "admin" },
    });
    await prisma.userSession.create({
      data: {
        userId: admin.id,
        sessionToken: "session-before-resend",
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });

    const resend = await command("organizer@ctf.dev", "--resend");
    expect(resend.code).toBe(1); // regenerated, but no SMTP to email it
    expect(resend.stdout).toContain("regenerada y sesiones cerradas");

    const newPassword = printedPassword(resend.stdout);
    expect(newPassword).not.toBe(oldPassword);
    const updated = await prisma.user.findUniqueOrThrow({
      where: { alias: "admin" },
    });
    expect(await bcrypt.compare(newPassword, updated.password)).toBe(true);
    expect(await bcrypt.compare(oldPassword, updated.password)).toBe(false);
    expect(
      await prisma.userSession.count({ where: { userId: admin.id } }),
    ).toBe(0);
  });

  it("refuses an alias that belongs to a non-admin and changes nothing", async () => {
    await createUser({ alias: "admin" });

    const out = await command("organizer@ctf.dev");
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("no es admin");

    const settings = await prisma.eventSettings.findUnique({
      where: { id: 1 },
    });
    expect(settings?.mode).toBe("TEAMS");
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.team.count()).toBe(0);
  });

  it("aborts when the mode switch is blocked by a started game", async () => {
    await setGameConfig(new Date(Date.now() - 24 * 3_600_000));

    const out = await command("organizer@ctf.dev");
    expect(out.code).toBe(1);
    expect(out.stderr).toContain("No se puede pasar a modo individual");
    expect(out.stderr).toContain("El evento ya empezó");

    const settings = await prisma.eventSettings.findUnique({
      where: { id: 1 },
    });
    expect(settings?.mode).toBe("TEAMS");
    expect(await prisma.user.count()).toBe(0);
  });

  it("honors --alias and --name", async () => {
    const out = await command(
      "organizer@ctf.dev",
      "--alias",
      "root.admin",
      "--name",
      "Raíz",
    );
    expect(out.code).toBe(1); // created, but no SMTP to email it

    const admin = await prisma.user.findUnique({
      where: { alias: "root.admin" },
    });
    expect(admin?.isAdmin).toBe(true);
    expect(admin?.name).toBe("Raíz");
  });
});
