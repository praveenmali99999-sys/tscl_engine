"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PUBLIC_NAV_ITEMS } from "@/lib/navigation";

function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  return path.endsWith("/") ? path : `${path}/`;
}

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const normalized = normalizePath(pathname);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [normalized]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link href="/" className="brand-link" aria-label="TharScale Home">
          <svg
            width="34"
            height="34"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <rect
              x="2"
              y="2"
              width="32"
              height="32"
              rx="8"
              fill="#0d1c33"
              stroke="#d4a843"
              strokeWidth="1.75"
            />
            <path
              d="M9 12H27M18 12V25M12.5 25L18 18.5L23.5 25"
              stroke="#14b8a6"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="18" cy="12" r="2.2" fill="#d4a843" />
          </svg>
          <span className="brand-wordmark">
            <span className="brand-name">
              THAR<span>SCALE</span>
            </span>
            <span className="brand-sub">TSCL Sovereign Compute</span>
          </span>
        </Link>

        <nav className="nav-desktop" aria-label="Primary navigation">
          {PUBLIC_NAV_ITEMS.map((item) => {
            const active = normalized === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`nav-link${active ? " active" : ""}`}
                aria-current={active ? "page" : undefined}
              >
                {item.shortLabel}
              </Link>
            );
          })}
        </nav>

        <div className="header-right">
          <span
            className="public-tier-chip"
            title="Public L1 surface only. Private commercial/founder modules are excluded."
          >
            L1 PUBLIC · V0.9.2
          </span>
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMenuOpen((prev) => !prev)}
          >
            {menuOpen ? "✕" : "☰"}
          </button>
        </div>
      </div>

      <nav
        id="mobile-nav-drawer"
        className={`nav-mobile-drawer${menuOpen ? " open" : ""}`}
        aria-label="Mobile navigation"
      >
        {PUBLIC_NAV_ITEMS.map((item) => {
          const active = normalized === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`nav-link${active ? " active" : ""}`}
              aria-current={active ? "page" : undefined}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
