import React from "react";
import type { Metadata } from "next";
import { UnifiedEnquiryBuilder } from "@/components/UnifiedEnquiryBuilder";

export const metadata: Metadata = {
  title: "Contact & Scoping Enquiries",
  description:
    "Prepare a browser-local Compute Audit, workload architecture, or ecosystem partner scoping brief for TharScale (TSCL).",
};

export default function ContactPage() {
  return (
    <UnifiedEnquiryBuilder
      defaultTrack="GENERAL"
      eyebrow="Company & Contact · Unified Scoping Hub"
      heading="Contact TharScale (TSCL)"
      lead="Choose between a Compute Audit brief, a technical workload review, or an infrastructure/ecosystem partner enquiry."
    />
  );
}
