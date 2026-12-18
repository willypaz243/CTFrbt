// Creates the admin of a blank deployment and emails the credentials.
// Only for whoever runs the server, once the stack is online:
//   pnpm db:bootstrap <correo> [--alias <alias>] [--name <nombre>] [--resend]
// It puts the event in individual mode (refusing when activity blocks the
// switch) and creates the admin with a random temporary password, sent by
// SMTP (MAIL_*). When the delivery fails or SMTP is not configured, the
// password is printed once so the organizer never loses it.
//   --resend  regenerates the password and closes the admin's sessions
//             (for when the admin already exists but the email never
//             arrived). Without it, an existing admin is left untouched.
import bcrypt from "bcryptjs";
import { generateTempPassword } from "../src/lib/credential-email";
import {
  createMailTransport,
  mailSettings,
  sendCredentialEmail,
} from "../src/lib/mailer";
import {
  ALIAS_REGEX,
  NAME_MAX_LENGTH,
  isValidEmail,
} from "../src/lib/credentials-validation";
import { planSwitch, switchMode } from "../src/lib/event-mode-switch";
import { createAccount } from "../src/lib/participants";
import { Prisma, prisma } from "../src/lib/prisma";

const USAGE =
  "Uso: db:bootstrap <correo> [--alias <alias>] [--name <nombre>] [--resend]";

interface Options {
  email: string;
  alias: string;
  name: string;
  resend: boolean;
}

function parseArgs(args: string[]): { options?: Options; error?: string } {
  let email: string | undefined;
  let alias = "admin";
  let name = "Administrator";
  let resend = false;

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (arg === "--resend") {
      resend = true;
    } else if (arg === "--alias" || arg === "--name") {
      const value = args[i + 1];
      if (!value || value.startsWith("--")) {
        return { error: `Falta el valor de ${arg}` };
      }
      if (arg === "--alias") alias = value;
      else name = value;
      i += 1;
    } else if (arg.startsWith("--")) {
      return { error: `Opción desconocida: ${arg}` };
    } else if (email === undefined) {
      email = arg;
    } else {
      return { error: "Solo se acepta un email" };
    }
  }

  if (!email) return { error: "Falta el email del administrador" };
  const destination = email.trim();
  if (!isValidEmail(destination)) {
    return { error: `El email no es válido: ${destination}` };
  }
  if (!ALIAS_REGEX.test(alias)) {
    return {
      error:
        "El alias debe tener 3-32 caracteres: letras, números, guion bajo, punto o guion",
    };
  }
  const displayName = name.trim();
  if (!displayName || displayName.length > NAME_MAX_LENGTH) {
    return {
      error: `El nombre debe tener entre 1 y ${NAME_MAX_LENGTH} caracteres`,
    };
  }
  return { options: { email: destination, alias, name: displayName, resend } };
}

function printCredentials(alias: string, tempPassword: string): void {
  console.log("");
  console.log(`  Usuario:  ${alias}`);
  console.log(`  Password: ${tempPassword}`);
  console.log("");
  console.log(
    "Inicia sesión y cambia la password: escribe passwd en la consola.",
  );
}

/** The credentials leave by email; the terminal only sees them on failure. */
async function deliver(alias: string, email: string, tempPassword: string) {
  const settings = mailSettings();
  if (!settings) {
    console.warn(
      "SMTP no configurado (MAIL_HOST/MAIL_PORT/MAIL_FROM): el correo NO se envió.",
    );
    printCredentials(alias, tempPassword);
    return false;
  }
  const result = await sendCredentialEmail(
    createMailTransport(settings),
    settings.from,
    email,
    alias,
    tempPassword,
  );
  if (result.ok) {
    console.log(`Credenciales enviadas a ${email}.`);
    return true;
  }
  console.warn(`El correo a ${email} falló: ${result.error}`);
  printCredentials(alias, tempPassword);
  return false;
}

async function main(): Promise<number> {
  const parsed = parseArgs(process.argv.slice(2));
  if (!parsed.options) {
    console.error(parsed.error);
    console.error(USAGE);
    return 2;
  }
  const { email, alias, name, resend } = parsed.options;

  const database = new URL(process.env.DATABASE_URL ?? "");
  console.log(`Base de datos: ${database.host}${database.pathname}`);

  // ── 1. The alias must be free (or belong to an admin) ───
  const existing = await prisma.user.findUnique({
    where: { alias },
    select: { id: true, password: true, isAdmin: true },
  });
  if (existing && !existing.isAdmin) {
    console.error(
      `El alias @${alias} existe pero no es admin. No se cambió nada; elige otro con --alias.`,
    );
    return 1;
  }

  // ── 2. Individual mode ──────────────────────────────────
  const plan = await planSwitch("INDIVIDUAL");
  if (plan.from !== "INDIVIDUAL") {
    if (plan.blockers.length > 0) {
      console.error("No se puede pasar a modo individual:");
      plan.blockers.forEach((blocker) => console.error(`  - ${blocker}`));
      console.error("No se cambió nada.");
      return 1;
    }
    plan.steps.forEach((step) => console.log(`  - ${step}`));
    // Someone may have touched the database while the plan was read: the
    // switch checks everything again inside the transaction.
    const done = await switchMode("INDIVIDUAL");
    if (done.blockers.length > 0) {
      console.error("No se puede pasar a modo individual:");
      done.blockers.forEach((blocker) => console.error(`  - ${blocker}`));
      console.error("No se cambió nada.");
      return 1;
    }
    console.log("Modo del evento: individual.");
  } else {
    console.log("El evento ya está en modo individual.");
  }

  // ── 3. Admin account ────────────────────────────────────
  if (existing && !resend) {
    console.log(`El admin @${alias} ya existe. No se cambió nada.`);
    console.log(
      "Si el correo nunca llegó, repite con --resend: regenera la password y cierra sus sesiones.",
    );
    return 0;
  }

  const tempPassword = generateTempPassword();
  const hashedPassword = await bcrypt.hash(tempPassword, 12);

  if (existing) {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.id },
        data: { password: hashedPassword },
      });
      await tx.userSession.deleteMany({ where: { userId: existing.id } });
    });
    console.log(`Password de @${alias} regenerada y sesiones cerradas.`);
  } else {
    try {
      await createAccount({
        alias,
        name,
        password: hashedPassword,
        isAdmin: true,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        console.error(`El alias @${alias} ya existe.`);
        return 1;
      }
      throw error;
    }
    console.log(`Admin @${alias} creado.`);
  }

  // ── 4. Credentials by email ─────────────────────────────
  return (await deliver(alias, email, tempPassword)) ? 0 : 1;
}

main()
  .catch((error) => {
    console.error("No se pudo completar el bootstrap.");
    console.error(error instanceof Error ? error.message : error);
    return 1;
  })
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  });
