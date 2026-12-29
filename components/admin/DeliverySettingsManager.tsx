"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Plus, Save, Trash2, Truck } from "lucide-react";
import { api } from "@/lib/api";
import { errorMessage } from "@/components/admin/admin-utils";
import type { DeliveryOption } from "@/lib/types";

export default function DeliverySettingsManager() {
  const [options, setOptions] = useState<DeliveryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    api.get<{ options: DeliveryOption[] }>("/api/admin/delivery-options")
      .then(({ options: savedOptions }) => setOptions(savedOptions))
      .catch((nextError) => setError(errorMessage(nextError, "Could not load delivery options")))
      .finally(() => setLoading(false));
  }, []);

  function updateOption(id: string, changes: Partial<DeliveryOption>) {
    setOptions((current) => current.map((option) => option.id === id ? { ...option, ...changes } : option));
    setMessage("");
  }

  function addOption() {
    setOptions((current) => [
      ...current,
      {
        id: `delivery-${crypto.randomUUID()}`,
        label: "",
        fee: 0,
        type: "delivery",
        active: true,
      },
    ]);
    setMessage("");
  }

  function removeOption(option: DeliveryOption) {
    if (!window.confirm(`Remove "${option.label || "this option"}"? Existing orders will keep their saved delivery details.`)) return;
    setOptions((current) => current.filter((item) => item.id !== option.id));
    setMessage("");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await api.put<{ options: DeliveryOption[] }>("/api/admin/delivery-options", { options });
      setOptions(saved.options);
      setMessage("Delivery options saved. Checkout will update automatically within a few seconds.");
    } catch (nextError) {
      setError(errorMessage(nextError, "Could not save delivery options"));
    } finally {
      setSaving(false);
    }
  }

  const hasActiveOption = options.some((option) => option.active);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex items-start gap-4">
        <div className="rounded-xl bg-[#079326] p-3 text-white"><Truck aria-hidden="true" /></div>
        <div>
          <h1 className="text-3xl font-bold text-slate-950">Delivery & pickup options</h1>
          <p className="mt-2 max-w-3xl leading-6 text-slate-600">Edit the names, parcel prices and availability shown during checkout. Changes reach open checkout pages within a few seconds. Existing orders keep their saved delivery details and totals.</p>
        </div>
      </div>

      {error && <p role="alert" className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">{error}</p>}
      {message && <p role="status" className="mt-6 rounded-lg border border-[#079326] bg-white p-4 text-[#079326]">{message}</p>}

      <form onSubmit={save} className="mt-6 space-y-5">
        <section className="space-y-4">
          {loading ? (
            <p role="status" className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">Loading delivery options…</p>
          ) : options.length === 0 ? (
            <p className="rounded-xl border border-slate-200 bg-white p-6 text-slate-600">No delivery options yet. Add one to make checkout available.</p>
          ) : options.map((option, index) => (
            <article key={option.id} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">Option {index + 1}</p>
                  <h2 className="mt-1 text-lg font-bold text-slate-950">{option.label || "New option"}</h2>
                </div>
                <button type="button" onClick={() => removeOption(option)} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-700 transition hover:border-red-300 hover:bg-red-50 hover:text-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008EFE]">
                  <Trash2 size={16} aria-hidden="true" />Remove
                </button>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-sm font-semibold text-slate-700">
                  Display name
                  <input required maxLength={80} value={option.label} onChange={(event) => updateOption(option.id, { label: event.target.value })} className="input-field mt-2" placeholder="e.g. Nairobi" />
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Option type
                  <select value={option.type} onChange={(event) => updateOption(option.id, { type: event.target.value as DeliveryOption["type"] })} className="input-field mt-2">
                    <option value="pickup">Pickup</option>
                    <option value="delivery">Delivery</option>
                  </select>
                </label>
                <label className="text-sm font-semibold text-slate-700">
                  Parcel fee (KES)
                  <input required type="number" min={0} max={100000} step={1} value={option.fee} onChange={(event) => updateOption(option.id, { fee: Number(event.target.value) })} className="input-field mt-2" />
                </label>
              </div>
              <label className="mt-4 inline-flex min-h-11 cursor-pointer items-center gap-3 rounded-lg bg-slate-50 px-3 text-sm font-medium text-slate-700">
                <input type="checkbox" checked={option.active} onChange={(event) => updateOption(option.id, { active: event.target.checked })} className="h-4 w-4 accent-[#079326]" />
                Show this option at checkout
              </label>
            </article>
          ))}
        </section>

        {!hasActiveOption && !loading && <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">At least one option must be active for customers to place orders.</p>}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
          <button type="button" onClick={addOption} disabled={loading || options.length >= 20} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 font-semibold text-slate-800 transition hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008EFE] disabled:cursor-not-allowed disabled:opacity-50">
            <Plus size={18} aria-hidden="true" />Add option
          </button>
          <button type="submit" disabled={loading || saving || !hasActiveOption} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#079326] px-6 font-semibold text-slate-950 transition hover:bg-[#008EFE] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#008EFE] disabled:cursor-not-allowed disabled:opacity-50">
            <Save size={18} aria-hidden="true" />{saving ? "Saving…" : "Save delivery options"}
          </button>
        </div>
      </form>
    </main>
  );
}
