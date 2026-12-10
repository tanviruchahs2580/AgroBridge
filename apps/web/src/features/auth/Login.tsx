import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { ApiError, api, setTokens } from "../../lib/api";
import { track } from "../../lib/analytics";
import { useSession } from "../../lib/session";
import { t } from "../../lib/i18n";
import { Button, ErrorBanner, Field, IconButton, Input } from "../../components/ui";
import { Download, Eye, EyeOff, Lock, Phone } from "lucide-react";
import { BD_PHONE_RE, mapError } from "../../lib/errors-ui";
import { toAsciiDigits } from "../../lib/digits";
import type { AuthSession } from "../../lib/api-types";
import { AuthShell, TEXT_LINK } from "./AuthShell";
import { usePublicLang } from "../../lib/publicLanguage";
import { useInstallPrompt } from "../../lib/installPrompt";

const FIELD_ICON = "pointer-events-none absolute left-3 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-stone-500";

export default function Login() {
  const { refresh } = useSession();
  const [lang, setLang] = usePublicLang();
  // Offered only while the browser holds a real install prompt; touches no auth state.
  const { canInstall, promptInstall } = useInstallPrompt();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [fieldErrs, setFieldErrs] = useState<{ phone?: string; password?: string; totp?: string }>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Second factor: hidden until the API answers 401 TOTP_REQUIRED, so accounts
  // without the authenticator factor never see a field they do not need.
  const [needsTotp, setNeedsTotp] = useState(false);
  const [totp, setTotp] = useState("");
  const nav = useNavigate();

  // No password-length rule here: the login API accepts any non-empty password,
  // and a legacy account with a short one must still be able to sign in. The
  // length policy belongs to Register and Reset.
  const inputInvalid = phone.trim().length > 0 && !BD_PHONE_RE.test(phone.trim());

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const errs: typeof fieldErrs = {};
    if (!phone.trim()) errs.phone = t("errFieldRequired", lang);
    else if (!BD_PHONE_RE.test(phone.trim())) errs.phone = t("errPhoneInvalid", lang);
    if (!password) errs.password = t("errFieldRequired", lang);
    if (needsTotp && !/^\d{6}$/.test(totp)) errs.totp = t("errOtpFormat", lang);
    setFieldErrs(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    setError("");
    try {
      const data = await api<AuthSession>("POST", "/auth/login", {
        phone: phone.trim(),
        password,
        // `totp` rides only once the server has asked for it, so the request
        // shape is unchanged for accounts without the factor.
        ...(needsTotp ? { totp } : {}),
      });
      setTokens(data.accessToken, data.refreshToken);
      track("login_success");
      await refresh();
      nav("/");
    } catch (err) {
      // Both TOTP codes surface through errors-ui's bilingual copy, never the
      // server's English message.
      if (err instanceof ApiError && err.code === "TOTP_REQUIRED") setNeedsTotp(true);
      setError(mapError(err, lang));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={t("authWelcome", lang)}
      subline={t("authLoginSub", lang)}
      features
      lang={lang}
      onToggleLang={setLang}
      footer={
        <div className="space-y-3">
          <p className="text-center text-sm text-stone-600">
            {t("authNoAccountPrefix", lang)}{" "}
            <Link to="/register" className={TEXT_LINK}>
              {t("authRegisterLink", lang)} <span aria-hidden>›</span>
            </Link>
          </p>

          {canInstall && (
            <Button type="button" variant="outline" className="w-full" onClick={() => void promptInstall()}>
              <Download className="h-4 w-4" aria-hidden /> {t("installApp", lang)}
            </Button>
          )}
        </div>
      }
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label={t("phone", lang)} htmlFor="phone" error={fieldErrs.phone}>
          <div className="relative">
            <Phone aria-hidden className={FIELD_ICON} />
            <Input
              id="phone"
              inputMode="numeric"
              autoComplete="tel"
              value={phone}
              // Bangla keyboards type ০-৯; the regex and the API expect ASCII digits.
              onChange={(e) => { setPhone(toAsciiDigits(e.target.value)); setFieldErrs((p) => ({ ...p, phone: undefined })); }}
              onBlur={() => { if (phone.trim() && !BD_PHONE_RE.test(phone.trim())) setFieldErrs((p) => ({ ...p, phone: t("errPhoneInvalid", lang) })); }}
              placeholder={t("phonePlaceholder", lang)}
              className="pl-10"
              aria-invalid={Boolean(fieldErrs.phone)}
              aria-describedby={fieldErrs.phone ? "phone-err" : undefined}
            />
          </div>
        </Field>

        <Field label={t("password", lang)} htmlFor="password" error={fieldErrs.password}>
          <div className="relative">
            <Lock aria-hidden className={FIELD_ICON} />
            <Input
              id="password"
              type={showPass ? "text" : "password"}
              autoComplete="current-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setFieldErrs((p) => ({ ...p, password: undefined })); }}
              placeholder={t("passwordPlaceholder", lang)}
              className="pl-10 pr-12"
              aria-invalid={Boolean(fieldErrs.password)}
              aria-describedby={fieldErrs.password ? "password-err" : undefined}
            />
            <IconButton
              label={showPass ? t("hidePassword", lang) : t("showPassword", lang)}
              onClick={() => setShowPass((v) => !v)}
              className="absolute right-0.5 top-1/2 -translate-y-1/2"
            >
              {showPass ? <EyeOff className="h-5 w-5" aria-hidden /> : <Eye className="h-5 w-5" aria-hidden />}
            </IconButton>
          </div>
        </Field>

        {needsTotp && (
          <Field label={t("totpCodeLabel", lang)} htmlFor="totp" error={fieldErrs.totp}>
            <Input
              id="totp"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={totp}
              onChange={(e) => { setTotp(toAsciiDigits(e.target.value).replace(/\D/g, "")); setFieldErrs((p) => ({ ...p, totp: undefined })); }}
              className="max-w-[12rem] tracking-[0.3em]"
              aria-invalid={Boolean(fieldErrs.totp)}
              aria-describedby={fieldErrs.totp ? "totp-err" : undefined}
            />
          </Field>
        )}

        {error && (
          <ErrorBanner
            message={error}
            copyLabel={t("errCopy", lang)}
            copiedLabel={t("errCopied", lang)}
          />
        )}

        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={busy || inputInvalid}>
          {t("signIn", lang)}
        </Button>

        {/* The way back into an account the farmer already owns. */}
        <p className="text-center text-sm">
          <Link to="/reset" className={TEXT_LINK}>
            {t("forgotPasswordLink", lang)}
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
