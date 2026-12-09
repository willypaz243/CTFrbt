import { createHash } from "node:crypto";
import AdmZip from "adm-zip";
import { describe, expect, it } from "vitest";
import {
  PACKAGE_FORMAT,
  PlazaPackageError,
  readPlazaPackage,
} from "@/lib/plaza-package";

const sha = (data: Buffer) => createHash("sha256").update(data).digest("hex");
const flagFor = (plaza: number, id: string) =>
  `scesinoel{${sha(Buffer.from(`${plaza}/${id}`)).slice(0, 32)}}`;

type Manifest = Record<string, unknown> & {
  plazas: number[];
  retos: Record<string, unknown>[];
  asignaciones: Record<string, unknown>[];
};

/** A valid package: one artifact (one file per plaza) and one service. */
function fixture() {
  const files = new Map<string, Buffer>();
  const manifest: Manifest = {
    formato: PACKAGE_FORMAT,
    prefijo: "scesinoel",
    plazas: [1, 2],
    retos: [
      {
        id: "forense-01",
        tipo: "artifact",
        titulo: "Evidencia",
        descripcion: "Revisa la evidencia.",
        categoria: "forensics",
        dificultad: "easy",
        puntos: 100,
      },
      {
        id: "web-01",
        tipo: "service",
        titulo: "Portal",
        descripcion: "Entra al portal.",
        categoria: "web",
        dificultad: "medium",
        puntos: 200,
      },
    ],
    asignaciones: [],
  };
  for (const plaza of manifest.plazas) {
    const data = Buffer.from(`evidencia de la plaza ${plaza}`);
    const ruta = `plazas/p000${plaza}/forense-01/evidencia.txt`;
    files.set(ruta, data);
    manifest.asignaciones.push({
      plaza,
      reto: "forense-01",
      flag: flagFor(plaza, "forense-01"),
      archivos: [
        {
          nombre: "evidencia.txt",
          ruta,
          sha256: sha(data),
          tamano: data.length,
        },
      ],
    });
    manifest.asignaciones.push({
      plaza,
      reto: "web-01",
      flag: flagFor(plaza, "web-01"),
      archivos: [],
    });
  }
  return { manifest, files };
}

function zip({ manifest, files }: ReturnType<typeof fixture>): Buffer {
  const out = new AdmZip();
  out.addFile("manifiesto.json", Buffer.from(JSON.stringify(manifest)));
  for (const [name, data] of files) out.addFile(name, data);
  return out.toBuffer();
}

