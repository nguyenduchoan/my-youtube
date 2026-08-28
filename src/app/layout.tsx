import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";

import { ModeBadge } from "@/components/mode-badge";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Luma Library",
    template: "%s · Luma Library",
  },
  description: "A calm, parent-curated family video library.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>): ReactNode {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <header className="app-header">
            <div className="app-header__content">
              <Link className="brand" href="/" aria-label="Luma Library home">
                <span className="brand-mark" aria-hidden="true">
                  <span />
                </span>
                <span>Luma Library</span>
              </Link>
              <nav className="header-nav" aria-label="Primary navigation">
                <a href="#library">Library</a>
                <a href="#review">Parent tools</a>
              </nav>
              <div className="app-header__mode">
                <ModeBadge mode="child" />
                <span className="header-preview-label">Preview</span>
              </div>
            </div>
          </header>
          <main className="app-main">{children}</main>
          <footer className="app-footer">
            <p>Luma Library is a calm, parent-curated space for family videos.</p>
            <p>Preview only — access and playback are always decided by the server.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}
