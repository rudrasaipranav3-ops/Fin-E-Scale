"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/theme-provider";
import { useAccountThemePersistence } from "@/components/theme/use-account-theme";
import {
  getThemePreferenceFromSettings,
  normalizeThemePreference,
  type ThemePreference,
} from "@/utils/theme-preference";
import { getAccountExportFilename } from "@/utils/account-export";
import {
  Activity,
  User,
  Bell,
  LayoutDashboard,
  Shield,
  Mail,
  ChevronRight,
  Save,
  Lock,
  Users,
  Loader2,
  RefreshCw,
  Trash2,
  FileDown,
} from "lucide-react";

type AuthUser = {
  id: string | number;
  name: string;
  email: string;
  role?: string;
};

type UserSettings = {
  forecastAlerts: boolean;
  riskAlerts: boolean;
  recommendationAlerts: boolean;
  emailNotifications: boolean;
  theme: ThemePreference;
  dashboardDensity: "comfortable" | "compact";
  defaultForecastHorizon: number;
  defaultDateRange: "7d" | "30d" | "90d" | "180d";
};

type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  isVerified: boolean;
  createdAt: string;
  updatedAt?: string;
};

type AdminMonitoringOverview = {
  generatedAt: string;
  accounts: {
    total: number;
    healthy: number;
    warning: number;
    critical: number;
    noData: number;
  };
  models: {
    total: number;
    healthy: number;
    warning: number;
    critical: number;
    missing: number;
  };
  signals: {
    active: number;
    warning: number;
    critical: number;
  };
  revenueDrift: {
    healthy: number;
    warning: number;
    critical: number;
    insufficientData: number;
  };
  notifications: {
    total: number;
    unread: number;
  };
};

