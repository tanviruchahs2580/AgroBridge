import { useLayoutEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BadgeCheck, ChevronRight, CircleAlert, Download, FileText, KeyRound, Settings as SettingsIcon, ShieldCheck, Trash2 } from "lucide-react";
import { api, ApiError, API_BASE } from "../../lib/api";
import { getTokens } from "../../lib/sessionManager";
import type { Me, OtpRequestResult, TotpEnabledResult, TotpEnrollResult } from "../../lib/api-types";
import { invalidate, useResource } from "../../lib/useResource";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import type { DictKey } from "../../lib/i18n";
import { mapError } from "../../lib/errors-ui";
import { toAsciiDigits } from "../../lib/digits";
import { BUILD_INFO } from "../../lib/build-info";
import { StepUpAuth } from "../../components/StepUpAuth";
import {
  Badge, BlockError, Button, ErrorBanner, Field, Input, Label, PageHeader, Select, Skeleton, useConfirm, useToast,
} from "../../components/ui";

/**
 * Account & settings: the one place a user edits their profile, verifies their
 * phone (required before any withdrawal), reads the policies, and deletes their
 * account. Google Play requires the deletion path to live inside the app.
 */

const FOCUS = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]";

const SECTIONS: { id: string; key: DictKey }[] = [
  { id: "settings-profile", key: "profile" },
  { id: "settings-language", key: "language" },
  { id: "settings-security", key: "securityTitle" },
  { id: "settings-data", key: "dataExportTitle" },
  { id: "settings-policies", key: "legalTitle" },
  { id: "settings-account", key: "accountTitle" },
];

/** A titled settings group; the id doubles as the section-nav anchor. */
function SettingsSection({ id, title, danger = false, children }: { id: string; title: string; danger?: boolean; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className={`scroll-mt-20 space-y-4 rounded-card border bg-surface-card p-4 sm:p-5 ${danger ? "border-danger-border" : "border-surface-border"}`}
    >
      <h2 id={`${id}-heading`} className="card-title text-stone-900">{title}</h2>
      {children}
    </section>
  );
}

/** A one-time-code input: digits only, Bengali digits normalised to ASCII. */
function CodeInput({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <Input
      id={id}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      value={value}
      onChange={(e) => onChange(toAsciiDigits(e.target.value).replace(/\D/g, ""))}
      className="max-w-[12rem] tabular-nums tracking-[0.3em]"
    />
  );
}

