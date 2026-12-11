import Link from "next/link";
import { GraduationCap, Stethoscope, Zap } from "lucide-react"; // Microscope: for the hidden Human Factors row
import type { CSSProperties } from "react";

// Gap between one project appearing and the next.
const STAGGER_MS = 120;

export default function Work() {
  const projects = [
    {
      title: "NOEDRA Design system",
      // emoji: "⚡",
      icon: Zap,
      description: "Design system for energy operation platforms",
      role: "UX Designer",
      year: 2026,
      href: "/projects/siemens-energy-design-system",
    },
    {
      title: "Tymli Health",
      // emoji: "🩺",
      icon: Stethoscope,
      description: "Health records for doctors and patients",
      role: "UX Designer",
      year: 2025,
      href: "/projects/tymli-health",
    },
    {
      title: "NICMAR Online",
      // emoji: "🎓",
      icon: GraduationCap,
      description: "Accessible platform for NICMAR Online",
      role: "UX Designer",
      year: 2025,
      href: "/projects/nicmar",
    },
    // Hidden for now:
    // {
    //   title: "Human Factors Research & Design",
    //   // emoji: "🔬",
    //   icon: Microscope,
    //   description: "A clearer web presence",
    //   role: "UX Designer",
    //   year: 2024,
    //   href: "/projects/hfrd",
    // },
  ];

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
            {/* Title on the left, year on the right, a thin line between them at their centre. */}
            {/* (The descriptions under the titles are commented out below.) */}
            <div className="flex w-full items-center gap-x-4 py-[14px] cursor-pointer">
              <span className="text-[15px] font-medium text-foreground transition-colors group-hover:text-accent-muted">
                {/* <span aria-hidden className="mr-2">{project.emoji}</span> — emoji, swapped for icons */}
                <project.icon
                  className="mr-2 inline-block h-3.5 w-3.5 -translate-y-px" // the title's colour, hover included
                  aria-hidden="true"
                />
                {project.title}
              </span>
              {/* <span className="text-[13px] font-normal text-muted-foreground transition-colors group-hover:text-accent-muted">
                {project.description}
              </span> */}
              <span aria-hidden className="h-px min-w-6 flex-1 bg-border" />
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
