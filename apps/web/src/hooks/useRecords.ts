"use client";
import { useCallback, useMemo } from "react";
import { create } from "zustand";
import { recordSchemas, type RecordData, type RecordKind, type WorkspaceRecord } from "@tradingworld/shared";
import { ApiError, call } from "@/lib/client";
import { useApp } from "@/store/useApp";
import { useApi } from "./useApi";

export type Rec<K extends RecordKind> = WorkspaceRecord<RecordData<K>>;

/** An edit that met a newer one from another device: both sides wait here until the user chooses. */
interface Conflict {
  kind: RecordKind;
  id: string;
  mine: Record<string, unknown>;
  theirs: WorkspaceRecord;
  done: (r: WorkspaceRecord | undefined) => void;
}
export const useConflict = create<{ conflict?: Conflict; open: (c: Conflict) => void; close: () => void }>()((set) => ({
  open: (conflict) => set({ conflict }),
  close: () => set({ conflict: undefined }),
}));

export async function saveRecord<K extends RecordKind>(
  kind: K,
  data: RecordData<K>,
  cur?: { id: string; version: number },
): Promise<Rec<K>> {
  if (!cur) return (await call<{ record: Rec<K> }>("POST", `/records/${kind}`, { data })).record;
  try {
    return (await call<{ record: Rec<K> }>("PUT", `/records/${kind}/${cur.id}`, { version: cur.version, data })).record;
  } catch (e) {
    if (!(e instanceof ApiError) || e.code !== "CONFLICT") throw e;
    const r = await new Promise<WorkspaceRecord | undefined>((done) =>
      useConflict.getState().open({ kind, id: cur.id, mine: data, theirs: e.body.current as WorkspaceRecord, done }),
    );
    if (!r) throw e;
    return r as Rec<K>;
  }
}
/** Fills a form's data with the schema's defaults. */
export const blank = <K extends RecordKind>(kind: K, d: Partial<RecordData<K>>): RecordData<K> => {
  const r = recordSchemas[kind].safeParse(d);
  return (r.success ? r.data : d) as RecordData<K>;
};

export function useRecords<K extends RecordKind>(kind: K, limit = 500) {
  const token = useApp((s) => s.token);
  const { data, error, loading, reload, setData } = useApi<{ records: Rec<K>[] }>(token ? `/records/${kind}?limit=${limit}` : null);
  const items = useMemo(() => data?.records ?? [], [data]);
  const put = useCallback((r: Rec<K>) => setData((d) => ({ records: [r, ...(d?.records ?? []).filter((x) => x.id !== r.id)] })), [setData]);
  const save = useCallback(
    async (d: RecordData<K>, cur?: { id: string; version: number }) => {
      const r = await saveRecord(kind, d, cur);
      put(r);
      return r;
    },
    [kind, put],
  );
  const remove = useCallback(
    async (id: string) => {
      await call("DELETE", `/records/${kind}/${id}`);
      setData((d) => ({ records: (d?.records ?? []).filter((x) => x.id !== id) }));
    },
    [kind, setData],
  );
  return { items, error, loading: !!token && loading, reload, save, remove, put };
}
