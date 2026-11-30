import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AlertCircle, CheckCircle2, MailCheck, RefreshCw } from "lucide-react";

import { useI18n } from "../../lib/i18n";
import { AuthShell } from "./auth-shell";
import { verifyEmail } from "./auth-api";
import { getApiErrorMessage } from "../../lib/errors";

export function VerifyEmailPage() {
  const { t } = useI18n();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [state, setState] = useState<
    | { status: "verifying" }
    | { status: "success" }
    | { status: "error"; message: string }
  >(() =>
    token
      ? { status: "verifying" }
      : {
          status: "error",
          message: t("This verification link is missing its token."),
        },
  );
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) {
      return;
    }

    started.current = true;

    verifyEmail(token)
      .then(() => {
        setState({ status: "success" });
      })
      .catch((error: unknown) => {
        setState({
          status: "error",
          message: getApiErrorMessage(
            error,
            t("This verification link is invalid or has expired."),
          ),
        });
      });
  }, [token, t]);

  const title =
    state.status === "verifying"
      ? t("Verifying your email")
      : state.status === "success"
        ? t("Email verified")
        : t("Verification failed");

  const description =
    state.status === "verifying"
      ? t("This only takes a moment.")
      : state.status === "success"
        ? t("Your address is confirmed. You can continue using SentinelPay.")
        : state.message;

  return (
    <AuthShell title={title} description={description}>
      <div className="sp-auth-state">
        {state.status === "verifying" && (
          <RefreshCw
            size={30}
            className="text-[var(--brand-text)] sp-loading-icon"
            aria-hidden="true"
          />
        )}

        {state.status === "success" && (
          <>
            <CheckCircle2
              size={32}
              className="text-[var(--green)]"
              aria-hidden="true"
            />
            <Link to="/" className="sp-btn-primary">
              {t("Go to dashboard")}
            </Link>
          </>
        )}

        {state.status === "error" && (
          <>
            <AlertCircle
              size={32}
              className="text-[var(--red)]"
              aria-hidden="true"
            />
            <Link to="/profile" className="sp-btn-secondary">
              <MailCheck size={16} strokeWidth={2} />
              {t("Request a new link")}
            </Link>
          </>
        )}
      </div>
    </AuthShell>
  );
}
