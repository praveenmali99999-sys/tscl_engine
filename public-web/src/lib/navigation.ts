export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
}

export const PUBLIC_NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Home", shortLabel: "Home" },
  { href: "/solutions/", label: "Solutions", shortLabel: "Solutions" },
  { href: "/audit/", label: "Compute Audit", shortLabel: "Audit" },
  { href: "/compute-explorer/", label: "Compute Explorer", shortLabel: "Compute" },
  { href: "/decision-lab/", label: "Decision Lab", shortLabel: "Decision Lab" },
  { href: "/benchmark-lab/", label: "Benchmark Lab", shortLabel: "Benchmarks" },
  { href: "/optimization-studio/", label: "Optimization Studio", shortLabel: "Optimization" },
  {
    href: "/india-compute-intelligence/",
    label: "India Compute Intelligence",
    shortLabel: "India Sites",
  },
  { href: "/about/", label: "About TSCL", shortLabel: "About" },
  { href: "/contact/", label: "Contact", shortLabel: "Contact" },
];
