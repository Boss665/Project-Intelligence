import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { ErrorToast } from "@/components/error-toast";
import { APP_NAME } from "@/lib/config";

export const metadata: Metadata = {
  title: {
    default: APP_NAME,
    template: `%s · ${APP_NAME}`,
  },
  description: "AI study help: chat, flashcards, worksheets and step-by-step tutoring.",
};

/** Colours the phone browser's address bar to match the midnight canvas. */
export const viewport: Viewport = {
  themeColor: "#0a0c18",
  colorScheme: "dark",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        {children}
        <ErrorToast />
      </body>
    </html>
  );
}
