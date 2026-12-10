import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Check, Clock3, Landmark, Receipt, Wallet } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import type { MembershipPlan, PaymentIntent, PaymentListItem, WalletData, WalletSummary, Withdrawal } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { formatBDT, formatDateTime, formatNumber, takaToPaisa } from "../../lib/format";
import { channelLabel, membershipBenefitLabel, paymentPurposeLabel, tierLabel, withdrawalStatusLabel } from "../../lib/labels";
import { statusTone } from "../../lib/status-tone";
import { mapError } from "../../lib/errors-ui";
import { toAsciiDigits } from "../../lib/digits";
import { track } from "../../lib/analytics";
import { uuid } from "../../lib/uuid";
import { StepUpAuth } from "../../components/StepUpAuth";
import {
  Badge, BlockError, Button, Card, EmptyState, ErrorBanner, Input, Label, Modal, PageHeader, SectionHeader, Select, Skeleton, useConfirm, useToast,
} from "../../components/ui";
import { ledgerReasonLabel, referenceFromReason } from "./walletLabels";

const MIN_WITHDRAWAL_PAISA = 10_000; // mirrors the API rule
const CHANNELS = ["BKASH", "NAGAD", "BANK"] as const;

const PENDING_WITHDRAWAL_KEY = "withdrawal:pendingReqId";

/**
 * One idempotency key per withdrawal attempt, reused across retries and even a
 * page reload: the API dedupes on it, so a retried or double-tapped request
 * replays the original withdrawal instead of reserving a second hold. `api()`
 * cannot set an `Idempotency-Key` header, so the key travels in the body's
 * `clientRequestId` field, the same contract checkout uses. `uuid()`, never a
 * bare `crypto.randomUUID()`, which throws on old WebViews.
 */
function pendingWithdrawalKey(): string {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(PENDING_WITHDRAWAL_KEY);
  } catch {
    /* storage blocked (private mode) — no persisted key to reuse */
  }
  if (stored) return stored;
  const id = uuid();
  try {
    localStorage.setItem(PENDING_WITHDRAWAL_KEY, id);
  } catch {
    /* not persisted: still idempotent within this page's life */
  }
  return id;
}

function clearPendingWithdrawalKey(): void {
  try {
    localStorage.removeItem(PENDING_WITHDRAWAL_KEY);
  } catch {
    /* storage blocked — nothing to clear */
  }
}

/** Taka typed on either keyboard (০-৯ or 0-9); NaN when it is not a number. */
function parseTaka(raw: string): number {
  return Number(toAsciiDigits(raw).trim());
}

/** One month figure: a row on phones, a column from `sm`. Never truncated. */
function MonthFigure({ icon, label, value, valueClass = "text-stone-900" }: { icon: ReactNode; label: string; value: string; valueClass?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3 sm:block sm:px-4 sm:py-0 sm:first:pl-0">
      <dt className="flex min-w-0 items-center gap-1.5 text-sm text-stone-500">
        <span aria-hidden className="shrink-0 text-stone-500">{icon}</span>
        {label}
      </dt>
      <dd className={`whitespace-nowrap text-base font-semibold tabular-nums sm:mt-1 sm:text-lg ${valueClass}`}>{value}</dd>
    </div>
  );
}

function ListSkeleton({ rows }: { rows: number }) {
  return (
    <Card className="space-y-3">
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-10 w-full" />)}
    </Card>
  );
}

function membershipExpiryBadge(summary: WalletSummary | null, tier: string, lang: Lang): ReactNode {
  const membership = summary?.membership;
  if (!membership || membership.tier !== tier || !membership.expiresAt) return null;
  const daysLeft = Math.ceil((new Date(membership.expiresAt).getTime() - Date.now()) / 86400000);
  if (daysLeft <= 7 && daysLeft >= 0) return <Badge tone="warning">{t("walletExpiresIn", lang, { days: formatNumber(daysLeft, lang) })}</Badge>;
  if (daysLeft < 0) return <Badge tone="danger">{t("membershipExpired", lang)}</Badge>;
  return null;
}

