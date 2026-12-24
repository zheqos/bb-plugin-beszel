import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

type IconSvgProps = SVGProps<SVGSVGElement>;

function SvgBase({ className, children, ...props }: IconSvgProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn("size-4 shrink-0", className)}
      {...props}
    >
      {children}
    </svg>
  );
}

export function RefreshIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </SvgBase>
  );
}

export function ExternalLinkIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="M15 3h6v6" />
      <path d="M10 14 21 3" />
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    </SvgBase>
  );
}

export function ArrowLeftIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </SvgBase>
  );
}

export function CpuIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.5" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </SvgBase>
  );
}

export function MemoryIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <rect x="3" y="7" width="18" height="10" rx="2" />
      <path d="M7 11v2M11 11v2M15 11v2M7 17v2M12 17v2M17 17v2" />
    </SvgBase>
  );
}

export function DiskIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 13h18" />
      <circle cx="7.5" cy="16" r="0.8" fill="currentColor" stroke="none" />
    </SvgBase>
  );
}

export function NetworkIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="M7 17V7m0 0-3 3m3-3 3 3" />
      <path d="M17 7v10m0 0-3-3m3 3 3-3" />
    </SvgBase>
  );
}

export function ThermometerIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="M14 14.76V5a2 2 0 1 0-4 0v9.76a4 4 0 1 0 4 0Z" />
    </SvgBase>
  );
}

export function PackageIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z" />
      <path d="M12 12 4 7.5M12 12l8-4.5M12 12v9" />
    </SvgBase>
  );
}

export function ServiceIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" />
    </SvgBase>
  );
}

export function ContainerIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
      <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
    </SvgBase>
  );
}

export function ClockIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </SvgBase>
  );
}

export function LayoutGridIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
    </SvgBase>
  );
}

export function TableRowsIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M3 14.5h18M9 9.5V20" />
    </SvgBase>
  );
}

export function ArrowUpDownIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="m7 15 5 5 5-5" />
      <path d="m7 9 5-5 5 5" />
    </SvgBase>
  );
}

export function ArrowUpIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="m18 15-6-6-6 6" />
    </SvgBase>
  );
}

export function ArrowDownIcon({ className, ...props }: IconSvgProps) {
  return (
    <SvgBase className={className} {...props}>
      <path d="m6 9 6 6 6-6" />
    </SvgBase>
  );
}
