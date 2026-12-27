import Link from "next/link";
import { buttonClasses } from "./button";
import { cn } from "@/lib/utils/cn";

export function EmptyState({
  icon,
  title,
  description,
  actionHref,
  actionLabel,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  actionHref?: string;
  actionLabel?: string;
  className?: string;
}) {
  return (
    <div className={cn("surface rounded-2xl px-6 py-14 text-center flex flex-col items-center", className)}>
      {icon && (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gold-dim text-gold border border-gold/20">
          {icon}
        </div>
      )}
      <h3 className="font-display text-2xl text-fg">{title}</h3>
      {description && <p className="mt-2 max-w-md text-sm text-muted text-pretty">{description}</p>}
      {actionHref && actionLabel && (
        <Link href={actionHref} className={buttonClasses("gold", "md", "mt-6")}>
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
