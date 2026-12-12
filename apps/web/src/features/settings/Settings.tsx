import { useLayoutEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BadgeCheck, CircleAlert, Download, KeyRound, Settings as SettingsIcon, ShieldCheck, Trash2 } from "lucide-react";
import { api, ApiError, API_BASE } from "../../lib/api";
import { getTokens } from "../../lib/sessionManager";
import type { Me, OtpRequestResult, TotpEnabledResult, TotpEnrollResult } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { mapError } from "../../lib/errors-ui";
import { BUILD_INFO } from "../../lib/build-info";
import { StepUpAuth } from "../../components/StepUpAuth";
import {
  Badge, Button, Card, ErrorBanner, Input, Label, PageHeader, SectionHeader, Select, Skeleton, Spinner, useConfirm, useToast,
} from "../../components/ui";

/**
 * Account & settings — the single place a user edits their profile, verifies
 * their phone (required before any withdrawal), reads the policies, and
 * deletes their account. Google Play requires the deletion path to live inside
 * the app, so this screen is the entry point for it.
 */

/**
 * The authenticator-code input, shared by the TOTP panel's activate and disable
 * forms — the same digits-only one-time-code shape as the SMS code inputs, but
 * labelled for the app rather than the phone.
 */
function TotpCodeInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Input
      id={id}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      className="max-w-[12rem] tracking-[0.3em]"
    />
  );
}

