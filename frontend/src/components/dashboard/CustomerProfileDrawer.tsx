"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  BrainCircuit,
  CalendarDays,
  HeartCrack,
  Loader2,
  Receipt,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  UserRound,
  X,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";

/* =========================================================
   TYPES
========================================================= */

type ProfileCustomer = {
  id: string;
  externalId: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  country: string | null;
  city: string | null;
  age: number | null;
  gender: string | null;
  totalOrders: number;
  totalSpent: number;
  averageOrderValue: number;
  lastPurchaseAt: string | null;
  createdAt: string;
};

type ProfileOrderItem = {
  productId: string | null;
  name: string;
  category: string | null;
  quantity: number;
  totalPrice: number;
};

type ProfileOrder = {
  id: string;
  orderId: string;
  orderDate: string;
  status: string;
  totalAmount: number;
  itemCount: number;
  items: ProfileOrderItem[];
};

type ProfileRecommendation = {
  id: string;
  score: number;
  reason: string | null;
  algorithm: string;
  product: {
    id: string;
    name: string;
    category: string | null;
    price: number;
  };
};

type ProfileSegment = {
  segmentName: string;
  clusterNumber: number;
  description: string | null;
  score: number | null;
} | null;

type ProfileChurn = {
  churnProbability: number;
  riskLevel: string;
  predictedChurn: boolean;
  predictionDate: string;
} | null;

type ProfileClv = {
  predictedValue: number;
  confidenceScore: number | null;
  predictionDate: string;
} | null;

type CustomerProfile = {
  customer: ProfileCustomer;
  metrics: {
    totalOrders: number;
    totalSpent: number;
    averageOrderValue: number;
    firstOrderAt: string | null;
    lastOrderAt: string | null;
  };
  segment: ProfileSegment;
  churn: ProfileChurn;
  clv: ProfileClv;
  orders: ProfileOrder[];
  recommendations: ProfileRecommendation[];
};

type ProfileResponse = {
  success?: boolean;
  data?: CustomerProfile;
  message?: string;
};

/* =========================================================
   HELPERS
========================================================= */

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:5001");

const currencyFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatCurrency(value: number): string {
  return currencyFormatter.format(Number.isFinite(value) ? value : 0);
}

function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function getInitials(name: string | null, email: string | null): string {
  const source = name?.trim() || email?.trim() || "?";

  const parts = source.split(/[\s@._-]+/).filter(Boolean);

  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}

function riskTone(riskLevel: string | undefined): string {
  switch ((riskLevel ?? "").toLowerCase()) {
    case "high":
      return "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-300";
    case "medium":
      return "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300";
    case "low":
      return "border-green-500/25 bg-green-500/10 text-green-800 dark:text-green-300";
    default:
      return "border-border dark:border-white/10 bg-muted dark:bg-white/5 text-foreground/80";
  }
}

/* =========================================================
   DRAWER
========================================================= */

