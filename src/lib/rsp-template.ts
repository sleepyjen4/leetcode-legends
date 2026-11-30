// RSP (Ravi's Study Program) 2026–27 as weekly to-do lists, following the
// "Leetcode Legends × RSP — Week-by-Week Plan" doc. Weeks run Monday–Sunday;
// promotion deadlines are Tue 5 Jan (Novice), Tue 9 Feb (Intermediate) and
// Tue 23 Feb (Advanced / end of program).

export interface TemplateTask {
  title: string;
  target?: number; // > 1 = a counter
}

export interface TemplateWeek {
  title: string;
  start: string;
  due: string;
  notes?: string;
  easy: number;
  medium: number;
  hard: number;
  tasks: TemplateTask[];
}

const MONDAY_UPDATE: TemplateTask = {
  title: "Monday update posted (spreadsheet + #monday-update)",
};
const MOCKS: TemplateTask = { title: "Mock interview swaps", target: 3 };

export const RSP_TEMPLATE_NAME = "RSP 2026–27";
export const RSP_TEMPLATE_DESCRIPTION =
  "Ravi's Study Program as weekly to-do lists. Tick tasks as you finish them; LeetCode targets and problems tick themselves. Every day still needs 3+ Legends points. Novice by Tue 5 Jan, Intermediate by Tue 9 Feb, Advanced by Tue 23 Feb.";

