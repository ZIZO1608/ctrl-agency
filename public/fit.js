/* Can the team take one more client? Hours of work against hours of people. Used by the page and by the tests, so it knows nothing about the screen. */
export const SKILL = { reels: "editor", posts: "designer", stories: "designer", shoots: "photographer" }, JOBSQ = ["editor", "designer", "photographer"];
/* pieces a month → hours for each job. Stories are counted per week */
export const need = (x, h) => ({ editor: (x.reels || 0) * h.reel, designer: (x.posts || 0) * h.post + (x.stories || 0) * 4.33 * h.story, photographer: (x.shoots || 0) * h.shoot });
/* Someone who films and edits has one day, not two. So each group of jobs is checked together: all its work must fit in the time of everyone who does any of it */
export function load(hours, people, cap, want = hours) {
  // only what the new client asks for is judged: editors who are full already say nothing about a client who wants posts. Jobs belong together only through a person who does both
  const tied = (jobs) => { const s = new Set([jobs[0]]); for (let k = 0; k < jobs.length; k++) for (const p of people) { const l = p.jobs.filter((j) => jobs.includes(j)); if (l.some((j) => s.has(j))) for (const j of l) s.add(j); } return s.size === jobs.length; };
  let worst = { part: 0, jobs: [], need: 0, have: 0 };
  for (let m = 1; m < 8; m++) {
    const jobs = JOBSQ.filter((_, i) => m & (1 << i)), n = jobs.reduce((a, j) => a + hours[j], 0), have = people.filter((p) => p.jobs.some((j) => jobs.includes(j))).length * cap;
    if (n <= 0 || !jobs.some((j) => want[j] > 0) || (!have && jobs.length > 1) || !tied(jobs)) continue; const part = have ? n / have : Infinity; if (part > worst.part) worst = { part, jobs, need: n, have };
  }
  return worst;
}
export function fit(d, x) {
  // a job nobody here has can't be measured: it is said, and left out of the sum
  const has = (j) => d.people.some((p) => p.jobs.includes(j)), want = need(x, d.hours), now = need(d.now, d.hours), none = JOBSQ.filter((j) => !has(j) && want[j] > 0), only = (h) => Object.fromEntries(JOBSQ.map((j) => [j, has(j) ? h[j] : 0]));
  const sum = (y) => { const w = only(need(y, d.hours)), n = only(now); return Object.fromEntries(JOBSQ.map((j) => [j, n[j] + w[j]])); }, w = load(sum(x), d.people, d.cap, only(want)), before = load(only(now), d.people, d.cap, only(want)), asked = JOBSQ.some((j) => want[j] > 0);
  const say = !asked ? "ask" : none.length === JOBSQ.filter((j) => want[j] > 0).length ? "unknown" : w.part > 1.0001 ? "no" : w.part > 0.85 ? "tight" : "yes";
  // when it doesn't fit: how much of the same mix would
  let part = null; if (say === "no" && before.part < 1) for (let k = 9; k > 0 && !part; k--) { const y = Object.fromEntries(Object.entries(x).map(([a, n]) => [a, Math.floor((n * k) / 10)])); if (Object.values(y).some(Boolean) && load(sum(y), d.people, d.cap, only(want)).part <= 1) part = y; }
  return { say, worst: w, before, want, now, none, less: part, hours: JOBSQ.reduce((a, j) => a + want[j], 0) };
}
