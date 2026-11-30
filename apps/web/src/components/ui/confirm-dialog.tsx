import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

import { Dialog } from "./dialog";

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    pendingRef.current?.resolve(false);

    return new Promise<boolean>((resolve) => {
      const entry = { options, resolve };
      pendingRef.current = entry;
      setPending(entry);
    });
  }, []);

  const settle = useCallback((value: boolean) => {
    pendingRef.current?.resolve(value);
    pendingRef.current = null;
    setPending(null);
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}

      <Dialog
        open={pending !== null}
        title={pending?.options.title ?? ""}
        description={pending?.options.description}
        onClose={() => settle(false)}
        tone={pending?.options.tone ?? "default"}
        footer={
          <>
            <button
              type="button"
              className="sp-button"
              onClick={() => settle(false)}
            >
              {pending?.options.cancelLabel ?? "Cancel"}
            </button>
            <button
              type="button"
              className={`sp-button ${
                pending?.options.tone === "danger"
                  ? "sp-button--danger"
                  : "sp-button--primary"
              }`}
              onClick={() => settle(true)}
            >
              {pending?.options.confirmLabel ?? "Confirm"}
            </button>
          </>
        }
      />
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const context = useContext(ConfirmContext);

  if (!context) {
    throw new Error("useConfirm must be used within ConfirmDialogProvider");
  }

  return context;
}
