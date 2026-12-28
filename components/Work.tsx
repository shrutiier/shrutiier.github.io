import Link from "next/link";
// import { Globe, GraduationCap, Microscope, Stethoscope, Zap } from "lucide-react"; // the row icons, removed
import type { CSSProperties } from "react";

// Gap between one project appearing and the next.
const STAGGER_MS = 120;

type Item = {
  title: string;
  description: string;
  role: string;
  year: number;
  href: string;
  kind?: string; // shown beside the title on hover, for things with no case-study page
};

// Playground pieces: small tools and experiments, listed in their own section under the projects.
const EXPERIMENTS: Item[] = [
  {
    title: "World Time",
    // icon: Globe,
    description: "A pixel-skyline world clock for planning meetings across cities",
    role: "Designer",
    year: 2026,
    href: "/world-time/",
    // Shown beside the title on hover, for projects with no case-study page of their own.
    kind: "Tool",
  },
  {
    title: "Block 2048",
    description: "A block-merging puzzle game in the browser",
    role: "Designer",
    year: 2026,
    href: "/game/",
    kind: "Game",
  },
  {
    title: "Afterthought",
    description: "A quiet journal for your Mac, with Sage to help you reflect",
    role: "Designer",
    year: 2026,
    href: "https://github.com/shrutiier/afterthought",
    kind: "Mac app",
  },
];

/** The projects list, or with `experiments` the experiments list; both share the same rows. */
export default function Work({ experiments = false }: { experiments?: boolean }) {
  const projects: Item[] = experiments
    ? EXPERIMENTS
    : [
        {
          title: "NOEDRA Design system",
          // emoji: "⚡",
          // icon: Zap,
          description: "Design system for energy operation platforms",
          role: "UX Designer",
          year: 2026,
          href: "/projects/siemens-energy-design-system",
        },
        {
          title: "Tymli Health",
          // emoji: "🩺",
          // icon: Stethoscope,
          description: "Health records for doctors and patients",
          role: "UX Designer",
          year: 2025,
          href: "/projects/tymli-health",
        },
        {
          title: "NICMAR Online",
          // emoji: "🎓",
          // icon: GraduationCap,
          description: "Accessible platform for NICMAR Online",
          role: "UX Designer",
          year: 2025,
          href: "/projects/nicmar",
        },
        {
          title: "Human Factors Research & Design",
          // emoji: "🔬",
          // icon: Microscope,
          description: "A clearer web presence",
          role: "UX Designer",
          year: 2024,
          href: "/projects/hfrd",
        },
      ];

  return (
    <section className="w-full">
      {/* A plain list, no dividers between the rows. */}
      <div>
        {projects.map((project, index) => (
          <Link
            key={index}
            href={project.href}
            // Projects hosted elsewhere open in a new tab.
            {...(project.href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
            className="group flex items-center justify-between cursor-pointer reveal"
            data-reveal
            // Rows that scroll into view together come in one by one, top to bottom.
            // One step later than before (was index * STAGGER_MS), so the section's heading fades up first.
            style={{ "--reveal-delay": `${(index + 1) * STAGGER_MS}ms` } as CSSProperties}
          >
            {/* Title on the left, year on the right, a thin line between them at their centre. */}
            {/* (The descriptions under the titles are commented out below.) */}
            {/* py 10px a side: 20px between rows (was py-[14px], py-[6px], then py-[8px]) */}
            <div className="flex w-full items-center gap-x-4 py-[10px] cursor-pointer">
              <span className="relative text-[15px] font-medium text-foreground transition-colors group-hover:text-muted-foreground">
                {/* <span aria-hidden className="mr-2">{project.emoji}</span> — emoji, swapped for icons */}
                {/* <project.icon className="mr-2 inline-block h-3.5 w-3.5 -translate-y-px" aria-hidden="true" /> — icons removed */}
                {project.title}
                {/* The label sits over the start of the line, so it takes no room in the row until shown
                    (it used to push the line along even while hidden). Its colour is the title's at half strength. */}
                {project.kind && (
                  <span className="pointer-events-none absolute left-full top-0 whitespace-nowrap bg-background pl-2 pr-2 text-foreground/50 opacity-0 transition-[opacity,color] group-hover:opacity-100 group-focus-visible:opacity-100">
                    {project.kind}
                  </span>
                )}
              </span>
              {/* <span className="text-[13px] font-normal text-muted-foreground transition-colors group-hover:text-accent-muted">
                {project.description}
              </span> */}
              {/* <span aria-hidden className="h-px min-w-6 flex-1 bg-border" /> — the line between title and year, removed */}
              <span aria-hidden className="min-w-6 flex-1" />
              <span className="shrink-0 text-[12px] uppercase text-muted-foreground tracking-wide font-mono transition-colors group-hover:text-foreground">
                {project.year}
              </span>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
