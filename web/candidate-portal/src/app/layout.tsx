import type { Metadata } from "next";
import "../styles.css";

export const metadata: Metadata = { title: "Rendir evaluación · Plataforma SFIA", referrer: "no-referrer" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