function rejects(pkg: ReturnType<typeof fixture> | Buffer, reason: string) {
  const data = Buffer.isBuffer(pkg) ? pkg : zip(pkg);
  let error: unknown;
  try {
    readPlazaPackage(data);
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(PlazaPackageError);
  const message = (error as Error).message;
  expect(message).toContain(reason);
  expect(message).not.toMatch(/scesinoel\{/);
}

describe("readPlazaPackage", () => {
  it("returns plazas, challenges, flags and files of a valid package", () => {
    const pkg = readPlazaPackage(zip(fixture()));
    expect(pkg.prefix).toBe("scesinoel");
    expect(pkg.plazas).toEqual([1, 2]);
    expect(pkg.challenges.map((c) => [c.id, c.kind, c.points])).toEqual([
      ["forense-01", "artifact", 100],
      ["web-01", "service", 200],
    ]);
    const first = pkg.assignments.find(
      (a) => a.plaza === 1 && a.challengeId === "forense-01",
    )!;
    expect(first.flag).toBe(flagFor(1, "forense-01"));
    expect(first.files).toHaveLength(1);
    expect(first.files[0].data.toString()).toBe("evidencia de la plaza 1");
    const service = pkg.assignments.find(
      (a) => a.plaza === 2 && a.challengeId === "web-01",
    )!;
    expect(service.files).toEqual([]);
  });

  it("accepts points written as text, like the generator copies them", () => {
    const pkg = fixture();
    pkg.manifest.retos[0].puntos = "100";
    expect(readPlazaPackage(zip(pkg)).challenges[0].points).toBe(100);
  });

  it("rejects something that is not a zip", () => {
    rejects(Buffer.from("no soy un zip"), "no es un ZIP legible");
  });

  it("rejects another format", () => {
    const pkg = fixture();
    pkg.manifest.formato = "otro/1";
    rejects(pkg, "el formato no es");
  });

  it("rejects a package without manifest", () => {
    const out = new AdmZip();
    out.addFile("otro.txt", Buffer.from("x"));
    rejects(out.toBuffer(), "falta el manifiesto");
  });

  it("rejects a file changed with the same size", () => {
    const pkg = fixture();
    const ruta = "plazas/p0001/forense-01/evidencia.txt";
    const data = Buffer.from(pkg.files.get(ruta)!);
    data[0] ^= 1;
    pkg.files.set(ruta, data);
    rejects(pkg, "está dañado");
  });

  it("rejects a file with another size", () => {
    const pkg = fixture();
    pkg.files.set("plazas/p0001/forense-01/evidencia.txt", Buffer.from("x"));
    rejects(pkg, "está dañado");
  });

  it("rejects a size in the manifest that does not match", () => {
    const pkg = fixture();
    const archivo = (
      pkg.manifest.asignaciones[0].archivos as Record<string, unknown>[]
    )[0];
    archivo.tamano = (archivo.tamano as number) + 1;
    rejects(pkg, "está dañado");
  });

  it("rejects repeated names", () => {
    const pkg = fixture();
    pkg.files.set("plazas/p0001/forense-01/evidencia.txx", Buffer.from("x"));
    const patched = Buffer.from(
      zip(pkg)
        .toString("latin1")
        .replaceAll("forense-01/evidencia.txx", "forense-01/evidencia.txt"),
      "latin1",
    );
    rejects(patched, "nombres repetidos");
  });

  it("rejects a missing file", () => {
    const pkg = fixture();
    pkg.files.delete("plazas/p0002/forense-01/evidencia.txt");
    rejects(pkg, "falta un archivo de la plaza 2");
  });

  it("rejects a file the manifest does not mention", () => {
    const pkg = fixture();
    pkg.files.set("plazas/p0001/forense-01/extra.txt", Buffer.from("x"));
    rejects(pkg, "no menciona");
  });

  it("rejects paths that leave their folder", () => {
    // adm-zip cleans "../" when adding, so the name is patched in the bytes.
    const pkg = fixture();
    pkg.files.set("xx/fuera.txt", Buffer.from("x"));
    const data = zip(pkg);
    const patched = Buffer.from(
      data.toString("latin1").replaceAll("xx/fuera.txt", "../fuera.txt"),
      "latin1",
    );
    rejects(patched, "rutas que salen");
  });

  it("rejects a file listed under another plaza's folder", () => {
    const pkg = fixture();
    const archivo = (
      pkg.manifest.asignaciones[0].archivos as Record<string, unknown>[]
    )[0];
    archivo.ruta = "plazas/p0002/forense-01/evidencia.txt";
    rejects(pkg, "ruta inesperada");
  });

  it("rejects folder entries", () => {
    const out = new AdmZip(zip(fixture()));
    out.addFile("plazas/vacia/", Buffer.alloc(0));
    // Same as the generator: a folder name ends in "/", which is not a file path.
    rejects(out.toBuffer(), "rutas que salen");
  });

  it("rejects symlinks", () => {
    const out = new AdmZip(zip(fixture()));
    const link = out.addFile("enlace", Buffer.from("/etc/passwd"));
    link.attr = (0o120777 << 16) >>> 0;
    rejects(out.toBuffer(), "carpetas o enlaces");
  });

  it("rejects a repeated flag", () => {
    const pkg = fixture();
    pkg.manifest.asignaciones[3].flag = pkg.manifest.asignaciones[1].flag;
    rejects(pkg, "está repetida");
  });

  it("rejects a flag with another prefix", () => {
    const pkg = fixture();
    pkg.manifest.asignaciones[1].flag = `flag{${"a".repeat(32)}}`;
    rejects(pkg, "no tiene el formato del evento");
  });

  it("rejects a plaza without one of the challenges", () => {
    const pkg = fixture();
    pkg.manifest.asignaciones.pop();
    rejects(pkg, "hay plazas sin alguno de los retos");
  });

  it("rejects the same challenge twice for a plaza", () => {
    const pkg = fixture();
    pkg.manifest.asignaciones.push({ ...pkg.manifest.asignaciones[1] });
    rejects(pkg, "se asigna dos veces");
  });

  it("rejects a service with files", () => {
    const pkg = fixture();
    const ruta = "plazas/p0001/web-01/x.txt";
    pkg.files.set(ruta, Buffer.from("x"));
    pkg.manifest.asignaciones[1].archivos = [
      { nombre: "x.txt", ruta, sha256: sha(Buffer.from("x")), tamano: 1 },
    ];
    rejects(pkg, "no tiene los archivos esperados");
  });

  it("rejects an artifact without files", () => {
    const pkg = fixture();
    pkg.files.delete("plazas/p0001/forense-01/evidencia.txt");
    pkg.manifest.asignaciones[0].archivos = [];
    rejects(pkg, "no tiene los archivos esperados");
  });

  it("rejects a challenge without valid points", () => {
    const pkg = fixture();
    pkg.manifest.retos[1].puntos = null;
    rejects(pkg, "el reto web-01 no tiene puntos válidos");
  });

  it.each([-5, 1.5, "cien", " ", true, false, [500], [], {}])(
    "rejects %j as points",
    (puntos) => {
      const pkg = fixture();
      pkg.manifest.retos[0].puntos = puntos;
      rejects(pkg, "el reto forense-01 no tiene puntos válidos");
    },
  );

  it("rejects a challenge without title", () => {
    const pkg = fixture();
    pkg.manifest.retos[0].titulo = " ";
    rejects(pkg, "al reto forense-01 le falta titulo");
  });

  it("rejects an invalid plaza list", () => {
    const pkg = fixture();
    pkg.manifest.plazas = [1, 1];
    rejects(pkg, "la lista de plazas no es válida");
  });

  it("rejects an invalid prefix", () => {
    const pkg = fixture();
    pkg.manifest.prefijo = "a.b";
    rejects(pkg, "el prefijo no es válido");
  });

  it("rejects a flag inside a file name", () => {
    const pkg = fixture();
    const flag = pkg.manifest.asignaciones[0].flag as string;
    const data = Buffer.from("x");
    const ruta = `plazas/p0001/forense-01/${flag}.txt`;
    pkg.files.delete("plazas/p0001/forense-01/evidencia.txt");
    pkg.files.set(ruta, data);
    pkg.manifest.asignaciones[0].archivos = [
      { nombre: `${flag}.txt`, ruta, sha256: sha(data), tamano: 1 },
    ];
    rejects(pkg, "una flag aparece en el nombre");
  });
});
