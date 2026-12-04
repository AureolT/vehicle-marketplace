import type { ReactNode } from 'react';
import { FormAlert } from '@/components/ui/form-alert';

export interface LegalSection {
  id: string;
  title: string;
  content: ReactNode;
}

// Page légale (conditions, confidentialité, mentions) : sommaire et sections numérotées.
// Textes de travail tirés des règles du service, à faire relire par un juriste avant l'ouverture.
export function LegalPage({
  title,
  version,
  sections,
}: {
  title: string;
  version: string;
  sections: LegalSection[];
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-h1">{title}</h1>
        <p className="text-small text-secondary">{version}</p>
      </div>
      <FormAlert tone="info">
        Texte de travail tiré des règles du service, en cours de relecture par un juriste pendant la
        bêta.
      </FormAlert>
      <div className="grid gap-8 lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Sommaire" className="lg:sticky lg:top-6 lg:self-start">
          <ol className="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4 text-small">
            {sections.map(({ id, title: sectionTitle }, index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="block rounded-sm px-2 py-1.5 text-secondary hover:bg-subtle hover:text-primary"
                >
                  {index + 1}. {sectionTitle}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="flex max-w-2xl flex-col gap-8">
          {sections.map(({ id, title: sectionTitle, content }, index) => (
            <section
              key={id}
              id={id}
              className="flex scroll-mt-6 flex-col gap-3 text-body text-secondary [&_a]:font-medium [&_a]:text-brand [&_a]:underline [&_a]:underline-offset-4 [&_li]:ml-5 [&_ul]:list-disc"
            >
              <h2 className="text-h2 text-primary">
                {index + 1}. {sectionTitle}
              </h2>
              {content}
            </section>
          ))}
        </div>
      </div>
    </>
  );
}
