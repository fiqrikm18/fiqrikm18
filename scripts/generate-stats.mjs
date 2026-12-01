import { mkdir, writeFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";

const username = "fiqrikm18";
const token = process.env.GITHUB_TOKEN;
const headers = {
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
};

async function github(path) {
  const response = await fetch(`https://api.github.com${path}`, { headers });
  if (!response.ok) throw new Error(`GitHub API ${response.status}: ${await response.text()}`);
  return response.json();
}

const repositories = [];
for (let page = 1; ; page += 1) {
  const batch = await github(`/users/${username}/repos?type=owner&per_page=100&page=${page}`);
  repositories.push(...batch);
  if (batch.length < 100) break;
}
const ownedRepos = repositories.filter((repo) => !repo.fork && !repo.archived);
const languageMaps = await Promise.all(ownedRepos.map(async (repo) => {
  try { return await github(`/repos/${username}/${repo.name}/languages`); }
  catch (error) { console.warn(`Skipping ${repo.name}: ${error.message}`); return {}; }
}));

const totals = new Map();
for (const map of languageMaps) {
  for (const [name, bytes] of Object.entries(map)) totals.set(name, (totals.get(name) ?? 0) + bytes);
}
const ranked = [...totals.entries()].sort((a, b) => b[1] - a[1]);
const totalBytes = ranked.reduce((sum, [, bytes]) => sum + bytes, 0);
const stars = ownedRepos.reduce((sum, repo) => sum + repo.stargazers_count, 0);
const forks = ownedRepos.reduce((sum, repo) => sum + repo.forks_count, 0);
const palette = ["#58a6ff", "#3fb950", "#d2a8ff", "#f0883e", "#a5d6ff", "#ff7b72", "#79c0ff", "#d29922"];
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&apos;" })[c]);

const statsSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="165" viewBox="0 0 495 165">
  <rect x="0.5" y="0.5" width="494" height="164" rx="8" fill="#0d1117" stroke="#30363d"/>
  <text x="24" y="31" fill="#58a6ff" font-family="Segoe UI,Arial,sans-serif" font-size="16" font-weight="600">GitHub Statistics</text>
  <g font-family="Segoe UI,Arial,sans-serif" fill="#c9d1d9">
    <text x="24" y="68" font-size="12" fill="#8b949e">Public repositories</text><text x="24" y="91" font-size="20" font-weight="600">${ownedRepos.length}</text>
    <text x="260" y="68" font-size="12" fill="#8b949e">Stars earned</text><text x="260" y="91" font-size="20" font-weight="600">${stars}</text>
    <text x="24" y="125" font-size="12" fill="#8b949e">Forks</text><text x="24" y="148" font-size="20" font-weight="600">${forks}</text>
    <text x="260" y="125" font-size="12" fill="#8b949e">Languages used</text><text x="260" y="148" font-size="20" font-weight="600">${ranked.length}</text>
  </g>
</svg>`;

const top = ranked.slice(0, 8);
let cursorX = 24;
const bars = top.map(([name, bytes], index) => {
  const width = totalBytes ? (bytes / totalBytes) * 447 : 0;
  const rect = `<rect x="${cursorX}" y="55" width="${Math.max(width, 0)}" height="9" fill="${palette[index % palette.length]}"/>`;
  cursorX += width;
  return rect;
}).join("");
const legend = top.map(([name, bytes], index) => {
  const col = index % 2;
  const row = Math.floor(index / 2);
  const x = 24 + col * 235;
  const y = 91 + row * 17;
  const pct = totalBytes ? ((bytes / totalBytes) * 100).toFixed(1) : "0.0";
  return `<circle cx="${x + 4}" cy="${y - 4}" r="4" fill="${palette[index % palette.length]}"/><text x="${x + 14}" y="${y}" fill="#c9d1d9" font-family="Segoe UI,Arial,sans-serif" font-size="11">${esc(name)}</text><text x="${x + 205}" y="${y}" text-anchor="end" fill="#8b949e" font-family="Segoe UI,Arial,sans-serif" font-size="11">${pct}%</text>`;
}).join("");
const languagesSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="495" height="165" viewBox="0 0 495 165">
  <rect x="0.5" y="0.5" width="494" height="164" rx="8" fill="#0d1117" stroke="#30363d"/>
  <text x="24" y="31" fill="#58a6ff" font-family="Segoe UI,Arial,sans-serif" font-size="16" font-weight="600">Top Languages</text>
  <rect x="24" y="55" width="447" height="9" rx="4" fill="#21262d"/>${bars}
  ${legend || '<text x="24" y="100" fill="#8b949e" font-family="Segoe UI,Arial,sans-serif" font-size="12">No language data available yet.</text>'}
</svg>`;

await mkdir("assets", { recursive: true });
for (const [name, svg] of [["github-stats", statsSvg], ["top-langs", languagesSvg]]) {
  await writeFile(`assets/${name}.svg`, svg + "\n");
  const png = new Resvg(svg, { fitTo: { mode: "original" } }).render().asPng();
  await writeFile(`assets/${name}.png`, png);
}
console.log(`Generated SVG and PNG stats for ${username}: ${ownedRepos.length} repositories, ${ranked.length} languages.`);
