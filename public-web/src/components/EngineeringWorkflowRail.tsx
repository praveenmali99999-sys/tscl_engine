import React from "react";
import Link from "next/link";

export type WorkflowStepId = 1 | 2 | 3 | 4 | 5 | 6;

interface EngineeringWorkflowRailProps {
  currentStep: WorkflowStepId;
}

const STEPS: Array<{
  step: WorkflowStepId;
  code: string;
  title: string;
  sub: string;
  href: string;
}> = [
  { step: 1, code: "STEP 01", title: "Select Workload", sub: "Voice, LLM, RAG, Vision", href: "/solutions/#workload-configurator" },
  { step: 2, code: "STEP 02", title: "Define Requirements", sub: "GPU, MIG, VRAM & SLA", href: "/compute-explorer/" },
  { step: 3, code: "STEP 03", title: "Calculate", sub: "Power, PUE & Water", href: "/decision-lab/" },
  { step: 4, code: "STEP 04", title: "Compare", sub: "Cooling & Architecture", href: "/optimization-studio/" },
  { step: 5, code: "STEP 05", title: "Interpret", sub: "E0 vs E4 Evidence", href: "/benchmark-lab/" },
  { step: 6, code: "STEP 06", title: "Export / Review", sub: "Audit Scoping Brief", href: "/audit/enquiry/" },
];

export function EngineeringWorkflowRail({ currentStep }: EngineeringWorkflowRailProps) {
  return (
    <nav className="workflow-rail" aria-label="Compute engineering workflow progression">
      {STEPS.map((item) => {
        const isCurrent = item.step === currentStep;
        return (
          <Link
            key={item.code}
            href={item.href}
            className={`workflow-step${isCurrent ? " current" : ""}`}
            aria-current={isCurrent ? "step" : undefined}
          >
            <span className="workflow-step-num">{item.code}</span>
            <span className="workflow-step-title">{item.title}</span>
            <span className="workflow-step-sub">{item.sub}</span>
          </Link>
        );
      })}
    </nav>
  );
}
