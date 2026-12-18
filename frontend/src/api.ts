export const fa = (n: any) =>
  new Intl.NumberFormat("fa-IR").format(Number(n || 0));
export const faNum = (s: any) => String(s ?? "").replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
export const money = (n: any) => fa(n) + " تومان";
export const date = (n: any) =>
  new Date(n).toLocaleString("fa-IR", { dateStyle: "medium", timeStyle: "short" });
export const day = (n: any) => new Date(n).toLocaleDateString("fa-IR", { dateStyle: "long" });
export function csrf() {
  return (
    document.cookie
      .split("; ")
      .find((s) => s.startsWith("csrftoken="))
      ?.split("=")[1] || ""
  );
}
/** Persian names for API fields, so "postal_code: ..." reads «کد پستی: ...». */
const FIELD_LABELS: Record<string, string> = {
  recipient: "نام گیرنده", phone: "موبایل", province: "استان", city: "شهر", street: "نشانی", postal_code: "کد پستی",
  email: "ایمیل", code: "کد", first_name: "نام", last_name: "نام خانوادگی", username: "نام کاربری", password: "رمز عبور",
  quantity: "تعداد", variant: "وزن", shipping: "روش ارسال", address: "آدرس", coupon: "کد تخفیف", message: "پیام", name: "نام",
  rating: "امتیاز", text: "متن", consent: "رضایت", image: "عکس", price: "قیمت", stock: "موجودی",
};
const GENERIC_KEYS = new Set(["detail", "error", "non_field_errors", "message"]);
/** Some library messages can still arrive in English; translate the common ones. */
const EN_FA: [RegExp, string][] = [
  [/this field is required|may not be blank|may not be null/i, "این بخش را پر کنید."],
  [/enter a valid email/i, "ایمیل درست نیست؛ مثل name@example.com بنویسید."],
  [/ensure this field has no more than (\d+)/i, "حداکثر $1 حرف یا رقم مجاز است."],
  [/ensure this field has at least (\d+)/i, "حداقل $1 حرف یا رقم لازم است."],
  [/a valid integer is required|a valid number is required/i, "یک عدد درست وارد کنید."],
  [/not a valid choice/i, "یکی از گزینه‌ها را انتخاب کنید."],
  [/authentication credentials were not provided|not authenticated/i, "برای این کار اول وارد حساب کاربری شوید."],
  [/you do not have permission/i, "اجازهٔ انجام این کار را ندارید."],
  [/request was throttled/i, "چند بار پشت سر هم امتحان کردید؛ کمی صبر کنید و دوباره امتحان کنید."],
  [/not found/i, "پیدا نشد؛ ممکن است حذف شده باشد."],
];
const translate = (t: string) => { for (const [re, msg] of EN_FA) { const m = t.match(re); if (m) return msg.replace("$1", m[1] ? fa(m[1]) : ""); } return t; };

export class ApiError extends Error {
  status: number;
  fields: Record<string, string>;
  constructor(message: string, status = 0, fields: Record<string, string> = {}) { super(message); this.status = status; this.fields = fields; }
}

function flat(e: any): string {
  if (typeof e === "string") return translate(e);
  if (Array.isArray(e)) return e.map(flat).filter(Boolean).join(" ");
  if (e && typeof e === "object") return Object.values(e).map(flat).filter(Boolean).join(" ");
  return "";
}
function errorParts(e: any): { text: string; fields: Record<string, string> } {
  if (!e || typeof e !== "object" || Array.isArray(e)) return { text: flat(e), fields: {} };
  const fields: Record<string, string> = {}, parts: string[] = [];
  for (const [k, v] of Object.entries(e)) {
    const msg = flat(v);
    if (!msg) continue;
    if (GENERIC_KEYS.has(k)) parts.push(msg);
    else { fields[k] = msg; parts.push(FIELD_LABELS[k] ? FIELD_LABELS[k] + ": " + msg : msg); }
  }
  return { text: parts.join("\n"), fields };
}
function statusText(status: number, retryAfter?: string | null): string {
  if (status === 401) return "برای ادامه، دوباره وارد حساب کاربری شوید.";
  if (status === 403) return "مدتی از باز شدن صفحه گذشته است؛ صفحه را یک بار تازه کنید و دوباره امتحان کنید.";
  if (status === 404) return "چیزی که دنبالش بودید پیدا نشد؛ ممکن است حذف یا جابه‌جا شده باشد.";
  if (status === 413) return "فایل خیلی بزرگ است؛ فایل کوچک‌تری انتخاب کنید.";
  if (status === 429) { const s = Number(retryAfter); return "چند بار پشت سر هم امتحان کردید؛ " + (s > 0 && s < 3600 ? fa(Math.ceil(s / 60)) + " دقیقهٔ دیگر" : "کمی بعد") + " دوباره امتحان کنید."; }
  if (status >= 500) return "سرور الان پاسخ نمی‌دهد؛ چند لحظه بعد دوباره امتحان کنید. اطلاعات و سبد خریدتان محفوظ است.";
  return "کار انجام نشد؛ دوباره امتحان کنید.";
}

export async function api(
  path: string,
  method = "GET",
  data?: any,
  retried = false,
): Promise<any> {
  const body =
    data instanceof FormData
      ? data
      : data === undefined
        ? undefined
        : JSON.stringify(data);
  const headers: any = { "X-CSRFToken": csrf() };
  if (!(data instanceof FormData)) headers["Content-Type"] = "application/json";
  let r: Response;
  try {
    r = await fetch("/api/v1/" + path, { method, credentials: "same-origin", headers, body });
  } catch {
    throw new ApiError(navigator.onLine === false ? "اینترنت شما قطع است؛ بعد از وصل شدن دوباره امتحان کنید." : "ارتباط با سایت برقرار نشد؛ اتصال اینترنت را بررسی کنید و دوباره امتحان کنید.", 0);
  }
  if (r.status === 204) return null;
  const json = await r.json().catch(() => null);
  if (!r.ok) {
    // Expired CSRF cookie: refresh it once and retry the same request.
    if (r.status === 403 && !json && !retried && method !== "GET") {
      await fetch("/api/v1/session/", { credentials: "same-origin" }).catch(() => null);
      return api(path, method, data, true);
    }
    if (r.status === 429) throw new ApiError(statusText(429, r.headers.get("Retry-After")), 429);
    const { text, fields } = json ? errorParts(json.error ?? json) : { text: "", fields: {} };
    throw new ApiError(text || statusText(r.status), r.status, fields);
  }
  if (json === null) throw new ApiError("پاسخ سایت ناقص رسید؛ دوباره امتحان کنید.", r.status);
  return json;
}
export const rows = (v: any) => (Array.isArray(v) ? v : v?.results || []);
export const statuses: any = {
  pending: "در انتظار پرداخت",
  paid: "پرداخت‌شده",
  processing: "در حال آماده‌سازی",
  shipped: "ارسال‌شده",
  delivered: "تحویل‌شده",
  cancelled: "لغوشده",
  review: "نیازمند بررسی مالی",
};
