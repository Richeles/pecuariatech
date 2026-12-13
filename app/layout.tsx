import "./globals.css";

import type { Metadata, Viewport } from "next";

import { LanguageProvider } from "@/app/providers/LanguageProvider";
import AuthProviderWrapper from "@/app/providers/AuthProviderWrapper";
import AttributionCapture from "@/app/components/AttributionCapture";

export const metadata: Metadata = {
  applicationName: "PecuariaTech",
  title: "PecuariaTech",
  description:
    "Plataforma operacional cognitiva para gestão financeira, rebanho, pastagem, engorda e IA.",
  manifest: "/manifest.json",

  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PecuariaTech",
  },
};

export const viewport: Viewport = {
  themeColor: "#15803d",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt">
      <body>
        <AttributionCapture />
        <AuthProviderWrapper>
          <LanguageProvider>{children}</LanguageProvider>
        </AuthProviderWrapper>
      </body>
    </html>
  );
}