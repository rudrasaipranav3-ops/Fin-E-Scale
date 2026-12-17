"use client";

import { useEffect } from "react";

import { reportClientException } from "@/lib/telemetry";

export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    void reportClientException(error, {
      tags: { boundary: "global" },
    });
  }, [error]);

  return (
    <html lang="en">
      <body
        style={{
          alignItems: "center",
          background: "#09090b",
          color: "#fafafa",
          display: "flex",
          fontFamily:
            'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          justifyContent: "center",
          margin: 0,
          minHeight: "100vh",
          padding: "24px",
        }}
      >
        <title>Something went wrong | Fin E-Scale</title>
        <main
          style={{
            background: "#18181b",
            border: "1px solid #3f3f46",
            borderRadius: "16px",
            maxWidth: "420px",
            padding: "32px",
            textAlign: "center",
            width: "100%",
          }}
        >
          <h1 style={{ fontSize: "24px", margin: 0 }}>
            Something went wrong
          </h1>
          <p
            style={{
              color: "#a1a1aa",
              fontSize: "14px",
              lineHeight: 1.5,
              margin: "12px 0 24px",
            }}
          >
            An unexpected error occurred. Try again or return to the home page.
          </p>
          <div
            style={{
              display: "flex",
              gap: "12px",
              justifyContent: "center",
            }}
          >
            <button
              type="button"
              onClick={() => retry()}
              style={{
                background: "#7c3aed",
                border: "none",
                borderRadius: "8px",
                color: "#ffffff",
                cursor: "pointer",
                fontSize: "14px",
                fontWeight: 600,
                padding: "10px 16px",
              }}
            >
              Try again
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                border: "1px solid #3f3f46",
                borderRadius: "8px",
                color: "#fafafa",
                fontSize: "14px",
                fontWeight: 500,
                padding: "10px 16px",
                textDecoration: "none",
              }}
            >
              Go home
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
