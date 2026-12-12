import Link from "next/link";
import Footer from "@/components/Footer";
import Work from "@/components/Work";
// import Art from "@/components/Photos"; // artworks hidden for now
import RevealOnScroll from "@/components/RevealOnScroll";
import Pond from "@/components/Pond";
import LastPlayed from "@/components/LastPlayed";
import VisitorCount from "@/components/VisitorCount";

export default function Home() {
  return (
    <main className="flex-1 flex flex-col w-full min-h-screen">
      <RevealOnScroll />
      {/* Centered container — has horizontal padding only on larger screens */}
      {/* flex-1 lets the column fill the screen, so the footer can sit at the bottom */}
      <div className="flex flex-1 flex-col page-column">
        {/* Pond, name, projects and last played sit an equal 88px apart (was gap-16, 64px). */}
        <div className="flex flex-col gap-22 pt-20">
          {/* Pond — runs between the guide lines and fades into the page on every side */}
          <section className="reveal" data-reveal>
            <div className="page-bleed">
              <Pond />
            </div>
          </section>

          {/* Header Section */}
          <section className="flex flex-col reveal" data-reveal>
            <div className="mb-2 flex items-baseline gap-2">
              <h1
                className="text-[30px] md:text-[30px] leading-none"
                style={{
                  fontFamily: "var(--font-ibm-plex-serif), serif",
                  fontWeight: 700,
                  // color: "var(--accent)", // the green, before the pond went black and white
                  color: "var(--foreground)", // black and white, like the pond
                  // color: "color-mix(in srgb, var(--accent) 72%, black)", // a darker green than the accent (tried, went back)
                }}
              >
                {/* The name opens the about page. */}
                <Link href="/about" className="transition-opacity hover:opacity-80">
                  shruti iyer
                </Link>
              </h1>
            </div>
            <p className="text-muted-foreground text-[15px] max-w-2xl">Product Designer</p>
          </section>

          {/* Work — the heading, then each project, fading up as one sequence (see Work) */}
          <section data-reveal-group>
            <h2
              className="mb-[6px] font-mono text-[12px] uppercase tracking-wide text-muted-foreground reveal"
              data-reveal
            >
              work
            </h2>
            <Work />
            {/* <Art /> — artworks hidden for now */}
          </section>

          {/* Playground — small tools and games like World Time, laid out like the work list */}
          <section data-reveal-group>
            <h2
              className="mb-[6px] font-mono text-[12px] uppercase tracking-wide text-muted-foreground reveal"
              data-reveal
            >
              playground
            </h2>
            <Work experiments />
          </section>

          {/* Last played and visit tally — part of the page, not the pinned footer */}
          <section className="text-xs reveal" data-reveal>
            <h2 className="mb-4 font-mono text-[12px] uppercase tracking-wide text-muted-foreground">
              last played
            </h2>
            <LastPlayed />
            <VisitorCount />
          </section>
        </div>

        {/* Footer — copyright and links, pinned to the bottom of the page when the content is short */}
        <section className="mt-auto pt-16">
          <Footer />
        </section>
      </div>
    </main>
  );
}
