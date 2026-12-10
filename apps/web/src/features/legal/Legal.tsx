import { Link } from "react-router-dom";
import { ArrowLeft, FileText, ShieldCheck, Trash2 } from "lucide-react";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { formatDate } from "../../lib/format";
import { LangToggle, usePublicLang } from "../../lib/publicLanguage";
import { LEGAL_DOCS, LEGAL_META } from "./content";
import { LEGAL_ROUTES } from "./routes";
import type { LegalDoc } from "./content";

const ICONS: Record<LegalDoc["id"], typeof FileText> = {
  privacy: ShieldCheck,
  terms: FileText,
  deletion: Trash2,
};

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2";

const URL_RE = /(https?:\/\/[^\s)]+)/g;

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";

/** A version string such as "1.1" in the page's digits (it is a label, not a quantity). */
function localDigits(s: string, lang: Lang): string {
  return lang === "bn" ? s.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d) : s;
}

/**
 * The policy date is a calendar day. Read at noon UTC it is the same day in
 * every time zone the app is used in, so formatDate cannot shift it a day back.
 */
function policyDate(day: string, lang: Lang): string {
  return formatDate(`${day}T12:00:00Z`, lang);
}

/**
 * Legal copy with embedded URLs turned into real links: the deletion page
 * carries the request URL, and a raw URL can neither be tapped nor wrapped.
 */
function withLinks(text: string, keyPrefix: string) {
  // A capturing split puts each URL at its own index; testing the prefix avoids
  // a stateful global-regex test.
  return text.split(URL_RE).map((part, i) =>
    part.startsWith("http") ? (
      <a
        key={`${keyPrefix}-${i}`}
        href={part}
        target="_blank"
        rel="noreferrer noopener"
        // `link` is a bare CSS variable, so an opacity modifier on it cannot resolve.
        className="break-all font-medium text-link underline decoration-brand-200 underline-offset-2 hover:decoration-link"
      >
        {part}
      </a>
    ) : (
      <span key={`${keyPrefix}-${i}`}>{part}</span>
    )
  );
}

/**
 * Public legal pages (/privacy, /terms, /account-deletion). Reachable without
 * signing in: Google Play requires the privacy policy and the deletion
 * instructions at a public URL, and a locked-out user must still be able to
 * read how to delete their data.
 */
export default function Legal({ docId }: { docId: LegalDoc["id"] }) {
  // The visitor's own reading choice, not the account's: the page is public and
  // has to carry its own language control.
  const [lang, setLang] = usePublicLang();
  const doc = LEGAL_DOCS[docId];
  const Icon = ICONS[doc.id];
  const pick = (v: { bn: string; en: string }) => (lang === "bn" ? v.bn : v.en);

  return (
    <main id="main" tabIndex={-1} className="mx-auto max-w-5xl px-4 pb-16 pt-4 outline-none sm:px-6 sm:pt-6">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className={`inline-flex min-h-[44px] items-center gap-1.5 rounded px-1 text-sm font-semibold text-link hover:underline ${FOCUS}`}>
          <ArrowLeft className="h-4 w-4" aria-hidden />
          {t("backHome", lang)}
        </Link>
        <LangToggle lang={lang} onChange={setLang} />
      </div>

      <header className="mt-6 max-w-prose">
        <span
          aria-hidden
          className="inline-flex h-10 w-10 items-center justify-center rounded-iconBox border border-surface-border bg-surface-card text-brand-600"
        >
          <Icon className="h-5 w-5" />
        </span>
        <h1 className="mt-3 text-2xl font-semibold leading-tight text-stone-900 sm:text-3xl">{pick(doc.title)}</h1>
        <p className="mt-2 text-base leading-relaxed text-stone-700">{pick(doc.summary)}</p>
        <p className="mt-2 text-sm text-stone-500">
          {t("legalVersionLabel", lang)} {localDigits(LEGAL_META.version, lang)} · {t("legalLastUpdated", lang)}{" "}
          <time dateTime={LEGAL_META.updated}>{policyDate(LEGAL_META.updated, lang)}</time>
        </p>
      </header>

      {/* The document content is a bilingual data module (./content); only the
          chrome around it goes through the dictionary. */}
      <nav aria-label={t("legalNavAria", lang)} className="mt-6 flex flex-wrap gap-2">
        {LEGAL_ROUTES.map(({ id, path }) => {
          const active = id === doc.id;
          return (
            <Link
              key={id}
              to={path}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-[44px] items-center rounded-full border px-4 text-sm font-medium transition-colors motion-reduce:transition-none ${FOCUS} ${
                active
                  ? "border-transparent bg-action text-white"
                  : "border-surface-border-strong bg-surface-card text-stone-700 hover:bg-stone-50"
              }`}
            >
              {pick(LEGAL_DOCS[id].title)}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_240px] lg:items-start">
        <article className="rounded-card border border-surface-border bg-surface-card px-5 py-6 sm:px-8 sm:py-8">
          <div className="max-w-prose space-y-8">
            {doc.sections.map((section, i) => (
              <section key={i} id={`legal-s${i + 1}`} aria-labelledby={`legal-s${i + 1}-h`} className="scroll-mt-6 space-y-3">
                <h2 id={`legal-s${i + 1}-h`} className="text-lg font-semibold leading-snug text-stone-900">
                  {pick(section.heading)}
                </h2>
                {section.paragraphs?.map((p, j) => (
                  <p key={`p${j}`} className="break-words text-base leading-relaxed text-stone-700 [overflow-wrap:anywhere]">
                    {withLinks(pick(p), `p${i}-${j}`)}
                  </p>
                ))}
                {section.bullets && (
                  <ul className="list-disc space-y-2 pl-5 text-base leading-relaxed text-stone-700 marker:text-stone-500 [overflow-wrap:anywhere]">
                    {section.bullets.map((b, j) => (
                      <li key={`b${j}`}>{withLinks(pick(b), `b${i}-${j}`)}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>
        </article>

        {/* Desktop contents list: the documents are long enough to need one. */}
        <nav aria-labelledby="legal-contents-title" className="hidden lg:sticky lg:top-6 lg:block">
          <h2 id="legal-contents-title" className="text-sm font-semibold text-stone-900">
            {t("legalContentsTitle", lang)}
          </h2>
          <ol className="mt-2 space-y-0.5 border-l border-surface-border">
            {doc.sections.map((section, i) => (
              <li key={i}>
                <a
                  href={`#legal-s${i + 1}`}
                  className={`-ml-px flex min-h-[44px] items-center border-l border-transparent py-1.5 pl-3 text-sm leading-snug text-stone-600 hover:border-stone-400 hover:text-stone-900 ${FOCUS}`}
                >
                  {pick(section.heading)}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </div>
    </main>
  );
}
