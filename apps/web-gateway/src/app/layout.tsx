import { Suspense } from "react";
import type { Metadata } from "next";
import { Arimo } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { NavigationProgress } from "@/components/layout/NavigationProgress";
import { AppProvider } from "@/lib/client/AppProvider";
import { SuspendedNotice } from "@/components/auth/SuspendedNotice";
import { EntryThreshold } from "@/components/exhibitions/EntryThreshold";

// The site font (body, headings and the ATELIER logo).
const body = Arimo({
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ATELIER — Art that belongs in your space",
    template: "%s · ATELIER",
  },
  description:
    "Discover original and limited-edition artworks selected around your taste, space, and budget. Curated art discovery, verification, and a trusting marketplace.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${body.variable}`}>
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <AppProvider>
          <SiteChrome header={<Header />} footer={<Footer />}>
            {children}
          </SiteChrome>
          <SuspendedNotice />
        </AppProvider>
        <EntryThreshold />
      </body>
    </html>
  );
}
