"use client";

import { Plus, Search } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  EmptyState,
  ErrorNote,
  List,
  ListRow,
  LoadingRows,
  Page,
  PageHeader,
  Section,
  Tag,
} from "@/components/ui/core";
import { Input, Segmented } from "@/components/ui/form";
import { accessLabel, accessTone } from "@/lib/access";
import {
  approveRequest,
  declineRequest,
  getPlans,
  keys,
  listParents,
  listPending,
  listStudents,
  removeStudent,
  updateStudent,
} from "@/lib/api";
import type { PlanId, Student } from "@/lib/types";

/** Who's on which site: everyone shares one account across Study and the Chat site. */
const SHOW = [
  { value: "all", label: "Everyone" },
  { value: "student", label: "Students" },
  { value: "member", label: "Chat members" },
] as const;
import { AddAccountDialog } from "./add-account";
import { AddSyllabusDialog } from "./add-syllabus";
import { GiveResetsDialog, resetsLine } from "./resets";

export function UsersScreen() {
  const pending = useSWR(keys.pending, listPending);
  const students = useSWR(keys.students, listStudents);
  const parents = useSWR(keys.parents, listParents);
  const { data: plans } = useSWR(keys.plans, getPlans);
  const { mutate } = useSWRConfig();
  const [query, setQuery] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [syllabusFor, setSyllabusFor] = useState<Student | null>(null);
  const [resetsFor, setResetsFor] = useState<Student | null>(null);
  const [show, setShow] = useState<(typeof SHOW)[number]["value"]>("all");
  const [adding, setAdding] = useState(false);

  async function run(id: string, action: () => Promise<void>, refresh: string[]) {
    setBusyId(id);
    try {
      await action();
      await Promise.all(refresh.map((key) => mutate(key)));
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setBusyId(null);
    }
  }


  const q = query.trim().toLowerCase();
  const shown = students.data?.filter(
    (s) => (show === "all" || s.role === show) && (!q || s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q))
  );

  return (
    <Page wide>
      <PageHeader eyebrow="Admin"
        title="Users & access"
        description="Everyone who signs up, on Study or the Chat site, waits here until you approve them. Approving a student or chat member starts their free trial. One account works on both sites. During the test launch, people email to ask for access: add their accounts here."
        actions={
          <Button variant="primary" onClick={() => setAdding(true)}>
            <Plus size={16} aria-hidden="true" />
            Add an account
          </Button>
        }
      />
      <AddAccountDialog open={adding} onClose={() => setAdding(false)} />

      <Section title="Waiting for approval" count={pending.data?.length}>
        {pending.error && <ErrorNote>Couldn&apos;t load requests.</ErrorNote>}
        {pending.isLoading && <LoadingRows count={2} />}
        {pending.data && pending.data.length === 0 && <EmptyState>No one is waiting for approval.</EmptyState>}
        {pending.data && pending.data.length > 0 && (
          <List>
            {pending.data.map((r) => (
              <ListRow
                key={r.id}
                title={
                  <span className="flex items-center gap-2">
                    {r.name}
                    {r.role === "parent" && <Tag tone="info">Parent</Tag>}
                    {r.role === "member" && <Tag tone="info">Chat site</Tag>}
                  </span>
                }
                meta={`${r.email}${r.role === "student" ? ` · ${r.level || "Level not set"}` : ""} · Requested ${r.requestedOn}`}
                below={
                  r.flags.length > 0 ? (
                    <span className="flex flex-wrap items-center gap-2 text-[13px] text-muted">
                      {r.flags.map((flag) => (
                        <Tag key={flag} tone="warn">
                          {flag}
                        </Tag>
                      ))}
                      Worth a look before approving: these can also be real people.
                    </span>
                  ) : undefined
                }
              >
                <Button
                  variant="primary"
                  disabled={busyId === r.id}
                  onClick={() => run(r.id, () => approveRequest(r.id), [keys.pending, keys.students, keys.parents])}
                  title={r.role === "member" ? "Signed up on the Chat site" : undefined}
                >
                  Approve
                </Button>
                <Button disabled={busyId === r.id} onClick={() => run(r.id, () => declineRequest(r.id), [keys.pending])}>
                  Decline
                </Button>
              </ListRow>
            ))}
          </List>
        )}
      </Section>

      <Section
        title="Students and chat members"
        count={shown?.length}
        actions={
          <div className="flex flex-wrap items-center gap-2">
          <Segmented label="Show" hideLabel options={SHOW} value={show} onChange={setShow} />
          <label className="relative block">
            <span className="sr-only">Search students</span>
            <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted" aria-hidden="true" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name or email"
              className="w-[260px] pl-9"
            />
          </label>
          </div>
        }
      >
        {students.error && <ErrorNote>Couldn&apos;t load people.</ErrorNote>}
        {students.isLoading && <LoadingRows count={4} />}
        {shown && shown.length === 0 && <EmptyState>{q ? "No one matches that search." : "No one here yet."}</EmptyState>}
        {shown && shown.length > 0 && (
          <div className="relative overflow-x-auto rounded-xl border border-line bg-panel">
            <table className="stack-table w-full border-collapse text-left text-sm md:min-w-[960px]">
              <thead>
                <tr className="text-xs text-muted">
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Name</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Email</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Level</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Plan</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Access</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Status</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">Joined</th>
                  <th scope="col" className="border-b border-line px-4 py-2.5 font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((s) => {
                  const busy = busyId === s.id;
                  return (
                    <tr key={s.id} className="border-b border-hover last:border-b-0">
                      <td className="stack-title px-4 py-2 font-medium whitespace-nowrap">
                        {s.name}
                        {s.role === "member" && <Tag tone="info" className="ml-2">Chat</Tag>}
                      </td>
                      <td data-label="Email" className="min-w-0 px-4 py-2 break-all text-muted">
                        {s.email}
                        {s.parentEmail && <span className="block text-xs">Parent: {s.parentEmail}</span>}
                      </td>
                      <td data-label="Level" className="px-4 py-2 whitespace-nowrap">{s.role === "member" ? <span className="text-muted">n/a</span> : s.level || "Not set"}</td>
                      <td data-label="Plan" className="px-4 py-2">
                        <select
                          aria-label={`Plan for ${s.name}`}
                          value={s.planId}
                          disabled={busy}
                          onChange={(e) =>
                            run(s.id, () => updateStudent(s.id, { planId: e.target.value as PlanId }), [keys.students])
                          }
                          className="min-h-11 rounded-[10px] border border-line-strong bg-canvas px-2.5 text-sm transition-colors duration-150 hover:border-silver-dim focus:border-line-focus disabled:opacity-50"
                        >
                          {plans?.map((plan) => (
                            <option key={plan.id} value={plan.id}>
                              {plan.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td data-label="Access" className="px-4 py-2">
                        <div className="flex flex-col items-start gap-1">
                          <Tag tone={accessTone(s.access)}>{s.access.kind === "ended" ? "Ended" : accessLabel(s.access)}</Tag>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => run(s.id, () => updateStudent(s.id, { addDays: 30 }), [keys.students])}
                            className="text-xs text-muted underline underline-offset-2 hover:text-ink disabled:opacity-50"
                          >
                            Add 30 days
                          </button>
                          <button
                            type="button"
                            onClick={() => setResetsFor(s)}
                            className="text-xs text-muted underline underline-offset-2 hover:text-ink"
                          >
                            Give resets
                          </button>
                          {s.resets && resetsLine(s.resets) && <span className="text-xs text-muted">Resets: {resetsLine(s.resets)}</span>}
                        </div>
                      </td>
                      <td data-label="Status" className="px-4 py-2">
                        <span className="flex flex-wrap gap-1.5">
                          <Tag tone={s.status === "active" ? "good" : "warn"}>
                            {s.status === "active" ? "Active" : "Suspended"}
                          </Tag>
                          {s.twoFactor && <Tag>2FA</Tag>}
                        </span>
                      </td>
                      <td data-label="Joined" className="px-4 py-2 whitespace-nowrap text-muted">{s.joinedOn}</td>
                      <td className="stack-actions px-4 py-2">
                        <div className="flex justify-end gap-2 whitespace-nowrap">
                          {confirmId !== s.id && s.role === "student" && (
                            <Button size="sm" onClick={() => setSyllabusFor(s)}>
                              Add syllabus
                            </Button>
                          )}
                          {confirmId !== s.id && s.twoFactor && (
                            <Button size="sm" disabled={busy} onClick={() => run(s.id, () => updateStudent(s.id, { twoFactor: false }), [keys.students])}>
                              Turn off 2FA
                            </Button>
                          )}
                          {confirmId !== s.id && (
                          <Button
                            size="sm"
                            disabled={busy}
                            onClick={() =>
                              run(
                                s.id,
                                () => updateStudent(s.id, { status: s.status === "active" ? "suspended" : "active" }),
                                [keys.students]
                              )
                            }
                          >
                            {s.status === "active" ? "Suspend" : "Restore"}
                          </Button>
                          )}
                          {confirmId === s.id ? (
                            <>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={busy}
                                onClick={() => run(s.id, () => removeStudent(s.id), [keys.students]).then(() => setConfirmId(null))}
                              >
                                Confirm remove
                              </Button>
                              <Button size="sm" variant="quiet" onClick={() => setConfirmId(null)}>
                                Cancel
                              </Button>
                            </>
                          ) : (
                            <Button size="sm" onClick={() => setConfirmId(s.id)}>
                              Remove
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title="Parents" count={parents.data?.length}>
        {parents.error && <ErrorNote>Couldn&apos;t load parents.</ErrorNote>}
        {parents.isLoading && <LoadingRows count={2} />}
        {parents.data && parents.data.length === 0 && <EmptyState>No parent accounts yet.</EmptyState>}
        {parents.data && parents.data.length > 0 && (
          <List>
            {parents.data.map((p) => (
              <ListRow
                key={p.id}
                title={
                  <span className="flex items-center gap-2">
                    {p.name}
                    {p.status === "suspended" && <Tag tone="warn">Suspended</Tag>}
                    {p.twoFactor && <Tag>2FA</Tag>}
                  </span>
                }
                meta={`${p.email} · ${p.children.length ? `Children: ${p.children.join(", ")}` : "No children linked"} · Joined ${p.joinedOn}`}
              >
                <Button
                  size="sm"
                  disabled={busyId === p.id}
                  onClick={() =>
                    run(p.id, () => updateStudent(p.id, { status: p.status === "active" ? "suspended" : "active" }), [keys.parents])
                  }
                >
                  {p.status === "active" ? "Suspend" : "Restore"}
                </Button>
                {p.twoFactor && (
                  <Button size="sm" disabled={busyId === p.id} onClick={() => run(p.id, () => updateStudent(p.id, { twoFactor: false }), [keys.parents])}>
                    Turn off 2FA
                  </Button>
                )}
                {confirmId === p.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={busyId === p.id}
                      onClick={() => run(p.id, () => removeStudent(p.id), [keys.parents, keys.students]).then(() => setConfirmId(null))}
                    >
                      Confirm remove
                    </Button>
                    <Button size="sm" variant="quiet" onClick={() => setConfirmId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <Button size="sm" onClick={() => setConfirmId(p.id)}>
                    Remove
                  </Button>
                )}
              </ListRow>
            ))}
          </List>
        )}
      </Section>
      <AddSyllabusDialog student={syllabusFor} onClose={() => setSyllabusFor(null)} />
      <GiveResetsDialog student={resetsFor} onClose={() => setResetsFor(null)} />
    </Page>
  );
}
