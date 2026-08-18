import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AirTheremin — Ellerini Müziğe Dönüştür",
  description: "Kameranı kullanarak el hareketlerinle gerçek zamanlı müzik çal. Ücretsiz, reklamsız ve açık kaynak.",
  other: { "codex-preview": "development" },
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="tr"><body>{children}</body></html>;
}
