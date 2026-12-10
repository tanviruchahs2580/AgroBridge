import { useState } from "react";
import { CircleCheck, Info, KeyRound } from "lucide-react";
import { api } from "../lib/api";
import type { OtpStepUpResult } from "../lib/api-types";
import { t } from "../lib/i18n";
import type { Lang } from "../lib/i18n";
import { mapError } from "../lib/errors-ui";
import { toAsciiDigits } from "../lib/digits";
import { Button, ErrorBanner, Input, Label } from "./ui";

/**
 * Request a fresh one-time code on the signed-in account's phone, then hold the
 * six digits the caller's submit must carry as `otp`. Account deletion and the
 * wallet withdrawal both mount this widget against the same endpoint, so the
 * send affordance, the input shape and the error surface cannot drift apart.
 *
 * The sent confirmation sits next to the input it unlocks rather than in a
 * toast: the SMS arrives seconds later, after a toast is gone. The response's
 * `devCode` (dev/test builds only) is never rendered.
 */
export function StepUpAuth({
  lang,
  code,
  onCodeChange,
  idPrefix,
  onEnforcement,
}: {
  lang: Lang;
  /** ASCII digits only: Bengali digits are normalised before they reach the caller. */
  code: string;
  onCodeChange: (v: string) => void;
  /** Unique per mount — two step-up surfaces on one page must not share input ids. */
  idPrefix: string;
  /** Tells the parent whether the submit must carry `otp` (enforced) or may proceed without it (waived). */
  onEnforcement?: (enforced: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [enforced, setEnforced] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setErr(null);
    try {
      const res = await api<OtpStepUpResult>("POST", "/auth/otp/stepup");
      // A waived deployment (placeholder SMS: a code could be issued but never
      // delivered) steps the gate aside server-side, so the widget shows the
      // waiver instead of an input the user could never fill.
      setEnforced(res.enforced ?? true);
      onEnforcement?.(res.enforced ?? true);
      setSent(true);
    } catch (e) {
      setErr(mapError(e, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      {!sent ? (
        <Button type="button" variant="outline" loading={busy} onClick={() => void send()}>
          <KeyRound className="h-4 w-4" aria-hidden /> {t("stepUpSendCode", lang)}
        </Button>
      ) : !enforced ? (
        <p className="flex items-start gap-2 rounded-input bg-surface-subdued px-3 py-2.5 text-sm text-stone-700" role="status">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-stone-500" aria-hidden />
          {t("stepUpWaived", lang)}
        </p>
      ) : (
        <>
          <p className="flex items-start gap-1.5 text-sm font-medium text-success-text" role="status">
            <CircleCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            {t("stepUpSent", lang)}
          </p>
          <div>
            <Label htmlFor={`${idPrefix}-otp`}>{t("otpCodeLabel", lang)}</Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id={`${idPrefix}-otp`}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => onCodeChange(toAsciiDigits(e.target.value).replace(/\D/g, ""))}
                className="max-w-[12rem] tabular-nums tracking-[0.3em]"
              />
              <Button type="button" variant="ghost" size="sm" loading={busy} onClick={() => void send()}>
                {t("resendCode", lang)}
              </Button>
            </div>
          </div>
        </>
      )}
      {err && <ErrorBanner message={err} />}
    </div>
  );
}
