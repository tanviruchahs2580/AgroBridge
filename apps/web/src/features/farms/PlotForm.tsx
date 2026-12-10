import type { FormEvent } from "react";
import { t } from "../../lib/i18n";
import type { Lang } from "../../lib/i18n";
import { Button, Input } from "../../components/ui";

/**
 * Inline "add plot" form, used on a farm card and on the farm detail.
 * Field names (`name`, `area`, `soil`) and the plot-name placeholder are the
 * hooks the e2e farm specs fill in.
 */
export function PlotForm({
  lang,
  busy,
  wide = false,
  onSubmit,
}: {
  lang: Lang;
  busy: boolean;
  /** Lay the three fields out in a row (detail view) instead of a stack (card). */
  wide?: boolean;
  onSubmit: (e: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form onSubmit={onSubmit} noValidate className={`grid gap-3 ${wide ? "sm:grid-cols-3" : ""}`}>
      <Input name="name" placeholder={t("plotNamePh", lang)} required aria-label={t("plotNamePh", lang)} />
      <Input
        name="area"
        type="number"
        step="0.1"
        min="0.1"
        inputMode="decimal"
        placeholder={t("areaBigha", lang)}
        required
        aria-label={t("areaBigha", lang)}
      />
      <Input name="soil" placeholder={t("soilTypePh", lang)} aria-label={t("soilTypePh", lang)} />
      <Button type="submit" loading={busy} className={wide ? "sm:col-span-3 sm:justify-self-start" : ""}>
        {t("submit", lang)}
      </Button>
    </form>
  );
}
