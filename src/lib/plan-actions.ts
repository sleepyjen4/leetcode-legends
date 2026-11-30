"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import { dayKey, isDateStr } from "./date";
import { difficultiesFor } from "./scoring";
import { parseProblemSlugs } from "./plans";
import {
  RSP_TEMPLATE,
  RSP_TEMPLATE_DESCRIPTION,
  RSP_TEMPLATE_NAME,
} from "./rsp-template";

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

function readDate(formData: FormData, key: string): Date | null {
  const value = text(formData, key, 10);
  return isDateStr(value) ? dayKey(value) : null;
}

function readCount(formData: FormData, key: string, max = 200): number {
  const n = Math.floor(Number(formData.get(key) ?? 0));
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : 0;
}

function readSectionFields(formData: FormData) {
  return {
    notes: text(formData, "notes") || null,
    startDate: readDate(formData, "startDate"),
    dueDate: readDate(formData, "dueDate"),
    targetEasy: readCount(formData, "targetEasy"),
    targetMedium: readCount(formData, "targetMedium"),
    targetHard: readCount(formData, "targetHard"),
  };
}

function parseTaskLines(pasted: string) {
  // One task per line; "Mock interview swaps x3" makes a counter of 3.
  return pasted
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\[ ?\])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 50)
    .map((line) => {
      const m = line.match(/^(.*?)\s*[x×]\s*(\d{1,3})$/i);
      return m && Number(m[2]) > 1
        ? { title: m[1].slice(0, 160), target: Number(m[2]) }
        : { title: line.slice(0, 160), target: 1 };
    });
}

async function insertTasks(sectionId: string, pasted: string) {
  const tasks = parseTaskLines(pasted);
  if (tasks.length === 0) return;
  const last = await prisma.studyTask.findFirst({
    where: { sectionId },
    orderBy: { position: "desc" },
  });
  const start = (last?.position ?? -1) + 1;
  await prisma.studyTask.createMany({
    data: tasks.map((t, i) => ({ sectionId, ...t, position: start + i })),
  });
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
      ...readSectionFields(formData),
      position: (last?.position ?? -1) + 1,
    },
  });
  await insertTasks(section.id, text(formData, "tasks", 20000));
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
    data: { title, ...readSectionFields(formData) },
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

export async function addTasks(
  planId: string,
  sectionId: string,
  formData: FormData,
) {
  await insertTasks(sectionId, text(formData, "tasks", 20000));
  refresh(planId);
}

export async function removeTask(planId: string, taskId: string) {
  await prisma.studyTask.delete({ where: { id: taskId } });
  refresh(planId);
}

// Sets how much of a task someone has done (0 = not done). Checkbox tasks
// toggle between 0 and 1; counters step up and down.
export async function setTaskCount(
  planId: string,
  taskId: string,
  friendId: string,
  count: number,
) {
  const task = await prisma.studyTask.findUnique({ where: { id: taskId } });
  if (!task) return;
  const value = Math.min(Math.max(Math.floor(count), 0), task.target);
  if (value === 0) {
    await prisma.studyTaskProgress.deleteMany({ where: { taskId, friendId } });
  } else {
    await prisma.studyTaskProgress.upsert({
      where: { taskId_friendId: { taskId, friendId } },
      update: { count: value },
      create: { taskId, friendId, count: value },
    });
  }
  refresh(planId);
  revalidatePath("/");
}

export async function createRspPlan(formData: FormData) {
  const plan = await prisma.studyPlan.create({
    data: { name: RSP_TEMPLATE_NAME, description: RSP_TEMPLATE_DESCRIPTION },
  });
  for (const [position, week] of RSP_TEMPLATE.entries()) {
    await prisma.studySection.create({
      data: {
        planId: plan.id,
        position,
        title: week.title,
        notes: week.notes ?? null,
        startDate: dayKey(week.start),
        dueDate: dayKey(week.due),
        targetEasy: week.easy,
        targetMedium: week.medium,
        targetHard: week.hard,
        tasks: {
          create: week.tasks.map((t, i) => ({
            title: t.title,
            target: t.target ?? 1,
            position: i,
          })),
        },
      },
    });
  }
  if (formData.get("addEveryone") === "on") {
    const friends = await prisma.friend.findMany({ select: { id: true } });
    await prisma.studyPlanMember.createMany({
      data: friends.map((f) => ({ planId: plan.id, friendId: f.id })),
    });
  }
  refresh(plan.id);
  redirect(`/plans/${plan.id}`);
}