export function CustomerProfileDrawer({
  customerId,
  onClose,
}: {
  customerId: string | null;
  onClose: () => void;
}) {
  const { error: toastError } = useToast();

  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isOpen = Boolean(customerId);

  const loadProfile = useCallback(
    async (id: string, signal?: AbortSignal) => {
      setLoading(true);
      setError("");

      try {
        const response = await fetch(
          `${API_URL}/api/dashboard/customers/${encodeURIComponent(id)}`,
          {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal,
          }
        );

        const result = (await response.json().catch(() => null)) as
          | ProfileResponse
          | null;

        if (!response.ok || !result?.data) {
          throw new Error(
            result?.message || `Unable to load customer (${response.status}).`
          );
        }

        if (!signal?.aborted) {
          setProfile(result.data);
        }
      } catch (loadError) {
        if (signal?.aborted) return;

        const message =
          loadError instanceof Error
            ? loadError.message
            : "Unable to load customer profile.";

        setError(message);
        toastError("Customer profile failed", message);
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [toastError]
  );

  useEffect(() => {
    if (!customerId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Reset the panel when the selected customer is cleared.
      setProfile(null);
      setError("");
      return;
    }

    const controller = new AbortController();

    setProfile(null);
    void loadProfile(customerId, controller.signal);

    return () => controller.abort();
  }, [customerId, loadProfile]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key === "Tab") {
        const drawer = drawerRef.current;

        if (!drawer) return;

        const focusable = Array.from(
          drawer.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );

        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }

        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !drawer.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !drawer.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    closeButtonRef.current?.focus();

    return () => {
      const previous = previousFocusRef.current;

      if (previous?.isConnected) {
        previous.focus();
      }

      previousFocusRef.current = null;
    };
  }, [isOpen]);

  const customer = profile?.customer;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          className="fixed inset-0 z-[70]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            aria-label="Close customer profile"
            onClick={onClose}
            className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-sm"
          />

          <motion.aside
            ref={drawerRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="customer-profile-title"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "tween", duration: 0.22 }}
            className="absolute right-0 top-0 flex h-dvh w-full max-w-xl flex-col border-l border-border dark:border-white/10 bg-card shadow-2xl shadow-black/60"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-border dark:border-white/10 p-5">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-violet-500/25 bg-violet-500/10 text-sm font-semibold text-violet-600 dark:text-violet-300">
                  {loading && !customer ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : (
                    getInitials(
                      customer?.name ?? null,
                      customer?.email ?? null
                    )
                  )}
                </div>

                <div className="min-w-0">
                  <p className="text-[11px] uppercase tracking-wider text-muted-foreground/80">
                    Customer 360
                  </p>
                  <h2
                    id="customer-profile-title"
                    className="truncate text-lg font-semibold text-foreground dark:text-white"
                  >
                    {customer?.name || customer?.email || "Customer profile"}
                  </h2>
                  <p className="truncate text-xs text-muted-foreground">
                    {customer?.email || customer?.externalId || ""}
                  </p>
                </div>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border dark:border-white/10 bg-muted dark:bg-white/5 text-muted-foreground transition hover:text-foreground dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Body */}
            <div
              tabIndex={0}
              aria-label="Customer profile details"
              className="min-h-0 flex-1 overflow-y-auto p-5"
            >
              {loading && !profile ? (
                <ProfileSkeleton />
              ) : error && !profile ? (
                <div className="rounded-xl border border-red-500/20 bg-red-500/[0.06] p-4 text-sm text-red-700 dark:text-red-300">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{error}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (customerId) {
                        void loadProfile(customerId);
                      }
                    }}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg border border-red-500/25 px-3 py-1.5 text-xs font-medium transition hover:bg-red-500/10"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Try again
                  </button>
                </div>
              ) : profile && customer ? (
                <div className="space-y-6">
                  {/* KPIs */}
                  <section>
                    <div className="grid grid-cols-2 gap-3">
                      <Metric
                        icon={Receipt}
                        label="Total orders"
                        value={String(profile.metrics.totalOrders)}
                      />
                      <Metric
                        icon={TrendingUp}
                        label="Total spend"
                        value={formatCurrency(profile.metrics.totalSpent)}
                      />
                      <Metric
                        icon={CalendarDays}
                        label="Avg. order value"
                        value={formatCurrency(
                          profile.metrics.averageOrderValue
                        )}
                      />
                      <Metric
                        icon={CalendarDays}
                        label="Last purchase"
                        value={formatDate(
                          customer.lastPurchaseAt ??
                            profile.metrics.lastOrderAt
                        )}
                      />
                    </div>
                  </section>

                  {/* Intelligence */}
                  <section>
                    <SectionTitle icon={BrainCircuit} title="Intelligence" />

                    <div className="mt-3 space-y-2">
                      {profile.segment && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] px-3.5 py-3">
                          <div className="flex items-center gap-2 text-sm text-foreground/80">
                            <UserRound className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                            Segment
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-medium text-foreground dark:text-white">
                              {profile.segment.segmentName}
                            </p>
                            <p className="text-[11px] text-muted-foreground/80">
                              Cluster #{profile.segment.clusterNumber}
                            </p>
                          </div>
                        </div>
                      )}

                      {profile.churn && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] px-3.5 py-3">
                          <div className="flex items-center gap-2 text-sm text-foreground/80">
                            <HeartCrack className="h-4 w-4 text-red-700 dark:text-red-400" />
                            Churn risk
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium capitalize ${riskTone(
                                profile.churn.riskLevel
                              )}`}
                            >
                              {profile.churn.riskLevel}
                            </span>
                            <span className="text-sm font-medium text-foreground dark:text-white">
                              {(profile.churn.churnProbability * 100).toFixed(
                                1
                              )}
                              %
                            </span>
                          </div>
                        </div>
                      )}

                      {profile.clv && (
                        <div className="flex items-center justify-between gap-3 rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] px-3.5 py-3">
                          <div className="flex items-center gap-2 text-sm text-foreground/80">
                            <Sparkles className="h-4 w-4 text-cyan-800 dark:text-cyan-400" />
                            Predicted CLV
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-medium text-foreground dark:text-white">
                              {formatCurrency(profile.clv.predictedValue)}
                            </p>
                            {profile.clv.confidenceScore != null && (
                              <p className="text-[11px] text-muted-foreground/80">
                                {(profile.clv.confidenceScore * 100).toFixed(0)}
                                % confidence
                              </p>
                            )}
                          </div>
                        </div>
                      )}

                      {!profile.segment &&
                        !profile.churn &&
                        !profile.clv && (
                          <p className="rounded-xl border border-dashed border-border dark:border-white/10 px-3.5 py-3 text-xs text-muted-foreground/80">
                            No predictions yet. Run segmentation, churn and CLV
                            to enrich this profile.
                          </p>
                        )}
                    </div>
                  </section>

                  {/* Recent orders */}
                  <section>
                    <SectionTitle
                      icon={Receipt}
                      title={`Recent orders (${profile.orders.length})`}
                    />

                    {profile.orders.length === 0 ? (
                      <p className="mt-3 text-xs text-muted-foreground/80">
                        No orders recorded for this customer.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {profile.orders.map((order) => (
                          <div
                            key={order.id}
                            className="rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-violet-600 dark:text-violet-300">
                                  {order.orderId}
                                </p>
                                <p className="text-[11px] text-muted-foreground/80">
                                  {formatDate(order.orderDate)} ·{" "}
                                  {order.itemCount} item
                                  {order.itemCount === 1 ? "" : "s"}
                                </p>
                              </div>

                              <div className="text-right">
                                <p className="text-sm font-medium text-green-800 dark:text-green-400">
                                  {formatCurrency(order.totalAmount)}
                                </p>
                                <p className="text-[11px] capitalize text-muted-foreground/80">
                                  {order.status}
                                </p>
                              </div>
                            </div>

                            {order.items.length > 0 && (
                              <p className="mt-2 truncate border-t border-border dark:border-white/5 pt-2 text-[11px] text-muted-foreground">
                                {order.items
                                  .map(
                                    (item) =>
                                      `${item.name} × ${item.quantity}`
                                  )
                                  .join(", ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {/* Recommendations */}
                  <section>
                    <SectionTitle
                      icon={Target}
                      title={`Recommendations (${profile.recommendations.length})`}
                    />

                    {profile.recommendations.length === 0 ? (
                      <p className="mt-3 text-xs text-muted-foreground/80">
                        No recommendations generated for this customer yet.
                      </p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {profile.recommendations.map((row) => (
                          <div
                            key={row.id}
                            className="rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] p-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground">
                                  {row.product.name}
                                </p>
                                <p className="text-[11px] text-muted-foreground/80">
                                  {row.product.category || "Uncategorized"} ·{" "}
                                  {formatCurrency(row.product.price)}
                                </p>
                              </div>

                              <span className="shrink-0 rounded-full border border-violet-500/20 bg-violet-500/10 px-2.5 py-0.5 text-[11px] font-medium text-violet-600 dark:text-violet-300">
                                {(row.score * 100).toFixed(1)}%
                              </span>
                            </div>

                            {row.reason && (
                              <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
                                {row.reason}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              ) : null}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Receipt;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] p-3.5">
      <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground/80">
        <Icon className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
        {label}
      </div>
      <p className="mt-1.5 truncate text-base font-semibold text-foreground dark:text-white">
        {value}
      </p>
    </div>
  );
}

function SectionTitle({
  icon: Icon,
  title,
}: {
  icon: typeof Receipt;
  title: string;
}) {
  return (
    <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      <Icon className="h-4 w-4 text-violet-600 dark:text-violet-400" />
      {title}
    </h3>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={index}
            className="h-20 animate-pulse rounded-xl border border-border dark:border-white/5 bg-muted dark:bg-white/[0.03]"
          />
        ))}
      </div>
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="h-14 animate-pulse rounded-xl border border-border dark:border-white/5 bg-muted dark:bg-white/[0.03]"
        />
      ))}
    </div>
  );
}

export default CustomerProfileDrawer;
