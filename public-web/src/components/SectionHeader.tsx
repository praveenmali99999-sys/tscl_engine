import React from "react";

interface SectionHeaderProps {
  eyebrow: string;
  title: string;
  lead?: string;
  action?: React.ReactNode;
  id?: string;
}

export function SectionHeader({ eyebrow, title, lead, action, id }: SectionHeaderProps) {
  return (
    <div className="section-head-row" id={id}>
      <div className="section-head-copy">
        <span className="eyebrow">{eyebrow}</span>
        <h2 className="section-heading">{title}</h2>
        {lead ? <p className="section-lead">{lead}</p> : null}
      </div>
      {action ? <div className="section-head-action">{action}</div> : null}
    </div>
  );
}
