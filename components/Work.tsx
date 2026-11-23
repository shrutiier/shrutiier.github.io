import Link from "next/link";
import type { CSSProperties } from "react";
import { PROJECTS } from "@/lib/projects";

// Gap between one project appearing and the next.
const STAGGER_MS = 120;

export default function Work() {
  const projects = PROJECTS;

  return (
    <section className="w-full">
      {/* A plain list, no dividers between the rows. */}
      <div>
        {projects.map((project, index) => (
          <Link
            key={index}
            href={project.href}
            className="group flex items-center justify-between cursor-pointer reveal"
            data-reveal
            // Rows that scroll into view together come in one by one, top to bottom.
            style={{ "--reveal-delay": `${index * STAGGER_MS}ms` } as CSSProperties}
          >
            {/* Title with its description beneath on the left, year pushed to the far right of the row. */}
            <div className="flex w-full items-baseline justify-between gap-x-4 py-[14px] cursor-pointer">
              <div className="flex flex-col gap-[2px]">
                <span className="text-[15px] font-medium text-foreground transition-colors group-hover:text-accent-muted">
                  {project.title}
                </span>
                <span className="text-[13px] font-normal text-muted-foreground transition-colors group-hover:text-accent-muted">
                  {project.description}
                </span>
              </div>
              <span className="shrink-0 text-[12px] uppercase text-muted-foreground tracking-wide font-mono transition-colors group-hover:text-accent-muted">
                {project.year}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
