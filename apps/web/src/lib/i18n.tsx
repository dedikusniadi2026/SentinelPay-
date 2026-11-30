import { createContext, useContext, useMemo, type ReactNode } from "react";

import { formatMoney } from "./money";

/** SentinelPay ships in a single language; this module only centralises formatting. */
const TIME_ZONE = "Asia/Jakarta";

const dateFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: TIME_ZONE,
});

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: TIME_ZONE,
});

const numberFormatter = new Intl.NumberFormat("en-US");

interface I18nValue {
  timeZone: string;
  t: (key: string, vars?: Record<string, string | number>) => string;
  formatDate: (value: string | Date | null | undefined) => string;
  formatDateTime: (value: string | Date | null | undefined) => string;
  formatNumber: (value: number) => string;
  formatCurrency: (amount: string, currency: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const value = useMemo<I18nValue>(() => {
    const t = (key: string, vars?: Record<string, string | number>) => {
      if (!vars) return key;

      return key.replace(/\{(\w+)\}/g, (match, name: string) =>
        name in vars ? String(vars[name]) : match,
      );
    };

    const parse = (input: string | Date | null | undefined) => {
      if (!input) return null;
      const date = input instanceof Date ? input : new Date(input);
      return Number.isNaN(date.getTime()) ? null : date;
    };

    return {
      timeZone: TIME_ZONE,
      t,
      formatDate: (input) => {
        const date = parse(input);
        return date ? dateFormatter.format(date) : "—";
      },
      formatDateTime: (input) => {
        const date = parse(input);
        return date ? dateTimeFormatter.format(date) : "—";
      },
      formatNumber: (input) => numberFormatter.format(input),
      formatCurrency: (amount, currency) =>
        formatMoney(amount, currency, "en-US"),
    };
  }, []);

  return (
    <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
  );
}

export function useI18n(): I18nValue {
  const context = useContext(I18nContext);

  if (!context) {
    throw new Error("useI18n must be used inside I18nProvider");
  }

  return context;
}
