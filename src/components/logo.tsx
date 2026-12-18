import { cn } from "@/lib/utils";

/** The glidepath mark: a descending path easing onto the zero line. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
      className={cn("size-7", className)}
    >
      <rect width="32" height="32" rx="8" className="fill-primary/15" />
      <path
        d="M6 8c4 8 8 14 20 16"
        pathLength={1}
        className="stroke-primary"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="26" cy="24" r="2.5" className="fill-primary" />
    </svg>
  );
}