export default function Settings() {
  const { session, setLang, endSession } = useSession();
  const lang = session?.lang ?? "bn";
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  // One concern — the signed-in account (GET /auth/me) — so one resource: the
  // profile, phone-verification and footer sections all read it, exactly as the
  // old single fetch did, and there is no second key to invent.
  const meRes = useResource<Me>("auth-me", () => api<Me>("GET", "/auth/me"));
  const me = meRes.data;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [district, setDistrict] = useState("");
  const [upazila, setUpazila] = useState("");
  const [address, setAddress] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileErrs, setProfileErrs] = useState<{ fullName?: string; email?: string }>({});

  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpErr, setOtpErr] = useState<string | null>(null);

  // The step-up code the deletion submit must carry (SEC-04); the send-code
  // button and input are the shared StepUpAuth widget (the wallet's withdrawal
  // form mounts the same one).
  const [delOtp, setDelOtp] = useState("");
  // Learned from /auth/otp/stepup: false while SMS is a placeholder — the
  // server waives the step-up gates and the UI must not demand a code.
  const [stepUpRequired, setStepUpRequired] = useState(true);

  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // ── Administrator two-step verification (SEC-04) ──
  // No status read exists for the enrolment, so the panel starts unknown/off
  // and learns "enabled" the only two ways it can: a successful activation, or
  // the API's 409 when an already-enrolled admin asks to enrol again.
  const isTotpAdmin = session?.role === "ADMIN" || session?.role === "SUPER_ADMIN";
  const [totpState, setTotpState] = useState<"off" | "enrolling" | "enabled">("off");
  const [totpSecret, setTotpSecret] = useState("");
  const [totpUrl, setTotpUrl] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpErr, setTotpErr] = useState<string | null>(null);
  // AUTH-5: enrolment binds a new factor, so the server demands the same SMS
  // step-up as deletion before it issues a secret. The code rides on the
  // enrol request when one was entered; without it the server still answers
  // 409 for an enabled account (how this panel learns the state) and
  // OTP_EXPIRED otherwise, which mapError turns into the "request a code" copy.
  const [enrollOtp, setEnrollOtp] = useState("");

  // Prefill: every successful /auth/me result resets the form fields, so a save
  // or a phone verification re-normalises them from the server — the old
  // load did this on the same trigger. A *layout* effect, not an effect: the
  // fields must be filled in the same commit that first paints the form, the
  // way the old load set them before the form existed, so no frame ever shows
  // the inputs empty.
  useLayoutEffect(() => {
    if (!me) return;
    setFullName(me.fullName);
    setEmail(me.email ?? "");
    setDistrict(me.farmerProfile?.district ?? "");
    setUpazila(me.farmerProfile?.upazila ?? "");
    setAddress(me.farmerProfile?.address ?? "");
  }, [me]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof profileErrs = {};
    if (fullName.trim().length < 2) errs.fullName = t("errFieldRequired", lang);
    if (email.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) errs.email = t("errEmailInvalid", lang);
    setProfileErrs(errs);
    if (Object.keys(errs).length) return;

    setSavingProfile(true);
    try {
      // Only send what the API accepts; empty optional strings mean "unchanged".
      await api("PATCH", "/auth/me", {
        fullName: fullName.trim(),
        ...(email.trim() ? { email: email.trim() } : {}),
        ...(district.trim() ? { district: district.trim() } : {}),
        ...(upazila.trim() ? { upazila: upazila.trim() } : {}),
        ...(address.trim() ? { address: address.trim() } : {}),
      });
      toast.success(t("profileSavedToast", lang));
      // The old code awaited load: that refetched exactly this endpoint, and
      // the prefill effect re-syncs the fields from the fresh result.
      invalidate("auth-me");
    } catch (err) {
      toast.error(mapError(err, lang));
    } finally {
      setSavingProfile(false);
    }
  }

  async function requestOtp() {
    setOtpBusy(true);
    setOtpErr(null);
    try {
      const res = await api<OtpRequestResult>("POST", "/auth/otp/request");
      setOtpSent(true);
      setDevCode(typeof res?.devCode === "string" ? res.devCode : null);
      toast.info(t("otpSentToast", lang));
    } catch (err) {
      setOtpErr(mapError(err, lang));
    } finally {
      setOtpBusy(false);
    }
  }

  async function verifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otpCode.trim())) {
      setOtpErr(t("errOtpFormat", lang));
      return;
    }
    setOtpBusy(true);
    setOtpErr(null);
    try {
      await api("POST", "/auth/otp/verify", { code: otpCode.trim() });
      toast.success(t("phoneVerifiedToast", lang));
      setOtpSent(false);
      setOtpCode("");
      setDevCode(null);
      // Same endpoint and same refetch set as the old `await load`: the
      // verified badge reads the fresh phoneVerified flag.
      invalidate("auth-me");
    } catch (err) {
      setOtpErr(mapError(err, lang));
    } finally {
      setOtpBusy(false);
    }
  }

  /**
   * Personal-data export. A file download cannot go through `api`
   * (it parses the JSON envelope), so the endpoint is fetched directly with the
   * current access token and the blob is saved under the server-provided
   * filename from Content-Disposition.
   */
  async function downloadMyData() {
    setExporting(true);
    try {
      const { accessToken } = getTokens();
      const res = await fetch(`${API_BASE}/auth/me/export`, {
        headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
      });
      if (!res.ok) throw new Error(`export failed (${res.status})`);
      const blob = await res.blob();
      const disposition = res.headers.get("content-disposition") ?? "";
      const filename = /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? "agrobridge-export.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      toast.success(t("dataExportReadyToast", lang));
    } catch {
      toast.error(t("dataExportFailedToast", lang));
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount() {
    // The step-up gate runs server-side BEFORE the money guards, so a missing
    // or malformed code is refused before any of the domain reasons below can
    // apply — no point opening the confirm dialog without it. On a waived
    // deployment (placeholder SMS — the widget learned it from /auth/otp/
    // stepup) the code is not required and the action proceeds exactly as it
    // did before SEC-04 shipped.
    if (stepUpRequired && !/^\d{6}$/.test(delOtp)) {
      setDeleteErr(t("errOtpFormat", lang));
      return;
    }
    const okToDelete = await confirm({
      title: t("deleteAccountTitle", lang),
      body: t("deleteAccountBody", lang),
      confirmLabel: t("deleteAccountConfirm", lang),
      cancelLabel: t("cancel", lang),
      danger: true,
    });
    if (!okToDelete) return;
    setDeleting(true);
    setDeleteErr(null);
    try {
      await api("DELETE", "/auth/me", stepUpRequired ? { otp: delOtp } : {});
      // Reset the SESSION CONTEXT, not just storage. Clearing tokens alone left
      // the provider's signed-in state in place, so the reverse guard bounced
      // this very navigation back into the app and the deleted account kept
      // rendering until a final-401 happened to fire (found by CI: the trace
      // showed DELETE 200 followed by 401s on the still-mounted Home).
      // endSession, not logout: the account no longer exists, so the extra
      // /auth/logout round-trip could only 401 and paint a misleading
      // "session expired" toast over the deletion confirmation.
      endSession();
      toast.success(t("accountDeletedToast", lang));
      navigate("/login", { replace: true });
    } catch (err) {
      // The API refuses while money is in flight (open orders / pending
      // withdrawals); surface that reason instead of a generic failure. The
      // step-up gate answers 422 first with its own codes — those carry
      // dictionary copy through the code map, the money guards' domain
      // messages stay passthrough.
      setDeleteErr(
        err instanceof ApiError &&
          err.status === 422 &&
          err.code !== "OTP_INVALID" &&
          err.code !== "OTP_EXPIRED"
          ? err.message
          : mapError(err, lang)
      );
    } finally {
      setDeleting(false);
    }
  }

  // ── Administrator two-step verification (SEC-04) ──

  async function enrollTotp() {
    setTotpBusy(true);
    setTotpErr(null);
    try {
      const res = await api<TotpEnrollResult>("POST", "/auth/totp/enroll", /^\d{6}$/.test(enrollOtp) ? { otp: enrollOtp } : {});
      setEnrollOtp("");
      setTotpSecret(res.secret);
      setTotpUrl(res.otpauthUrl);
      setTotpCode("");
      setTotpState("enrolling");
    } catch (err) {
      // "Already enabled" (409) is not a failure — it is how the panel, with
      // no status read to consult, learns an enrolment exists. Show the badge
      // and the disable flow instead of an error.
      if (err instanceof ApiError && err.status === 409) {
        setTotpState("enabled");
      } else {
        setTotpErr(mapError(err, lang));
      }
    } finally {
      setTotpBusy(false);
    }
  }

  /**
   * One skeleton for the panel's two code submissions — validate the six
   * digits, run the request, toast, reset. The activate/disable pair used to
   * be two near-identical handlers; drift between them (one forgetting to
   * clear the error, say) would be invisible in a security control.
   */
  async function submitTotpCode(path: "activate" | "disable", successToast: string, onDone: () => void) {
    if (!/^\d{6}$/.test(totpCode)) {
      setTotpErr(t("errOtpFormat", lang));
      return;
    }
    setTotpBusy(true);
    setTotpErr(null);
    try {
      await api<TotpEnabledResult>("POST", `/auth/totp/${path}`, { code: totpCode });
      toast.success(successToast);
      setTotpCode("");
      onDone();
    } catch (err) {
      setTotpErr(mapError(err, lang));
    } finally {
      setTotpBusy(false);
    }
  }

  async function activateTotp(e: React.FormEvent) {
    e.preventDefault();
    await submitTotpCode("activate", t("totpActivatedToast", lang), () => {
      setTotpSecret("");
      setTotpUrl("");
      setTotpState("enabled");
    });
  }

  async function disableTotp(e: React.FormEvent) {
    e.preventDefault();
    await submitTotpCode("disable", t("totpDisabledToast", lang), () => setTotpState("off"));
  }

  if (meRes.loading) {
    return (
      <div className="min-w-0 space-y-4">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (meRes.error || !me) {
    return (
      <div className="min-w-0 space-y-3">
        {/* The old catch discarded the error and showed the generic copy; the
 copy is unchanged (the retry is now the resource's reload).*/}
        <ErrorBanner message={t("errorGeneric", lang)} />
        <Button variant="outline" onClick={() => void meRes.reload()}>
          {t("retry", lang)}
        </Button>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader icon={<SettingsIcon className="h-5 w-5" aria-hidden />} title={t("settings", lang)} />

      {/* ── Profile ──*/}
      <Card className="space-y-4">
        <SectionHeader title={t("profile", lang)} />
        <form onSubmit={saveProfile} className="space-y-3" noValidate>
          <div>
            <Label htmlFor="st-name">{t("fullName", lang)}</Label>
            <Input
              id="st-name"
              value={fullName}
              autoComplete="name"
              onChange={(e) => { setFullName(e.target.value); setProfileErrs((p) => ({ ...p, fullName: undefined })); }}
              aria-invalid={Boolean(profileErrs.fullName)}
              aria-describedby={profileErrs.fullName ? "st-name-err" : undefined}
            />
            {profileErrs.fullName && (
              <p id="st-name-err" role="alert" className="mt-1 text-xs text-danger-text">{profileErrs.fullName}</p>
            )}
          </div>
          <div>
            <Label htmlFor="st-email">{t("emailOptional", lang)}</Label>
            <Input
              id="st-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setProfileErrs((p) => ({ ...p, email: undefined })); }}
              aria-invalid={Boolean(profileErrs.email)}
              aria-describedby={profileErrs.email ? "st-email-err" : undefined}
            />
            {profileErrs.email && (
              <p id="st-email-err" role="alert" className="mt-1 text-xs text-danger-text">{profileErrs.email}</p>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="st-district">{t("districtLabel", lang)}</Label>
              <Input id="st-district" value={district} onChange={(e) => setDistrict(e.target.value)} autoComplete="address-level1" />
            </div>
            <div>
              <Label htmlFor="st-upazila">{t("upazilaLabel", lang)}</Label>
              <Input id="st-upazila" value={upazila} onChange={(e) => setUpazila(e.target.value)} autoComplete="address-level2" />
            </div>
          </div>
          <div>
            <Label htmlFor="st-address">{t("addressLabel", lang)}</Label>
            <Input id="st-address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
          </div>
          {/* The one thing about this pair a user cannot infer: what it is for.
              The sentence that used to be here ("your district and upazila are
              used to show weather advice for your area") explained the feature;
              the caption names the effect. */}
          <p className="text-xs text-stone-500">{t("districtWeatherHintShort", lang)}</p>
          <div className="flex items-center gap-2">
            <Button type="submit" disabled={savingProfile} aria-busy={savingProfile || undefined}>
              {savingProfile && <Spinner className="mr-1.5 h-4 w-4" />}
              {savingProfile ? t("saving", lang) : t("save", lang)}
            </Button>
            <div>
              <Label htmlFor="st-lang">{t("language", lang)}</Label>
              <Select
                id="st-lang"
                value={lang}
                onChange={(e) => void setLang(e.target.value as "bn" | "en")}
              >
                {/* Endonyms are deliberately literal, not t()-looked-up: each
                    language must read as itself so a user who cannot read the
                    current UI language can still find their own. */}
                <option value="bn">বাংলা</option>
                <option value="en">English</option>
              </Select>
            </div>
          </div>
        </form>
      </Card>

      {/* ── Phone verification ──*/}
      <Card className="space-y-3">
        <SectionHeader title={t("phoneVerification", lang)} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold text-stone-700">{me.phone}</span>
          {me.phoneVerified ? (
            <Badge tone="success">
              <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("verifiedLabel", lang)}
            </Badge>
          ) : (
            <Badge tone="warning">{t("notVerifiedLabel", lang)}</Badge>
          )}
        </div>
        {/* Only the unverified state carries a line: why it matters before a
            withdrawal. Once verified the badge says so, and the sentence that
            used to restate it ("your number is verified — you can withdraw") was
            the badge read aloud. */}
        {!me.phoneVerified && <p className="text-xs text-stone-500">{t("phoneVerifyWhy", lang)}</p>}

        {!me.phoneVerified && (
          <div className="space-y-3">
            {otpErr && <ErrorBanner message={otpErr} />}
            {!otpSent ? (
              <Button type="button" onClick={() => void requestOtp()} disabled={otpBusy} aria-busy={otpBusy || undefined}>
                {otpBusy && <Spinner className="mr-1.5 h-4 w-4" />}
                <KeyRound className="mr-1.5 h-4 w-4" aria-hidden /> {t("sendCode", lang)}
              </Button>
            ) : (
              <form onSubmit={verifyOtp} className="space-y-2" noValidate>
                <Label htmlFor="st-otp">{t("otpCodeLabel", lang)}</Label>
                <Input
                  id="st-otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                  className="max-w-[12rem] tracking-[0.3em]"
                />
                {devCode && (
                  <p className="text-xs text-stone-500">
                    {t("devCodeHint", lang)}: <span className="font-mono font-semibold">{devCode}</span>
                  </p>
                )}
                <div className="flex gap-2">
                  <Button type="submit" disabled={otpBusy} aria-busy={otpBusy || undefined}>
                    {otpBusy && <Spinner className="mr-1.5 h-4 w-4" />}
                    {t("verify", lang)}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => void requestOtp()} disabled={otpBusy}>
                    {t("resendCode", lang)}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Card>

      {/* ── Administrator two-step verification (SEC-04) ──
          Enrolment is an admin-tier control: the roles that approve
          withdrawals, refunds and payouts. Every gate below is server-checked;
          this panel only feeds it the code. */}
      {isTotpAdmin && (
        <Card className="space-y-3">
          <SectionHeader title={t("totpEnabledTitle", lang)} />
          {totpErr && <ErrorBanner message={totpErr} />}
          {totpState === "enabled" ? (
            <div className="space-y-3">
              <Badge tone="success">
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("totpEnabledBadge", lang)}
              </Badge>
              <form onSubmit={disableTotp} className="space-y-2" noValidate>
                <Label htmlFor="st-totp">{t("totpCodeLabel", lang)}</Label>
                <TotpCodeInput id="st-totp" value={totpCode} onChange={setTotpCode} />
                <div>
                  <Button
                    type="submit"
                    variant="outline"
                    className="border-danger-border text-danger-text hover:bg-danger-bg"
                    disabled={totpBusy}
                    aria-busy={totpBusy || undefined}
                  >
                    {totpBusy && <Spinner className="mr-1.5 h-4 w-4" />}
                    {t("totpDisableBtn", lang)}
                  </Button>
                </div>
              </form>
            </div>
          ) : totpState === "enrolling" ? (
            <div className="space-y-2">
              <p className="text-xs text-stone-500">{t("totpSecretHint", lang)}</p>
              {/* The key and the setup URL, selectable so they can be copied
                  into the authenticator app; monospace because a base32 key
                  misreads in a proportional face. */}
              <code className="block break-all rounded-input border border-surface-border bg-surface-subdued px-3 py-2 font-mono text-sm text-stone-800">
                {totpSecret}
              </code>
              <code className="block break-all rounded-input border border-surface-border bg-surface-subdued px-3 py-2 font-mono text-xs text-stone-600">
                {totpUrl}
              </code>
              <form onSubmit={activateTotp} className="space-y-2" noValidate>
                <Label htmlFor="st-totp">{t("totpCodeLabel", lang)}</Label>
                <TotpCodeInput id="st-totp" value={totpCode} onChange={setTotpCode} />
                <div>
                  <Button type="submit" disabled={totpBusy} aria-busy={totpBusy || undefined}>
                    {totpBusy && <Spinner className="mr-1.5 h-4 w-4" />}
                    {t("verify", lang)}
                  </Button>
                </div>
              </form>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-stone-500">{t("totpEnableHint", lang)}</p>
              <StepUpAuth lang={lang} code={enrollOtp} onCodeChange={setEnrollOtp} idPrefix="st-totp-enroll" />
              <Button type="button" onClick={() => void enrollTotp()} disabled={totpBusy} aria-busy={totpBusy || undefined}>
                {totpBusy && <Spinner className="mr-1.5 h-4 w-4" />}
                {t("totpEnableBtn", lang)}
              </Button>
            </div>
          )}
        </Card>
      )}

      {/* ── Personal data export ──*/}
      <Card className="space-y-3">
        <SectionHeader title={t("dataExportTitle", lang)} />
        <p className="text-sm text-stone-600">{t("dataExportHint", lang)}</p>
        <Button type="button" variant="outline" onClick={() => void downloadMyData()} disabled={exporting} aria-busy={exporting || undefined}>
          {exporting ? <Spinner className="mr-1.5 h-4 w-4" /> : <Download className="mr-1.5 h-4 w-4" aria-hidden />}
          {t("downloadMyData", lang)}
        </Button>
      </Card>

      {/* ── Policies ──*/}
      <Card className="space-y-2">
        <SectionHeader title={t("legalTitle", lang)} />
        <ul className="divide-y divide-stone-100 text-sm">
          <li>
            <Link to="/privacy" className="flex min-h-[44px] items-center gap-2 text-stone-700 hover:text-link">
              <ShieldCheck className="h-4 w-4 text-stone-400" aria-hidden /> {t("privacyPolicy", lang)}
            </Link>
          </li>
          <li>
            <Link to="/terms" className="flex min-h-[44px] items-center gap-2 text-stone-700 hover:text-link">
              <ShieldCheck className="h-4 w-4 text-stone-400" aria-hidden /> {t("termsOfService", lang)}
            </Link>
          </li>
          <li>
            <Link to="/account-deletion" className="flex min-h-[44px] items-center gap-2 text-stone-700 hover:text-link">
              <Trash2 className="h-4 w-4 text-stone-400" aria-hidden /> {t("dataDeletionInfo", lang)}
            </Link>
          </li>
        </ul>
      </Card>

      {/* ── Danger zone ──*/}
      <Card className="space-y-3">
        <SectionHeader title={t("accountTitle", lang)} />
        <p className="flex items-start gap-2 text-xs leading-relaxed text-stone-600">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning-text" aria-hidden />
          {t("deleteAccountWarning", lang)}
        </p>
        {/* SEC-04: deletion is gated by a fresh step-up code on this account's
            phone, requested here and carried by DELETE /auth/me. Same widget as
            the wallet's withdrawal form — one behaviour, one definition. */}
        <StepUpAuth lang={lang} code={delOtp} onCodeChange={setDelOtp} idPrefix="st-del" onEnforcement={setStepUpRequired} />
        {deleteErr && <ErrorBanner message={deleteErr} />}
        <Button
          type="button"
          variant="outline"
          className="border-danger-border text-danger-text hover:bg-danger-bg"
          onClick={() => void deleteAccount()}
          disabled={deleting}
          aria-busy={deleting || undefined}
        >
          {deleting && <Spinner className="mr-1.5 h-4 w-4" />}
          <Trash2 className="mr-1.5 h-4 w-4" aria-hidden /> {deleting ? t("deletingAccount", lang) : t("deleteAccount", lang)}
        </Button>
      </Card>

      <p className="px-1 text-center text-xs text-stone-500">
        {t("appVersionLabel", lang)} {BUILD_INFO.version}
        {BUILD_INFO.commit && BUILD_INFO.commit !== "unknown" ? ` (${BUILD_INFO.commit})` : ""}
        {" · "}
        {t("accountIdLabel", lang)}: <span className="font-mono">{me.id.slice(0, 8)}</span>
        {" · "}
        <Link to="/onboarding" className="font-semibold text-link hover:underline">
          {t("onboarding", lang)}
        </Link>
      </p>
    </div>
  );
}