export const RSP_TEMPLATE: TemplateWeek[] = [
  {
    title: "Week 1 — Kick-off and CTCI",
    start: "2026-11-20",
    due: "2026-11-29",
    notes: "LeetCode on arrays, strings and hashing only.",
    easy: 10,
    medium: 10,
    hard: 0,
    tasks: [
      { title: "Watch Ravi's talk: A Step by Step Guide to Passing Big Tech Interviews" },
      { title: "Watch the RSP Information Session" },
      { title: "CTCI: read the first ~86 pages" },
      { title: "CTCI: memorise the algorithms and data structures table" },
      { title: "CTCI: fill in the behavioural table (p. 32)" },
      { title: "ADM ch. 1–2 (3rd ed: 1–3)" },
      { title: "Create a GitHub account" },
      { title: "Create a LinkedIn account" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 2 — ADM, lists and trees",
    start: "2026-11-30",
    due: "2026-12-06",
    notes: "LeetCode only on topics you've already read.",
    easy: 7,
    medium: 7,
    hard: 0,
    tasks: [
      { title: "ADM ch. 3–5 (3rd ed: 4–7)" },
      { title: "Implement a linked list" },
      { title: "Implement a binary tree" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 3 — Graphs",
    start: "2026-12-07",
    due: "2026-12-13",
    notes: "Weekdays 1 Easy + 1 Medium, weekends 1 Hard a day.",
    easy: 5,
    medium: 5,
    hard: 2,
    tasks: [
      { title: "ADM ch. 6–8 (3rd ed: 8–10)" },
      { title: "Implement a graph with an adjacency list" },
      { title: "Implement DFS (recursive)" },
      { title: "Implement BFS (while loop)" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 4 — Finish ADM, fill the gaps",
    start: "2026-12-14",
    due: "2026-12-20",
    notes: "Gaps come from the data structure table on p. 61 of CTCI.",
    easy: 5,
    medium: 5,
    hard: 2,
    tasks: [
      { title: "ADM ch. 9–10 (3rd ed: 11–13)" },
      { title: "Union-find" },
      { title: "Vector amortised time" },
      { title: "Dijkstra's shortest path" },
      { title: "Bellman-Ford" },
      { title: "Quick select" },
      { title: "Minimum spanning tree" },
      { title: "Balanced BSTs (AVL, red-black)" },
      { title: "Tries" },
      { title: "Bit manipulation" },
      { title: "Singleton and factory design patterns" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 5 — Wrap up theory",
    start: "2026-12-21",
    due: "2026-12-27",
    notes: "Optional break starts Thu 24 Dec — keep light 1 Easy + 1 Medium days.",
    easy: 7,
    medium: 7,
    hard: 0,
    tasks: [
      { title: "CTCI: read all interview-question introductions" },
      { title: "Draft your resume" },
      { title: "Book the Novice promotion call" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 6 — Break and catch-up",
    start: "2026-12-28",
    due: "2027-01-03",
    notes: "Break until Fri 1 Jan.",
    easy: 5,
    medium: 5,
    hard: 2,
    tasks: [
      { title: "Catch up on any unfinished theory" },
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 7 — Novice, start mocks",
    start: "2027-01-04",
    due: "2027-01-10",
    notes: "Novice deadline Tue 5 Jan. From now: 2 Mediums or 1 Hard a day.",
    easy: 0,
    medium: 8,
    hard: 3,
    tasks: [
      { title: "Promoted to Novice (by Tue 5 Jan)" },
      { title: "Pick a personal project" },
      { title: "Behavioural table filled in (dot points)" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 8 — Build the project",
    start: "2027-01-11",
    due: "2027-01-17",
    easy: 0,
    medium: 8,
    hard: 3,
    tasks: [
      { title: "Work on the personal project" },
      { title: "LinkedIn: photo, cover picture, About section" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 9 — Project and GitHub",
    start: "2027-01-18",
    due: "2027-01-24",
    easy: 0,
    medium: 8,
    hard: 3,
    tasks: [
      { title: "Work on the personal project" },
      { title: "All uni assignment code on GitHub" },
      { title: "All project code on GitHub" },
      { title: "LinkedIn: work experience, volunteering, skills" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 10 — Finish project 1 and resume",
    start: "2027-01-25",
    due: "2027-01-31",
    easy: 0,
    medium: 8,
    hard: 3,
    tasks: [
      { title: "Finish project 1" },
      { title: "Finish your resume" },
      { title: "LinkedIn: projects + a photo of you programming in Featured" },
      { title: "Ask someone for a LinkedIn recommendation" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 11 — Book Intermediate",
    start: "2027-02-01",
    due: "2027-02-07",
    notes: "LeetCode counts should be met — spend problems on weak patterns.",
    easy: 0,
    medium: 8,
    hard: 3,
    tasks: [
      { title: "Check the Intermediate list and book the promotion call" },
      { title: "Start project 2 (or work experience)" },
      { title: "Enter a coding competition" },
      { title: "Sign up for community involvement" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 12 — Intermediate and portfolio",
    start: "2027-02-08",
    due: "2027-02-14",
    notes: "Intermediate deadline Tue 9 Feb.",
    easy: 0,
    medium: 0,
    hard: 0,
    tasks: [
      { title: "Promoted to Intermediate (by Tue 9 Feb)" },
      { title: "Portfolio website from a template, on GitHub Pages" },
      { title: "Draft a general FAAMG cover letter" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 13 — Advanced checklist",
    start: "2027-02-15",
    due: "2027-02-21",
    easy: 0,
    medium: 0,
    hard: 0,
    tasks: [
      { title: "Finish project 2 and push it to GitHub" },
      { title: "Update resume and LinkedIn" },
      { title: "Finish the cover letter" },
      { title: "Coding competition done" },
      { title: "Proof of community involvement", target: 3 },
      { title: "Book the Advanced promotion call" },
      MOCKS,
      MONDAY_UPDATE,
    ],
  },
  {
    title: "Week 14 — Advanced",
    start: "2027-02-22",
    due: "2027-02-23",
    notes: "Program ends Tue 23 Feb. BBQ Park Party Thu 25 Feb for finishers.",
    easy: 0,
    medium: 0,
    hard: 0,
    tasks: [{ title: "Promoted to Advanced (by Tue 23 Feb)" }, MONDAY_UPDATE],
  },
];
