import type { ReactNode } from "react";
import { Link } from "react-router";
import { BookOpenCheck, Clock3, Moon, ShieldCheck, Sun } from "lucide-react";

import { useTheme } from "../theme/use-theme";
import { useI18n } from "../../lib/i18n";
import {
  BRAND_NAME,
  BrandMark,
  BrandWordmark,
} from "../../components/brand/brand-mark";

import "./auth.css";

interface AuthShellProps {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthShell({
  title,
  description,
  children,
  footer,
}: AuthShellProps) {
  const { t } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const isLight = theme === "light";
  const themeActionLabel = isLight
    ? t("Switch to dark theme")
    : t("Switch to light theme");

  const trustPoints = [
    {
      icon: ShieldCheck,
      title: t("Layered security"),
      body: t("HttpOnly sessions, CSRF protection, and activity audits."),
    },
    {
      icon: BookOpenCheck,
      title: t("Transparent records"),
      body: t("Every fund movement is recorded in a double-entry ledger."),
    },
    {
      icon: Clock3,
      title: t("Access anytime"),
      body: t("Responsive on desktop and mobile."),
    },
  ];

  return (
    <main className="sp-auth-page">
      <div className="sp-auth">
        <aside className="sp-auth-aside" aria-hidden="true">
          <div className="sp-auth-aside-brand">
            <BrandMark size={40} />
            <BrandWordmark />
          </div>

          <div className="sp-auth-aside-content">
            <p className="sp-auth-eyebrow">
              {t("IDR & USD wallets in one place")}
            </p>

            <h2 className="sp-auth-headline">
              {t("Send money, without the hassle.")}
            </h2>

            <p className="sp-auth-lede">
              {t(
                "One place for wallets, transfers, and an easy-to-read transaction history.",
              )}
            </p>

            <ul className="sp-auth-trust">
              {trustPoints.map((point) => {
                const Icon = point.icon;

                return (
                  <li key={point.title}>
                    <span className="sp-auth-trust-icon">
                      <Icon size={18} strokeWidth={2} />
                    </span>
                    <span>
                      <strong>{point.title}</strong>
                      <span>{point.body}</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="sp-auth-aside-footer">
            © {new Date().getFullYear()} {BRAND_NAME}
          </p>
        </aside>

      <section className="sp-auth-main">
        <div className="sp-auth-toolbar">
          <Link
            to="/login"
            className="sp-auth-mobile-brand"
            aria-label={t("SentinelPay home")}
          >
            <BrandMark size={32} />
            <BrandWordmark />
          </Link>

          <div className="sp-auth-actions">
            <button
              type="button"
              className="sp-auth-action"
              onClick={toggleTheme}
              aria-label={themeActionLabel}
              title={themeActionLabel}
            >
              {isLight ? (
                <Moon size={16} strokeWidth={1.9} aria-hidden="true" />
              ) : (
                <Sun size={16} strokeWidth={1.9} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="sp-auth-body">
          <div className="sp-auth-card">
            <div className="sp-auth-card-brand" aria-hidden="true">
              <BrandMark size={36} />
              <BrandWordmark />
            </div>

            <h1 className="sp-auth-title">{title}</h1>
            <p className="sp-auth-description">{description}</p>

            {children}

            {footer ? <div className="sp-auth-footer">{footer}</div> : null}
          </div>

          <p className="sp-auth-legal">
            © {new Date().getFullYear()} {BRAND_NAME}
            <span aria-hidden="true"> · </span>
            {t("Secure and recorded sessions")}
          </p>
        </div>
      </section>
      </div>
    </main>
  );
}
