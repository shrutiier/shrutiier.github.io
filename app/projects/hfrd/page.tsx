// import BackLink from "@/components/BackLink"; // the back link went to the old homepage; breadcrumbs replace it
import Breadcrumbs from "@/components/Breadcrumbs";
import Footer from "@/components/Footer";
import RevealOnScroll from "@/components/RevealOnScroll";

export default function ProjectPage() {
  return (
    <main className="flex flex-col min-h-screen w-full">
      <RevealOnScroll />
      {/* Main Content Container */}
      <div className="flex-1 flex flex-col page-column">
        <div className="flex flex-col pt-32">
          {/* Meta Info */}
          {/* <BackLink /> */}
          <Breadcrumbs trail={[{ label: "Home", href: "/" }, { label: "Work", href: "/work" }, { label: "Human Factors Research & Design" }]} className="mb-6" />

          <section className="mb-2 w-full">
            <p className="text-[14px] text-muted-foreground">
              Human Factors Research &amp; Design · UX Designer · 2024
            </p>
          </section>

          {/* Intro Section */}
          <section className="mb-12 w-full reveal" data-reveal>
            <h1 className="text-2xl md:text-3xl font-semibold text-foreground mb-6">
              Human Factors Research &amp; Design
            </h1>
            {/* Placeholder until the case study is written */}
            <p className="text-muted-foreground leading-relaxed">In progress</p>
          </section>
        </div>

        {/* Footer — pushed to the bottom of the page, even when the content is short */}
        <div className="mt-auto pt-6 pb-10">
          <Footer />
        </div>
      </div>
    </main>
  );
}
