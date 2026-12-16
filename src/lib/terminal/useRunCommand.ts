import { usePathname, useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { rememberOrigin } from "./entrance";
import { useTerminal } from "./TerminalContext";

/** Runs a command from a button; the view grows out of that button. */
export function useRunCommand() {
  const pathname = usePathname();
  const router = useRouter();
  const { status } = useSession();
  const { executeCommand } = useTerminal();

  return (command: string, from: Element) => {
    if (status === "unauthenticated") {
      router.push("/auth/signin");
      return;
    }
    if (pathname !== "/dashboard") router.push("/dashboard");
    rememberOrigin(from);
    executeCommand(command);
  };
}
