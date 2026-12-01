import React from "react";
import { MATURITY_STATUSES, MaturityStatusKey } from "@/lib/companyConfig";

interface StatusBadgeProps {
  status: MaturityStatusKey;
  customLabel?: string;
}

export function StatusBadge({ status, customLabel }: StatusBadgeProps) {
  const meta = MATURITY_STATUSES[status];
  return (
    <span className={`status-chip ${meta.chipClass}`} title={meta.description}>
      {customLabel ?? meta.label}
    </span>
  );
}
