import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HomeDropzone } from "@/components/home-dropzone";
import { buttonClass } from "@/components/ui";
import { USE_CASES, findUseCase } from "@/lib/content/use-cases";

export const dynamicParams = false;

export const generateStaticParams = () => USE_CASES.map((u) => ({ slug: u.slug }));

export const generateMetadata = async ({ params }: PageProps<"/uses/[slug]">): Promise<Metadata> => {
  const { slug } = await params;
  const useCase = findUseCase(slug);
  if (!useCase) return {};
  return { title: useCase.title, description: useCase.description, alternates: { canonical: `/uses/${slug}` } };
};

const List = ({ items, numbered = false }: { items: string[]; numbered?: boolean }) => {
  const Tag = numbered ? "ol" : "ul";
  return (
    <Tag className={`mt-3 space-y-2 pl-5 text-gray-700 ${numbered ? "list-decimal" : "list-disc"}`}>
      {items.map((i) => (
        <li key={i}>{i}</li>
      ))}
    </Tag>
  );
};

export default async function UseCasePage({ params }: PageProps<"/uses/[slug]">) {
  const { slug } = await params;
  const useCase = findUseCase(slug);
  if (!useCase) notFound();
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:py-16">
      <div className="grid gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div>
          <p className="text-sm font-medium text-accent">{useCase.short}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{useCase.headline}</h1>
          <p className="mt-4 text-lg text-gray-700">{useCase.intro}</p>
          <p className="mt-4 text-sm text-gray-600">Counts: {useCase.targets.join(", ")}</p>
          <p className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            <Link href="/demo" className="link font-medium text-gray-900">
              See an example report
            </Link>
            <Link href="/benchmark" className="link font-medium text-gray-900">
              How accurate it is
            </Link>
          </p>
        </div>
        <HomeDropzone href={`/new?for=${useCase.slug}`} />
      </div>

      <div className="mt-14 grid gap-10 md:grid-cols-3">
        <section>
          <h2 className="text-lg font-semibold">How to set it up</h2>
          <List items={useCase.setup} numbered />
        </section>
        <section>
          <h2 className="text-lg font-semibold">What you get</h2>
          <List items={useCase.outputs} />
        </section>
        <section>
          <h2 className="text-lg font-semibold">Tips for good video</h2>
          <List items={useCase.tips} />
        </section>
      </div>

      <div className="mt-14 rounded-lg bg-gray-50 px-6 py-8 text-center">
        <p className="text-lg font-medium">Try it on your own video. Free accounts count 15 minutes of video a month.</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          <Link href={`/new?for=${useCase.slug}`} className={buttonClass("primary", "lg")}>
            Count a video
          </Link>
          <Link href="/pricing" className={buttonClass("secondary", "lg")}>
            See pricing
          </Link>
        </div>
      </div>
    </div>
  );
}
