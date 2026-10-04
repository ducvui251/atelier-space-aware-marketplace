import type { Metadata } from "next";
import { Arimo } from "next/font/google";
import "./globals.css";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { AppProvider } from "@/lib/client/AppProvider";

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
        <AppProvider>
          <div className="flex min-h-screen flex-col">
            <Header />
            <main className="flex-1">{children}</main>
            <Footer />
          </div>
        </AppProvider>
      </body>
    </html>
  );
}