export default function WalletPage() {
  const { session, refresh } = useSession();
  const lang = session?.lang ?? "bn";
  const toast = useToast();
  const confirm = useConfirm();

  // Five independent endpoints, five independent resources: a failure in any
  // one block leaves the others on screen.
  const walletRes = useResource<WalletData>("wallet", () => api<WalletData>("GET", "/wallet"));
  const summaryRes = useResource<WalletSummary>("wallet-summary", () => api<WalletSummary>("GET", "/wallet/summary"));
  const withdrawalsRes = useResource<Withdrawal[]>("wallet-withdrawals", () => api<Withdrawal[]>("GET", "/wallet/withdrawals"));
  const paymentsRes = useResource<PaymentListItem[]>("wallet-payments", () => api<PaymentListItem[]>("GET", "/payments"));
  const plansRes = useResource<MembershipPlan[]>("wallet-plans", () => api<MembershipPlan[]>("GET", "/membership/plans"));

  const wallet = walletRes.data;
  const summary = summaryRes.data;
  const withdrawals = withdrawalsRes.data ?? [];
  const plans = plansRes.data ?? [];

  // Withdraw dialog
  const [wdOpen, setWdOpen] = useState(false);
  const [wdAmount, setWdAmount] = useState("");
  const [wdChannel, setWdChannel] = useState<(typeof CHANNELS)[number]>("BKASH");
  // The step-up code the withdrawal must carry: the API refuses the request
  // without it, before any hold is reserved.
  const [wdOtp, setWdOtp] = useState("");
  // Learned from /auth/otp/stepup: false while SMS is a placeholder. The server
  // then waives the gate, and the UI must not demand a code.
  const [wdStepUpEnforced, setWdStepUpEnforced] = useState(true);
  const wdOtpReady = /^\d{6}$/.test(wdOtp);
  const [wdErr, setWdErr] = useState("");
  const [wdBusy, setWdBusy] = useState(false);
  const [planBusyTier, setPlanBusyTier] = useState<string | null>(null);

  async function buyPlan(tier: string) {
    // In-flight guard before the dialog, so a second tap cannot open a second
    // confirm and reach a second POST /payments/intent for the same tier.
    if (planBusyTier) return;
    const plan = plans.find((p) => p.tier === tier);
    const okToBuy = await confirm({
      title: t("membershipConfirmTitle", lang),
      body: t("membershipConfirmBody", lang, {
        tier: tierLabel(tier, lang),
        price: plan ? formatBDT(plan.pricePaisa, lang) : "—",
      }),
      confirmLabel: t("payNow", lang),
      cancelLabel: t("cancel", lang),
    });
    if (!okToBuy) return;
    setPlanBusyTier(tier);
    try {
      const intent = await api<PaymentIntent>("POST", "/payments/intent", {
        purposeType: "MEMBERSHIP",
        purposeId: tier,
      });

      if (intent.redirectUrl) {
        // Real gateway: the purchase completes on the hosted checkout page and
        // the membership is activated by the verified payment, not by this click.
        window.location.assign(intent.redirectUrl);
        return;
      }
      if (intent.providerMode !== "sandbox") {
        // Nothing was collected, so nothing is activated: report pending
        // instead of a success that did not happen.
        toast.info(t("paymentPendingNote", lang));
        return;
      }
      await api("POST", `/payments/${intent.paymentId}/confirm`);
      toast.success(t("membershipActiveToast", lang, { tier: tierLabel(tier, lang) }));
      // The purchase moves the balance, the month summary, the payment list and
      // the membership tier.
      invalidate("wallet");
      invalidate("wallet-summary");
      invalidate("wallet-withdrawals");
      invalidate("wallet-payments");
      invalidate("wallet-plans");
      await refresh();
    } catch (err) {
      if (err instanceof ApiError && err.code === "PAYMENT_GATEWAY_NOT_CONFIGURED") {
        toast.info(t("paymentPendingNote", lang));
        return;
      }
      toast.error(mapError(err, lang));
    } finally {
      setPlanBusyTier(null);
    }
  }

  // Holds live in the summary; without it the honest availability is unknown,
  // not "balance minus zero". The server refuses over-balance requests either way.
  const availablePaisa = wallet && summary ? wallet.balancePaisa - summary.pendingWithdrawalsPaisa : null;

  function submitWithdraw(e: React.FormEvent) {
    e.preventDefault();
    // The request is idempotent server-side (a stable key per attempt); the
    // busy guard only stops a second dialog submit.
    if (wdBusy) return;
    const taka = parseTaka(wdAmount);
    const paisa = takaToPaisa(taka);
    if (!wdAmount.trim() || Number.isNaN(taka) || paisa < MIN_WITHDRAWAL_PAISA) {
      setWdErr(t("errAmountInvalid", lang));
      return;
    }
    if (availablePaisa !== null && paisa > availablePaisa) {
      setWdErr(t("errInsufficientBalance", lang));
      return;
    }
    // After the money checks: on an enforced deployment the submit control is
    // disabled until six digits are present, so this only fires for a direct
    // form submit.
    if (wdStepUpEnforced && !wdOtpReady) {
      setWdErr(t("errOtpFormat", lang));
      return;
    }
    setWdErr("");
    void doWithdraw(paisa);
  }

  async function doWithdraw(amountPaisa: number) {
    setWdBusy(true);
    // Reused across retries and reloads; cleared only once the server has
    // created or replayed the withdrawal. A replay under the same key does not
    // need a fresh code, so the code entered with this attempt serves its retries.
    const clientRequestId = pendingWithdrawalKey();
    try {
      await api("POST", "/wallet/withdrawals", { amountPaisa, channel: wdChannel, clientRequestId, ...(wdStepUpEnforced ? { otp: wdOtp } : {}) });
      clearPendingWithdrawalKey();
      track("withdrawal_requested", { channel: wdChannel });
      toast.success(t("withdrawRequestedToast", lang));
      setWdOpen(false);
      setWdAmount("");
      setWdOtp("");
      // The request moves the balance and the month summary and adds a history row.
      invalidate("wallet");
      invalidate("wallet-summary");
      invalidate("wallet-withdrawals");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setWdBusy(false);
    }
  }

  // Wallet ledger merged with payment records (orders and bookings paid outside
  // the wallet balance; WALLET_CREDIT skipped to avoid double rows). Derived from
  // whichever resource has data, so one failure still shows the other.
  const ledgerRows = useMemo(() => {
    const txnRows = (walletRes.data?.transactions ?? []).map((tx) => {
      const credit = tx.direction === "CREDIT";
      return {
        key: `tx-${tx.id}`,
        label: ledgerReasonLabel(tx.reason, credit, lang),
        ref: referenceFromReason(tx.reason),
        amountPaisa: tx.amountPaisa,
        credit,
        createdAt: tx.createdAt,
      };
    });
    const paymentRows = (paymentsRes.data ?? [])
      .filter((p) => (p.status === "SUCCEEDED" || p.status === "REFUNDED") && p.method !== "WALLET_CREDIT")
      .map((p) => ({
        key: `pay-${p.id}`,
        label: p.status === "REFUNDED"
          ? `${paymentPurposeLabel(p.purposeType, lang)} · ${t("walletREFUND", lang)}`
          : paymentPurposeLabel(p.purposeType, lang),
        ref: p.refNo || null,
        amountPaisa: p.amountPaisa,
        credit: p.status === "REFUNDED",
        createdAt: p.createdAt,
      }));
    return [...txnRows, ...paymentRows].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [walletRes.data, paymentsRes.data, lang]);

  const ledgerLoading = walletRes.loading || paymentsRes.loading;
  const ledgerFailed = Boolean(walletRes.error || paymentsRes.error);
  const currentTier = summary?.membership?.tier ?? null;

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<Wallet className="h-5 w-5" aria-hidden />} title={t("wallet", lang)} />

      {/* Balance, the one primary action, and this month's movement. */}
      <section aria-labelledby="wallet-balance-heading" className="rounded-card border border-surface-border bg-surface-card p-4 sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <h2 id="wallet-balance-heading" className="text-sm font-medium text-stone-500">{t("balance", lang)}</h2>
            <div aria-live="polite" aria-atomic="true">
              {wallet ? (
                <p className="mt-1 text-display font-semibold tabular-nums tracking-normal text-stone-900">{formatBDT(wallet.balancePaisa, lang)}</p>
              ) : walletRes.loading ? (
                <Skeleton className="mt-2 h-10 w-40" />
              ) : (
                <p className="mt-1 text-display font-semibold tracking-normal text-stone-900">—</p>
              )}
            </div>
            {availablePaisa !== null && (
              <p className="mt-1 text-sm text-stone-600">
                {t("withdrawAvailable", lang)}: <span className="font-semibold tabular-nums text-stone-800">{formatBDT(availablePaisa, lang)}</span>
              </p>
            )}
          </div>
          <Button size="lg" className="w-full sm:w-auto" disabled={!wallet} onClick={() => setWdOpen(true)}>
            <ArrowUpRight className="h-5 w-5" aria-hidden /> {t("withdrawTitle", lang)}
          </Button>
        </div>

        <div className="mt-5 border-t border-surface-border sm:pt-4">
          {summary ? (
            <dl className="grid grid-cols-1 divide-y divide-surface-border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <MonthFigure icon={<ArrowDownLeft className="h-4 w-4" />} label={t("monthIn", lang)} value={formatBDT(summary.monthCreditsPaisa, lang)} valueClass="text-success-text" />
              <MonthFigure icon={<ArrowUpRight className="h-4 w-4" />} label={t("monthOut", lang)} value={formatBDT(summary.monthDebitsPaisa, lang)} />
              <MonthFigure icon={<Clock3 className="h-4 w-4" />} label={t("pendingWithdrawals", lang)} value={formatBDT(summary.pendingWithdrawalsPaisa, lang)} />
            </dl>
          ) : summaryRes.loading ? (
            <div className="grid grid-cols-1 gap-3 pt-3 sm:grid-cols-3 sm:pt-0">
              {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            </div>
          ) : (
            <div className="pt-3 sm:pt-0">
              <BlockError error={summaryRes.error} retryLabel={t("retry", lang)} onRetry={() => void summaryRes.reload()} />
            </div>
          )}
        </div>
      </section>

      {/* Balance failed: the panel keeps its place with "—" and the withdraw
          button disabled; the retry lives with the error. */}
      <BlockError error={walletRes.error} retryLabel={t("retry", lang)} onRetry={() => void walletRes.reload()} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {/* Transactions: the wallet ledger merged with payment records. */}
          <section>
            <SectionHeader title={t("transactionsTitle", lang)} />
            <div className="space-y-2">
              {/* The wallet resource's error already renders above. */}
              <BlockError error={paymentsRes.error} retryLabel={t("retry", lang)} onRetry={() => void paymentsRes.reload()} />
              {ledgerLoading ? (
                <ListSkeleton rows={3} />
              ) : ledgerRows.length === 0 ? (
                // A failed half must not read as "no transactions".
                ledgerFailed ? null : (
                  <EmptyState headingLevel={3} icon={<Receipt className="h-6 w-6" aria-hidden />} title={t("noTransactions", lang)} />
                )
              ) : (
                <Card variant="static" padded={false}>
                  <ul className="divide-y divide-surface-border">
                    {ledgerRows.map((row) => (
                      <li key={row.key} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                        <span
                          aria-hidden
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${row.credit ? "bg-success-bg text-success-text" : "bg-stone-100 text-stone-600"}`}
                        >
                          {row.credit ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-medium text-stone-800">{row.label}</p>
                          <p className="text-xs text-stone-500">{formatDateTime(row.createdAt, lang)}</p>
                          {row.ref && <p className="break-all text-xs text-stone-500">{row.ref}</p>}
                        </div>
                        <span className={`shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums ${row.credit ? "text-success-text" : "text-stone-800"}`}>
                          {row.credit ? "+" : "−"}{formatBDT(row.amountPaisa, lang)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </section>

          <section>
            <SectionHeader title={t("withdrawHistory", lang)} />
            <div className="space-y-2">
              <BlockError error={withdrawalsRes.error} retryLabel={t("retry", lang)} onRetry={() => void withdrawalsRes.reload()} />
              {withdrawalsRes.loading ? (
                <ListSkeleton rows={2} />
              ) : withdrawals.length === 0 ? (
                withdrawalsRes.error ? null : (
                  <EmptyState headingLevel={3} icon={<Landmark className="h-6 w-6" aria-hidden />} title={t("noWithdrawalsYet", lang)} />
                )
              ) : (
                <Card variant="static" padded={false}>
                  <ul className="divide-y divide-surface-border">
                    {withdrawals.map((wd) => (
                      <li key={wd.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                        <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600">
                          <Landmark className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="break-words text-sm font-semibold tabular-nums text-stone-800">
                            {formatBDT(wd.amountPaisa, lang)} <span className="font-normal text-stone-600">· {channelLabel(wd.channel, lang)}</span>
                          </p>
                          <p className="text-xs text-stone-500">{formatDateTime(wd.createdAt, lang)}</p>
                          <p className="break-words text-xs text-stone-500 [overflow-wrap:anywhere]">
                            {wd.refNo}
                            {wd.destination ? ` · ${t("destinationLabel", lang)}: ${wd.destination}` : ""}
                          </p>
                        </div>
                        <Badge tone={statusTone(wd.status)}>{withdrawalStatusLabel(wd.status, lang)}</Badge>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </section>
        </div>

        {/* Membership plans, compared side by side down the aside. */}
        <aside className="min-w-0">
          <section>
            <SectionHeader title={t("membership", lang)} />
            <div className="space-y-3">
              <BlockError error={plansRes.error} retryLabel={t("retry", lang)} onRetry={() => void plansRes.reload()} />
              {plansRes.loading ? (
                [0, 1, 2].map((i) => <Skeleton key={i} className="h-32 w-full" />)
              ) : (
                <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
                  {plans.map((p) => {
                    const current = currentTier === p.tier;
                    const expiry = membershipExpiryBadge(summary, p.tier, lang);
                    return (
                      <li
                        key={p.tier}
                        className={`flex min-w-0 flex-col rounded-card border bg-surface-card p-4 ${current ? "border-brand-600 ring-1 ring-brand-600" : "border-surface-border"}`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <h3 className="card-title text-stone-900">{tierLabel(p.tier, lang)}</h3>
                          {current && (
                            <Badge tone="brand">
                              <Check className="h-3.5 w-3.5" aria-hidden /> {t("membershipCurrentPlan", lang)}
                            </Badge>
                          )}
                        </div>
                        <p className="mt-1 text-xl font-semibold tabular-nums text-stone-900">
                          {p.pricePaisa === 0 ? t("freeLabel", lang) : formatBDT(p.pricePaisa, lang)}
                        </p>
                        {p.pricePaisa > 0 && p.durationDays > 0 && (
                          <p className="text-xs text-stone-500">{t("membershipPlanDuration", lang, { days: formatNumber(p.durationDays, lang) })}</p>
                        )}
                        {expiry && <div className="mt-2">{expiry}</div>}
                        <ul className="mt-3 flex-1 space-y-1.5 text-sm text-stone-700">
                          {p.benefits.map((b, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <Check className="mt-0.5 h-4 w-4 shrink-0 text-success-text" aria-hidden />
                              <span className="min-w-0">{membershipBenefitLabel(b, lang)}</span>
                            </li>
                          ))}
                        </ul>
                        {p.pricePaisa > 0 && (
                          <Button variant="outline" className="mt-4 w-full" loading={planBusyTier === p.tier} onClick={() => void buyPlan(p.tier)}>
                            {t("payNow", lang)}
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>
        </aside>
      </div>

      {wdOpen && (
        <Modal title={t("withdrawTitle", lang)} onClose={() => !wdBusy && setWdOpen(false)}>
          <form onSubmit={submitWithdraw} noValidate className="space-y-4">
            <div>
              <Label htmlFor="wd-amount">{t("withdrawAmountLabel", lang)}</Label>
              {/* Text, not number: a number input drops Bengali digits before
                  the value ever reaches validation. */}
              <Input
                id="wd-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={wdAmount}
                onChange={(e) => { setWdAmount(e.target.value); if (wdErr) setWdErr(""); }}
                onBlur={() => { const taka = parseTaka(wdAmount); if (wdAmount.trim() && (Number.isNaN(taka) || takaToPaisa(taka) < MIN_WITHDRAWAL_PAISA)) setWdErr(t("errAmountInvalid", lang)); }}
                aria-invalid={Boolean(wdErr)}
                aria-describedby={wdErr ? "wd-amount-err wd-amount-hint" : "wd-amount-hint"}
                className="tabular-nums"
              />
              <p id="wd-amount-hint" className="mt-1.5 text-xs text-stone-500">
                {t("withdrawMinNote", lang)}
                {availablePaisa !== null && <> · {t("withdrawAvailable", lang)}: <span className="tabular-nums">{formatBDT(availablePaisa, lang)}</span></>}
              </p>
            </div>
            <div>
              <Label htmlFor="wd-channel">{t("withdrawMethodLabel", lang)}</Label>
              <Select id="wd-channel" value={wdChannel} onChange={(e) => setWdChannel(e.target.value as (typeof CHANNELS)[number])}>
                {CHANNELS.map((ch) => (
                  <option key={ch} value={ch}>{t(`withdrawMethod${ch}`, lang)}</option>
                ))}
              </Select>
            </div>
            {/* Money leaves the account, so the API demands a fresh code on the
                account's phone (asserted server-side, before the hold). */}
            <StepUpAuth
              lang={lang}
              code={wdOtp}
              onCodeChange={(v) => { setWdOtp(v); if (wdErr) setWdErr(""); }}
              onEnforcement={setWdStepUpEnforced}
              idPrefix="wd"
            />
            {/* The wrapper carries the id the amount input points at; it is not
                itself role="alert" because ErrorBanner already is one. */}
            {wdErr && <div id="wd-amount-err"><ErrorBanner message={wdErr} /></div>}
            <div className="flex gap-2 pt-1">
              <Button type="button" variant="ghost" className="flex-1" disabled={wdBusy} onClick={() => setWdOpen(false)}>
                {t("cancel", lang)}
              </Button>
              {/* Gated on the code only where the deployment enforces it: on a
                  waived deployment the widget shows no input to fill. */}
              <Button type="submit" className="flex-[2]" loading={wdBusy} disabled={wdStepUpEnforced && !wdOtpReady}>
                {t("withdrawRequestBtn", lang)}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
