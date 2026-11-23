// The case studies, shared by the homepage's work list and the room's work panel.
export type Project = {
  title: string;
  description: string;
  role: string;
  year: number;
  href: string;
};

export const PROJECTS: Project[] = [
  {
    title: "NOEDRA Design system",
    description: "Design system for energy operation platforms",
    role: "UX Designer",
    year: 2026,
    href: "/projects/siemens-energy-design-system",
  },
  {
    title: "Tymli Health",
    description: "Health records for doctors and patients",
    role: "UX Designer",
    year: 2025,
    href: "/projects/tymli-health",
  },
  {
    title: "NICMAR Online",
    description: "Accessible platform for NICMAR Online",
    role: "UX Designer",
    year: 2025,
    href: "/projects/nicmar",
  },
  // Hidden for now:
  // {
  //   title: "Human Factors Research & Design",
  //   description: "A clearer web presence",
  //   role: "UX Designer",
  //   year: 2024,
  //   href: "/projects/hfrd",
  // },
];
