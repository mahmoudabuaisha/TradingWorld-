"use client";
import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import { useApp } from "@/store/useApp";
import { errorText, fileUrl, get, upload } from "@/lib/client";
import { Icon } from "../Icon";
import { toast, useL } from "./kit";

/** An image of the workspace, read with the session's token. */
export function FileImage({ id, alt, className = "", onClick }: { id: string; alt: string; className?: string; onClick?: () => void }) {
  const [src, setSrc] = useState<string>();
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let on = true;
    setSrc(undefined);
    setBad(false);
    fileUrl(id).then(
      (u) => on && setSrc(u),
      () => on && setBad(true),
    );
    return () => {
      on = false;
    };
  }, [id]);
  if (bad)
    return (
      <span className={`grid place-items-center bg-hover text-ink-3 ${className}`}>
        <Icon name="image" />
      </span>
    );
  if (!src) return <span className={`skeleton block ${className}`} />;
  // the bytes are an object address made in the browser: next/image has nothing to optimise
  // eslint-disable-next-line @next/next/no-img-element
  const img = <img src={src} alt={alt} className={`${className} object-cover`} />;
  return onClick ? (
    <button type="button" onClick={onClick} className="block w-full">
      {img}
    </button>
  ) : (
    img
  );
}
/** The signed-in user's own picture, read once and shared by every place that shows it. */
export const useMyAvatar = create<{ token?: string; id?: string }>()(() => ({}));
export async function loadMyAvatar(token: string) {
  if (useMyAvatar.getState().token === token) return;
  useMyAvatar.setState({ token, id: undefined });
  const r = await get<{ profile: { avatar?: string } }>("/profile").catch(() => undefined);
  if (r) useMyAvatar.setState({ token, id: r.profile.avatar });
}
export function Avatar({ name, file, own, size = 40 }: { name: string; file?: string; own?: boolean; size?: number }) {
  const token = useApp((s) => s.token);
  const mine = useMyAvatar((s) => s.id);
  useEffect(() => {
    if (own && token) void loadMyAvatar(token);
  }, [own, token]);
  const id = own ? mine : file;
  return (
    <span
      className="grid flex-none place-items-center overflow-hidden rounded-full border border-accent-line bg-accent-wash font-semibold text-accent-ink"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {id ? <FileImage id={id} alt={name} className="h-full w-full" /> : (name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}
/** Large photos are scaled in the browser before they are sent: smaller, and without the camera's hidden data. */
async function shrink(f: File, max: number): Promise<Blob> {
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) return f;
  const bmp = await createImageBitmap(f).catch(() => undefined);
  if (!bmp) return f;
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return (await new Promise<Blob | null>((r) => c.toBlob(r, f.type === "image/png" ? "image/png" : "image/jpeg", 0.88))) ?? f;
}
export function UploadButton({
  onDone,
  accept = "image/png,image/jpeg,image/webp,application/pdf",
  children,
  className = "btn-ghost",
  max = 1920,
  label,
}: {
  onDone: (f: { id: string; mime: string; name: string }) => void | Promise<void>;
  accept?: string;
  children: React.ReactNode;
  className?: string;
  max?: number;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { ar } = useL();
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        aria-label={label}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          shrink(f, max)
            .then((b) => upload(b, f.name))
            .then(onDone)
            .catch((x: unknown) => toast(errorText(x, ar), "down"))
            .finally(() => setBusy(false));
        }}
      />
      <button type="button" className={className} disabled={busy} onClick={() => ref.current?.click()} aria-label={label}>
        {busy ? <span className="spinner !h-4 !w-4" /> : children}
      </button>
    </>
  );
}
export function Attachments({ ids, onChange }: { ids: string[]; onChange?: (ids: string[]) => void }) {
  const { L } = useL();
  const [names, setNames] = useState<Record<string, { mime: string; name: string }>>({});
  useEffect(() => {
    if (!ids.length) return;
    get<{ files: { id: string; mime: string; name: string }[] }>("/files").then(
      (r) => setNames(Object.fromEntries(r.files.map((f) => [f.id, f]))),
      () => undefined,
    );
  }, [ids.length]);
  const open = async (id: string) => {
    const a = document.createElement("a");
    a.href = await fileUrl(id);
    a.download = names[id]?.name ?? "file";
    a.click();
  };
  return (
    <div className="flex flex-wrap items-start gap-2">
      {ids.map((id) => (
        <div key={id} className="raised relative w-28 overflow-hidden">
          {names[id]?.mime === "application/pdf" ? (
            <button
              type="button"
              onClick={() => void open(id)}
              className="grid h-20 w-full place-items-center text-accent"
              aria-label={names[id].name}
            >
              <Icon name="file" size={26} />
            </button>
          ) : (
            <FileImage id={id} alt={names[id]?.name ?? ""} className="h-20 w-full" onClick={() => void open(id)} />
          )}
          <p className="truncate px-1.5 py-1 text-[11px] text-ink-3">{names[id]?.name ?? "…"}</p>
          {onChange && (
            <button
              type="button"
              className="absolute end-1 top-1 rounded-full bg-field/80 p-1"
              onClick={() => onChange(ids.filter((x) => x !== id))}
              aria-label={L("إزالة المرفق", "Remove attachment")}
            >
              <Icon name="close" size={12} />
            </button>
          )}
        </div>
      ))}
      {onChange && (
        <UploadButton onDone={(f) => onChange([...ids, f.id])}>
          <Icon name="upload" size={15} />
          {L("إرفاق صورة أو PDF", "Attach an image or PDF")}
        </UploadButton>
      )}
    </div>
  );
}
