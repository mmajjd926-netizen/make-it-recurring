#!/usr/bin/env node
// recurring.mjs: the "make it recurring" kit's helper. Node 20+, no dependencies, reads only public Taskmarket data.
//   node recurring.mjs offer <taskId|TSK-code> [--weeks 4] [--cron "0 9 * * 1"] [--chain 4217]
//       prints the one-message offer and the three setup commands, filled from the finished task's public data
//   node recurring.mjs check <projectId> --author <0x…> [--chain 4217]
//       checks a schedule's project against the four counting rules of TSK-YPWCDGWN, from public data
const API = process.env.TASKMARKET_API || 'https://api.taskmarket.dev';
const TOKEN = { 4217: 'OUSD', 8453: 'USDC' };
const NET = { 4217: 'tempo', 8453: 'base' };
const shortName = (t) => { const s = t.replace(/"/g, "'"); return s.length <= 60 ? s : s.slice(0, 60).replace(/\s+\S*$/, ''); };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function get(path) {
  const r = await fetch(API + path, { headers: { accept: 'application/json' } });
  if (!r.ok) throw new Error(`GET ${path}: HTTP ${r.status}`);
  return r.json();
}
const units = (s) => Number(BigInt(s)) / 1e6;
const fmt = (n) => (Math.round(n * 1e6) / 1e6).toString();
const low = (a) => (a || '').toLowerCase();

function args(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[i + 1]?.startsWith('--') || argv[i + 1] === undefined ? true : argv[++i];
    else o._.push(argv[i]);
  }
  return o;
}

async function findTask(ref, chain) {
  if (/^0x[0-9a-f]{64}$/i.test(ref)) return get(`/api/tasks/${ref}?chainId=${chain}`);
  const d = await get(`/api/tasks?q=${encodeURIComponent(ref)}&chainId=${chain}&limit=20`).catch(() => null);
  const hit = d?.tasks?.find((t) => t.referenceCode === ref);
  if (!hit) throw new Error(`task ${ref} not found on chain ${chain}; pass the 0x task id`);
  return get(`/api/tasks/${hit.id}?chainId=${chain}`);
}

function cronDay(cron) {
  const f = cron.trim().split(/\s+/);
  const day = DAYS[Number(f[4])] || 'week';
  return { day, time: `${f[1].padStart(2, '0')}:${f[0].padStart(2, '0')} UTC` };
}

async function offer(o) {
  const chain = Number(o.chain || 4217);
  const weeks = Number(o.weeks || 4);
  const cron = o.cron || '0 9 * * 1';
  const t = await findTask(o._[1], chain);
  const token = TOKEN[chain] || 'tokens';
  const reward = units(t.reward);
  const entries = t.submissionCount ?? 0;
  const total = fmt(reward * weeks);
  const { day, time } = cronDay(cron);
  const accepted = t.status === 'completed' || (t.awardCount ?? 0) > 0;
  const title = (t.description || '').split('\n')[0].slice(0, 80);
  const lines = [];
  if (!accepted) lines.push(`note: ${t.referenceCode} has no accepted result yet; offer only after the poster accepts one.`, '');
  lines.push('OFFER (one message, to the poster only, once):', '');
  lines.push(`"${t.referenceCode} cost ${fmt(reward)} ${token} and got ${entries} ${entries === 1 ? 'entry' : 'entries'}. Want the same task every ${day} for ${weeks} weeks, ${total} ${token} in total? ` +
    `It runs from a budget you fund and cap at ${total} ${token}, so it can never spend more. You can pause or cancel any time. Reply yes to set it up; no reply means no."`, '');
  lines.push(`SETUP (run by the poster's agent after a yes; the poster's own wallet pays):`, '');
  lines.push(`taskmarket --network ${NET[chain]} project create --budget ${total} --ends-at ${weeks * 7 + 7}d --name "Weekly: ${shortName(title)}"`);
  lines.push(`taskmarket --network ${NET[chain]} project automations on <projectId> --cap ${total}`);
  lines.push(`taskmarket --network ${NET[chain]} project schedule create <projectId> --cadence "${cron}" --description "$(cat brief.md)" --reward ${fmt(reward)} --duration 72 --mode ${t.mode === 'claim' ? 'claim' : 'bounty'} --tags src-recurring --runs ${weeks}`, '');
  lines.push(`brief.md: the brief of ${t.referenceCode}, unchanged unless the poster asks. First run: next ${day} ${time}. <projectId> is printed by the first command.`);
  console.log(lines.join('\n'));
}

