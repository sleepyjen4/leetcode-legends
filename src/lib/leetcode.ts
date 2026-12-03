const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql";

// LeetCode rejects some requests that don't look like they come from a browser.
const BROWSER_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://leetcode.com/problemset/",
  Origin: "https://leetcode.com",
};

// Friends sync one after another, so one hung request would otherwise stall
// the whole sync until the serverless function itself times out.
const REQUEST_TIMEOUT_MS = 10_000;

export interface RecentAcSubmission {
  titleSlug: string;
  timestamp: string;
}

export async function fetchRecentAcSubmissions(
  username: string,
  limit = 50,
): Promise<RecentAcSubmission[]> {
  const query = `
    query recentAcSubmissions($username: String!, $limit: Int!) {
      recentAcSubmissionList(username: $username, limit: $limit) {
        titleSlug
        timestamp
      }
    }
  `;
  const res = await fetch(LEETCODE_GRAPHQL_URL, {
    method: "POST",
    headers: BROWSER_HEADERS,
    body: JSON.stringify({ query, variables: { username, limit } }),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `LeetCode API returned ${res.status} for user "${username}"`,
    );
  }
  const json = await res.json();
  if (json.errors) {
    throw new Error(
      `LeetCode API error for user "${username}": ${JSON.stringify(json.errors)}`,
    );
  }
  return json.data?.recentAcSubmissionList ?? [];
}

export type ProblemDifficulty = "Easy" | "Medium" | "Hard";

export type SolvedCounts = Record<ProblemDifficulty, number>;

// How many distinct problems of each difficulty the user has ever solved, as
// shown on their LeetCode profile. Re-solving a problem doesn't change it,
// which is what lets the sync tell a new solve from a re-solve.
export async function fetchSolvedCounts(
  username: string,
): Promise<SolvedCounts> {
  const query = `
    query solvedCounts($username: String!) {
      matchedUser(username: $username) {
        submitStats { acSubmissionNum { difficulty count } }
      }
    }
  `;
  const res = await fetch(LEETCODE_GRAPHQL_URL, {
    method: "POST",
    headers: BROWSER_HEADERS,
    body: JSON.stringify({ query, variables: { username } }),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `LeetCode profile query returned ${res.status} for user "${username}"`,
    );
  }
  const json = await res.json();
  const rows: { difficulty: string; count: number }[] | undefined =
    json.data?.matchedUser?.submitStats?.acSubmissionNum;
  if (!rows) {
    throw new Error(
      `LeetCode profile query failed for user "${username}": ${JSON.stringify(json.errors)}`,
    );
  }
  const counts: Partial<SolvedCounts> = {};
  for (const { difficulty, count } of rows) {
    if (
      (difficulty === "Easy" ||
        difficulty === "Medium" ||
        difficulty === "Hard") &&
      Number.isInteger(count)
    ) {
      counts[difficulty] = count;
    }
  }
  if (
    counts.Easy === undefined ||
    counts.Medium === undefined ||
    counts.Hard === undefined
  ) {
    throw new Error(`LeetCode profile query for "${username}" is missing counts`);
  }
  return counts as SolvedCounts;
}

interface ProblemDifficultiesResponse {
  data?: Record<string, { difficulty: string } | null>;
  errors?: unknown;
}

export async function fetchProblemDifficulties(
  titleSlugs: string[],
): Promise<Map<string, ProblemDifficulty>> {
  const difficulties = new Map<string, ProblemDifficulty>();
  if (titleSlugs.length === 0) return difficulties;

  const definitions = titleSlugs
    .map((_, i) => `$slug${i}: String!`)
    .join(", ");
  const questions = titleSlugs
    .map((_, i) => `problem${i}: question(titleSlug: $slug${i}) { difficulty }`)
    .join("\n");
  const query = `query problemDifficulties(${definitions}) { ${questions} }`;
  const variables = Object.fromEntries(
    titleSlugs.map((slug, i) => [`slug${i}`, slug]),
  );

  const res = await fetch(LEETCODE_GRAPHQL_URL, {
    method: "POST",
    headers: BROWSER_HEADERS,
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`LeetCode problems query returned ${res.status}`);
  }

  const json: ProblemDifficultiesResponse = await res.json();

  // GraphQL can return partial data alongside errors, so only fail
  // if we got no data at all.
  if (!json.data) {
    throw new Error(
      `LeetCode problems query failed: ${JSON.stringify(json.errors)}`,
    );
  }

  titleSlugs.forEach((slug, i) => {
    const difficulty = json.data?.[`problem${i}`]?.difficulty;
    if (
      difficulty === "Easy" ||
      difficulty === "Medium" ||
      difficulty === "Hard"
    ) {
      difficulties.set(slug, difficulty);
    } else {
      console.warn(`No valid difficulty for "${slug}", skipping`);
    }
  });

  return difficulties;
}

export const POINTS_BY_DIFFICULTY: Record<string, number> = {
  Easy: 1,
  Medium: 2,
  Hard: 3,
};

export const DAILY_GOAL_POINTS = 3;
export const DEBT_PER_MISSED_DAY = 5;

export function leetcodeProblemUrl(titleSlug: string): string {
  return `https://leetcode.com/problems/${titleSlug}/`;
}

export function slugToTitle(titleSlug: string): string {
  return titleSlug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
