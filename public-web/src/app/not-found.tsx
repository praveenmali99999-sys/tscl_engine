import React from "react";
import Link from "next/link";

export default function NotFoundPage() {
  return (
    <section className="container page-section">
      <div className="card" style={{ maxWidth: 680, margin: "40px auto", textAlign: "center" }}>
        <span className="eyebrow">HTTP 404 · Route Not Found</span>
        <h1 className="page-title" style={{ marginBottom: 12 }}>
          Page Not Available on Public L1 Surface
        </h1>
        <p className="text-secondary" style={{ marginBottom: 24 }}>
          The requested path does not exist on the TharScale public website. Private
          engineering APIs and internal commercial workspaces are intentionally excluded from
          this public deployment.
        </p>
        <div className="btn-row" style={{ justifyContent: "center" }}>
          <Link href="/" className="btn btn-gold">
            Return to Home
          </Link>
          <Link href="/compute-explorer/" className="btn btn-teal">
            Open Compute Explorer
          </Link>
          <Link href="/contact/" className="btn">
            Contact TSCL
          </Link>
        </div>
      </div>
    </section>
  );
}
