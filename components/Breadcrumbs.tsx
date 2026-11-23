import Link from "next/link";
import { Fragment } from "react";

export type Crumb = { label: string; href?: string };

/**
 * Where a page sits, in the same mono line as a project's meta: HOME / WORK / PROJECT. Every
 * crumb but the last links back up; the last is the page you're on.
 */
export default function Breadcrumbs({ trail, className = "mb-2" }: { trail: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={`w-full ${className}`}>
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 uppercase tracking-widest text-sm text-muted-foreground font-mono">
        {trail.map((crumb, i) => {
          const last = i === trail.length - 1;
          return (
            <Fragment key={crumb.label}>
              {i > 0 && <li aria-hidden="true">/</li>}
              <li aria-current={last ? "page" : undefined} className={last ? "text-foreground" : undefined}>
                {crumb.href && !last ? (
                  <Link href={crumb.href} className="transition-colors hover:text-accent-muted">
                    {crumb.label}
                  </Link>
                ) : (
                  crumb.label
                )}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </nav>
  );
}
