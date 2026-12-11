import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { uuid } from "../../lib/uuid";
import { api, apiBlob } from "../../lib/api";
import type { AdvisoryAnswer, AdvisoryFeedback, AdvisoryHistoryItem, DiseaseCase, KbSourceRef } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey } from "../../lib/i18n";
import { formatDate, formatNumber } from "../../lib/format";
import { mapError } from "../../lib/errors-ui";
import { track } from "../../lib/analytics";
import { Bot, Camera, CloudSun, Eye, FlaskConical, Info, SendHorizontal, Sprout, Stethoscope } from "lucide-react";
import { Badge, BlockError, Button, Card, ErrorBanner, Input, Modal, PageHeader, Skeleton, Spinner, useToast } from "../../components/ui";
import { confidenceSupportKey } from "./supportLabel";
import { answerModeLabel, shortKbVersion } from "./answerMeta";

/** Starter questions offered in the empty conversation (same copy as Home's shortcuts). */
const STARTERS: { key: DictKey; icon: typeof Sprout }[] = [
  { key: "aiActionPlant", icon: Sprout },
  { key: "aiActionFertilizer", icon: FlaskConical },
  { key: "aiActionWeather", icon: CloudSun },
];

const CROP_KEYWORDS = /rice|wheat|jute|mustard|maize|potato|ধান|গম|পাট|সরিষা|ভুট্টা|আলু/i;

/**
 * Photo-upload outcome. `queued` means the case is stored and awaiting an
 * agronomist (status PENDING_REVIEW) — it must never be rendered as a diagnosis
 * and must never be inferred from localized copy.
 */
type UploadState =
  | { kind: "idle" }
  | { kind: "busy" }
  | { kind: "queued" }
  | { kind: "error"; message: string };

/** Client-side downscale + JPEG re-encode (max dim 1280, q 0.82) before upload. */
async function compressImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas unavailable");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) throw new Error("encode failed");
    return blob;
  } catch {
    return file; // compression is best-effort; fall back to the original
  }
}

