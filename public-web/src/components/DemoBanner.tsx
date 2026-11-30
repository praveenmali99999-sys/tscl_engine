import React from "react";

interface DemoBannerProps {
  scopeLabel: string;
  detail?: string;
}

export function DemoBanner({ scopeLabel, detail }: DemoBannerProps) {
  return (
    <div className="demo-banner" role="status" aria-live="polite">
      <div>
        <strong>UNVERIFIED DEMONSTRATION — {scopeLabel}:</strong>{" "}
        {detail ??
          "All defaults are synthetic E0/E1 demonstration fixtures executed locally in your browser. Outputs do not constitute vendor quotations, measured lab telemetry (E4), or approved commercial proposals."}
      </div>
      <span className="status-chip gold">E0 SYNTHETIC · L1 PUBLIC</span>
    </div>
  );
}
