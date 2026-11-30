import LoginForm from "./features/auth/LoginForm";
import { ErrorBoundary } from '@datadog/browser-rum-react';

function ErrorFallback({ error, resetError }: { error: Error; resetError: () => void }) {
  return (
    <div>
      <p>Oops! Terjadi kesalahan: <strong>{String(error)}</strong></p>
      <button onClick={resetError}>Retry</button>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary fallback={ErrorFallback}>
      <LoginForm />
    </ErrorBoundary>
  );
}