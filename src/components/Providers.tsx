"use client";

import { EventStateProvider } from "./event/EventState";
import { SessionProvider } from "next-auth/react";
import type { Session } from "next-auth";
import { TerminalProvider } from "@/lib/terminal/TerminalContext";
import { prepareLoader } from "./ui/loaderChoice";
import { useEffect } from "react";

export default function Providers({
  children,
  session,
}: {
  children: React.ReactNode;
  session: Session | null;
}) {
  useEffect(prepareLoader, []);

  return (
    <SessionProvider session={session}>
      <EventStateProvider>
        <TerminalProvider>{children}</TerminalProvider>
      </EventStateProvider>
    </SessionProvider>
  );
}
