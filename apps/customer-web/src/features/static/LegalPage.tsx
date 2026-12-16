import { InlineAlert } from '@fixit/ui';
import { Page } from '@/components/Container';
import { useDocumentTitle } from '@/lib/useDocumentTitle';

export interface LegalSection { heading: string; body: string[] }
export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: LegalSection[] }) {
  useDocumentTitle(title);
  return (
    <Page title={title} description={`Last updated ${updated}`}>
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <nav aria-label="On this page" className="hidden lg:block lg:sticky lg:top-24 lg:self-start"><ol className="flex flex-col gap-1 text-sm">{sections.map((s, i) => <li key={s.heading}><a href={`#s-${i}`} className="block rounded-[var(--radius-sm)] px-2 py-1.5 text-muted hover:bg-surface-sunken hover:text-text">{i + 1}. {s.heading}</a></li>)}</ol></nav>
        <article className="max-w-3xl">
          <InlineAlert tone="warning" title="Placeholder copy" className="mb-6">This text is a draft written by the product team to show layout and tone. It must be reviewed and replaced by legal counsel before launch.</InlineAlert>
          {sections.map((s, i) => (
            <section key={s.heading} id={`s-${i}`} className="mb-8 scroll-mt-24"><h2 className="font-display text-lg font-semibold">{i + 1}. {s.heading}</h2>{s.body.map((p, k) => <p key={k} className="mt-3 text-base leading-relaxed text-text">{p}</p>)}</section>
          ))}
        </article>
      </div>
    </Page>
  );
}
