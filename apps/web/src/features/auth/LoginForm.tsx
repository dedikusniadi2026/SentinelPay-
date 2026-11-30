import { useState, type FormEvent } from "react";
import { getCsrfToken, login } from "../../lib/auth";
import "./LoginForm.css";

export default function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setBusy(true);
    setMessage("");

    try {
      const csrf = await getCsrfToken();
      const result = await login(email.trim(), password, csrf);
      setMessage(`Welcome back, ${result.user.email}`);
    } catch {
      setMessage("Sign-in failed. Check your credentials and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <div className="auth-glow auth-glow--one" aria-hidden="true" />
      <div className="auth-glow auth-glow--two" aria-hidden="true" />

      <header className="auth-topbar">
        <a className="brand" href="/" aria-label="SentinelPay home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none">
              <path
                d="M20 3.5 34 9v10.2c0 8.3-5.7 13.9-14 17.3C11.7 33.1 6 27.5 6 19.2V9l14-5.5Z"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="m13.5 20 4.3 4.3 9-9"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
          <span className="brand-name">Sentinel<span>Pay</span></span>
        </a>

        <div className="topbar-secure">
          <span className="secure-dot" />
          Secure environment
        </div>
      </header>

      <section className="auth-layout">
        <aside className="auth-intro">
          <div className="intro-tag">
            <span className="intro-tag-dot" />
            YOUR FINANCES, PROTECTED
          </div>

          <h1>
            Money moves.
            <br />
            <span>Security stays.</span>
          </h1>

          <p className="intro-description">
            A smarter way to manage your financial world, built with security
            at its core.
          </p>

          <div className="security-card">
            <div className="security-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none">
                <path
                  d="M12 3 20 6v5.5c0 5-3.4 8.2-8 9.9-4.6-1.7-8-4.9-8-9.9V6l8-3Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <path
                  d="m8.5 12 2.2 2.2 4.8-4.8"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
            <div>
              <strong>Security-first by design</strong>
              <p>Built to keep your account protected.</p>
            </div>
            <span className="security-check" aria-label="Security feature">
              ✓
            </span>
          </div>

          <div className="intro-footer">
            <span>01</span>
            <span className="intro-footer-line" />
            <span>BUILT FOR PEACE OF MIND</span>
          </div>
        </aside>

        <section className="login-card" aria-labelledby="login-heading">
          <div className="login-card-header">
            <span className="login-overline">WELCOME BACK</span>
            <h2 id="login-heading">Sign in to your account</h2>
            <p>Enter your details to access your dashboard.</p>
          </div>

          <form className="login-form" onSubmit={handleSubmit}>
            <div className="field">
              <label htmlFor="email">Email address</label>
              <div className="input-wrap">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect
                    x="3.5"
                    y="5.5"
                    width="17"
                    height="13"
                    rx="2.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                  <path
                    d="m5 7 7 5.5L19 7"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <input
                  id="email"
                  name="email"
                  type="email"
                  placeholder="you@example.com"
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  disabled={busy}
                />
              </div>
            </div>

            <div className="field">
              <div className="field-heading">
                <label htmlFor="password">Password</label>
                <span className="field-hint">Keep it private</span>
              </div>

              <div className="input-wrap">
                <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <rect
                    x="4.5"
                    y="10"
                    width="15"
                    height="10"
                    rx="2.5"
                    stroke="currentColor"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M8 10V7a4 4 0 0 1 8 0v3"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                  <circle cx="12" cy="15" r="1.2" fill="currentColor" />
                </svg>
                <input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={busy}
                />
                <button
                  className="password-toggle"
                  type="button"
                  onClick={() => setShowPassword((visible) => !visible)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  aria-pressed={showPassword}
                  disabled={busy}
                >
                  {showPassword ? "Hide" : "Show"}
                </button>
              </div>
            </div>

            <button className="sign-in-button" type="submit" disabled={busy}>
              {busy ? (
                <>
                  <span className="loading-spinner" aria-hidden="true" />
                  Signing you in...
                </>
              ) : (
                <>
                  Sign in securely
                  <span aria-hidden="true">→</span>
                </>
              )}
            </button>

            <p
              className={`login-message${message ? " login-message--visible" : ""}`}
              role="status"
              aria-live="polite"
            >
              {message}
            </p>
          </form>

          <div className="login-divider">
            <span />
            <span>YOUR SECURITY MATTERS</span>
            <span />
          </div>

          <div className="login-security-note">
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="5"
                y="10"
                width="14"
                height="10"
                rx="2"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <path
                d="M8 10V7a4 4 0 1 1 8 0v3"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
            <span>Your session is protected by secure authentication.</span>
          </div>
        </section>
      </section>

      <footer className="auth-footer">
        <span>© {new Date().getFullYear()} SentinelPay</span>
        <span>PHASE 1 · SECURITY FOUNDATION</span>
      </footer>
    </main>
  );
}