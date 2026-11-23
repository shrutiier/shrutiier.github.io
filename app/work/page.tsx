import Breadcrumbs from "@/components/Breadcrumbs";
import Footer from "@/components/Footer";
import RevealOnScroll from "@/components/RevealOnScroll";
import Work from "@/components/Work";

export const metadata = { title: "work · shrutiier" };

// The work, opened from the desk in the room. Laid out like a project page: breadcrumbs in the
// same mono line as a project's meta, then the title, then the case studies.
export default function WorkPage() {
  return (
    <main className="flex flex-col min-h-screen w-full">
      <RevealOnScroll />
      <div className="flex-1 flex flex-col page-column">
        <div className="flex flex-col pt-32">
          <Breadcrumbs trail={[{ label: "Home", href: "/" }, { label: "Work" }]} />

          <section className="mb-8 w-full reveal" data-reveal>
            <h1
              className="text-[30px] leading-none"
              style={{ fontFamily: "var(--font-ibm-plex-serif), serif", fontWeight: 700, color: "var(--accent)" }}
            >
              work
            </h1>
          </section>

          <Work />
        </div>

        <section className="mt-auto pt-16">
          <Footer />
        </section>
      </div>
    </main>
  );
}
