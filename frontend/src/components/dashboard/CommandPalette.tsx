"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { AnimatePresence, motion } from "motion/react";
import {
  ArrowRight,
  CornerDownLeft,
  Link2,
  Loader2,
  Package,
  Search,
  Settings,
  Target,
  UserRound,
  type LucideIcon,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";
import { copyToClipboard } from "@/lib/export";

export type CommandPaletteTab = {
  id: string;
  label: string;
  icon: LucideIcon;
};

type PaletteProduct = {
  productId: string;
  name: string;
  category: string;
};

type CustomerResult = {
  id: string;
  externalId: string;
  name: string | null;
  email: string | null;
  totalOrders?: number;
  totalSpent?: number;
};

type CustomersResponse = {
  success?: boolean;
  data?: CustomerResult[];
};

type PaletteItem = {
  key: string;
  label: string;
  description?: string;
  icon: LucideIcon;
  section: string;
  run: () => void;
};

type CommandPaletteProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tabs: CommandPaletteTab[];
  products?: PaletteProduct[];
  onSelectTab: (id: string) => void;
  onOpenCustomer: (id: string) => void;
  onSelectProduct?: (productId: string) => void;
  onOpenSettings?: () => void;
  onRunRecommendations?: () => void;
  runningRecommendations?: boolean;
};

const SECTION_ORDER = ["Navigate", "Actions", "Customers", "Products"];
const EMPTY_CUSTOMERS: CustomerResult[] = [];

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:5001");

