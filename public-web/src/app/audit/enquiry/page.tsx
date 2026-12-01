import React from "react";
import type { Metadata } from "next";
import { UnifiedEnquiryBuilder } from "@/components/UnifiedEnquiryBuilder";

export const metadata: Metadata = {
  title: "Prepare an Audit Workload Scoping Brief",
  description:
    "Structure AI workload units, latency/availability SLAs, and data residency requirements into a browser-local Markdown or JSON scoping brief.",
};

export default function AuditEnquiryPage() {
  return (
    <UnifiedEnquiryBuilder
      defaultTrack="AUDIT"
      eyebrow="AI Compute Economics Audit · Local Scoping Brief Builder"
      heading="Prepare an Audit Workload Scoping Brief"
      lead="Structure your AI workload units, latency/availability SLAs, and data residency requirements into a clean Markdown or JSON scoping brief."
      showAuditQuickLinks
    />
  );
}
