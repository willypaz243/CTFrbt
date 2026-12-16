import Link from "next/link";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { EVENT_ABOUT, EVENT_ART, EVENT_NAME } from "@/lib/brand";
import EventClock from "@/components/event/EventClock";
import effects from "@/components/ui/effects.module.css";
import { activeTheme } from "@/themes";
import ThemeLayer from "@/themes/ThemeLayer";
import styles from "./page.module.css";

export default async function Home() {
  const session = await getServerSession(authOptions);
  if (session?.user) redirect("/dashboard");

  const config = await prisma.gameConfig.findFirst({
    orderBy: { createdAt: "desc" },
    select: { registrationEnabled: true },
  });
  const theme = activeTheme();
  const registrationOpen = config?.registrationEnabled !== false;

  return (
    <div className={`${effects.still} ${styles.home}`}>
      <div className={styles.text}>
        <h1 aria-label={EVENT_NAME}>
          <pre className={styles.name} aria-hidden="true">
            {EVENT_ART}
          </pre>
        </h1>
        <p className={styles.about}>{EVENT_ABOUT}</p>
        <EventClock />
        <div className={styles.actions}>
          <Link href="/auth/signin" className="btn btn-primary">
            Entrar
          </Link>
          {registrationOpen ? (
            <Link href="/auth/signup" className="btn">
              Registrarse
            </Link>
          ) : (
            <span className={styles.closed}>Registro cerrado</span>
          )}
          <Link href="/rules" className="btn">
            Reglas
          </Link>
        </div>
      </div>
      {theme && (
        <div className={styles.art}>
          <ThemeLayer theme={theme} place="scene" />
        </div>
      )}
    </div>
  );
}