export default function SettingsPage() {
  const router = useRouter();

  const API_URL =
    process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
    (process.env.NODE_ENV === "production" ? "" : "http://localhost:5001");

  const [user, setUser] = useState<AuthUser | null>(null);

  const [settings, setSettings] = useState<UserSettings | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [exportingAccountData, setExportingAccountData] = useState(false);
  const [accountExportError, setAccountExportError] = useState("");
  const [accountExportSuccess, setAccountExportSuccess] = useState("");
  const exportRequestIdRef = useRef(0);
  const exportAbortControllerRef = useRef<AbortController | null>(null);
  const exportMountedRef = useRef(true);

  const { setTheme } = useTheme();

  const handleAuthenticationFailure = useCallback(() => {
    router.replace("/auth");
  }, [router]);

  const persistThemePreference = useAccountThemePersistence(API_URL, {
    onAuthenticationFailure: handleAuthenticationFailure,
    onError: setError,
  });

  const [showPasswordModal, setShowPasswordModal] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [changingPassword, setChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const [passwordSuccess, setPasswordSuccess] = useState("");
  const passwordDialogRef = useRef<HTMLDivElement>(null);
  const passwordCurrentInputRef = useRef<HTMLInputElement>(null);
  const passwordReturnFocusRef = useRef<HTMLElement | null>(null);
  const passwordBusyRef = useRef(false);

  const [adminUsers, setAdminUsers] = useState<ManagedUser[]>([]);
  const [adminUsersLoading, setAdminUsersLoading] = useState(false);
  const [adminUsersError, setAdminUsersError] = useState("");
  const [adminUsersSuccess, setAdminUsersSuccess] = useState("");
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ManagedUser | null>(null);
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState("");
  const [deleteUserError, setDeleteUserError] = useState("");
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const deleteConfirmInputRef = useRef<HTMLInputElement>(null);
  const deleteDialogRef = useRef<HTMLDivElement>(null);
  const deleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const deletingUserIdRef = useRef<string | null>(null);

  const [showAccountDeleteModal, setShowAccountDeleteModal] =
    useState(false);
  const [accountDeleteEmail, setAccountDeleteEmail] = useState("");
  const [accountDeletePassword, setAccountDeletePassword] =
    useState("");
  const [accountDeleteError, setAccountDeleteError] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const accountDeleteDialogRef = useRef<HTMLDivElement>(null);
  const accountDeleteEmailInputRef = useRef<HTMLInputElement>(null);
  const accountDeleteReturnFocusRef = useRef<HTMLElement | null>(null);
  const accountDeleteBusyRef = useRef(false);

  useEffect(() => {
    exportMountedRef.current = true;

    return () => {
      exportMountedRef.current = false;
      exportRequestIdRef.current += 1;
      exportAbortControllerRef.current?.abort();
      exportAbortControllerRef.current = null;
    };
  }, []);

  const [adminMonitoring, setAdminMonitoring] =
    useState<AdminMonitoringOverview | null>(null);
  const [adminMonitoringLoading, setAdminMonitoringLoading] = useState(false);
  const [adminMonitoringError, setAdminMonitoringError] = useState("");

  const loadAdminMonitoring = useCallback(async () => {
    setAdminMonitoringLoading(true);
    setAdminMonitoringError("");

    try {
      const response = await fetch(
        `${API_URL}/api/admin/monitoring/overview`,
        {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
          cache: "no-store",
        }
      );

      if (!response.ok) {
        throw new Error("Failed to load platform monitoring");
      }

      const data = await response.json();

      if (!data?.success || !data?.data) {
        throw new Error("Invalid platform monitoring response");
      }

      setAdminMonitoring(data.data);
    } catch (monitoringError) {
      console.error(
        "Failed to load platform monitoring:",
        monitoringError
      );
      setAdminMonitoringError(
        "Unable to load platform monitoring. Please try again."
      );
    } finally {
      setAdminMonitoringLoading(false);
    }
  }, [API_URL]);

  useEffect(() => {
    const loadSettings = async () => {
      try {
        setLoading(true);
        setError("");

        const response = await fetch(`${API_URL}/api/auth/me`, {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
          cache: "no-store",
        });

        if (!response.ok) {
          router.replace("/auth");
          return;
        }

        const userData = await response.json();

        if (!userData?.user) {
          router.replace("/auth");
          return;
        }

        setUser(userData.user);

        const settingsResponse = await fetch(
          `${API_URL}/api/settings`,
          {
            method: "GET",
            credentials: "include",
            headers: {
              Accept: "application/json",
            },
            cache: "no-store",
          }
        );

        if (!settingsResponse.ok) {
          throw new Error("Failed to load settings");
        }

        const settingsData = await settingsResponse.json();

        if (!settingsData?.success || !settingsData?.settings) {
          throw new Error("Invalid settings response");
        }

        const loadedTheme = getThemePreferenceFromSettings(settingsData.settings);
        setSettings({
          ...settingsData.settings,
          theme: loadedTheme,
        });
        setTheme(loadedTheme);

        if (String(userData.user.role || "").toLowerCase() === "admin") {
          setAdminUsersLoading(true);
          void loadAdminMonitoring();

          try {
            const usersResponse = await fetch(
              `${API_URL}/api/admin/users?limit=100`,
              {
                method: "GET",
                credentials: "include",
                headers: {
                  Accept: "application/json",
                },
                cache: "no-store",
              }
            );

            if (!usersResponse.ok) {
              throw new Error("Failed to load users");
            }

            const usersData = await usersResponse.json();

            if (
              !usersData?.success ||
              !Array.isArray(usersData?.data?.users)
            ) {
              throw new Error("Invalid users response");
            }

            setAdminUsers(usersData.data.users);
          } catch (adminError) {
            console.error("Failed to load admin users:", adminError);
            setAdminUsersError(
              "Unable to load user accounts. Please try again."
            );
          } finally {
            setAdminUsersLoading(false);
          }
        }
      } catch (err) {
        console.error("Failed to load settings:", err);
        setError("Unable to load your settings. Please try again.");
      } finally {
        setLoading(false);
      }
    };

    loadSettings();
  }, [API_URL, loadAdminMonitoring, router, setTheme]);

  const handleSave = async () => {
    if (!settings || saving) return;

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const response = await fetch(`${API_URL}/api/settings`, {
        method: "PATCH",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          forecastAlerts: settings.forecastAlerts,
          riskAlerts: settings.riskAlerts,
          recommendationAlerts: settings.recommendationAlerts,
          emailNotifications: settings.emailNotifications,
          theme: settings.theme,
          dashboardDensity: settings.dashboardDensity,
          defaultForecastHorizon: settings.defaultForecastHorizon,
          defaultDateRange: settings.defaultDateRange,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Failed to save settings"
        );
      }

      const savedTheme = getThemePreferenceFromSettings(data.settings);
      setSettings({
        ...data.settings,
        theme: savedTheme,
      });
      setTheme(savedTheme);
      setSuccess("Settings saved successfully.");

      window.setTimeout(() => {
        setSuccess("");
      }, 3000);
    } catch (err) {
      console.error("Failed to save settings:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save settings. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const closePasswordModal = useCallback(() => {
    if (passwordBusyRef.current) return;

    setShowPasswordModal(false);
    setPasswordError("");
    setPasswordSuccess("");
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }, []);

  useEffect(() => {
    if (!showPasswordModal) return;

    passwordCurrentInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!passwordBusyRef.current) {
          event.preventDefault();
          closePasswordModal();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const container = passwordDialogRef.current;
      if (!container) return;

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey) {
        if (activeElement === first || !container.contains(activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        activeElement === last ||
        !container.contains(activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      const previousFocus = passwordReturnFocusRef.current;

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }

      passwordReturnFocusRef.current = null;
    };
  }, [showPasswordModal, closePasswordModal]);

  const handleChangePassword = async () => {
    if (changingPassword) return;

    setPasswordError("");
    setPasswordSuccess("");

    if (!currentPassword || !newPassword || !confirmPassword) {
      setPasswordError("Please fill in all password fields.");
      return;
    }

    if (newPassword.length < 8) {
      setPasswordError(
        "New password must be at least 8 characters."
      );
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError(
        "New password and confirmation do not match."
      );
      return;
    }

    if (currentPassword === newPassword) {
      setPasswordError(
        "New password must be different from your current password."
      );
      return;
    }

    try {
      passwordBusyRef.current = true;
      setChangingPassword(true);

      const response = await fetch(
        `${API_URL}/api/auth/change-password`,
        {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            currentPassword,
            newPassword,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Unable to change password."
        );
      }

      setPasswordSuccess(
        data.message ||
          "Password changed successfully. Other sessions have been signed out."
      );

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      console.error("Change password error:", err);

      setPasswordError(
        err instanceof Error
          ? err.message
          : "Unable to change password."
      );
    } finally {
      passwordBusyRef.current = false;
      setChangingPassword(false);
    }
  };

  const handleThemeToggle = useCallback(
    (nextTheme: ThemePreference) => {
      setSettings((current) =>
        current
          ? {
              ...current,
              theme: nextTheme,
            }
          : current
      );
      persistThemePreference(nextTheme);
    },
    [persistThemePreference]
  );

  const handleThemeSelect = useCallback(
    (value: string) => {
      const nextTheme = normalizeThemePreference(value);

      setSettings((current) =>
        current
          ? {
              ...current,
              theme: nextTheme,
            }
          : current
      );
      setTheme(nextTheme);
      persistThemePreference(nextTheme);
    },
    [persistThemePreference, setTheme]
  );

  const handleRoleChange = async (
    managedUser: ManagedUser,
    role: string
  ) => {
    if (updatingUserId) return;

    setAdminUsersError("");
    setAdminUsersSuccess("");
    setUpdatingUserId(managedUser.id);

    try {
      const response = await fetch(
        `${API_URL}/api/admin/users/${encodeURIComponent(managedUser.id)}/role`,
        {
          method: "PATCH",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ role }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Unable to update user role."
        );
      }

      const updatedUser: ManagedUser | undefined = data?.data?.user;

      if (updatedUser) {
        setAdminUsers((current) =>
          current.map((item) =>
            item.id === updatedUser.id ? updatedUser : item
          )
        );
      }

      setAdminUsersSuccess(
        data?.message || "User role updated successfully."
      );

      window.setTimeout(() => {
        setAdminUsersSuccess("");
      }, 3000);
    } catch (err) {
      console.error("Update user role error:", err);
      setAdminUsersError(
        err instanceof Error
          ? err.message
          : "Unable to update user role."
      );
    } finally {
      setUpdatingUserId(null);
    }
  };

  const resetDeleteDialog = useCallback(() => {
    setDeleteTarget(null);
    setDeleteConfirmEmail("");
    setDeleteUserError("");
  }, []);

  useEffect(() => {
    if (!deleteTarget) return;

    deleteConfirmInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!deletingUserIdRef.current) {
          event.preventDefault();
          resetDeleteDialog();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const container = deleteDialogRef.current;
      if (!container) return;

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey) {
        if (activeElement === first || !container.contains(activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        activeElement === last ||
        !container.contains(activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      const previousFocus = deleteReturnFocusRef.current;

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }

      deleteReturnFocusRef.current = null;
    };
  }, [deleteTarget, resetDeleteDialog]);

  const deleteConfirmationMatches =
    deleteTarget !== null &&
    deleteConfirmEmail.trim().toLowerCase() ===
      deleteTarget.email.trim().toLowerCase();

  const handleDeleteUser = async () => {
    if (
      !deleteTarget ||
      deletingUserId ||
      !deleteConfirmationMatches
    ) {
      return;
    }

    const target = deleteTarget;

    setDeleteUserError("");
    setAdminUsersError("");
    setAdminUsersSuccess("");
    deletingUserIdRef.current = target.id;
    setDeletingUserId(target.id);

    try {
      const response = await fetch(
        `${API_URL}/api/admin/users/${encodeURIComponent(target.id)}`,
        {
          method: "DELETE",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            confirmEmail: deleteConfirmEmail.trim(),
          }),
        }
      );

      const data = await response.json().catch(() => null);

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Unable to delete user account."
        );
      }

      setAdminUsers((current) =>
        current.filter((item) => item.id !== target.id)
      );
      setAdminUsersSuccess(
        data?.message || "User account deleted successfully."
      );
      resetDeleteDialog();
      void loadAdminMonitoring();

      window.setTimeout(() => {
        setAdminUsersSuccess("");
      }, 3000);
    } catch (err) {
      console.error("Delete user account error:", err);
      setDeleteUserError(
        err instanceof Error
          ? err.message
          : "Unable to delete user account."
      );
    } finally {
      deletingUserIdRef.current = null;
      setDeletingUserId(null);
    }
  };

  const closeAccountDeleteModal = useCallback(() => {
    if (accountDeleteBusyRef.current) return;

    setShowAccountDeleteModal(false);
    setAccountDeleteEmail("");
    setAccountDeletePassword("");
    setAccountDeleteError("");
  }, []);

  useEffect(() => {
    if (!showAccountDeleteModal) return;

    accountDeleteEmailInputRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (!accountDeleteBusyRef.current) {
          event.preventDefault();
          closeAccountDeleteModal();
        }
        return;
      }

      if (event.key !== "Tab") return;

      const container = accountDeleteDialogRef.current;
      if (!container) return;

      const focusable = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((element) => element.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;

      if (event.shiftKey) {
        if (activeElement === first || !container.contains(activeElement)) {
          event.preventDefault();
          last.focus();
        }
      } else if (
        activeElement === last ||
        !container.contains(activeElement)
      ) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);

      const previousFocus = accountDeleteReturnFocusRef.current;

      if (previousFocus?.isConnected) {
        previousFocus.focus();
      }

      accountDeleteReturnFocusRef.current = null;
    };
  }, [showAccountDeleteModal, closeAccountDeleteModal]);

  const accountDeleteConfirmationMatches =
    user !== null &&
    accountDeleteEmail.trim().toLowerCase() ===
      user.email.trim().toLowerCase();

  const canSubmitAccountDelete =
    accountDeleteConfirmationMatches &&
    accountDeletePassword.length > 0 &&
    !deletingAccount;

  const handleDeleteOwnAccount = async () => {
    if (
      !user ||
      deletingAccount ||
      accountDeleteBusyRef.current ||
      !accountDeleteConfirmationMatches ||
      !accountDeletePassword
    ) {
      return;
    }

    setAccountDeleteError("");
    accountDeleteBusyRef.current = true;
    setDeletingAccount(true);

    try {
      const response = await fetch(`${API_URL}/api/auth/account`, {
        method: "DELETE",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          currentPassword: accountDeletePassword,
          confirmEmail: accountDeleteEmail.trim(),
        }),
      });

      const data = await response.json().catch(() => null);

      if (response.status === 401) {
        accountDeleteReturnFocusRef.current = null;
        setShowAccountDeleteModal(false);
        setAccountDeleteEmail("");
        setAccountDeletePassword("");
        setAccountDeleteError("");
        router.replace("/auth");
        return;
      }

      if (!response.ok || !data?.success) {
        throw new Error(
          data?.message || "Unable to delete account."
        );
      }

      accountDeleteReturnFocusRef.current = null;
      setShowAccountDeleteModal(false);
      setAccountDeleteEmail("");
      setAccountDeletePassword("");
      setAccountDeleteError("");
      router.replace("/auth");
    } catch (err) {
      console.error("Delete account error:", err);
      setAccountDeleteError(
        err instanceof Error
          ? err.message
          : "Unable to delete account."
      );
    } finally {
      accountDeleteBusyRef.current = false;
      setDeletingAccount(false);
    }
  };

  const handleExportAccountData = async () => {
    if (exportingAccountData) return;

    const requestId = ++exportRequestIdRef.current;

    exportAbortControllerRef.current?.abort();
    const controller = new AbortController();
    exportAbortControllerRef.current = controller;

    setExportingAccountData(true);
    setAccountExportError("");
    setAccountExportSuccess("");

    let downloadUrl: string | null = null;

    try {
      const response = await fetch(
        `${API_URL}/api/auth/account/export`,
        {
          method: "GET",
          credentials: "include",
          headers: {
            Accept: "application/json",
          },
          cache: "no-store",
          signal: controller.signal,
        }
      );

      if (
        !exportMountedRef.current ||
        requestId !== exportRequestIdRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      if (response.status === 401) {
        router.replace("/auth");
        return;
      }

      if (!response.ok) {
        const data = await response.json().catch(() => null);

        throw new Error(
          data?.message ||
            "Unable to export account data. Please try again."
        );
      }

      const blob = await response.blob();

      if (
        !exportMountedRef.current ||
        requestId !== exportRequestIdRef.current ||
        controller.signal.aborted
      ) {
        return;
      }

      const filename = getAccountExportFilename(
        response.headers.get("Content-Disposition")
      );

      downloadUrl = URL.createObjectURL(blob);

      const anchor = document.createElement("a");
      anchor.href = downloadUrl;
      anchor.download = filename;
      anchor.rel = "noopener";
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();

      setAccountExportSuccess(
        `Account data export downloaded: ${filename}`
      );
    } catch (err) {
      if (
        controller.signal.aborted ||
        !exportMountedRef.current ||
        requestId !== exportRequestIdRef.current
      ) {
        return;
      }

      console.error("Export account data error:", err);

      setAccountExportError(
        err instanceof Error && err.name !== "TypeError" && err.message
          ? err.message
          : "Unable to export account data. Please try again."
      );
    } finally {
      if (downloadUrl) {
        const urlToRevoke = downloadUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 1000);
      }

      if (exportRequestIdRef.current === requestId) {
        exportAbortControllerRef.current = null;

        if (exportMountedRef.current) {
          setExportingAccountData(false);
        }
      }
    }
  };

  const isAdmin =
    String(user?.role || "").toLowerCase() === "admin";

  if (loading || !settings) {
    return (
      <main className="min-h-screen bg-background text-foreground dark:text-white flex items-center justify-center">
        <div className="text-sm text-foreground/60 dark:text-white/60">
          Loading settings...
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background text-foreground dark:text-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-8">

        {/* Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-sm text-foreground/60 dark:text-white/60 mb-3">
            <span>Account</span>
            <ChevronRight className="h-4 w-4" />
            <span className="text-foreground/80 dark:text-white/80">Settings</span>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">
                Settings
              </h1>

              <p className="mt-2 max-w-2xl text-sm sm:text-base text-foreground/60 dark:text-white/60">
                Manage your account, notifications, dashboard preferences, and
                security settings.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <ThemeToggle onThemeChange={handleThemeToggle} />

              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="inline-flex w-fit items-center gap-2 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                <ChevronRight className="h-4 w-4 rotate-180" />
                Back to Dashboard
              </button>
            </div>
          </div>
        </div>

        {success && (
          <div
            role="status"
            className="mb-6 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
          >
            {success}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            {error}
          </div>
        )}

        <div className="space-y-6">

          {/* Account */}
          <SettingsCard
            icon={<User className="h-5 w-5" />}
            title="Account"
            description="Your SmartSales AI account information."
          >
            <div className="grid gap-5 sm:grid-cols-2">

              <InfoField
                label="Name"
                value={user?.name || "—"}
              />

              <InfoField
                label="Email"
                value={user?.email || "—"}
              />

              <InfoField
                label="Role"
                value={user?.role || "User"}
              />

              <InfoField
                label="Account status"
                value="Active"
              />

            </div>
          </SettingsCard>

          {/* Account data export */}
          <SettingsCard
            icon={
              <FileDown
                className="h-5 w-5 text-foreground/70 dark:text-white/70"
                aria-hidden="true"
              />
            }
            title="Account Data Export"
            description="Download a portable JSON copy of the data owned by your account."
          >
            <div className="space-y-4">
              {accountExportError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                >
                  {accountExportError}
                </div>
              )}

              {accountExportSuccess && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
                >
                  {accountExportSuccess}
                </div>
              )}

              <div className="flex flex-col gap-4 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground dark:text-white">
                    Download your data
                  </p>
                  <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
                    Includes your profile, settings, datasets, customers,
                    products, orders, analytics results, and notifications.
                    Passwords and password reset codes are never included.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => void handleExportAccountData()}
                  disabled={exportingAccountData}
                  aria-busy={exportingAccountData}
                  className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-border dark:border-white/15 bg-muted dark:bg-white/5 px-4 py-2 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  {exportingAccountData ? (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  ) : (
                    <FileDown
                      className="h-4 w-4"
                      aria-hidden="true"
                    />
                  )}
                  {exportingAccountData
                    ? "Exporting..."
                    : "Export account data"}
                </button>
              </div>
            </div>
          </SettingsCard>

          {/* Admin user management */}
          {isAdmin && (
            <SettingsCard
              icon={<Users className="h-5 w-5" />}
              title="User Management"
              description="Review user accounts, manage administrator access, and delete accounts."
            >
              <div className="space-y-4">

                {adminUsersLoading && (
                  <p
                    role="status"
                    className="text-sm text-foreground/60 dark:text-white/60"
                  >
                    Loading user accounts...
                  </p>
                )}

                {adminUsersError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
                  >
                    {adminUsersError}
                  </div>
                )}

                {adminUsersSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
                  >
                    {adminUsersSuccess}
                  </div>
                )}

                {!adminUsersLoading &&
                  adminUsers.length === 0 &&
                  !adminUsersError && (
                    <p className="text-sm text-foreground/60 dark:text-white/60">
                      No user accounts found.
                    </p>
                  )}

                {adminUsers.length > 0 && (
                  <ul className="divide-y divide-border dark:divide-white/10">
                    {adminUsers.map((managedUser) => {
                      const isSelf =
                        String(managedUser.id) === String(user?.id);

                      const updating =
                        updatingUserId === managedUser.id;
                      const deleting =
                        deletingUserId === managedUser.id;
                      const actionsBusy =
                        updatingUserId !== null ||
                        deletingUserId !== null;

                      const roleValue =
                        String(managedUser.role || "user").toLowerCase() ===
                        "admin"
                          ? "admin"
                          : "user";

                      return (
                        <li
                          key={managedUser.id}
                          className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="truncate text-sm font-medium text-foreground dark:text-white">
                                {managedUser.name}
                              </p>

                              {isSelf && (
                                <span className="rounded-full border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                                  You
                                </span>
                              )}
                            </div>

                            <p className="truncate text-xs text-foreground/60 dark:text-white/60">
                              {managedUser.email}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <label
                              htmlFor={`role-${managedUser.id}`}
                              className="sr-only"
                            >
                              Role for {managedUser.email}
                            </label>

                            <select
                              id={`role-${managedUser.id}`}
                              value={roleValue}
                              disabled={isSelf || actionsBusy}
                              onChange={(event) =>
                                void handleRoleChange(
                                  managedUser,
                                  event.target.value
                                )
                              }
                              className="rounded-lg border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-3 py-2 text-sm text-foreground dark:text-white outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <option
                                value="user"
                                className="bg-card text-foreground dark:text-white"
                              >
                                User
                              </option>
                              <option
                                value="admin"
                                className="bg-card text-foreground dark:text-white"
                              >
                                Admin
                              </option>
                            </select>

                            {!isSelf && (
                              <button
                                type="button"
                                onClick={(event) => {
                                  deleteReturnFocusRef.current =
                                    event.currentTarget;
                                  setDeleteTarget(managedUser);
                                  setDeleteConfirmEmail("");
                                  setDeleteUserError("");
                                }}
                                disabled={actionsBusy}
                                aria-label={`Delete account for ${managedUser.email}`}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-3 py-2 text-sm font-medium text-red-700 transition hover:border-red-500/30 hover:bg-red-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400/40 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-300"
                              >
                                <Trash2
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                Delete account
                              </button>
                            )}

                            {(updating || deleting) && (
                              <Loader2
                                className="h-4 w-4 animate-spin text-violet-500"
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <p className="text-xs text-foreground/60 dark:text-white/60">
                  Role changes take effect immediately and are enforced from
                  your current database role. You cannot change your own role
                  or delete your own account from this list. Use the Danger
                  Zone below to delete your own account with password and
                  email confirmation. Deleting another account requires email
                  confirmation and permanently removes its data.
                </p>

              </div>
            </SettingsCard>
          )}

          {/* Admin platform monitoring */}
          {isAdmin && (
            <PlatformMonitoringCard
              overview={adminMonitoring}
              loading={adminMonitoringLoading}
              error={adminMonitoringError}
              onRefresh={() => void loadAdminMonitoring()}
            />
          )}

          {/* Notifications */}
          <SettingsCard
            icon={<Bell className="h-5 w-5" />}
            title="Notifications"
            description="Choose which SmartSales AI in-app alerts you want to receive."
          >
            <div className="divide-y divide-border dark:divide-white/10">

              <ToggleRow
                title="Forecast alerts"
                description="Receive alerts about important sales forecast changes and revenue drift."
                checked={settings?.forecastAlerts ?? false}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? { ...current, forecastAlerts: value }
                      : current
                  )
                }
              />

              <ToggleRow
                title="Risk alerts"
                description="Receive notifications for business risks and segmentation, churn, CLV, or market basket model health signals."
                checked={settings?.riskAlerts ?? false}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? { ...current, riskAlerts: value }
                      : current
                  )
                }
              />

              <ToggleRow
                title="Recommendation alerts"
                description="Receive actionable business recommendations and recommendation model health signals."
                checked={settings?.recommendationAlerts ?? false}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? { ...current, recommendationAlerts: value }
                      : current
                  )
                }
              />

              <ToggleRow
                title="Email notifications"
                description="Allow important SmartSales AI notifications to be sent by email when email delivery is enabled."
                checked={settings?.emailNotifications ?? false}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? { ...current, emailNotifications: value }
                      : current
                  )
                }
              />

            </div>
          </SettingsCard>

          {/* Dashboard Preferences */}
          <SettingsCard
            icon={<LayoutDashboard className="h-5 w-5" />}
            title="Dashboard Preferences"
            description="Customize the default behavior of your analytics dashboard."
          >
            <div className="grid gap-6 sm:grid-cols-2">

              <SelectField
                label="Color theme"
                description="Choose the interface theme. System follows your device color scheme. Applied immediately and saved to your account."
                value={settings?.theme ?? "dark"}
                onChange={handleThemeSelect}
                options={[
                  { value: "dark", label: "Dark" },
                  { value: "light", label: "Light" },
                  { value: "system", label: "System" },
                ]}
              />

              <SelectField
                label="Default forecast horizon"
                description="Forecast period used when starting a forecast."
                value={String(settings?.defaultForecastHorizon ?? 30)}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? {
                          ...current,
                          defaultForecastHorizon: Number(value),
                        }
                      : current
                  )
                }
                options={[
                  { value: "7", label: "7 days" },
                  { value: "14", label: "14 days" },
                  { value: "30", label: "30 days" },
                  { value: "60", label: "60 days" },
                  { value: "90", label: "90 days" },
                ]}
              />

              <SelectField
                label="Default date range"
                description="Default historical period displayed in analytics."
                value={settings?.defaultDateRange ?? "30d"}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? {
                          ...current,
                          defaultDateRange:
                            value as UserSettings["defaultDateRange"],
                        }
                      : current
                  )
                }
                options={[
                  { value: "7d", label: "Last 7 days" },
                  { value: "30d", label: "Last 30 days" },
                  { value: "90d", label: "Last 90 days" },
                  { value: "180d", label: "Last 180 days" },
                ]}
              />

              <SelectField
                label="Dashboard density"
                description="Control the amount of spacing between dashboard elements."
                value={settings?.dashboardDensity ?? "comfortable"}
                onChange={(value) =>
                  setSettings((current) =>
                    current
                      ? {
                          ...current,
                          dashboardDensity:
                            value as UserSettings["dashboardDensity"],
                        }
                      : current
                  )
                }
                options={[
                  { value: "comfortable", label: "Comfortable" },
                  { value: "compact", label: "Compact" },
                ]}
              />

            </div>
          </SettingsCard>

          {/* Security */}
          <SettingsCard
            icon={<Shield className="h-5 w-5" />}
            title="Security"
            description="Manage your account security."
          >
            <div className="space-y-4">

              <div className="flex flex-col gap-4 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 rounded-lg bg-muted dark:bg-white/5 p-2">
                    <Lock className="h-4 w-4 text-foreground/70 dark:text-white/70" />
                  </div>

                  <div>
                    <p className="text-sm font-medium text-foreground dark:text-white">
                      Password
                    </p>
                    <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
                      Change your account password. You&apos;ll stay signed in
                      here, and other sessions will be signed out.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(event) => {
                    passwordReturnFocusRef.current = event.currentTarget;
                    setPasswordError("");
                    setPasswordSuccess("");
                    setShowPasswordModal(true);
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-border dark:border-white/15 bg-muted dark:bg-white/5 px-4 py-2 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
                >
                  Change Password
                </button>
              </div>

              <div className="flex items-start gap-3 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.02] p-4">
                <Mail className="mt-0.5 h-4 w-4 shrink-0 text-foreground/60 dark:text-white/60" />

                <div>
                  <p className="text-sm font-medium text-foreground dark:text-white">
                    Account email
                  </p>

                  <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
                    Your account email is currently used for authentication
                    and password recovery.
                  </p>
                </div>
              </div>

            </div>
          </SettingsCard>

          {/* Save */}
          <div className="flex justify-end pt-2 pb-8">
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
            >
              <Save className="h-4 w-4" />

              {saving ? "Saving..." : "Save Preferences"}
            </button>
          </div>

          {/* Danger Zone */}
          <SettingsCard
            icon={
              <Trash2
                className="h-5 w-5 text-red-600 dark:text-red-300"
                aria-hidden="true"
              />
            }
            title="Danger Zone"
            description="Permanently delete your account and all data owned by it."
          >
            <div className="flex flex-col gap-4 rounded-xl border border-red-500/20 bg-red-500/[0.04] p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-sm font-medium text-foreground dark:text-white">
                  Delete your account
                </p>
                <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
                  This permanently removes your settings, datasets, customers,
                  products, orders, analytics, notifications, and active
                  sessions. This action cannot be undone.
                </p>
              </div>

              <button
                type="button"
                onClick={(event) => {
                  accountDeleteReturnFocusRef.current = event.currentTarget;
                  setAccountDeleteEmail("");
                  setAccountDeletePassword("");
                  setAccountDeleteError("");
                  setShowAccountDeleteModal(true);
                }}
                className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-red-500/20 bg-red-500/[0.06] px-4 py-2 text-sm font-medium text-red-700 transition hover:border-red-500/30 hover:bg-red-500/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400/40 dark:text-red-300"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                Delete your account
              </button>
            </div>
          </SettingsCard>

        </div>
      </div>

      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closePasswordModal();
            }
          }}
        >
          <div
            ref={passwordDialogRef}
            className="w-full max-w-md rounded-2xl border border-border dark:border-white/10 bg-card p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="change-password-title"
            aria-describedby="change-password-description"
          >
            <div className="mb-6">
              <h2
                id="change-password-title"
                className="text-lg font-semibold text-foreground dark:text-white"
              >
                Change Password
              </h2>

              <p
                id="change-password-description"
                className="mt-1 text-sm text-foreground/60 dark:text-white/60"
              >
                Enter your current password and choose a new password. Changing
                it signs out all other sessions.
              </p>
            </div>

            {passwordError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {passwordError}
              </div>
            )}

            {passwordSuccess && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-400/20 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
              >
                {passwordSuccess}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="current-password"
                  className="mb-2 block text-sm font-medium text-foreground dark:text-white"
                >
                  Current password
                </label>

                <input
                  ref={passwordCurrentInputRef}
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  value={currentPassword}
                  onChange={(event) =>
                    setCurrentPassword(event.target.value)
                  }
                  className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/20"
                  placeholder="Enter current password"
                />
              </div>

              <div>
                <label
                  htmlFor="new-password"
                  className="mb-2 block text-sm font-medium text-foreground dark:text-white"
                >
                  New password
                </label>

                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  value={newPassword}
                  onChange={(event) =>
                    setNewPassword(event.target.value)
                  }
                  className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/20"
                  placeholder="Minimum 8 characters"
                />
              </div>

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-2 block text-sm font-medium text-foreground dark:text-white"
                >
                  Confirm new password
                </label>

                <input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  maxLength={128}
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
                  }
                  className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/20"
                  placeholder="Re-enter new password"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closePasswordModal}
                disabled={changingPassword}
                className="inline-flex items-center justify-center rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={handleChangePassword}
                disabled={changingPassword}
                className="inline-flex items-center justify-center rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                {changingPassword
                  ? "Changing..."
                  : "Change Password"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !deletingUserId
            ) {
              resetDeleteDialog();
            }
          }}
        >
          <div
            ref={deleteDialogRef}
            className="w-full max-w-md rounded-2xl border border-border dark:border-white/10 bg-card p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-user-title"
            aria-describedby="delete-user-description"
          >
            <div className="mb-5">
              <h2
                id="delete-user-title"
                className="text-lg font-semibold text-foreground dark:text-white"
              >
                Delete user account
              </h2>

              <p
                id="delete-user-description"
                className="mt-2 text-sm text-foreground/60 dark:text-white/60"
              >
                This permanently deletes{" "}
                <span className="font-medium text-foreground dark:text-white">
                  {deleteTarget.name}
                </span>{" "}
                ({deleteTarget.email}) and all datasets, customers, orders,
                analytics, notifications, and settings owned by this account.
                This action cannot be undone.
              </p>
            </div>

            {deleteUserError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {deleteUserError}
              </div>
            )}

            <div>
              <label
                htmlFor="delete-user-confirm-email"
                className="mb-2 block text-sm font-medium text-foreground dark:text-white"
              >
                Type {deleteTarget.email} to confirm
              </label>

              <input
                ref={deleteConfirmInputRef}
                id="delete-user-confirm-email"
                type="email"
                autoComplete="off"
                spellCheck={false}
                value={deleteConfirmEmail}
                onChange={(event) =>
                  setDeleteConfirmEmail(event.target.value)
                }
                disabled={deletingUserId !== null}
                placeholder={deleteTarget.email}
                className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-red-400/60 focus:ring-2 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={resetDeleteDialog}
                disabled={deletingUserId !== null}
                className="inline-flex items-center justify-center rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteUser()}
                disabled={
                  !deleteConfirmationMatches || deletingUserId !== null
                }
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                {deletingUserId ? "Deleting..." : "Delete account"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAccountDeleteModal && user && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 px-4 backdrop-blur-sm"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !deletingAccount
            ) {
              closeAccountDeleteModal();
            }
          }}
        >
          <div
            ref={accountDeleteDialogRef}
            className="w-full max-w-md rounded-2xl border border-border dark:border-white/10 bg-card p-6 shadow-2xl"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-own-account-title"
            aria-describedby="delete-own-account-description"
          >
            <div className="mb-5">
              <h2
                id="delete-own-account-title"
                className="text-lg font-semibold text-foreground dark:text-white"
              >
                Delete your account
              </h2>

              <p
                id="delete-own-account-description"
                className="mt-2 text-sm text-foreground/60 dark:text-white/60"
              >
                This permanently deletes{" "}
                <span className="font-medium text-foreground dark:text-white">
                  {user.email}
                </span>{" "}
                and all datasets, customers, products, orders, analytics,
                notifications, and settings owned by your account. This action
                cannot be undone.
              </p>
            </div>

            {accountDeleteError && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
              >
                {accountDeleteError}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="delete-own-account-confirm-email"
                  className="mb-2 block text-sm font-medium text-foreground dark:text-white"
                >
                  Type {user.email} to confirm
                </label>

                <input
                  ref={accountDeleteEmailInputRef}
                  id="delete-own-account-confirm-email"
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  value={accountDeleteEmail}
                  onChange={(event) =>
                    setAccountDeleteEmail(event.target.value)
                  }
                  disabled={deletingAccount}
                  placeholder={user.email}
                  className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-red-400/60 focus:ring-2 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>

              <div>
                <label
                  htmlFor="delete-own-account-password"
                  className="mb-2 block text-sm font-medium text-foreground dark:text-white"
                >
                  Current password
                </label>

                <input
                  id="delete-own-account-password"
                  type="password"
                  autoComplete="current-password"
                  maxLength={128}
                  value={accountDeletePassword}
                  onChange={(event) =>
                    setAccountDeletePassword(event.target.value)
                  }
                  disabled={deletingAccount}
                  placeholder="Enter current password"
                  className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition placeholder:text-muted-foreground dark:placeholder:text-white/30 focus:border-red-400/60 focus:ring-2 focus:ring-red-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={closeAccountDeleteModal}
                disabled={deletingAccount}
                className="inline-flex items-center justify-center rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => void handleDeleteOwnAccount()}
                disabled={!canSubmitAccountDelete}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
              >
                {deletingAccount
                  ? "Deleting..."
                  : "Permanently delete account"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

/* -------------------------------------------------------------------------- */
/* Components                                                                  */
/* -------------------------------------------------------------------------- */

function SettingsCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025]">
      <div className="border-b border-border dark:border-white/10 px-5 py-5 sm:px-6">
        <div className="flex items-start gap-3">
          <div className="rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/5 p-2.5">
            {icon}
          </div>

          <div>
            <h2 className="text-base sm:text-lg font-semibold text-foreground dark:text-white">
              {title}
            </h2>

            <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
              {description}
            </p>
          </div>
        </div>
      </div>

      <div className="px-5 py-5 sm:px-6">
        {children}
      </div>
    </section>
  );
}

