import './lib/datadogRum';
import React from "react";
import ReactDOM from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router";

import { queryClient } from "./app/query-client";
import { router } from "./app/router";
import { AuthProvider } from "./features/auth/auth-context";
import { ConfirmDialogProvider } from "./components/ui/confirm-dialog";
import { ToastProvider } from "./components/ui/toast";
import { I18nProvider } from "./lib/i18n";

import "./lib/api-interceptors";
import "./index.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <AuthProvider>
          <ConfirmDialogProvider>
            <ToastProvider>
              <RouterProvider router={router} />
            </ToastProvider>
          </ConfirmDialogProvider>
        </AuthProvider>
      </I18nProvider>
    </QueryClientProvider>
  </React.StrictMode>,
);