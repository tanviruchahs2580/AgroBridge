import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { api, setTokens } from "../../lib/api";
import { track } from "../../lib/analytics";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { Button, ErrorBanner, Field, Input } from "../../components/ui";
import { BD_PHONE_RE, mapError } from "../../lib/errors-ui";
import { toAsciiDigits } from "../../lib/digits";
import type { AuthSession } from "../../lib/api-types";
import { AuthShell, TEXT_LINK } from "./AuthShell";
import { usePublicLang } from "../../lib/publicLanguage";

/** Endonyms on purpose, never through t(): a reader of the other language must recognise their own. */
const LANG_OPTIONS = [
  { value: "bn", label: "বাংলা" },
  { value: "en", label: "English" },
] as const;

export default function Register() {
  const { refresh } = useSession();
  const [uiLang, setUiLang] = usePublicLang();
  const [fullName, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  // Seeded from the language the visitor is reading, so an English visitor is
  // not registered as Bengali; the explicit choice below still wins.
  const [langPref, setLangPref] = useState<"bn" | "en">(uiLang);
  const [consent, setConsent] = useState(false);
  const [fieldErrs, setFieldErrs] = useState<{ fullName?: string; phone?: string; password?: string; consent?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const lang = uiLang;

  const inputInvalid =
    (fullName.trim().length > 0 && fullName.trim().length < 2) ||
    (phone.trim().length > 0 && !BD_PHONE_RE.test(phone.trim())) ||
    (password.length > 0 && password.length < 8) ||
    // The API caps passwords at 72 (bcrypt's effective input length).
    (password.length > 0 && password.length > 72);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof fieldErrs = {};
    if (!fullName.trim()) errs.fullName = t("errFieldRequired", lang);
    else if (fullName.trim().length < 2) errs.fullName = t("errNameTooShort", lang);
    if (!phone.trim()) errs.phone = t("errFieldRequired", lang);
    else if (!BD_PHONE_RE.test(phone.trim())) errs.phone = t("errPhoneInvalid", lang);
    if (!password) errs.password = t("errFieldRequired", lang);
    else if (password.length < 8) errs.password = t("errWeakPassword", lang);
    else if (password.length > 72) errs.password = t("errPasswordTooLong", lang);
    // The API requires consent:true; the button is disabled too, this is the backstop.
    if (!consent) errs.consent = t("errConsentRequired", lang);
    setFieldErrs(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    setError("");
    try {
      const data = await api<AuthSession>("POST", "/auth/register", {
        fullName: fullName.trim(), phone: phone.trim(), password, langPref, consent: true,
      });
      setTokens(data.accessToken, data.refreshToken);
      track("register_success");
      await refresh();
      // First run: district and first farm. Onboarding never creates a second farm.
      nav("/onboarding");
    } catch (err) {
      setError(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("registerTitle", lang)}
      lang={lang}
      onToggleLang={(l) => {
        setUiLang(l);
        setLangPref(l); // registration persists the chosen UI language
      }}
      footer={
        <p className="text-center text-sm text-stone-600">
          {t("authHaveAccountPrefix", lang)}{" "}
          <Link to="/login" className={TEXT_LINK}>
            {t("authLoginLink", lang)} <span aria-hidden>›</span>
          </Link>
        </p>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label={t("fullName", lang)} htmlFor="name" error={fieldErrs.fullName}>
          <Input
            id="name"
            autoComplete="name"
            value={fullName}
            onChange={(e) => { setName(e.target.value); setFieldErrs((prev) => ({ ...prev, fullName: undefined })); }}
            onBlur={() => { if (fullName.trim() && fullName.trim().length < 2) setFieldErrs((prev) => ({ ...prev, fullName: t("errNameTooShort", lang) })); }}
            placeholder={t("fullNamePlaceholder", lang)}
            aria-invalid={Boolean(fieldErrs.fullName)}
            aria-describedby={fieldErrs.fullName ? "name-err" : undefined}
          />
        </Field>

        <Field label={t("phone", lang)} htmlFor="rphone" error={fieldErrs.phone}>
          <Input
            id="rphone"
            inputMode="numeric"
            autoComplete="tel"
            value={phone}
            onChange={(e) => { setPhone(toAsciiDigits(e.target.value)); setFieldErrs((prev) => ({ ...prev, phone: undefined })); }}
            onBlur={() => { if (phone.trim() && !BD_PHONE_RE.test(phone.trim())) setFieldErrs((prev) => ({ ...prev, phone: t("errPhoneInvalid", lang) })); }}
            placeholder={t("phonePlaceholder", lang)}
            aria-invalid={Boolean(fieldErrs.phone)}
            aria-describedby={fieldErrs.phone ? "rphone-err" : undefined}
          />
        </Field>

        <Field
          label={t("password", lang)}
          htmlFor="rpass"
          error={fieldErrs.password}
          hint={t("passwordHint", lang)}
        >
          <Input
            id="rpass"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setFieldErrs((prev) => ({ ...prev, password: undefined })); }}
            onBlur={() => { if (password && password.length < 8) setFieldErrs((prev) => ({ ...prev, password: t("errWeakPassword", lang) })); }}
            aria-invalid={Boolean(fieldErrs.password)}
            aria-describedby={fieldErrs.password ? "rpass-err" : undefined}
          />
        </Field>

        {/* Native radios: arrow keys, one tab stop and the checked state come
            from the browser; the label is the visible segment. */}
        <fieldset>
          <legend className="mb-1.5 block text-sm font-medium text-stone-700">{t("langSelectLabel", lang)}</legend>
          <div className="grid grid-cols-2 gap-2">
            {LANG_OPTIONS.map(({ value, label }) => (
              <label key={value} className="relative block cursor-pointer">
                <input
                  type="radio"
                  name="langPref"
                  value={value}
                  checked={langPref === value}
                  onChange={() => setLangPref(value)}
                  className="peer sr-only"
                />
                <span
                  lang={value}
                  className="flex min-h-[44px] items-center justify-center rounded-input border border-surface-border-strong bg-surface-card px-3 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-50 peer-checked:border-action peer-checked:bg-brand-50 peer-checked:text-accent peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--ring-color)] peer-focus-visible:ring-offset-2 motion-reduce:transition-none"
                >
                  {label}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        {/* Recorded server-side as a CONSENT_CAPTURED audit row with the policy version. */}
        <div className="flex items-start gap-3 rounded-input border border-surface-border bg-surface-subdued p-3">
          <input
            id="consent"
            type="checkbox"
            checked={consent}
            onChange={(e) => {
              setConsent(e.target.checked);
              setFieldErrs((prev) => ({ ...prev, consent: undefined }));
            }}
            aria-required="true"
            aria-invalid={Boolean(fieldErrs.consent)}
            aria-describedby={fieldErrs.consent ? "consent-err" : undefined}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-surface-border-strong accent-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
          />
          <div className="min-w-0">
            <label htmlFor="consent" className="text-sm leading-6 text-stone-700">
              {t("consentLead", lang)}{" "}
              <Link to="/terms" className="font-semibold text-link hover:underline">
                {t("termsOfService", lang)}
              </Link>{" "}
              {t("consentJoin", lang)}{" "}
              <Link to="/privacy" className="font-semibold text-link hover:underline">
                {t("privacyPolicy", lang)}
              </Link>
            </label>
            {fieldErrs.consent && (
              <p id="consent-err" role="alert" className="mt-1 text-xs font-medium text-danger-text">
                {fieldErrs.consent}
              </p>
            )}
          </div>
        </div>

        {error && (
          <ErrorBanner
            message={error}
            copyLabel={t("errCopy", lang)}
            copiedLabel={t("errCopied", lang)}
          />
        )}

        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={busy || inputInvalid || !consent}>
          {t("signUp", lang)}
        </Button>

        {/* The one reason for a disabled submit that the fields cannot show themselves. */}
        {!consent && !busy && (
          <p className="text-center text-xs text-stone-500">{t("errConsentRequired", lang)}</p>
        )}
      </form>
    </AuthShell>
  );
}