export default function Advisor() {
  const { session } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const location = useLocation();
  // A Home shortcut hands its question over in router state; the composer
  // starts with it so the farmer only has to press send.
  const [question, setQuestion] = useState(() => {
    const prompt = (location.state as { prompt?: unknown } | null)?.prompt;
    return typeof prompt === "string" ? prompt.slice(0, 1000) : "";
  });
  // The hand-over is single-use: drop it from history once read, so a reload or
  // Back does not refill a composer the farmer already sent or cleared.
  const navigate = useNavigate();
  useEffect(() => {
    if ((location.state as { prompt?: unknown } | null)?.prompt !== undefined) {
      navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
    }
  }, [location.state, location.pathname, location.search, location.hash, navigate]);
  const [chat, setChat] = useState<{
    /** Stable key: array-index keys break if the transcript ever reorders. */
    id: string;
    role: "user" | "ai";
    text: string;
    /**
     * A failed request is carried on the turn, not painted as an answer.
     * Previously the mapped error was pushed with `role: "ai"`, so a network
     * failure rendered inside the same bubble as real advice — in a product
     * whose premise is that nothing unverified is shown as agronomic guidance.
     */
    failed?: boolean;
    confidence?: number;
    low?: boolean;
    refs?: string[];
    /** Resolved source metadata for `refs` (same order); absent on older servers. */
    sources?: KbSourceRef[];
    /** Provenance of the answer: which engine and KB version produced it.*/
    provider?: string;
    model?: string;
    kbVersion?: string;
  }[]>([]);
  const [busy, setBusy] = useState(false);
  const [showAllCases, setShowAllCases] = useState(false);
  /**
   * The photo-upload outcome as a discriminated state.
   *
   * It used to be a message string with the branch decided by comparing it to
   * `t("pendingReview", lang)` at render time: switching the UI language between
   * the upload and the next paint re-classified a success as a failure (a green
   * "pending expert review" box turned into a red error banner showing that same
   * sentence), and any future copy edit could do the same silently. A tag cannot
   * drift from its message.
   */
  const [upload, setUpload] = useState<UploadState>({ kind: "idle" });
  const uploading = upload.kind === "busy";
  const [showHistory, setShowHistory] = useState(false);
  const [reporting, setReporting] = useState<AdvisoryHistoryItem | null>(null);
  const [reason, setReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  /**
   * AUD-201: the case photo viewer. The bytes only exist behind an
   * authenticated endpoint, so the modal fetches a Blob and shows it from an
   * object URL; the URL is revoked on close so photos do not accumulate in
   * memory (or linger in the DOM after the session locks).
   */
  const [photoCase, setPhotoCase] = useState<DiseaseCase | null>(null);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  // The only fetch on this screen is the user's disease-case list; the chat is
  // component state, never refetched. Its own resource means a failed list
  // fetch no longer has to be swallowed silently.
  const casesRes = useResource<DiseaseCase[]>("advisor-cases", () => api<DiseaseCase[]>("GET", "/disease/cases"));
  const cases = casesRes.data ?? [];

  // Stored advisories. This is the only surface carrying row ids (the chat list
  // is local state and POST /ai/advisory returns no id), so the report-a-problem
  // action attaches here.
  const historyRes = useResource<AdvisoryHistoryItem[]>("advisor-history", () => api<AdvisoryHistoryItem[]>("GET", "/ai/history"));
  const history = historyRes.data ?? [];

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    chatEndRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  }, [chat.length, busy]);

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    if (!question.trim() || busy) return;
    const q = question.trim();
    setChat((c) => [...c, { id: uuid(), role: "user", text: q }]);
    setQuestion("");
    setBusy(true);
    track("advisory_asked", { hasCrop: CROP_KEYWORDS.test(q) ? 1 : 0 });
    try {
      const res = await api<AdvisoryAnswer>("POST", "/ai/advisory", { question: q, lang });
      // Structured/plain answers both render gracefully: plain text keeps its
      // line breaks; grounded references are listed as source rows.
      setChat((c) => [
        ...c,
        {
          id: uuid(),
          role: "ai",
          text: res.answer,
          confidence: res.confidence,
          low: res.lowConfidenceFlag,
          refs: Array.isArray(res.groundedRefs) ? res.groundedRefs : [],
          sources: Array.isArray(res.groundedSources) ? res.groundedSources : [],
          provider: res.provider,
          model: res.model,
          kbVersion: res.kbVersion,
        },
      ]);
      // The server just stored this advisory; the collapsed history panel holds
      // an earlier fetch, so without this it shows a stale (pre-question) list
      // until a reload (found live 2026-10-19).
      invalidate("advisor-history");
    } catch (err) {
      setChat((c) => [...c, { id: uuid(), role: "ai", text: mapError(err, lang), failed: true }]);
    } finally {
      setBusy(false);
    }
  }

  async function uploadImage(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-selecting the same file
    if (!file || uploading) return;
    if (file.size > 8 * 1024 * 1024) {
      setUpload({ kind: "error", message: t("imageTooLarge", lang) });
      return;
    }
    setUpload({ kind: "busy" });
    track("disease_upload");
    try {
      const blob = await compressImage(file);
      const fd = new FormData();
      fd.append("image", blob, "crop.jpg");
      await api("POST", "/disease/cases", fd);
      setUpload({ kind: "queued" });
      // The old code awaited loadCases: that refetched exactly this resource.
      invalidate("advisor-cases");
    } catch (err) {
      setUpload({ kind: "error", message: mapError(err, lang) });
    }
  }

  /**
   * Fetch the stored photo of a case and show it in the modal (AUD-201).
   *
   * The request carries a sequence number: a response that lost the race to a
   * newer click (or to a close) must not overwrite the modal's state, and the
   * object URL it would otherwise create would leak (found by the run's
   * independent review). Object URLs are revoked on replacement, on close and
   * on unmount.
   */
  const photoSeq = useRef(0);
  const photoUrlRef = useRef<string | null>(null);

  function setPhotoObjectUrl(next: string | null) {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
    photoUrlRef.current = next;
    setPhotoUrl(next);
  }

  async function viewCasePhoto(c: DiseaseCase) {
    const seq = ++photoSeq.current;
    setPhotoCase(c);
    setPhotoError(null);
    setPhotoBusy(true);
    setPhotoObjectUrl(null);
    try {
      const blob = await apiBlob(`/disease/cases/${c.id}/image`);
      if (seq !== photoSeq.current) return; // superseded by a newer request
      setPhotoObjectUrl(URL.createObjectURL(blob));
    } catch (err) {
      if (seq === photoSeq.current) setPhotoError(mapError(err, lang));
    } finally {
      if (seq === photoSeq.current) setPhotoBusy(false);
    }
  }

  function closePhoto() {
    photoSeq.current++; // invalidate any in-flight fetch
    setPhotoCase(null);
    setPhotoError(null);
    setPhotoObjectUrl(null);
  }

  // Revoke the last object URL when the screen unmounts.
  useEffect(() => () => {
    if (photoUrlRef.current) URL.revokeObjectURL(photoUrlRef.current);
  }, []);

  function openReport(item: AdvisoryHistoryItem) {
    setReporting(item);
    setReason("");
    setReportError(null);
  }

  /**
   * Report-a-problem: POSTs the farmer's reason for a stored answer.
   * The API overwrites a previous report (there is one feedback slot per row),
   * so a repeat submission is simply accepted again and confirmed with the same
   * success toast. The row is updated from the response, never optimistically.
   */
  async function submitReport() {
    if (!reporting || reportBusy || reason.trim().length < 3) return;
    const id = reporting.id;
    setReportBusy(true);
    setReportError(null);
    try {
      const res = await api<AdvisoryFeedback>("POST", `/ai/history/${id}/feedback`, { reason: reason.trim() });
      historyRes.setData((historyRes.data ?? []).map((h) => (h.id === res.id ? { ...h, feedbackReason: res.feedbackReason, feedbackAt: res.feedbackAt } : h)));
      toast.success(t("feedbackThanks", lang));
      setReporting(null);
    } catch (err) {
      setReportError(mapError(err, lang));
    } finally {
      setReportBusy(false);
    }
  }

  const visibleCases = showAllCases ? cases : cases.slice(0, 5);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader icon={<Bot className="h-5 w-5" aria-hidden />} title={t("aiAgent", lang)} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      <div className="min-w-0 space-y-3">
      {/* The disclaimer is a standing note, not fine print: advice is
          keyword-grounded and must be checked before any chemical goes on. */}
      <p className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-enterprise-ai-light px-3.5 py-2.5 text-sm leading-relaxed text-stone-700">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-enterprise-ai" aria-hidden />
        <span>{t("advisoryDisclaimer", lang)}</span>
      </p>

      <section className="flex min-h-[420px] flex-col rounded-card border border-surface-border bg-surface-card">
        <div className="flex-1 space-y-4 p-4 sm:p-5">
        {chat.length === 0 && !busy && (
          // Title plus starter questions that fill the composer — a way in,
          // not a script.
          <div className="flex flex-col items-center gap-4 py-8 text-center">
            <span aria-hidden className="flex h-12 w-12 items-center justify-center rounded-full bg-enterprise-ai-light text-enterprise-ai">
              <Sprout className="h-6 w-6" />
            </span>
            <h2 className="text-base font-semibold text-stone-800">{t("aiAgent", lang)}</h2>
            <div className="flex flex-wrap justify-center gap-2">
              {STARTERS.map(({ key, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setQuestion(t(key, lang))}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-surface-border-strong bg-surface-card px-4 text-sm font-medium text-stone-700 transition-colors hover:border-indigo-200 hover:bg-enterprise-ai-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                >
                  <Icon className="h-4 w-4 text-enterprise-ai" aria-hidden />
                  {t(key, lang)}
                </button>
              ))}
            </div>
          </div>
        )}
        {/* role="log" + polite: appended turns (and failures) are announced. */}
        <div
          role="log"
          aria-live="polite"
          aria-label={t("advisorTranscriptLabel", lang)}
          className="space-y-4"
        >
          {chat.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-action px-4 py-2.5 text-sm text-white">
                {m.text}
              </div>
            ) : m.failed ? (
              // A request that never reached the model is an error, not an answer.
              <div key={m.id} data-turn="assistant" className="max-w-[90%]">
                <ErrorBanner message={m.text} />
              </div>
            ) : (
              <div key={m.id} data-turn="assistant" className="flex max-w-[92%] gap-2.5">
                <span aria-hidden className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-enterprise-ai-light text-enterprise-ai">
                  <Bot className="h-4 w-4" />
                </span>
                <div className="min-w-0 space-y-2">
                <div className="whitespace-pre-wrap rounded-2xl rounded-tl-md border border-surface-border bg-surface-subdued px-4 py-3 text-sm leading-relaxed text-stone-800">{m.text}</div>
                <div className="flex flex-wrap items-center gap-2 px-1">
                {m.confidence !== undefined && (
                  // A coarse support band, never a percentage: the score is a
                  // keyword-retrieval heuristic, not a calibrated probability.
                  // Green only when every cited source is reviewed: a strong
                  // keyword match against unreviewed text is not "good" support.
                  <Badge tone={confidenceSupportKey(m.confidence ?? 0, m.low ?? false) === "lowConfidence" ? "warning" : m.sources?.some((x) => x.status === "UNSOURCED") ? "default" : "success"}>
                    {t(confidenceSupportKey(m.confidence ?? 0, m.low ?? false), lang)}
                  </Badge>
                )}
                {m.kbVersion && (
                  <span className="text-xs text-stone-500">
                    {answerModeLabel(m.provider ?? "", m.model ?? "", lang)} · {t("advisorKbVersion", lang, { v: shortKbVersion(m.kbVersion) })}
                  </span>
                )}
                </div>
                {m.refs && m.refs.length > 0 && (
                  <ul className="space-y-0.5 px-1 text-xs text-stone-500">
                    <li className="font-semibold text-stone-600">{t("advisorSource", lang)}</li>
                    {m.refs.map((r, ri) => {
                      // Resolved title when the server sent metadata; the raw id
                      // only as a fallback for older servers.
                      const src = m.sources?.find((x) => x.id === r);
                      return (
                        <li key={ri}>
                          · {src ? (lang === "bn" ? src.titleBn ?? src.titleEn : src.titleEn) : r}
                          {src?.status === "UNSOURCED" && <span className="text-amber-700"> · {t("advisorSourceUnreviewed", lang)}</span>}
                        </li>
                      );
                    })}
                  </ul>
                )}
                </div>
              </div>
            )
          )}
          <div ref={chatEndRef} />
        </div>
        {busy && (
          <div role="status" className="flex items-center gap-2 text-sm text-stone-500">
            <Spinner className="h-4 w-4 text-enterprise-ai" /> {t("loading", lang)}
          </div>
        )}
        </div>

        <form onSubmit={ask} noValidate className="flex items-end gap-2 border-t border-surface-border p-3 sm:p-4">
          <Input
            aria-label={t("questionInputLabel", lang)}
            className="flex-1"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={t("askPlaceholder", lang)}
            maxLength={1000}
          />
          <Button type="submit" className="min-h-[48px] shrink-0" disabled={busy || !question.trim()}>
            <SendHorizontal className="h-4 w-4" aria-hidden />
            <span className="max-sm:sr-only">{t("send", lang)}</span>
          </Button>
        </form>
      </section>
      </div>

      <aside className="min-w-0 space-y-4">
      <Card className="space-y-3">
        <div className="flex items-center gap-3">
          <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-iconBox bg-warning-bg text-warning-text"><Stethoscope className="h-[18px] w-[18px]" /></span>
          <h2 className="card-title text-stone-900">{t("diseaseCheck", lang)}</h2>
        </div>
        <p className="text-sm leading-relaxed text-stone-600">{t("diseaseCheckHint", lang)}</p>
        {/* The label is the visible focus target for the sr-only file input
            inside it, so the ring is drawn with focus-within. `sr-only` (not
            `hidden`) keeps the input in the tab order. */}
        <label className="inline-flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-2 rounded-button border border-dashed border-surface-border-strong bg-surface-subdued px-4 py-2 text-sm font-semibold text-stone-800 transition-colors hover:border-brand-400 hover:bg-brand-50 focus-within:ring-2 focus-within:ring-[var(--ring-color)] focus-within:ring-offset-2 ring-offset-[var(--color-surface-bg)]">
          <Camera className="h-5 w-5 text-brand-600" aria-hidden /> {t("uploadPhoto", lang)}
          <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={uploadImage} disabled={uploading} />
        </label>
        {upload.kind === "busy" && (
          <p role="status" className="flex items-center gap-2 text-sm text-stone-500">
            <Spinner className="h-4 w-4" /> {t("compressingImage", lang)}
          </p>
        )}
        {upload.kind === "queued" && (
          <div role="status" className="rounded-lg bg-success-bg px-3 py-2 text-xs text-success-text">
            {t("pendingReview", lang)}
          </div>
        )}
        {upload.kind === "error" && <ErrorBanner message={upload.message} />}

        <BlockError error={casesRes.error} retryLabel={t("retry", lang)} onRetry={() => void casesRes.reload()} />

        {casesRes.loading ? (
          <Skeleton className="h-10 w-full" />
        ) : cases.length > 0 ? (
          <div className="pt-1">
            <h3 className="mb-2 text-xs font-semibold text-stone-500">{t("myCases", lang)}</h3>
            <ul className="divide-y divide-surface-border rounded-xl border border-surface-border">
              {visibleCases.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
                  <span className="text-stone-600">{formatDate(c.createdAt, lang)}</span>
                  <span className="flex items-center gap-1.5">
                    {c.status === "REVIEWED" ? (
                      <Badge tone="success">{t("reviewed", lang)}</Badge>
                    ) : (
                      <Badge tone="default">{t("pendingReview", lang)}</Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void viewCasePhoto(c)}
                      aria-label={t("viewPhoto", lang)}
                    >
                      <Eye className="h-4 w-4" aria-hidden /> <span className="max-sm:sr-only">{t("viewPhoto", lang)}</span>
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            {cases.length > 5 && (
              <Button variant="ghost" size="sm" className="mt-1" onClick={() => setShowAllCases((v) => !v)}>
                {showAllCases ? t("showLess", lang) : `${t("viewAll", lang)} (${formatNumber(cases.length, lang)})`}
              </Button>
            )}
          </div>
        ) : null}
      </Card>

      {/* Stored advisories — the only surface with row ids, so report-a-problem
 lives on these rows. Collapsed by default; the chat stays the
 primary surface.*/}
      <section className="space-y-2">
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          aria-expanded={showHistory}
          onClick={() => setShowHistory((v) => !v)}
        >
          {showHistory ? t("showLess", lang) : t("advisorHistory", lang)}
        </Button>
        {showHistory && (
          <Card variant="static" className="space-y-2">
            <BlockError error={historyRes.error} retryLabel={t("retry", lang)} onRetry={() => void historyRes.reload()} />
            {historyRes.loading ? (
              <Skeleton className="h-14 w-full" />
            ) : history.length === 0 && !historyRes.error ? (
              <p className="text-xs text-stone-500">{t("advisorNoHistory", lang)}</p>
            ) : (
              <ul className="space-y-2">
                {history.map((h) => (
                  <li key={h.id} className="space-y-1 rounded-xl border border-surface-border bg-surface-subdued px-3 py-2">
                    <p className="text-xs text-stone-500">{formatDate(h.createdAt, lang)}</p>
                    <p className="text-sm leading-snug text-stone-700">{h.question}</p>
                    {h.feedbackAt ? (
                      // The stored report is reflected from the server fields, not
                      // from local state: a reload shows the same "Reported" row.
                      <p className="text-xs font-medium text-success-text" title={h.feedbackReason ?? undefined}>
                        ✓ {t("feedbackReported", lang)}
                      </p>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openReport(h)}
                        className="rounded-chip text-xs font-medium text-stone-500 underline decoration-stone-300 underline-offset-2 transition-colors hover:text-link focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                      >
                        {t("reportIssue", lang)}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </section>
      </aside>
      </div>

      {reporting && (
        <Modal
          title={t("reportIssueTitle", lang)}
          onClose={() => setReporting(null)}
          closeLabel={t("close", lang)}
          footer={
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setReporting(null)} disabled={reportBusy}>{t("cancel", lang)}</Button>
              <Button onClick={() => void submitReport()} loading={reportBusy} disabled={reason.trim().length < 3}>{t("reportSubmit", lang)}</Button>
            </div>
          }
        >
          <p className="text-sm text-stone-600">{t("reportIssueBody", lang)}</p>
          <p className="mt-2 line-clamp-2 text-xs text-stone-500">{reporting.question}</p>
          <textarea
            aria-label={t("reportReasonLabel", lang)}
            className="mt-3 w-full rounded-input border border-surface-border-strong bg-surface-card px-3.5 py-2.5 text-base text-stone-900 placeholder:text-stone-500 focus:border-brand-600 focus:outline-none focus-visible:ring-[3px] focus-visible:ring-brand-100"
            rows={4}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          {reportError && <div className="mt-2"><ErrorBanner message={reportError} /></div>}
        </Modal>
      )}

      {photoCase && (
        <Modal title={t("viewPhoto", lang)} onClose={closePhoto} closeLabel={t("close", lang)}>
          {photoBusy && (
            <p role="status" className="flex items-center gap-2 text-sm text-stone-500">
              <Spinner className="h-4 w-4" /> {t("loading", lang)}
            </p>
          )}
          {photoError && <ErrorBanner message={photoError} />}
          {photoUrl && !photoError && (
            <img
              src={photoUrl}
              alt={t("casePhotoAlt", lang)}
              className="max-h-[70vh] w-full rounded-lg object-contain"
            />
          )}
        </Modal>
      )}
    </div>
  );
}
