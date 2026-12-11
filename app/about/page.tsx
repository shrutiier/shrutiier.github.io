import Link from "next/link";
import BackLink from "@/components/BackLink";
import Footer from "@/components/Footer";
import RevealOnScroll from "@/components/RevealOnScroll";

export const metadata = { title: "about · shrutiier" };

// About me, opened from the name on the home page. Laid out like the project pages: a Back link,
// the green serif title, then a few short paragraphs.
export default function AboutPage() {
  return (
    <main className="flex flex-col min-h-screen w-full">
      <RevealOnScroll />
      <div className="flex-1 flex flex-col page-column">
        <div className="flex flex-col pt-32">
          <BackLink />

          <section className="mb-8 w-full reveal" data-reveal>
            <h1
              className="text-[30px] leading-none"
              style={{
                fontFamily: "var(--font-ibm-plex-serif), serif",
                fontWeight: 700,
                color: "var(--accent)",
              }}
            >
              about
            </h1>
          </section>

          <section
            className="flex w-full max-w-2xl flex-col gap-5 text-muted-foreground leading-relaxed reveal"
            data-reveal
          >
            <p>I&apos;m Shruti, currently working as a product designer at f1studioz.</p>
            <p>
              Outside my 9-5, I split my time between exercising, my ongoing study of human figures,
              and (occasionally) posting my AI experiments on{" "}
              <a
                href="https://x.com/shrutiier"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4 transition-colors hover:text-accent-muted"
              >
                X
              </a>
              .
            </p>
            <p>The koi pond on the home page was a personal choice.</p>
            <p>
              See my{" "}
              <Link
                href="/"
                className="underline underline-offset-4 transition-colors hover:text-accent-muted"
              >
                work
              </Link>
              , or say hello on{" "}
              <a
                href="https://www.linkedin.com/in/shrutiiyer17/"
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-4 transition-colors hover:text-accent-muted"
              >
                LinkedIn
              </a>{" "}
              or by{" "}
              <a
                href="mailto:shrutiiyer17@gmail.com"
                className="underline underline-offset-4 transition-colors hover:text-accent-muted"
              >
                mail
              </a>
              .
            </p>
          </section>
        </div>

        <section className="mt-auto pt-16">
          <Footer />
        </section>
      </div>
    </main>
  );
}
