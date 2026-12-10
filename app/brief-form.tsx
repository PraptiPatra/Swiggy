"use client";

import { useActionState, useState } from "react";
import { createPlanAction, type BriefState } from "./actions";

const PRESETS = [
  { occasion: "Birthday", vibe: "chill dinner, cake is a must", live: true },
  { occasion: "Farewell", vibe: "big group dinner, speeches, photos", live: false },
  { occasion: "Fest night", vibe: "pre-fest hangout, snacks and music", live: false },
];

const HERO = {
  organiserName: "Aarav",
  honoreeName: "Riya",
  area: "Koramangala",
  headcount: "8",
  veg_count: "3",
  budget_per_head: "600",
  time: "20:00",
  brief: "Riya's 21st, 8 of us, Koramangala, chill dinner, cake is a must. Balloons, candles and a banner.",
};

export function BriefForm({ defaultDate }: { defaultDate: string }) {
  const [state, action, pending] = useActionState<BriefState, FormData>(createPlanAction, {});
  const v = state.values ?? {};
  const e = state.errors ?? {};
  const [preset, setPreset] = useState(PRESETS[0]);
  const [surprise, setSurprise] = useState(v.surprise ? v.surprise === "on" : true);

  return (
    <form action={action} className="mt-6 space-y-5">
      <div>
        <Label>Occasion</Label>
        <div className="mt-2 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.occasion}
              type="button"
              onClick={() => setPreset(p)}
              className={`rounded-full border px-3 py-1.5 text-sm ${
                preset.occasion === p.occasion
                  ? "border-orange-500 bg-orange-50 font-semibold text-orange-700"
                  : "border-zinc-200 text-zinc-600"
              }`}
            >
              {p.occasion}
              {!p.live && <span className="ml-1 text-xs text-zinc-400">same engine</span>}
            </button>
          ))}
        </div>
        <input type="hidden" name="occasion" value={preset.occasion} />
      </div>

      <Field label="Your name" name="organiserName" defaultValue={v.organiserName ?? HERO.organiserName} error={e.organiserName} />

      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" name="date" type="date" defaultValue={v.date ?? defaultDate} error={e.date} />
        <Field label="Time" name="time" type="time" defaultValue={v.time ?? HERO.time} error={e.time} />
      </div>

      <Field label="Area" name="area" defaultValue={v.area ?? HERO.area} error={e.area} hint="Near which saved Swiggy address?" />

      <div className="grid grid-cols-3 gap-3">
        <Field label="People" name="headcount" type="number" inputMode="numeric" defaultValue={v.headcount ?? HERO.headcount} error={e.headcount} />
        <Field label="Veg" name="veg_count" type="number" inputMode="numeric" defaultValue={v.veg_count ?? HERO.veg_count} error={e.veg_count} />
        <Field label="₹ / head" name="budget_per_head" type="number" inputMode="numeric" defaultValue={v.budget_per_head ?? HERO.budget_per_head} error={e.budget_per_head} />
      </div>

      <Field key={preset.occasion} label="Vibe" name="vibe" defaultValue={v.vibe ?? preset.vibe} error={e.vibe} />

      <div>
        <Label htmlFor="brief">Anything else?</Label>
        <textarea
          id="brief"
          name="brief"
          rows={3}
          defaultValue={v.brief ?? HERO.brief}
          className="mt-1.5 w-full rounded-xl border border-zinc-200 px-3 py-2.5 text-[15px] outline-none focus:border-orange-500"
        />
      </div>

      <div className="rounded-2xl border border-zinc-200 p-4">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="font-semibold">Surprise mode</span>
            <span className="block text-sm text-zinc-500">Hide the plan from them, and they pay nothing.</span>
          </span>
          <input
            type="checkbox"
            name="surprise"
            checked={surprise}
            onChange={(ev) => setSurprise(ev.target.checked)}
            className="h-5 w-5 accent-orange-500"
          />
        </label>
        {surprise && (
          <div className="mt-3">
            <Field label="Who's it for?" name="honoreeName" defaultValue={v.honoreeName ?? HERO.honoreeName} error={e.honoreeName} />
          </div>
        )}
      </div>

      {e.form && <p className="text-sm text-red-600">{e.form}</p>}

      <button
        type="submit"
        disabled={pending}
        className="w-full rounded-xl bg-orange-500 py-3.5 text-base font-semibold text-white hover:bg-orange-600 disabled:opacity-60"
      >
        {pending ? "Creating plan…" : "Plan it"}
      </button>
    </form>
  );
}

function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-zinc-700">
      {children}
    </label>
  );
}

function Field({
  label, name, error, hint, ...input
}: { label: string; name: string; error?: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div>
      <Label htmlFor={name}>{label}</Label>
      <input
        id={name}
        name={name}
        {...input}
        className={`mt-1.5 w-full rounded-xl border px-3 py-2.5 text-[15px] outline-none focus:border-orange-500 ${
          error ? "border-red-400" : "border-zinc-200"
        }`}
      />
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint && <p className="mt-1 text-xs text-zinc-500">{hint}</p>}
    </div>
  );
}
