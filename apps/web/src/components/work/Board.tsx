"use client";
import { useState, type ReactNode } from "react";
import { RECORD_META, type RecordData, type RecordKind } from "@tradingworld/shared";
import { useParam } from "@/hooks/useParam";
import { useRecords, type Rec } from "@/hooks/useRecords";
import { Icon, type IconName } from "../Icon";
import { Empty, PageHead, useL } from "../ui/kit";
import { RecordDialog, type FieldDef, type Words } from "../ui/form";
import { IconBtn, RecordList, useRemove, Versions } from "./parts";

export type Store<K extends RecordKind> = ReturnType<typeof useRecords<K>>;
/** A section that keeps one kind of item: head, search, cards, one editor, versions, delete. `?id=` opens an item. */
export function Board<K extends RecordKind>({
  kind,
  icon,
  title,
  sub,
  add,
  defs,
  initial = {},
  find,
  empty,
  card,
  toolbar,
  filter,
  before,
  bare,
  grid,
  beforeSave = (d) => d,
}: {
  kind: K;
  icon: IconName;
  title: Words;
  sub: Words;
  add: Words;
  defs: FieldDef[];
  initial?: Partial<RecordData<K>>;
  find: (d: RecordData<K>) => string;
  empty: { title: Words; text: Words };
  /** the card's content; the tools (edit, versions, delete) are drawn under it */
  card: (r: Rec<K>, q: Store<K>, open: () => void) => ReactNode;
  toolbar?: ReactNode;
  filter?: (r: Rec<K>) => boolean;
  before?: (q: Store<K>, create: (d?: Partial<RecordData<K>>) => void) => ReactNode;
  bare?: boolean;
  grid?: string;
  beforeSave?: (d: RecordData<K>) => RecordData<K>;
}) {
  const { L } = useL();
  const q = useRecords(kind);
  const [id, setId] = useParam("id");
  const [create, setCreate] = useState<Partial<RecordData<K>>>();
  const [hist, setHist] = useState<Rec<K>>();
  const remove = useRemove(kind, q);
  const cur = q.items.find((r) => r.id === id);
  const make = (
    <button className="btn" onClick={() => setCreate(initial)}>
      <Icon name="plus" size={16} />
      {L(...add)}
    </button>
  );
  const save = (d: RecordData<K>, c?: { id: string; version: number }) => q.save(beforeSave(d), c);
  return (
    <>
      {bare ? (
        <div className="mb-3 flex justify-end">{make}</div>
      ) : (
        <PageHead icon={icon} title={L(...title)} sub={L(...sub)} actions={make} />
      )}
      {before?.(q, (d) => setCreate({ ...initial, ...d }))}
      <RecordList
        q={q}
        find={find}
        filter={filter}
        toolbar={toolbar}
        grid={grid}
        empty={<Empty icon={icon} title={L(...empty.title)} text={L(...empty.text)} action={make} />}
        render={(r) => (
          <article className="card flex h-full flex-col p-4">
            <div className="flex-1">{card(r, q, () => setId(r.id))}</div>
            <div className="no-print mt-3 flex items-center justify-end gap-1.5 border-t border-hair pt-3">
              <IconBtn icon="edit" label={L("تعديل", "Edit")} onClick={() => setId(r.id)} />
              {RECORD_META[kind].versioned && <IconBtn icon="history" label={L("الإصدارات", "Versions")} onClick={() => setHist(r)} />}
              <IconBtn icon="trash" label={L("حذف", "Delete")} onClick={() => void remove(r)} />
            </div>
          </article>
        )}
      />
      {create && (
        <RecordDialog kind={kind} title={L(...add)} defs={defs} initial={create} save={save} onClose={() => setCreate(undefined)} />
      )}
      {cur && !hist && (
        <RecordDialog
          key={cur.id}
          kind={kind}
          title={L("تعديل", "Edit")}
          defs={defs}
          initial={{}}
          record={cur}
          save={save}
          onClose={() => setId(undefined)}
        />
      )}
      {hist && <Versions kind={kind} record={hist} save={q.save} onClose={() => setHist(undefined)} />}
    </>
  );
}
