import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "TJ-SP Study",
  description: "Mesa privada de estudos para preparação ao TJ-SP, com foco em evidência, revisão e provas Vunesp.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
