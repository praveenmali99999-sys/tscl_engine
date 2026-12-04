"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { COMPANY_CONFIG } from "@/lib/companyConfig";
import { HEADER_PRIMARY_CTA, PRIMARY_NAV_GROUPS } from "@/lib/navigation";

function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  const base = path.split("#")[0].split("?")[0];
  return base.endsWith("/") ? base : `${base}/`;
}

export function SiteHeader() {
  const pathname = usePathname() || "/";
  const normalized = normalizePath(pathname);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileExpandedId, setMobileExpandedId] = useState<string | null>("solutions");
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setOpenMenuId(null);
    setMobileOpen(false);
  }, [normalized]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuId(null);
        setMobileOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, []);

  const isGroupActive = (groupId: string): boolean => {
    const group = PRIMARY_NAV_GROUPS.find((g) => g.id === groupId);
    if (!group) return false;
    return group.items.some((item) => normalizePath(item.href) === normalized);
  };

  const auditActive = normalized.startsWith("/audit/");

  return (
    <header className="site-header" ref={headerRef}>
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
            <span className="brand-sub">AI Compute • Economics • Infra</span>
          </span>
        </Link>

        <nav className="nav-desktop" aria-label="Primary navigation">
          {PRIMARY_NAV_GROUPS.map((group) => {
            const isOpen = openMenuId === group.id;
            const active = isGroupActive(group.id);
            const panelId = `nav-panel-${group.id}`;
            return (
              <div
                key={group.id}
                className={`nav-dropdown${isOpen ? " open" : ""}`}
                onMouseLeave={() => setOpenMenuId((cur) => (cur === group.id ? null : cur))}
              >
                <button
                  type="button"
                  className={`nav-trigger${active ? " active" : ""}`}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenMenuId((cur) => (cur === group.id ? null : group.id))}
                  onMouseEnter={() => setOpenMenuId(group.id)}
                >
                  <span>{group.label}</span>
                  <svg
                    className="nav-chevron"
                    width="12"
                    height="12"
                    viewBox="0 0 12 12"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M3 4.5L6 7.5L9 4.5"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </button>

                <div id={panelId} className="nav-dropdown-panel" role="region" aria-label={`${group.label} links`}>
                  {group.items.map((item) => {
                    const itemActive = normalizePath(item.href) === normalized && !item.href.includes("#");
                    return (
                      <Link
                        key={`${group.id}-${item.href}-${item.label}`}
                        href={item.href}
                        className={`nav-dropdown-item${itemActive ? " active" : ""}`}
                        aria-current={itemActive ? "page" : undefined}
                        onClick={() => setOpenMenuId(null)}
                      >
                        <div className="nav-dropdown-item-head">
                          <span className="nav-dropdown-title">{item.label}</span>
                          {item.badge ? (
                            <span className="nav-item-badge">{item.badge}</span>
                          ) : null}
                        </div>
                        <span className="nav-dropdown-desc">{item.description}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="header-right">
          <Link
            href={HEADER_PRIMARY_CTA.href}
            className={`btn btn-gold btn-header-cta${auditActive ? " cta-active" : ""}`}
            aria-current={auditActive ? "page" : undefined}
            data-testid="header-cta-audit"
          >
            {HEADER_PRIMARY_CTA.label}
          </Link>
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? "✕" : "☰"}
          </button>
        </div>
      </div>

      <nav
        id="mobile-nav-drawer"
        className={`nav-mobile-drawer${mobileOpen ? " open" : ""}`}
        aria-label="Mobile navigation"
      >
        <div className="mobile-drawer-inner">
          <div className="mobile-cta-wrap">
            <Link
              href={HEADER_PRIMARY_CTA.href}
              className="btn btn-gold"
              style={{ width: "100%" }}
              onClick={() => setMobileOpen(false)}
            >
              Explore Compute Audit →
            </Link>
            <div className="mobile-tier-note">
              {COMPANY_CONFIG.publicSurfaceVersion} · {COMPANY_CONFIG.disclosureTier}
            </div>
          </div>

          {PRIMARY_NAV_GROUPS.map((group) => {
            const expanded = mobileExpandedId === group.id;
            return (
              <div key={group.id} className="mobile-group">
                <button
                  type="button"
                  className="mobile-group-trigger"
                  aria-expanded={expanded}
                  onClick={() => setMobileExpandedId((cur) => (cur === group.id ? null : group.id))}
                >
                  <span>{group.label}</span>
                  <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                </button>
                {expanded ? (
                  <div className="mobile-group-links">
                    {group.items.map((item) => (
                      <Link
                        key={`mob-${group.id}-${item.href}-${item.label}`}
                        href={item.href}
                        className="mobile-sublink"
                        onClick={() => setMobileOpen(false)}
                      >
                        <span>{item.label}</span>
                        {item.badge ? <span className="nav-item-badge">{item.badge}</span> : null}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </nav>
    </header>
  );
}
