import {
  useMutation,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}
function csrf() {
  return (
    document.cookie
      .split("; ")
      .find((c) => c.startsWith("csrf="))
      ?.slice(5) ?? ""
  );
}
function message(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value))
    return value
      .map((v) => {
        const e = v as {
          location?: string;
          loc?: unknown[];
          message?: string;
          msg?: string;
        };
        return `${e.location ?? e.loc?.join(".") ?? ""}: ${e.message ?? e.msg ?? "Invalid value"}`;
      })
      .join("\n");
  return "The request could not be completed.";
}
let refreshing: Promise<Response> | null = null;
async function refresh(): Promise<Response> {
  const send = () =>
    fetch("/api/v1/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "X-CSRF-Token": csrf() },
    });
  if (!refreshing) {
    const perform = async (): Promise<Response> =>
      navigator.locks
        ? await navigator.locks.request("pillaros-refresh", send)
        : await send();
    refreshing = perform().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}
export async function api<T>(
  path: string,
  method = "GET",
  data?: unknown,
  retry = true,
): Promise<T> {
  const form = data instanceof FormData;
  const response = await fetch("/api/v1" + path, {
    method,
    credentials: "include",
    headers: {
      ...(!form && data !== undefined
        ? { "Content-Type": "application/json" }
        : {}),
      "X-CSRF-Token": csrf(),
    },
    body: data === undefined ? undefined : form ? data : JSON.stringify(data),
  });
  if (response.status === 401 && retry && !path.startsWith("/auth/")) {
    const renewed = await refresh();
    if (renewed.ok) return api<T>(path, method, data, false);
  }
  if (!response.ok) {
    const body = (await response
      .json()
      .catch(() => ({ detail: "Server unavailable" }))) as { detail: unknown };
    throw new ApiError(message(body.detail), response.status);
  }
  return response.json() as Promise<T>;
}
export function useApi<T>(path: string, interval?: number) {
  return useQuery<T>({
    queryKey: [path],
    queryFn: () => api<T>(path),
    refetchInterval: interval,
  });
}
export function useAction() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({
      path,
      method = "POST",
      data,
    }: {
      path: string;
      method?: string;
      data?: unknown;
    }) => api<unknown>(path, method, data),
    onSuccess: () => cache.invalidateQueries(),
    onError: (e: Error) => toast.error(e.message),
  });
}
export async function download(path: string, filename: string) {
  try {
    const response = await fetch("/api/v1" + path, { credentials: "include" });
    if (response.status === 401) {
      await refresh();
      return downloadOnce(path, filename);
    }
    if (!response.ok) throw new Error("Export failed");
    save(await response.blob(), filename);
  } catch (e) {
    toast.error((e as Error).message);
  }
}
async function downloadOnce(path: string, filename: string) {
  const r = await fetch("/api/v1" + path, { credentials: "include" });
  if (!r.ok) throw new Error("Sign in again to export");
  save(await r.blob(), filename);
}
export function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const field = (form: FormData, name: string) =>
  String(form.get(name) ?? "");
export const numberField = (form: FormData, name: string) =>
  Number(field(form, name));
export function localToday(timezone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"]
    .map((t) => parts.find((p) => p.type === t)?.value)
    .join("-");
}
export const minutes = (value: number) =>
  `${Math.floor(Math.round(value) / 60)}h ${Math.round(value) % 60}m`;
export const dateLabel = (date: string) =>
  new Date(date + "T12:00:00").toLocaleDateString("en-IN", {
    month: "short",
    day: "numeric",
  });
export function addDays(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function useCollection<T>(path: string, pageSize = 100) {
  const query = useInfiniteQuery({
    queryKey: [path, "paginated"],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      const parsed = new URL(path, "http://pillaros.local");
      parsed.searchParams.set("limit", String(pageSize));
      parsed.searchParams.set("offset", String(pageParam));
      return api<T[]>(parsed.pathname + parsed.search);
    },
    getNextPageParam: (last, pages) =>
      last.length === pageSize ? pages.length * pageSize : undefined,
  });
  return { ...query, data: query.data?.pages.flat() };
}