function PlatformMonitoringCard({
  overview,
  loading,
  error,
  onRefresh,
}: {
  overview: AdminMonitoringOverview | null;
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const modelsWithResults = overview
    ? Math.max(0, overview.models.total - overview.models.missing)
    : 0;

  return (
    <SettingsCard
      icon={<Activity className="h-5 w-5" />}
      title="Platform Monitoring"
      description="Aggregated model health across all accounts. Only counts are shown — no per-user records, customer data, or raw monitoring signals."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-foreground/60 dark:text-white/60">
            {overview
              ? `Aggregated ${new Date(overview.generatedAt).toLocaleString()}`
              : "Aggregated on request across registered accounts."}
          </p>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh platform monitoring"
            className="inline-flex items-center gap-2 rounded-lg border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-3 py-2 text-xs font-medium text-foreground/80 transition hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-foreground dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>

        {loading && !overview && (
          <p
            role="status"
            className="text-sm text-foreground/60 dark:text-white/60"
          >
            Loading platform monitoring...
          </p>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/20 bg-red-400/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
          >
            <p className="font-medium">Couldn&apos;t load platform monitoring</p>
            <p className="mt-1 text-xs">{error}</p>
          </div>
        )}

        {overview && (
          <>
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl border border-border dark:border-white/10 bg-background/60 dark:bg-black/20 p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                  Accounts
                </dt>
                <dd
                  data-metric="Platform Accounts"
                  className="mt-2 text-2xl font-semibold tracking-tight text-foreground dark:text-white"
                >
                  {overview.accounts.total}
                </dd>
                <dd className="mt-1 text-[11px] leading-4 text-foreground/60 dark:text-white/60">
                  {overview.accounts.healthy} healthy ·{" "}
                  {overview.accounts.warning} warning ·{" "}
                  {overview.accounts.critical} critical ·{" "}
                  {overview.accounts.noData} no data
                </dd>
              </div>

              <div className="rounded-xl border border-border dark:border-white/10 bg-background/60 dark:bg-black/20 p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                  Models with results
                </dt>
                <dd
                  data-metric="Platform Models"
                  className="mt-2 text-2xl font-semibold tracking-tight text-foreground dark:text-white"
                >
                  {modelsWithResults}
                </dd>
                <dd className="mt-1 text-[11px] leading-4 text-foreground/60 dark:text-white/60">
                  {overview.models.healthy} healthy ·{" "}
                  {overview.models.warning} warning ·{" "}
                  {overview.models.critical} critical ·{" "}
                  {overview.models.missing} not run
                </dd>
              </div>

              <div className="rounded-xl border border-border dark:border-white/10 bg-background/60 dark:bg-black/20 p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                  Active signals
                </dt>
                <dd
                  data-metric="Platform Active Signals"
                  className="mt-2 text-2xl font-semibold tracking-tight text-foreground dark:text-white"
                >
                  {overview.signals.active}
                </dd>
                <dd className="mt-1 text-[11px] leading-4 text-foreground/60 dark:text-white/60">
                  {overview.signals.warning} warning ·{" "}
                  {overview.signals.critical} critical
                </dd>
              </div>

              <div className="rounded-xl border border-border dark:border-white/10 bg-background/60 dark:bg-black/20 p-4">
                <dt className="text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                  Monitoring alerts
                </dt>
                <dd
                  data-metric="Platform Monitoring Alerts"
                  className="mt-2 text-2xl font-semibold tracking-tight text-foreground dark:text-white"
                >
                  {overview.notifications.total}
                </dd>
                <dd className="mt-1 text-[11px] leading-4 text-foreground/60 dark:text-white/60">
                  {overview.notifications.unread} unread
                </dd>
              </div>
            </dl>

            <div className="rounded-xl border border-border dark:border-white/10 bg-background/60 dark:bg-black/20 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
                  Revenue drift across accounts
                </p>
                <p className="text-xs text-foreground/65 dark:text-white/65">
                  {overview.revenueDrift.healthy} healthy ·{" "}
                  {overview.revenueDrift.warning} warning ·{" "}
                  {overview.revenueDrift.critical} critical ·{" "}
                  {overview.revenueDrift.insufficientData} insufficient data
                </p>
              </div>
            </div>

            <p className="text-xs text-foreground/60 dark:text-white/60">
              Read-only aggregate. Refreshing this card never creates alerts,
              starts model runs, or returns account-level records.
            </p>
          </>
        )}
      </div>
    </SettingsCard>
  );
}

function InfoField({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-foreground/60 dark:text-white/60">
        {label}
      </label>

      <div className="rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/20 px-4 py-3 text-sm text-foreground dark:text-white">
        {value}
      </div>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-foreground dark:text-white">
          {title}
        </p>

        <p className="mt-1 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
          {description}
        </p>
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={`${title}: ${checked ? "enabled" : "disabled"}`}
        onClick={() => onChange(!checked)}
        className={`relative h-6 w-11 shrink-0 rounded-full transition focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 ${
          checked ? "bg-violet-600" : "bg-muted dark:bg-white/15"
        }`}
      >
        <span
          className={`absolute left-1 top-1 h-4 w-4 rounded-full bg-muted dark:bg-white transition-transform ${
            checked ? "translate-x-6" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function SelectField({
  label,
  description,
  value,
  onChange,
  options,
}: {
  label: string;
  description: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  const selectId = useId();

  return (
    <div>
      <label
        htmlFor={selectId}
        className="mb-1 block text-sm font-medium text-foreground dark:text-white"
      >
        {label}
      </label>

      <p className="mb-2 text-xs sm:text-sm text-foreground/60 dark:text-white/60">
        {description}
      </p>

      <select
        id={selectId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-black/30 px-4 py-3 text-sm text-foreground dark:text-white outline-none transition focus:border-violet-400/60 focus:ring-2 focus:ring-violet-400/20"
      >
        {options.map((option) => (
          <option
            key={option.value}
            value={option.value}
            className="bg-card text-foreground dark:text-white"
          >
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}