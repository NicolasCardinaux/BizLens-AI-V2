import "./index.css";
import "./i18n";
import React from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./App";

// ─── React Query Global Client ────────────────────────────────────────────────
// staleTime: 60s — datos en caché no se refetean si tienen menos de 1 minuto
// retry: 1 — un solo retry antes de mostrar error al usuario
// refetchOnWindowFocus: false — no refetchear al volver al tab (evita requests innecesarios)
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60,       // 1 minuto
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

const root = createRoot(document.getElementById("root")!);
root.render(
  <QueryClientProvider client={queryClient}>
    <App />
  </QueryClientProvider>
);