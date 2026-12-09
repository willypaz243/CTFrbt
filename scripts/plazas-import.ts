// Imports a package made by the SCESI Noel generator. Only for whoever runs
// the server:
//   pnpm plazas:import paquete.zip            check it and show what it does
//   pnpm plazas:import paquete.zip --apply    import it
// It never prints a flag.
import { readFile } from "node:fs/promises";
import { PlazaPackageError, readPlazaPackage } from "../src/lib/plaza-package";
import {
  applyImport,
  planImport,
  plazasDir,
  type ImportPlan,
} from "../src/lib/plazas";
import { prisma } from "../src/lib/prisma";

function blocked(plan: ImportPlan): boolean {
  if (plan.blockers.length === 0) return false;
  console.error("No se puede importar:");
  plan.blockers.forEach((blocker) => console.error(`  - ${blocker}`));
  console.error("No se cambió nada.");
  return true;
}

function show(plan: ImportPlan) {
  if (plan.newChallenges.length > 0) {
    console.log(
      `  - Retos nuevos, ocultos hasta que los actives: ${plan.newChallenges.join(", ")}`,
    );
  }
  if (plan.keptChallenges.length > 0) {
    console.log(
      `  - Retos ya importados, su texto no se toca: ${plan.keptChallenges.join(", ")}`,
    );
  }
  console.log(
    `  - Plazas: ${plan.newPlazas} nuevas, ${plan.keptPlazas} ya estaban`,
  );
  console.log(
    `  - Flags: ${plan.newFlags} nuevas, ${plan.keptFlags} ya estaban`,
  );
  console.log(
    `  - Archivos: ${plan.newFiles} nuevos, ${plan.keptFiles} ya estaban` +
      (plan.repairedFiles > 0
        ? `, ${plan.repairedFiles} se vuelven a escribir porque faltaban o estaban dañados`
        : ""),
  );
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const files = args.filter((arg) => arg !== "--apply");
  if (files.length !== 1 || args.length > (apply ? 2 : 1)) {
    console.error("Uso: plazas-import PAQUETE.zip [--apply]");
    return 2;
  }

  const pkg = readPlazaPackage(await readFile(files[0]));
  const database = new URL(process.env.DATABASE_URL ?? "");
  console.log(`Base de datos: ${database.host}${database.pathname}`);
  console.log(`Archivos en: ${plazasDir()}`);
  console.log(
    `Paquete correcto: ${pkg.challenges.length} retos × ${pkg.plazas.length} plazas`,
  );

  const plan = await planImport(pkg);
  if (blocked(plan)) return 1;
  show(plan);
  const changes =
    plan.newChallenges.length +
    plan.newPlazas +
    plan.newFlags +
    plan.newFiles +
    plan.repairedFiles;
  if (changes === 0) {
    console.log("Ya estaba todo importado. No se cambió nada.");
    return 0;
  }
  if (!apply) {
    console.log("No se cambió nada. Para importar, repite con --apply.");
    return 0;
  }

  // Something may have changed since the plan: it is checked again inside.
  if (blocked(await applyImport(pkg))) return 1;
  console.log("Listo: paquete importado.");
  return 0;
}

main()
  .catch((error) => {
    if (error instanceof PlazaPackageError) {
      console.error(error.message);
    } else {
      console.error("No se pudo importar. No se cambió nada.");
      console.error(error instanceof Error ? error.message : error);
    }
    return 1;
  })
  .then(async (code) => {
    await prisma.$disconnect();
    process.exit(code);
  });
