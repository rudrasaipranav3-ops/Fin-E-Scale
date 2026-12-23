"use client";

import { useCallback, useEffect, useRef } from "react";

import {
  normalizeThemePreference,
  type ThemePreference,
} from "@/utils/theme-preference";

type AccountThemePersistenceOptions = {
  onAuthenticationFailure?: () => void;
  onError?: (message: string) => void;
};

const THEME_SAVE_ERROR =
  "Unable to save your color theme preference. Please try again.";

/**
 * Persist a theme preference to the signed-in user's account settings.
 *
 * Requests are coalesced so rapid toggles cannot leave the server with an
 * older choice after a newer one. Local theme application remains immediate;
 * a failed save is reported without reverting the visible theme.
 */
export function useAccountThemePersistence(
  API_URL: string,
  options: AccountThemePersistenceOptions = {}
) {
  const pendingThemeRef = useRef<ThemePreference | null>(null);
  const inFlightRef = useRef(false);
  const authFailureRef = useRef(options.onAuthenticationFailure);
  const errorRef = useRef(options.onError);

  useEffect(() => {
    authFailureRef.current = options.onAuthenticationFailure;
    errorRef.current = options.onError;
  }, [options.onAuthenticationFailure, options.onError]);

  return useCallback(
    (nextTheme: ThemePreference) => {
      pendingThemeRef.current = normalizeThemePreference(nextTheme);

      if (inFlightRef.current) return;

      inFlightRef.current = true;

      void (async () => {
        try {
          while (pendingThemeRef.current) {
            const themeToSave = pendingThemeRef.current;
            pendingThemeRef.current = null;

            try {
              const response = await fetch(`${API_URL}/api/settings`, {
                method: "PATCH",
                credentials: "include",
                headers: {
                  "Content-Type": "application/json",
                  Accept: "application/json",
                },
                body: JSON.stringify({ theme: themeToSave }),
              });

              if (response.status === 401) {
                pendingThemeRef.current = null;
                authFailureRef.current?.();
                return;
              }

              if (!response.ok) {
                errorRef.current?.(THEME_SAVE_ERROR);
                console.error(
                  `Theme preference save error: ${response.status}`
                );
              }
            } catch (error) {
              errorRef.current?.(THEME_SAVE_ERROR);
              console.error("Theme preference save error:", error);
            }
          }
        } finally {
          inFlightRef.current = false;
        }
      })();
    },
    [API_URL]
  );
}
