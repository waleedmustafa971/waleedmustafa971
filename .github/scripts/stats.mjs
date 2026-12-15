// Builds generated/overview-{light,dark}.svg and generated/languages-{light,dark}.svg
// from the GitHub GraphQL API. Uses STATS_TOKEN if set (includes private repos),
// otherwise GITHUB_TOKEN (public repos only).
import { mkdirSync, writeFileSync } from "node:fs";

const USER = process.env.STATS_USER || "waleedmustafa971";
const TOKEN = process.env.STATS_TOKEN || process.env.GITHUB_TOKEN;
if (!TOKEN) throw new Error("Set STATS_TOKEN or GITHUB_TOKEN");

// Repos that are copies of other people's code; they would skew the language numbers.
const EXCLUDE = new Set([
  "llama.cpp", "Twitter-algorithm", "Telegram", "Prompt-Engineering-Guide",
  "LatentSync", "chatgpt-vscode", "awesome-chatgpt-prompts", "awesome-claude-code",
  "whatsapp-web-cloneUI-main", "Webhooks-for-WhatsApp-cloud-API-master",
]);
const SKIP_LANGS = new Set(["Jupyter Notebook", "Batchfile", "Procfile", "Dockerfile", "Makefile"]);

async function gql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (body.errors) throw new Error(JSON.stringify(body.errors));
  return body.data;
}

const REPOS = `query($login:String!, $after:String) {
  user(login:$login) {
    repositories(first:100, after:$after, ownerAffiliations:OWNER, isFork:false) {
      pageInfo { hasNextPage endCursor }
      nodes {
        name stargazerCount
        languages(first:10, orderBy:{field:SIZE, direction:DESC}) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const CONTRIB = `query($login:String!) {
  user(login:$login) {
    name
    followers { totalCount }
    pullRequests { totalCount }
    contributionsCollection {
      totalCommitContributions restrictedContributionsCount
      contributionCalendar { totalContributions }
    }
    repositoriesContributedTo(first:1, contributionTypes:[COMMIT, PULL_REQUEST, ISSUE]) { totalCount }
  }
}`;

const repos = [];
let after = null;
do {
  const d = await gql(REPOS, { login: USER, after });
  repos.push(...d.user.repositories.nodes);
  after = d.user.repositories.pageInfo.hasNextPage ? d.user.repositories.pageInfo.endCursor : null;
} while (after);

const own = repos.filter((r) => !EXCLUDE.has(r.name));
const c = (await gql(CONTRIB, { login: USER })).user;

const langs = new Map();
for (const r of own) {
  for (const e of r.languages.edges) {
    if (SKIP_LANGS.has(e.node.name)) continue;
    const cur = langs.get(e.node.name) || { size: 0, color: e.node.color || "#8b949e" };
    cur.size += e.size;
    langs.set(e.node.name, cur);
  }
}
const total = [...langs.values()].reduce((a, b) => a + b.size, 0) || 1;
const top = [...langs.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 8)
  .map(([name, v]) => ({ name, color: v.color, pct: (v.size / total) * 100 }));

const stats = [
  ["Contributions this year", c.contributionsCollection.contributionCalendar.totalContributions],
  ["Commits this year", c.contributionsCollection.totalCommitContributions + c.contributionsCollection.restrictedContributionsCount],
  ["Repositories", own.length],
  ["Pull requests", c.pullRequests.totalCount],
  ["Stars", own.reduce((a, r) => a + r.stargazerCount, 0)],
  ["Followers", c.followers.totalCount],
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => n.toLocaleString("en-US");
const THEMES = {
  light: { title: "#1f2328", text: "#424a53", muted: "#656d76", border: "#d0d7de" },
  dark: { title: "#e6edf3", text: "#c9d1d9", muted: "#8b949e", border: "#30363d" },
};
const FONT = `font-family="'Segoe UI', -apple-system, Helvetica, Arial, sans-serif"`;

function card(w, h, t, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT}>
<rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="6" fill="none" stroke="${t.border}"/>
<text x="20" y="32" font-size="16" font-weight="600" fill="${t.title}">${esc(title)}</text>
${body}
</svg>
`;
}

function overview(t) {
  const rows = stats.map(([label, value], i) => {
    const y = 64 + i * 24;
    return `<text x="20" y="${y}" font-size="13" fill="${t.text}">${esc(label)}</text>` +
      `<text x="340" y="${y}" font-size="13" font-weight="600" fill="${t.title}" text-anchor="end">${fmt(value)}</text>`;
  }).join("\n");
  return card(360, 64 + stats.length * 24, t, `${c.name || USER}'s GitHub stats`, rows);
}

function languages(t) {
  const w = 360, barW = w - 40;
  const topSum = top.reduce((a, l) => a + l.pct, 0) || 1;
  let x = 20;
  const bar = top.map((l) => {
    const seg = Math.max((l.pct / topSum) * barW, 2);
    const r = `<rect x="${x.toFixed(2)}" y="48" width="${seg.toFixed(2)}" height="8" fill="${l.color}"/>`;
    x += seg;
    return r;
  }).join("");
  const list = top.map((l, i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const lx = 20 + col * 170, ly = 82 + row * 24;
    return `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${l.color}"/>` +
      `<text x="${lx + 16}" y="${ly}" font-size="13" fill="${t.text}">${esc(l.name)} <tspan fill="${t.muted}">${l.pct.toFixed(1)}%</tspan></text>`;
  }).join("\n");
  const h = Math.max(82 + Math.ceil(top.length / 2) * 24 - 6, 64 + stats.length * 24);
  return card(w, h, t, "Most used languages",
    `<clipPath id="bar"><rect x="20" y="48" width="${barW}" height="8" rx="4"/></clipPath><g clip-path="url(#bar)">${bar}</g>\n${list}`);
}

mkdirSync("generated", { recursive: true });
for (const [mode, t] of Object.entries(THEMES)) {
  writeFileSync(`generated/overview-${mode}.svg`, overview(t));
  writeFileSync(`generated/languages-${mode}.svg`, languages(t));
}
console.log(`repos: ${own.length}, languages: ${top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ")}`);
