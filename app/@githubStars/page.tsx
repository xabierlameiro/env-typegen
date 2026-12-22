import { GITHUB_URL } from "@/lib/constants";
import { cacheLife } from "next/cache";

function getRepositoryPath(repositoryUrl: string): string {
  const { pathname } = new URL(repositoryUrl);
  const withoutLeadingSlash = pathname.startsWith("/")
    ? pathname.slice(1)
    : pathname;
  return withoutLeadingSlash.endsWith("/")
    ? withoutLeadingSlash.slice(0, -1)
    : withoutLeadingSlash;
}

async function fetchStarCount(): Promise<number> {
  "use cache";
  cacheLife("hours");
  const repositoryPath = getRepositoryPath(GITHUB_URL);
  try {
    const response = await fetch(
      `https://api.github.com/repos/${repositoryPath}`,
      { headers: { Accept: "application/vnd.github.v3+json" } },
    );
    if (!response.ok) return 0;
    const data = (await response.json()) as { stargazers_count: number };
    return data.stargazers_count;
  } catch {
    return 0;
  }
}

export default async function GitHubStarsPage() {
  const stars = await fetchStarCount();
  return (
    <a
      href={GITHUB_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Star dotenv-codegen on GitHub — ${stars} ${stars === 1 ? "star" : "stars"}`}
      className="fixed bottom-6 right-6 z-50 flex items-center gap-1.5 rounded-full border border-[--border] bg-[--background] px-3 py-1.5 text-sm font-medium shadow-md transition-colors hover:bg-[--muted]"
    >
      {/* GitHub mark icon — MIT licensed, github.com/logos */}
      <svg
        aria-hidden="true"
        height="16"
        viewBox="0 0 16 16"
        width="16"
        fill="currentColor"
      >
        <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
      </svg>
      <span>{stars > 0 ? stars.toLocaleString() : "Star"}</span>
    </a>
  );
}
