import type { Metadata } from "next";
import { Roboto_Mono, Inter } from "next/font/google";
import "./globals.css";
import { cookies } from "next/headers";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { PLATFORM_NAME } from "@/lib/brand";
import { INTRO_COOKIE } from "@/lib/intro/cookie";
import Providers from "@/components/Providers";
import TerminalWindow from "@/components/terminal/TerminalWindow";
import Intro from "@/components/Intro";
import ScesiLogo from "@/components/ScesiLogo";
import SolvedMessage from "@/components/ui/SolvedMessage";
import { activeTheme } from "@/themes";
import ThemeLayer from "@/themes/ThemeLayer";
import { Toaster } from "react-hot-toast";
import { FaCheck, FaTimes } from "react-icons/fa";

const robotoMono = Roboto_Mono({
  subsets: ["latin"],
  variable: "--font-roboto-mono",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

// Read per request, like the theme itself: THEME is set at run time.
export function generateMetadata(): Metadata {
  return {
    title: PLATFORM_NAME,
    description: "Capture The Flag Platform",
    icons: activeTheme() ? "/icons/tree.svg" : "/icons/flag.svg",
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getServerSession(authOptions);
  const theme = activeTheme();
  const firstVisit = !(await cookies()).has(INTRO_COOKIE);

  return (
    <html lang="es" data-theme={theme ?? undefined}>
      <body className={`${robotoMono.variable} ${inter.variable}`}>
        <Providers session={session}>
          <ScesiLogo theme={theme} />
          {theme && <ThemeLayer theme={theme} place="backdrop" />}
          <Intro firstVisit={firstVisit} theme={theme}>
            <TerminalWindow session={session} theme={theme}>
              {children}
            </TerminalWindow>
            {theme && <ThemeLayer theme={theme} place="frame" />}
          </Intro>
          <SolvedMessage />
          {theme && <ThemeLayer theme={theme} place="solved" />}
          <Toaster
            position="top-center"
            toastOptions={{
              className: "font-mono",
              style: {
                background: "#000000",
                border: "2px solid",
                fontSize: "14px",
                padding: "12px 20px",
                fontFamily: "var(--font-mono)",
                maxWidth: "500px",
                width: "100%",
                borderRadius: "0",
              },
              success: {
                style: {
                  borderColor: "#00ff00",
                  color: "#00ff00",
                },
                icon: <FaCheck style={{ color: "#00ff00" }} />,
              },
              error: {
                style: {
                  borderColor: "#ff0000",
                  color: "#ff0000",
                },
                icon: <FaTimes style={{ color: "#ff0000" }} />,
              },
            }}
          />
        </Providers>
      </body>
    </html>
  );
}
