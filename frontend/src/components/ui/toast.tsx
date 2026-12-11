"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from "lucide-react";

type ToastVariant = "success" | "error" | "info";

export type ToastOptions = {
  title: string;
  description?: string;
  variant?: ToastVariant;
  duration?: number;
};

type ToastItem = Required<Pick<ToastOptions, "title">> & {
  id: number;
  description?: string;
  variant: ToastVariant;
};

type ToastContextValue = {
  toast: (options: ToastOptions | string) => number;
  success: (title: string, description?: string) => number;
  error: (title: string, description?: string) => number;
  info: (title: string, description?: string) => number;
  dismiss: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const DEFAULT_DURATION = 4500;

const variantStyles: Record<
  ToastVariant,
  { container: string; icon: ReactNode }
> = {
  success: {
    container:
      "border-green-500/25 bg-green-500/[0.06] dark:bg-[#08160f] text-green-800 dark:text-green-100",
    icon: <CheckCircle2 className="h-5 w-5 shrink-0 text-green-700 dark:text-green-400" />,
  },
  error: {
    container:
      "border-red-500/25 bg-red-500/[0.06] dark:bg-[#190a0c] text-red-800 dark:text-red-100",
    icon: <AlertTriangle className="h-5 w-5 shrink-0 text-red-600 dark:text-red-400" />,
  },
  info: {
    container:
      "border-violet-500/25 bg-violet-500/[0.06] dark:bg-[#0c0a1c] text-violet-800 dark:text-violet-100",
    icon: <Info className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-400" />,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);
  const timersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);

    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }

    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (options: ToastOptions | string) => {
      const normalized: ToastOptions =
        typeof options === "string"
          ? { title: options }
          : options;

      const id = ++counterRef.current;

      setItems((current) => [
        ...current.slice(-3),
        {
          id,
          title: normalized.title,
          description: normalized.description,
          variant: normalized.variant ?? "info",
        },
      ]);

      const duration = normalized.duration ?? DEFAULT_DURATION;

      if (duration > 0) {
        const timer = setTimeout(() => {
          timersRef.current.delete(id);
          setItems((current) =>
            current.filter((item) => item.id !== id)
          );
        }, duration);

        timersRef.current.set(id, timer);
      }

      return id;
    },
    []
  );

  useEffect(() => {
    const timers = timersRef.current;

    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }

      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (title, description) =>
        toast({ title, description, variant: "success" }),
      error: (title, description) =>
        toast({ title, description, variant: "error" }),
      info: (title, description) =>
        toast({ title, description, variant: "info" }),
      dismiss,
    }),
    [toast, dismiss]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[120] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:bottom-6 sm:right-6"
      >
        <AnimatePresence initial={false}>
          {items.map((item) => {
            const style = variantStyles[item.variant];

            return (
              <motion.div
                key={item.id}
                layout
                initial={{ opacity: 0, y: 16, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.97 }}
                transition={{ duration: 0.18 }}
                role={item.variant === "error" ? "alert" : "status"}
                className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-2xl shadow-black/40 backdrop-blur-xl ${style.container}`}
              >
                {style.icon}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium leading-5">
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="mt-0.5 text-xs leading-5 opacity-80">
                      {item.description}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Dismiss notification"
                  className="shrink-0 rounded-md p-1 opacity-60 transition hover:opacity-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);

  if (!context) {
    throw new Error(
      "useToast must be used inside a <ToastProvider>."
    );
  }

  return context;
}