export function CommandPalette({
  open,
  onOpenChange,
  tabs,
  products = [],
  onSelectTab,
  onOpenCustomer,
  onSelectProduct,
  onOpenSettings,
  onRunRecommendations,
  runningRecommendations = false,
}: CommandPaletteProps) {
  const { success, error } = useToast();

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [customers, setCustomers] = useState<CustomerResult[]>([]);
  const [customersTerm, setCustomersTerm] = useState("");
  const [loadingTerm, setLoadingTerm] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  /*
   * Reset the palette as it opens. Adjusting state during render (rather than
   * in an effect) keeps the first painted frame of the dialog clean and avoids
   * the cascading renders that `setState` inside an effect causes.
   */
  if (open !== prevOpen) {
    setPrevOpen(open);

    if (open) {
      setQuery("");
      setActiveIndex(0);
      setCustomers([]);
      setCustomersTerm("");
      setLoadingTerm(null);
    }
  }

  const term = query.trim();
  const activeCustomers =
    term.length >= 2 && customersTerm === term ? customers : EMPTY_CUSTOMERS;
  const loadingCustomers =
    term.length >= 2 && loadingTerm === term;

  /* ---------------------------------------------------------
     GLOBAL SHORTCUT + RESET
  --------------------------------------------------------- */

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isShortcut =
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k";

      if (isShortcut) {
        event.preventDefault();
        onOpenChange(!open);
        return;
      }

      if (open && event.key === "Escape") {
        event.preventDefault();
        close();
      }
    }

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange, close]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });

    return () => {
      window.cancelAnimationFrame(frame);

      const previous = previousFocusRef.current;

      if (previous?.isConnected) {
        previous.focus();
      }

      previousFocusRef.current = null;
    };
  }, [open]);

  /* ---------------------------------------------------------
     CUSTOMER TYPE-AHEAD
  --------------------------------------------------------- */

  useEffect(() => {
    if (!open) return;

    const term = query.trim();

    if (term.length < 2) return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingTerm(term);

      try {
        const response = await fetch(
          `${API_URL}/api/dashboard/customers?q=${encodeURIComponent(term)}&limit=8`,
          {
            method: "GET",
            credentials: "include",
            headers: { Accept: "application/json" },
            cache: "no-store",
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          setCustomers([]);
          setCustomersTerm(term);
          return;
        }

        const result = (await response.json().catch(() => null)) as
          | CustomersResponse
          | null;

        if (!controller.signal.aborted) {
          setCustomers(
            Array.isArray(result?.data) ? result.data : []
          );
          setCustomersTerm(term);
        }
      } catch {
        if (!controller.signal.aborted) {
          setCustomers([]);
          setCustomersTerm(term);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingTerm(null);
        }
      }
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, query]);

  /* ---------------------------------------------------------
     ITEM INDEX
  --------------------------------------------------------- */

  const items = useMemo<PaletteItem[]>(() => {
    const term = query.trim().toLowerCase();

    const matches = (value: string) =>
      value.toLowerCase().includes(term);

    const result: PaletteItem[] = [];

    for (const tab of tabs) {
      if (
        term &&
        !matches(tab.label) &&
        !matches(tab.id)
      ) {
        continue;
      }

      result.push({
        key: `tab:${tab.id}`,
        label: tab.label,
        description: "Open dashboard section",
        icon: tab.icon,
        section: "Navigate",
        run: () => {
          onSelectTab(tab.id);
          close();
        },
      });
    }

    if (!term || matches("copy share link")) {
      result.push({
        key: "action:share",
        label: "Copy share link",
        description: "Copy this dashboard view to share",
        icon: Link2,
        section: "Actions",
        run: () => {
          close();

          void copyToClipboard(window.location.href).then((copied) => {
            if (copied) {
              success("Link copied", "Share this view with your team.");
            } else {
              error("Could not copy link");
            }
          });
        },
      });
    }

    if (
      onRunRecommendations &&
      (!term || matches("run recommendations"))
    ) {
      result.push({
        key: "action:run-recommendations",
        label: runningRecommendations
          ? "Recommendations are running…"
          : "Run recommendations",
        description: "Regenerate product recommendations",
        icon: Target,
        section: "Actions",
        run: () => {
          if (runningRecommendations) return;
          close();
          onRunRecommendations();
        },
      });
    }

    if (onOpenSettings && (!term || matches("open settings"))) {
      result.push({
        key: "action:settings",
        label: "Open settings",
        description: "Account, notifications and preferences",
        icon: Settings,
        section: "Actions",
        run: () => {
          close();
          onOpenSettings();
        },
      });
    }

    for (const customer of activeCustomers) {
      const name =
        customer.name?.trim() ||
        customer.email?.trim() ||
        customer.externalId;

      result.push({
        key: `customer:${customer.id}`,
        label: name,
        description: customer.email || customer.externalId,
        icon: UserRound,
        section: "Customers",
        run: () => {
          close();
          onOpenCustomer(customer.id);
        },
      });
    }

    if (term && onSelectProduct) {
      const productMatches = products
        .filter(
          (product) =>
            matches(product.name) || matches(product.category || "")
        )
        .slice(0, 6);

      for (const product of productMatches) {
        result.push({
          key: `product:${product.productId}`,
          label: product.name,
          description: product.category || "Product",
          icon: Package,
          section: "Products",
          run: () => {
            close();
            onSelectProduct?.(product.productId);
          },
        });
      }
    }

    return result;
  }, [
    query,
    tabs,
    activeCustomers,
    products,
    runningRecommendations,
    onSelectTab,
    onOpenCustomer,
    onSelectProduct,
    onOpenSettings,
    onRunRecommendations,
    close,
    success,
    error,
  ]);

  const safeActiveIndex =
    items.length === 0 ? 0 : Math.min(activeIndex, items.length - 1);

  const grouped = useMemo(() => {
    const groups = new Map<string, { item: PaletteItem; index: number }[]>();

    items.forEach((item, index) => {
      const list = groups.get(item.section) ?? [];
      list.push({ item, index });
      groups.set(item.section, list);
    });

    return SECTION_ORDER.filter((section) => groups.has(section)).map(
      (section) => ({ section, entries: groups.get(section) ?? [] })
    );
  }, [items]);

  useEffect(() => {
    const active = listRef.current?.querySelector<HTMLElement>(
      `[data-index="${safeActiveIndex}"]`
    );

    active?.scrollIntoView({ block: "nearest" });
  }, [safeActiveIndex]);

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Tab") {
      const dialog = dialogRef.current;

      if (!dialog) return;

      const focusable = Array.from(
        dialog.querySelectorAll<HTMLElement>(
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
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }

      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((current) =>
        items.length === 0 ? 0 : (current + 1) % items.length
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((current) =>
        items.length === 0
          ? 0
          : (current - 1 + items.length) % items.length
      );
    } else if (event.key === "Enter") {
      event.preventDefault();
      items[safeActiveIndex]?.run();
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] flex items-start justify-center px-4 pt-[12vh]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <button
            type="button"
            aria-label="Close command palette"
            onClick={close}
            className="absolute inset-0 cursor-default bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Command palette"
            initial={{ opacity: 0, y: -12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.16 }}
            onKeyDown={handleKeyDown}
            className="relative w-full max-w-xl overflow-hidden rounded-2xl border border-border dark:border-white/10 bg-card shadow-2xl shadow-black/60"
          >
            <div className="flex items-center gap-3 border-b border-border dark:border-white/10 px-4">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground/80" />

              <input
                ref={inputRef}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Search sections, customers, products…"
                aria-label="Search"
                className="h-14 w-full bg-transparent text-sm text-foreground dark:text-white outline-none placeholder:text-muted-foreground/80"
              />

              {loadingCustomers && (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-600 dark:text-violet-400" />
              )}

              <kbd className="hidden shrink-0 rounded border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-1.5 py-0.5 text-[10px] text-muted-foreground/80 sm:block">
                Esc
              </kbd>
            </div>

            <div
              ref={listRef}
              className="max-h-[55vh] overflow-y-auto p-2"
            >
              {items.length === 0 ? (
                <div className="px-4 py-10 text-center">
                  <p className="text-sm text-muted-foreground">
                    No matches for “{query}”
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Try a customer name, product, or section.
                  </p>
                </div>
              ) : (
                grouped.map(({ section, entries }) => (
                  <div key={section} className="mb-1">
                    <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      {section}
                    </p>

                    {entries.map(({ item, index }) => {
                      const Icon = item.icon;
                      const isActive = index === safeActiveIndex;

                      return (
                        <button
                          key={item.key}
                          type="button"
                          data-index={index}
                          aria-current={isActive ? "true" : undefined}
                          onMouseEnter={() => setActiveIndex(index)}
                          onClick={() => item.run()}
                          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition ${
                            isActive
                              ? "bg-violet-500/15 text-foreground dark:text-white"
                              : "text-foreground/80 hover:bg-muted dark:hover:bg-white/5"
                          }`}
                        >
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive ? "text-violet-600 dark:text-violet-400" : "text-muted-foreground/80"
                            }`}
                          />

                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm">
                              {item.label}
                            </span>
                            {item.description && (
                              <span className="block truncate text-[11px] text-muted-foreground/80">
                                {item.description}
                              </span>
                            )}
                          </span>

                          {isActive ? (
                            <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-muted-foreground/80" />
                          ) : (
                            <ArrowRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground sm:block" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border dark:border-white/10 px-4 py-2.5 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-3">
                <span>↑↓ navigate</span>
                <span>↵ select</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="rounded border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-1.5 py-0.5 text-[10px]">
                  Ctrl
                </span>
                <span>+</span>
                <span className="rounded border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-1.5 py-0.5 text-[10px]">
                  K
                </span>
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default CommandPalette;
