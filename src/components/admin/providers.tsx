"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import {
  Button,
  Card,
  CardTitle,
  ErrorNote,
  LoadingRows,
  Page,
  PageHeader,
  StatusNote,
  Tag,
} from "@/components/ui/core";
import { Field, Input, Switch, SwitchRow } from "@/components/ui/form";
import { getGateway, keys, listProviders, saveGateway, saveProviders, testConnection } from "@/lib/api";
import type { GatewaySettings, Provider, ProviderDraft } from "@/lib/types";

const ORDER = ["1st choice", "2nd choice", "3rd choice", "4th choice", "5th choice"];

function keyHint(last4: string | null) {
  return last4 ? `Saved key ends in ${last4}. Type a new key to replace it.` : "No key saved yet.";
}

export function ProvidersScreen() {
  const gateway = useSWR(keys.gateway, getGateway);
  const providers = useSWR(keys.providers, listProviders);

  return (
    <Page wide>
      <PageHeader eyebrow="Admin"
        title="Providers & API keys"
        description="Connect the gateway, and any providers the app can call directly. Saved keys are never shown again, only their last 4 characters."
      />
      {gateway.error && <ErrorNote>Couldn&apos;t load gateway settings.</ErrorNote>}
      {gateway.data ? <GatewayCard key={JSON.stringify(gateway.data)} initial={gateway.data} /> : <LoadingRows count={1} />}
      {providers.error && <ErrorNote>Couldn&apos;t load providers.</ErrorNote>}
      {providers.data ? (
        <ProvidersCard key={JSON.stringify(providers.data)} initial={providers.data} />
      ) : (
        <LoadingRows count={3} />
      )}
    </Page>
  );
}

function GatewayCard({ initial }: { initial: GatewaySettings }) {
  const { mutate } = useSWRConfig();
  const [url, setUrl] = useState(initial.url);
  const [newKey, setNewKey] = useState("");
  const [autoFailover, setAutoFailover] = useState(initial.autoFailover);
  const [testNote, setTestNote] = useState("Not tested yet");
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await mutate(keys.gateway, saveGateway({ url, autoFailover, newKey }), { revalidate: false });
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardTitle description="The app server sends every AI request here first, using the gateway key. Leave it empty to use only the providers below.">Gateway</CardTitle>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-4">
        <Field label="Gateway address">
          <Input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://your-gateway-address" />
        </Field>
        <Field label="Gateway key" hint={keyHint(initial.keyLast4)}>
          <Input
            type="password"
            autoComplete="off"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder={initial.keyLast4 ? `••••${initial.keyLast4}` : "Paste the gateway key"}
          />
        </Field>
      </div>
      <SwitchRow
        title="Switch providers automatically when one fails"
        description="If the gateway fails, requests move down the provider list until one answers."
        checked={autoFailover}
        onChange={setAutoFailover}
      />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <StatusNote>{testNote}</StatusNote>
        <Button
          onClick={async () => {
            setTestNote("Testing…");
            setTestNote(await testConnection({ kind: "gateway", url, newKey }));
          }}
        >
          Test connection
        </Button>
        <Button variant="primary" onClick={save} disabled={saving}>
          {saving ? "Saving…" : "Save gateway"}
        </Button>
      </div>
    </Card>
  );
}

function ProvidersCard({ initial }: { initial: Provider[] }) {
  const { mutate } = useSWRConfig();
  const [rows, setRows] = useState<ProviderDraft[]>(initial);
  const [tests, setTests] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [counter, setCounter] = useState(1);

  const update = (id: string, changes: Partial<ProviderDraft>) =>
    setRows((list) => list.map((r) => (r.id === id ? { ...r, ...changes } : r)));

  const move = (index: number, step: number) =>
    setRows((list) => {
      const next = [...list];
      const [row] = next.splice(index, 1);
      next.splice(index + step, 0, row);
      return next;
    });

  const add = () => {
    setRows((list) => [
      ...list,
      { id: `new-${counter}`, name: "", baseUrl: "", keyLast4: null, models: "", enabled: true, lastTest: null },
    ]);
    setCounter((c) => c + 1);
  };

  async function save() {
    setSaving(true);
    try {
      await mutate(keys.providers, saveProviders(rows), { revalidate: false });
    } catch {
      /* the message is shown by ErrorToast */
    } finally {
      setSaving(false);
    }
  }

  const dirty = JSON.stringify(rows) !== JSON.stringify(initial);

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle description="Called directly, in this order, when there is no gateway or the gateway fails. Each needs an address and a key, and must accept the model IDs set in AI tiers.">
          Providers
        </CardTitle>
        <Button onClick={add}>
          <Plus size={16} aria-hidden="true" />
          Add provider
        </Button>
      </div>

      <ol className="flex flex-col">
        {rows.map((row, i) => {
          const role = rows.length > 1 && i === rows.length - 1 ? "Backup" : (ORDER[i] ?? "Later choice");
          const label = row.name || "New provider";
          return (
            <li key={row.id} className="flex flex-col gap-3 border-t border-line py-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-medium">{label}</span>
                <Tag>{role}</Tag>
                {!row.enabled && <Tag tone="warn">Off</Tag>}
                <span className="flex-1" />
                <StatusNote>{tests[row.id] ?? row.lastTest ?? "Not tested yet"}</StatusNote>
                <Button
                  size="sm"
                  onClick={async () => {
                    setTests((t) => ({ ...t, [row.id]: "Testing…" }));
                    const note = await testConnection({ kind: "provider", url: row.baseUrl, id: row.id, newKey: row.newKey });
                    setTests((t) => ({ ...t, [row.id]: note }));
                  }}
                >
                  Test
                </Button>
                <Button size="sm" aria-label={`Move ${label} up`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp size={16} aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  aria-label={`Move ${label} down`}
                  disabled={i === rows.length - 1}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown size={16} aria-hidden="true" />
                </Button>
                <Button
                  size="sm"
                  variant="quiet"
                  aria-label={`Remove ${label}`}
                  onClick={() => setRows((list) => list.filter((r) => r.id !== row.id))}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </Button>
                <Switch label={`Use ${label}`} checked={row.enabled} onChange={(enabled) => update(row.id, { enabled })} />
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4">
                <Field label="Name">
                  <Input value={row.name} onChange={(e) => update(row.id, { name: e.target.value })} placeholder="Provider name" />
                </Field>
                <Field label="Base URL">
                  <Input
                    type="url"
                    value={row.baseUrl}
                    onChange={(e) => update(row.id, { baseUrl: e.target.value })}
                    placeholder="https://provider-address"
                  />
                </Field>
                <Field label="API key" hint={keyHint(row.keyLast4)}>
                  <Input
                    type="password"
                    autoComplete="off"
                    value={row.newKey ?? ""}
                    onChange={(e) => update(row.id, { newKey: e.target.value })}
                    placeholder={row.keyLast4 ? `••••${row.keyLast4}` : "Paste the API key"}
                  />
                </Field>
                <Field label="Models it serves" hint="Model IDs, separated by commas">
                  <Input
                    value={row.models}
                    onChange={(e) => update(row.id, { models: e.target.value })}
                    placeholder="model-id, model-id"
                  />
                </Field>
              </div>
            </li>
          );
        })}
      </ol>

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
        <StatusNote>{dirty ? "Unsaved changes" : ""}</StatusNote>
        <Button onClick={() => setRows(initial)} disabled={!dirty || saving}>
          Discard
        </Button>
        <Button variant="primary" onClick={save} disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save providers"}
        </Button>
      </div>
    </Card>
  );
}
