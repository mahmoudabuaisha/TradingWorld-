import { API_URL } from "./api";
import { useApp } from "@/store/useApp";

export class ApiError extends Error {
  constructor(
    public code: string,
    public status: number,
    public body: Record<string, unknown> = {},
  ) {
    super(code);
  }
}

/** One call to the API with the session's token. An ended session signs the app out once, here. */
export async function call<T>(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  const { token, setAuth } = useApp.getState();
  const raw = body instanceof Blob;
  const res = await fetch(`${API_URL}/api/v1${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": raw ? "application/octet-stream" : "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : raw ? (body as Blob) : JSON.stringify(body),
    cache: "no-store",
  }).catch(() => {
    throw new ApiError("NETWORK", 0);
  });
  if (res.ok) return (await res.json()) as T;
  const b = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && token && useApp.getState().token === token) setAuth();
  throw new ApiError(typeof b.error === "string" ? b.error : String(res.status), res.status, b);
}
export const get = <T>(path: string) => call<T>("GET", path);

export async function upload(file: Blob, name: string): Promise<{ id: string; mime: string; name: string; size: number }> {
  return (
    await call<{ file: { id: string; mime: string; name: string; size: number } }>("POST", `/files?name=${encodeURIComponent(name)}`, file)
  ).file;
}
/** A private file needs the token, so an <img src> cannot reach it: the bytes become an object address. */
const urls = new Map<string, Promise<string>>();
export function fileUrl(id: string): Promise<string> {
  const token = useApp.getState().token;
  const key = `${token ?? ""}:${id}`;
  if (!urls.has(key)) {
    const p = fetch(`${API_URL}/api/v1/files/${id}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }).then(async (r) => {
      if (!r.ok) throw new ApiError("NOT_FOUND", r.status);
      return URL.createObjectURL(await r.blob());
    });
    p.catch(() => urls.delete(key));
    urls.set(key, p);
  }
  return urls.get(key)!;
}
export async function download(path: string, name: string) {
  const token = useApp.getState().token;
  const r = await fetch(`${API_URL}/api/v1${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new ApiError(String(r.status), r.status);
  saveBlob(await r.blob(), name);
}
export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const ERRORS: Record<string, [string, string]> = {
  NETWORK: ["تعذّر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.", "Can't reach the server. Check your connection and try again."],
  "401": ["انتهت الجلسة. سجّل الدخول من جديد.", "Your session has ended. Sign in again."],
  UNAUTHORIZED: ["انتهت الجلسة. سجّل الدخول من جديد.", "Your session has ended. Sign in again."],
  FORBIDDEN: ["ليست لديك صلاحية لهذا الإجراء.", "You don't have permission for this."],
  "429": ["محاولات كثيرة. انتظر دقيقة.", "Too many attempts. Wait a minute."],
  VALIDATION: ["بعض الحقول ناقصة أو غير صحيحة.", "Some fields are missing or not valid."],
  NOT_FOUND: ["العنصر غير موجود أو لا تملك الوصول إليه.", "This item doesn't exist or isn't yours to open."],
  PLAN_LIMIT: [
    "بلغت حد باقتك. احذف عنصرًا أو راجع صفحة الباقات.",
    "You've reached your plan's limit. Remove an item or see the plans page.",
  ],
  CONFLICT: ["عُدّل هذا العنصر من جهاز آخر.", "This item was changed on another device."],
  EXISTS: ["هذا العنصر محفوظ من قبل.", "This item is already saved."],
  FROZEN_FIELDS: ["هذه البيانات من النسخة الأصلية ولا تتغير.", "These details belong to the original and don't change."],
  UNSUPPORTED_FILE: [
    "نوع الملف غير مدعوم. استخدم PNG أو JPG أو WebP أو PDF.",
    "That file type isn't supported. Use PNG, JPG, WebP or PDF.",
  ],
  "413": ["الملف أكبر من 4 ميغابايت.", "The file is larger than 4 MB."],
  FILE_NOT_FOUND: ["المرفق غير موجود.", "The attachment doesn't exist."],
  LINK_NOT_FOUND: ["العنصر المربوط غير موجود.", "The linked item doesn't exist."],
  NOT_ENOUGH_BARS: ["البيانات المتاحة أقل من المطلوب لهذه الفترة.", "There isn't enough data for this period."],
  ENGINE_STOPPED: ["هذا المحرك متوقف مؤقتًا من الإدارة.", "This engine is stopped for now by the administration."],
  WRONG_PASSWORD: ["كلمة المرور غير صحيحة.", "The password is not correct."],
  INVALID_CODE: ["الرمز غير صحيح أو انتهى وقته.", "The code is wrong or has expired."],
  USERNAME_TAKEN: ["اسم المستخدم محجوز.", "That username is taken."],
  INVALID_USERNAME: [
    "من 3 إلى 30 حرفًا إنجليزيًا أو رقمًا، ويُسمح بالنقطة والشرطة السفلية.",
    "3 to 30 letters or digits; dots and underscores are allowed.",
  ],
  MUTED: ["حسابك مكتوم في المجتمع. لك أن تعترض من صفحة المجتمع.", "Your account is muted in the community. You can appeal there."],
  INVITE_EXPIRED: ["الدعوة منتهية أو مستخدمة.", "This invitation has expired or was used."],
  RECORDING_CONSENT: ["هذه الجلسة مسجلة وتحتاج موافقتك.", "This session is recorded and needs your consent."],
  TRANSFER_FIRST: ["انقل الملكية لعضو آخر قبل المغادرة.", "Hand the ownership to another member before leaving."],
  SIZE: ["الحجم أكبر من المتبقي في الصفقة.", "The size is larger than what is left of the trade."],
  NOT_CLOSED: ["المراجعة تبدأ بعد إغلاق الصفقة.", "A review starts once the trade is closed."],
  ANSWER_ALL: ["أجب عن كل الأسئلة.", "Answer every question."],
  NOT_READY: ["المحتوى غير مكتمل للنشر.", "The content is not ready to publish."],
  SHAPE_SIZE: ["اختر من 8 إلى 200 شمعة.", "Choose between 8 and 200 bars."],
  OWNER_ACCOUNT: ["حساب المالك لا يُحذف من هنا.", "The owner's account cannot be deleted here."],
  SELF: ["لا يمكن تنفيذ هذا الإجراء على حسابك.", "You can't do this to your own account."],
  DEMO_TRADE: ["أرقام الصفقة التجريبية يكتبها المحاكي فقط.", "Only the simulator writes a demo trade's numbers."],
};
export function errorText(e: unknown, ar: boolean): string {
  const code = e instanceof ApiError ? e.code : e instanceof Error ? e.message : String(e);
  const m = ERRORS[code] ?? (e instanceof ApiError ? ERRORS[String(e.status)] : undefined);
  return m ? m[ar ? 0 : 1] : ar ? `حدث خطأ (${code}). حاول من جديد.` : `Something went wrong (${code}). Try again.`;
}