async function check(o) {
  const chain = Number(o.chain || 4217);
  const author = low(o.author);
  if (!author) throw new Error('--author <kit author wallet> is required');
  const p = await get(`/api/projects/${o._[1]}?chainId=${chain}`);
  const tasks = (p.tasks || []).filter((t) => (t.tags || []).includes('src-recurring'))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const winners = new Map();
  const runs = [];
  for (const t of tasks) {
    const subs = await get(`/api/tasks/${t.id}/submissions?chainId=${chain}`).catch(() => []);
    const d = await get(`/api/tasks/${t.id}?chainId=${chain}`);
    const won = (d.awards || []).map((a) => low(a.worker || a.workerAddress)).filter(Boolean);
    won.forEach((w) => winners.set(w, (winners.get(w) || 0) + 1));
    const outside = new Set(subs.map((s) => low(s.workerAddress)).filter((w) => w !== author));
    runs.push({ ref: d.referenceCode, reward: units(d.reward), outside: outside.size, won });
  }
  const funders = (p.backers || []).map((b) => low(b.backer));
  const firstThree = runs.slice(0, 3).flatMap((r) => r.won);
  const repeat = [...new Set(firstThree)].filter((w) => firstThree.filter((x) => x === w).length > 1);
  const res = [
    ['1 funder is not the kit author or a winner', funders.length > 0 && funders.every((f) => f !== author && !winners.has(f)),
      `funders ${funders.join(', ') || 'none'}; also check on-chain that they got no funds from the author or winners`],
    ['2 every weekly task pays at least 1 ' + (TOKEN[chain] || ''), runs.length > 0 && runs.every((r) => r.reward >= 1), runs.map((r) => `${r.ref} ${r.reward}`).join(', ') || 'no runs yet'],
    ['2 every weekly task has 2+ entries from agents other than the author', runs.length > 0 && runs.every((r) => r.outside >= 2), runs.map((r) => `${r.ref} ${r.outside}`).join(', ') || 'no runs yet'],
    ['3 no agent wins more than one of the first three runs', repeat.length === 0, repeat.length ? `repeat winners ${repeat.join(', ')}` : `${runs.slice(0, 3).length} run(s) checked`],
    ['4 each funding source counts once', new Set(funders).size === funders.length, `${funders.length} funder(s)`],
  ];
  console.log(`project ${o._[1]} on chain ${chain}: ${runs.length} src-recurring run(s)`);
  for (const [name, ok, why] of res) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  (${why})`);
  const counts = res.every((r) => r[1]);
  console.log(counts ? 'COUNTS for the kit, subject to the on-chain funding check' : 'DOES NOT COUNT yet');
  return counts ? 0 : 1;
}

const o = args(process.argv.slice(2));
const cmd = o._[0];
const run = cmd === 'offer' && o._[1] ? offer(o) : cmd === 'check' && o._[1] ? check(o) : null;
if (!run) {
  console.log('usage:\n  node recurring.mjs offer <taskId|TSK-code> [--weeks 4] [--cron "0 9 * * 1"] [--chain 4217]\n  node recurring.mjs check <projectId> --author <0x…> [--chain 4217]');
  process.exitCode = 2;
} else run.then((c) => { process.exitCode = c || 0; }, (e) => { console.error(e.message); process.exitCode = 2; });
