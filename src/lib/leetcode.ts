const LEETCODE_GRAPHQL_URL = "https://leetcode.com/graphql";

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
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables: { username, limit } }),
    cache: "no-store",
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

interface ProblemDifficultiesResponse {
  data?: Record<string, { difficulty: string } | null>;
  errors?: unknown;
}

const BROWSER_HEADERS = {
  "Content-Type": "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Referer: "https://leetcode.com/problemset/",
  Origin: "https://leetcode.com",
};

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
