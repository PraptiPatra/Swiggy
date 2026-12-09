"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createPlan } from "@/lib/db";

const Brief = z
  .object({
    occasion: z.string().trim().min(1).max(40),
    organiserName: z.string().trim().min(1, "Add your name").max(40),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Pick a time"),
    area: z.string().trim().min(2, "Add an area").max(80),
    headcount: z.coerce.number().int().min(2, "At least 2 people").max(20, "Up to 20 people"),
    veg_count: z.coerce.number().int().min(0),
    budget_per_head: z.coerce.number().int().min(100, "At least ₹100").max(5000),
    vibe: z.string().trim().max(80).default(""),
    brief: z.string().trim().max(500).default(""),
    surprise: z.literal("on").optional(),
    honoreeName: z.string().trim().max(40).optional(),
  })
  .refine((b) => b.veg_count <= b.headcount, { path: ["veg_count"], message: "More vegetarians than people" })
  .refine((b) => !b.surprise || !!b.honoreeName, { path: ["honoreeName"], message: "Who is it for?" });

export type BriefState = { errors?: Record<string, string>; values?: Record<string, string> };

export async function createPlanAction(_prev: BriefState, formData: FormData): Promise<BriefState> {
  const values = Object.fromEntries([...formData.entries()].map(([k, v]) => [k, String(v)]));
  const parsed = Brief.safeParse(values);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? "form")] ??= issue.message;
    return { errors, values };
  }
  const { surprise, honoreeName, ...rest } = parsed.data;
  const plan = createPlan({ ...rest, honoreeName: surprise ? honoreeName : undefined });
  redirect(`/plan/${plan.id}`);
}
