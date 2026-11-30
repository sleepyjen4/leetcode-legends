"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { dayKey, isDateStr } from "./date";
import { difficultiesFor } from "./scoring";
import { parseProblemSlugs } from "./plans";

function text(formData: FormData, key: string, max = 2000): string {
  return String(formData.get(key) ?? "").trim().slice(0, max);
}

function refresh(planId?: string) {
  revalidatePath("/plans");
  if (planId) revalidatePath(`/plans/${planId}`);
  revalidatePath("/friend/[id]", "page");
}

function backToPlan(planId: string, notice?: string): never {
  const q = new URLSearchParams({ edit: "1" });
  if (notice) q.set("notice", notice);
  redirect(`/plans/${planId}?${q}`);
}

export async function createPlan(formData: FormData) {
  const name = text(formData, "name", 120);
  if (!name) throw new Error("Plan name is required.");
  const plan = await prisma.studyPlan.create({
    data: { name, description: text(formData, "description") || null },
  });
  // Start with everyone on the roster; untick people in the editor.
  if (formData.get("addEveryone") === "on") {
    const friends = await prisma.friend.findMany({ select: { id: true } });
    await prisma.studyPlanMember.createMany({
      data: friends.map((f) => ({ planId: plan.id, friendId: f.id })),
    });
  }
  refresh(plan.id);
  backToPlan(plan.id);
}

export async function updatePlan(planId: string, formData: FormData) {
  const name = text(formData, "name", 120);
  if (!name) backToPlan(planId, "Plan name can't be empty.");
  await prisma.studyPlan.update({
    where: { id: planId },
    data: { name, description: text(formData, "description") || null },
  });
  refresh(planId);
}

export async function deletePlan(planId: string) {
  await prisma.studyPlan.delete({ where: { id: planId } });
  refresh();
  redirect("/plans");
}

export async function setPlanMembers(planId: string, formData: FormData) {
  const ids = formData.getAll("member").map(String);
  await prisma.$transaction([
    prisma.studyPlanMember.deleteMany({
      where: { planId, friendId: { notIn: ids } },
    }),
    prisma.studyPlanMember.createMany({
      data: ids.map((friendId) => ({ planId, friendId })),
      skipDuplicates: true,
    }),
  ]);
  refresh(planId);
}

function readDue(formData: FormData): Date | null {
  const due = text(formData, "dueDate", 10);
  return isDateStr(due) ? dayKey(due) : null;
}

export async function addSection(planId: string, formData: FormData) {
  const title = text(formData, "title", 120);
  if (!title) backToPlan(planId, "Section needs a title.");
  const last = await prisma.studySection.findFirst({
    where: { planId },
    orderBy: { position: "desc" },
  });
  const section = await prisma.studySection.create({
    data: {
      planId,
      title,
      notes: text(formData, "notes") || null,
      dueDate: readDue(formData),
      position: (last?.position ?? -1) + 1,
    },
  });
  const problems = text(formData, "problems", 20000);
  if (problems) await insertProblems(planId, section.id, problems);
  refresh(planId);
}

export async function updateSection(
  planId: string,
  sectionId: string,
  formData: FormData,
) {
  const title = text(formData, "title", 120);
  if (!title) backToPlan(planId, "Section needs a title.");
  await prisma.studySection.update({
    where: { id: sectionId },
    data: {
      title,
      notes: text(formData, "notes") || null,
      dueDate: readDue(formData),
    },
  });
  refresh(planId);
}

export async function moveSection(
  planId: string,
  sectionId: string,
  direction: -1 | 1,
) {
  const sections = await prisma.studySection.findMany({
    where: { planId },
    orderBy: { position: "asc" },
  });
  const i = sections.findIndex((s) => s.id === sectionId);
  const j = i + direction;
  if (i < 0 || j < 0 || j >= sections.length) return;
  [sections[i], sections[j]] = [sections[j], sections[i]];
  await prisma.$transaction(
    sections.map((s, position) =>
      prisma.studySection.update({ where: { id: s.id }, data: { position } }),
    ),
  );
  refresh(planId);
}

export async function deleteSection(planId: string, sectionId: string) {
  await prisma.studySection.delete({ where: { id: sectionId } });
  refresh(planId);
}

async function insertProblems(
  planId: string,
  sectionId: string,
  pasted: string,
): Promise<void> {
  const slugs = parseProblemSlugs(pasted);
  if (slugs.length === 0)
    backToPlan(planId, "Couldn't find any LeetCode problems in that — paste problem URLs or slugs.");

  // Looking up difficulty doubles as validation: unknown slugs come back empty.
  let known: Map<string, string>;
  try {
    known = await difficultiesFor(slugs);
  } catch {
    backToPlan(planId, "Couldn't reach LeetCode to check those problems — try again.");
  }
  const valid = slugs.filter((s) => known.has(s));
  const invalid = slugs.filter((s) => !known.has(s));

  const last = await prisma.studyProblem.findFirst({
    where: { sectionId },
    orderBy: { position: "desc" },
  });
  const start = (last?.position ?? -1) + 1;
  await prisma.studyProblem.createMany({
    data: valid.map((titleSlug, i) => ({
      sectionId,
      titleSlug,
      position: start + i,
    })),
    skipDuplicates: true,
  });

  if (invalid.length > 0) {
    refresh(planId);
    backToPlan(
      planId,
      `Added ${valid.length}. Not found on LeetCode: ${invalid.join(", ")}`,
    );
  }
}

export async function addProblems(
  planId: string,
  sectionId: string,
  formData: FormData,
) {
  await insertProblems(planId, sectionId, text(formData, "problems", 20000));
  refresh(planId);
}

export async function removeProblem(planId: string, problemId: string) {
  await prisma.studyProblem.delete({ where: { id: problemId } });
  refresh(planId);
}