export default function Settings() {
  const { session, setLang, endSession } = useSession();
  const lang = session?.lang ?? "bn";
  const navigate = useNavigate();
  const toast = useToast();
  const confirm = useConfirm();

  // One concern, the signed-in account (GET /auth/me), so one resource: the
  // profile, phone-verification and footer sections all read it.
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

  // The step-up code the deletion must carry.
  const [delOtp, setDelOtp] = useState("");
  // Learned from /auth/otp/stepup: false while SMS is a placeholder. The server
  // then waives the gate, and the UI must not demand a code.
  const [stepUpRequired, setStepUpRequired] = useState(true);

  const [deleting, setDeleting] = useState(false);
  const [deleteErr, setDeleteErr] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // Administrator two-step verification. No status read exists for the
  // enrolment, so the panel starts off and learns "enabled" the only two ways
  // it can: a successful activation, or the API's 409 on a repeat enrolment.
  const isTotpAdmin = session?.role === "ADMIN" || session?.role === "SUPER_ADMIN";
  const [totpState, setTotpState] = useState<"off" | "enrolling" | "enabled">("off");
  const [totpSecret, setTotpSecret] = useState("");
  const [totpUrl, setTotpUrl] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpErr, setTotpErr] = useState<string | null>(null);

  // Every successful /auth/me result resets the fields, so a save or a phone
  // verification re-normalises them from the server. A layout effect: the
  // fields are filled in the commit that first paints the form, so no frame
  // shows the inputs empty.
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
      // The prefill effect re-syncs the fields from the fresh result.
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
      // The verified badge reads the fresh phoneVerified flag.
      invalidate("auth-me");
    } catch (err) {
      setOtpErr(mapError(err, lang));
    } finally {
      setOtpBusy(false);
    }
  }

  /**
   * Personal-data export. A file download cannot go through `api` (it parses
   * the JSON envelope), so the endpoint is fetched directly with the current
   * access token and the blob is saved under the server's Content-Disposition
   * filename.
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
    // The step-up gate runs server-side before the money guards, so a missing
    // or malformed code would be refused before anything else: no point
    // opening the confirm dialog without it. On a waived deployment the code is
    // not required.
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
      // Reset the session context, not just storage: with tokens alone cleared
      // the reverse guard would bounce this navigation back into the app.
      // endSession, not logout: the account no longer exists, so /auth/logout
      // could only 401 and paint a misleading "session expired" toast.
      endSession();
      toast.success(t("accountDeletedToast", lang));
      navigate("/login", { replace: true });
    } catch (err) {
      // The API refuses while money is in flight (open orders, pending
      // withdrawals); that domain reason is shown as sent. The step-up gate's
      // own codes carry dictionary copy through the code map.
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

  async function enrollTotp() {
    setTotpBusy(true);
    setTotpErr(null);
    try {
      const res = await api<TotpEnrollResult>("POST", "/auth/totp/enroll");
      setTotpSecret(res.secret);
      setTotpUrl(res.otpauthUrl);
      setTotpCode("");
      setTotpState("enrolling");
    } catch (err) {
      // "Already enabled" (409) is how the panel, with no status read, learns
      // an enrolment exists: show the badge and the disable flow, not an error.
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
   * One skeleton for the panel's two code submissions (validate, request,
   * toast, reset), so activate and disable cannot drift apart in a security
   * control.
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

  const header = <PageHeader icon={<SettingsIcon className="h-5 w-5" aria-hidden />} title={t("settings", lang)} />;

  if (meRes.loading) {
    return (
      <div className="mx-auto min-w-0 max-w-3xl">
        {header}
        <div className="space-y-5">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  if (meRes.error || !me) {
    return (
      <div className="mx-auto min-w-0 max-w-3xl">
        {header}
        <BlockError error={t("errorGeneric", lang)} retryLabel={t("retry", lang)} onRetry={() => void meRes.reload()} />
      </div>
    );
  }

  return (
    <div className="mx-auto min-w-0 max-w-5xl">
      {header}
      <div className="lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:items-start lg:gap-8">
        <nav aria-label={t("settingsSectionsAria", lang)} className="hidden lg:sticky lg:top-20 lg:block">
          <ul className="space-y-0.5">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className={`flex min-h-[44px] items-center rounded-button px-3 text-sm font-medium text-stone-700 hover:bg-stone-100 hover:text-stone-900 ${FOCUS}`}>
                  {t(s.key, lang)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0 max-w-3xl space-y-5">
          {/* Name and district stay in one form: the whole profile saves together. */}
          <SettingsSection id="settings-profile" title={t("profile", lang)}>
            <form onSubmit={saveProfile} className="space-y-4" noValidate>
              <Field label={t("fullName", lang)} htmlFor="st-name" error={profileErrs.fullName}>
                <Input
                  id="st-name"
                  value={fullName}
                  autoComplete="name"
                  onChange={(e) => { setFullName(e.target.value); setProfileErrs((p) => ({ ...p, fullName: undefined })); }}
                  aria-invalid={Boolean(profileErrs.fullName)}
                  aria-describedby={profileErrs.fullName ? "st-name-err" : undefined}
                />
              </Field>
              <Field label={t("emailOptional", lang)} htmlFor="st-email" error={profileErrs.email}>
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
              </Field>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t("districtLabel", lang)} htmlFor="st-district" hint={t("districtWeatherHintShort", lang)}>
                  <Input id="st-district" value={district} onChange={(e) => setDistrict(e.target.value)} autoComplete="address-level1" />
                </Field>
                <Field label={t("upazilaLabel", lang)} htmlFor="st-upazila">
                  <Input id="st-upazila" value={upazila} onChange={(e) => setUpazila(e.target.value)} autoComplete="address-level2" />
                </Field>
              </div>
              <Field label={t("addressLabel", lang)} htmlFor="st-address">
                <Input id="st-address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" />
              </Field>
              {/* The form's only button: the e2e suite submits through it by role. */}
              <Button type="submit" loading={savingProfile}>
                {t("save", lang)}
              </Button>
            </form>
          </SettingsSection>

          {/* Outside the profile form on purpose: the language applies at once,
              while profile edits wait for Save. */}
          <SettingsSection id="settings-language" title={t("language", lang)}>
            <div>
              <Select
                id="st-lang"
                value={lang}
                aria-labelledby="settings-language-heading"
                aria-describedby="st-lang-hint"
                onChange={(e) => void setLang(e.target.value as "bn" | "en")}
                className="sm:max-w-xs"
              >
                {/* Endonyms, not t(): each language must read as itself so a user
                    who cannot read the current UI language can still find theirs. */}
                <option value="bn">বাংলা</option>
                <option value="en">English</option>
              </Select>
              <p id="st-lang-hint" className="mt-1.5 text-xs text-stone-500">{t("languageAppliesNow", lang)}</p>
            </div>
          </SettingsSection>

          <SettingsSection id="settings-security" title={t("securityTitle", lang)}>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-stone-800">{t("phoneVerification", lang)}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold tabular-nums text-stone-700">{me.phone}</span>
                {me.phoneVerified ? (
                  <Badge tone="success">
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("verifiedLabel", lang)}
                  </Badge>
                ) : (
                  <Badge tone="warning">{t("notVerifiedLabel", lang)}</Badge>
                )}
              </div>
              {/* Only the unverified state needs a line: why it matters. */}
              {!me.phoneVerified && <p className="text-sm text-stone-600">{t("phoneVerifyWhy", lang)}</p>}

              {!me.phoneVerified && (
                <div className="space-y-3">
                  {otpErr && <ErrorBanner message={otpErr} />}
                  {!otpSent ? (
                    <Button type="button" loading={otpBusy} onClick={() => void requestOtp()}>
                      <KeyRound className="h-4 w-4" aria-hidden /> {t("sendCode", lang)}
                    </Button>
                  ) : (
                    <form onSubmit={verifyOtp} className="space-y-3" noValidate>
                      <div>
                        <Label htmlFor="st-otp">{t("otpCodeLabel", lang)}</Label>
                        <CodeInput id="st-otp" value={otpCode} onChange={setOtpCode} />
                      </div>
                      {devCode && (
                        <p className="text-xs text-stone-500">
                          {t("devCodeHint", lang)}: <span className="font-mono font-semibold">{devCode}</span>
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button type="submit" loading={otpBusy}>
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
            </div>

            {/* Administrator-tier control: the roles that approve withdrawals,
                refunds and payouts. Every gate is server-checked; this panel
                only feeds it the code. */}
            {isTotpAdmin && (
              <div className="space-y-3 border-t border-surface-border pt-4">
                <h3 className="text-sm font-semibold text-stone-800">{t("totpEnabledTitle", lang)}</h3>
                {totpErr && <ErrorBanner message={totpErr} />}
                {totpState === "enabled" ? (
                  <div className="space-y-3">
                    <Badge tone="success">
                      <BadgeCheck className="h-3.5 w-3.5" aria-hidden /> {t("totpEnabledBadge", lang)}
                    </Badge>
                    <form onSubmit={disableTotp} className="space-y-3" noValidate>
                      <div>
                        <Label htmlFor="st-totp">{t("totpCodeLabel", lang)}</Label>
                        <CodeInput id="st-totp" value={totpCode} onChange={setTotpCode} />
                      </div>
                      <Button type="submit" variant="outline" loading={totpBusy}>
                        {t("totpDisableBtn", lang)}
                      </Button>
                    </form>
                  </div>
                ) : totpState === "enrolling" ? (
                  <div className="space-y-3">
                    <p className="text-sm text-stone-600">{t("totpSecretHint", lang)}</p>
                    {/* Selectable for copying into the authenticator app; monospace
                        because a base32 key misreads in a proportional face. */}
                    <code className="block break-all rounded-input border border-surface-border bg-surface-subdued px-3 py-2 font-mono text-sm text-stone-800">
                      {totpSecret}
                    </code>
                    <code className="block break-all rounded-input border border-surface-border bg-surface-subdued px-3 py-2 font-mono text-xs text-stone-600">
                      {totpUrl}
                    </code>
                    <form onSubmit={activateTotp} className="space-y-3" noValidate>
                      <div>
                        <Label htmlFor="st-totp">{t("totpCodeLabel", lang)}</Label>
                        <CodeInput id="st-totp" value={totpCode} onChange={setTotpCode} />
                      </div>
                      <Button type="submit" loading={totpBusy}>
                        {t("verify", lang)}
                      </Button>
                    </form>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-sm text-stone-600">{t("totpEnableHint", lang)}</p>
                    <Button type="button" loading={totpBusy} onClick={() => void enrollTotp()}>
                      {t("totpEnableBtn", lang)}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </SettingsSection>

          <SettingsSection id="settings-data" title={t("dataExportTitle", lang)}>
            <p className="text-sm text-stone-700">{t("dataExportHint", lang)}</p>
            <Button type="button" variant="outline" loading={exporting} onClick={() => void downloadMyData()}>
              <Download className="h-4 w-4" aria-hidden /> {t("downloadMyData", lang)}
            </Button>
          </SettingsSection>

          <SettingsSection id="settings-policies" title={t("legalTitle", lang)}>
            <ul className="divide-y divide-surface-border">
              {[
                { to: "/privacy", icon: <ShieldCheck className="h-4 w-4" />, label: t("privacyPolicy", lang) },
                { to: "/terms", icon: <FileText className="h-4 w-4" />, label: t("termsOfService", lang) },
                { to: "/account-deletion", icon: <Trash2 className="h-4 w-4" />, label: t("dataDeletionInfo", lang) },
              ].map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className={`-mx-2 flex min-h-[48px] items-center gap-3 rounded-button px-2 text-sm font-medium text-stone-800 transition-colors hover:bg-stone-50 ${FOCUS}`}
                  >
                    <span aria-hidden className="text-stone-500">{item.icon}</span>
                    <span className="min-w-0 flex-1">{item.label}</span>
                    <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-stone-400" />
                  </Link>
                </li>
              ))}
            </ul>
          </SettingsSection>

          <SettingsSection id="settings-account" title={t("accountTitle", lang)} danger>
            <p className="flex items-start gap-2 text-sm leading-relaxed text-stone-700">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger-text" aria-hidden />
              {t("deleteAccountWarning", lang)}
            </p>
            {/* Deletion carries a fresh step-up code from this account's phone,
                requested here and sent with DELETE /auth/me. */}
            <StepUpAuth lang={lang} code={delOtp} onCodeChange={setDelOtp} idPrefix="st-del" onEnforcement={setStepUpRequired} />
            {deleteErr && <ErrorBanner message={deleteErr} />}
            <Button type="button" variant="danger" loading={deleting} onClick={() => void deleteAccount()}>
              <Trash2 className="h-4 w-4" aria-hidden /> {t("deleteAccount", lang)}
            </Button>
          </SettingsSection>

          <p className="px-1 text-center text-xs text-stone-500">
            {t("appVersionLabel", lang)} {BUILD_INFO.version}
            {BUILD_INFO.commit && BUILD_INFO.commit !== "unknown" ? ` (${BUILD_INFO.commit})` : ""}
            {" · "}
            {t("accountIdLabel", lang)}: <span className="font-mono">{me.id.slice(0, 8)}</span>
            {" · "}
            <Link to="/onboarding" className={`inline-flex min-h-[44px] items-center font-semibold text-link hover:underline ${FOCUS}`}>
              {t("onboarding", lang)}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
