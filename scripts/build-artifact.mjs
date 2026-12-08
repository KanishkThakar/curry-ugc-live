// Builds artifact/index.html (a self-contained Claude artifact) from creators.json + state.json.
// Run: node scripts/build-artifact.mjs
import fs from 'node:fs';

const TZ = 'Asia/Kolkata';
const ymd = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
const wkStart = (s) => { const d = new Date(s + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
const num = (v) => Number(v) || 0;

const creators = JSON.parse(fs.readFileSync('creators.json', 'utf8'));
const st = JSON.parse(fs.readFileSync('state.json', 'utf8'));
const today = ymd(), ws = wkStart(today);
const list = creators.filter((c) => !['Dropped', 'Prospect'].includes(c.status));
const names = Object.fromEntries(creators.map((c) => [c.id, c.name]));
const vids = (st.videos || []).filter((v) => !v.placeholder || v.date >= ws);

const data = {
  today, weekStart: ws, builtAt: new Date().toISOString(), updatedAt: st.updatedAt || null, lastApify: st.lastApify || null,
  creators: list.map((c) => {
    const s = st.creators?.[c.id] || {}, ig = s.ig || {};
    const v = vids.filter((x) => x.creatorId === c.id), wk = v.filter((x) => x.date >= ws);
    return {
      name: c.name, status: c.status, niche: c.niche || '', postingStart: c.postingStart || '', perDay: num(c.videosPerDay) || 2,
      handle: c.instagram || '', youtube: c.youtube ? (/^https:/.test(c.youtube) ? c.youtube : 'https://www.youtube.com/' + c.youtube.replace(/^@?/, '@')) : '',
      followers: ig.followers ?? null, posts: ig.posts ?? null, checked: ig.lastFetched || null,
      today: v.filter((x) => x.date === today).length, week: wk.length, weekViews: wk.reduce((a, x) => a + num(x.views), 0), totalViews: v.reduce((a, x) => a + num(x.views), 0),
      history: (st.snapshots || []).filter((x) => x.creatorId === c.id && x.platform === 'Instagram').sort((a, b) => a.date.localeCompare(b.date)).slice(-14).map((x) => [x.date, x.followers]),
    };
  }),
  videos: vids.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || num(b.views) - num(a.views)).slice(0, 40).map((x) => ({
    date: x.date, creator: names[x.creatorId] || '', platform: x.platform || '', link: /^https:\/\//.test(x.link || '') ? x.link : '', topic: x.topic || '', views: num(x.views), likes: num(x.likes), comments: num(x.comments), pending: !!x.placeholder,
  })),
};
const json = JSON.stringify(data).replace(/</g, '\\u003c');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Curry UGC Board</title>
<meta name="claude:search" content="A live board of a UGC creator program: each creator's Instagram followers, posts, videos this week and views, plus a table of recent reels with views, likes and comments. Laid out like a newspaper data desk with figure tiles, creator rows with follower trend lines and a sortable video list. Also called a creator tracker, influencer dashboard or UGC scoreboard.">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<style>
/* VOICE: a data desk scoreboard, calm and exact.
   IDEA: a newspaper's live results table for a creator program.
   PICTURE: creator rows with large follower figures and trend lines.
   COLOUR and TYPE: ice ground, ink text, one hot pink for what needs attention; Space Grotesk figures, Inter text.
   LAYOUT: finding and figures first, creator rows, then the video table. */
:root{color-scheme:light dark;--bg:light-dark(#dff1f7,#06222e);--card:light-dark(#ffffff,#0b2f3d);--ink:light-dark(#06222e,#e4f4f9);--mute:light-dark(#4d6b77,#8fb2bf);--line:light-dark(#bfdfe9,#174656);--hot:#ff2e7e;--ok:light-dark(#0f7a52,#5fd6a2);--soft:light-dark(#eef8fb,#0d3646)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,-apple-system,sans-serif;overflow-x:clip}
.band{padding:clamp(24px,4vw,56px) max(5vw,16px);max-width:1240px;margin:0 auto}
h1{font:700 clamp(30px,4.4vw,48px)/1.05 'Space Grotesk',Inter,sans-serif;margin:0 0 10px;text-wrap:balance}
h2{font:700 22px/1.2 'Space Grotesk',Inter,sans-serif;margin:34px 0 14px}
.sub{color:var(--mute);margin:0;max-width:70ch}
.sub a{color:inherit}
.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:24px}
.kpi{background:var(--card);border-radius:14px;padding:14px 16px}
.kpi small{color:var(--mute);font-size:13px}
.kpi b{display:block;font:700 clamp(26px,3.4vw,36px)/1.1 'Space Grotesk',sans-serif;font-variant-numeric:tabular-nums;margin-top:4px}
.rows{display:grid;gap:10px}
.row{background:var(--card);border-radius:14px;padding:14px 16px;display:grid;grid-template-columns:44px minmax(0,1.6fr) repeat(4,minmax(0,1fr)) 130px;gap:14px;align-items:center}
.av{width:44px;height:44px;border-radius:50%;display:grid;place-items:center;font:700 16px 'Space Grotesk',sans-serif;color:#fff}
.who b{display:block;font-weight:600}.who span{color:var(--mute);font-size:13px}.who a{color:var(--mute)}
.fig b{display:block;font:700 22px 'Space Grotesk',sans-serif;font-variant-numeric:tabular-nums}.fig small{color:var(--mute);font-size:13px}
.tag{display:inline-block;margin-top:4px;font-size:13px;font-weight:600;padding:2px 9px;border-radius:99px;background:var(--soft)}
.tag.ok{color:var(--ok)}.tag.hot{color:var(--hot)}.tag.mute{color:var(--mute)}
svg.sp{width:130px;height:36px;display:block}
.scroll{overflow-x:auto;background:var(--card);border-radius:14px}
table{width:100%;border-collapse:collapse;font-size:15px}
th{text-align:left;font-size:13px;color:var(--mute);font-weight:600;padding:11px 14px;border-bottom:1px solid var(--line);white-space:nowrap}
td{padding:11px 14px;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:0}
td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td a{color:var(--ink)}
.empty{padding:26px;color:var(--mute);text-align:center}
.foot{color:var(--mute);font-size:13px;margin-top:22px}
@media(max-width:820px){.row{grid-template-columns:44px minmax(0,1fr) minmax(0,1fr);}.row .sp-wrap{grid-column:1/-1}.row .fig.v2{display:none}}
@media(max-width:600px){table{font-size:13px}.stack thead{display:none}.stack tr{display:grid;padding-block:10px}.stack td{display:flow-root;border:0;padding:3px 14px;padding-inline-start:calc(8em + 14px);text-align:start}.stack td::before{content:attr(data-l);float:inline-start;width:7.5em;margin-inline-start:-8em;white-space:normal;color:var(--mute)}.stack td:empty{display:none}}
</style>
<script>new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})</script>
</head>
<body>
<main class="band">
  <h1 id="title">Creator program board</h1>
  <p class="sub" id="sub">Followers, posts and reel stats for every creator in the program.</p>
  <section class="kpis" id="kpis"></section>
  <h2>Creators</h2>
  <section class="rows" id="rows"></section>
  <h2>Recent videos</h2>
  <div class="scroll"><table class="stack"><thead><tr><th>Date</th><th>Creator</th><th>Video</th><th class="n">Views</th><th class="n">Likes</th><th class="n">Comments</th></tr></thead><tbody id="vids"></tbody></table></div>
  <p class="foot" id="foot"></p>
</main>
<script type="application/json" id="data">${json}</script>
<script>
{
  const D = JSON.parse(document.getElementById('data').textContent);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (n) => { if (n === null || n === undefined) return '—'; n = Number(n) || 0; const a = Math.abs(n); if (a >= 1e6) return (n/1e6).toFixed(1).replace(/\\.0$/,'')+'M'; if (a >= 1e4) return Math.round(n/1e3)+'K'; if (a >= 1e3) return (n/1e3).toFixed(1).replace(/\\.0$/,'')+'K'; return n.toLocaleString('en-IN'); };
  const dS = (s) => s ? new Date(s + 'T12:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—';
  const tS = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }) + ' IST' : 'not yet';
  const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const ini = (n) => (String(n).replace(/\\(.*?\\)/g,'').match(/[\\p{L}\\p{N}]+/gu) || ['?']).map((w) => w[0]).slice(0,2).join('').toUpperCase();
  const cs = D.creators;
  const sum = (f) => cs.reduce((a, c) => a + (Number(f(c)) || 0), 0);
  const posted = cs.filter((c) => c.today).length;
  const weekViews = sum((c) => c.weekViews);
  const top = [...cs].sort((a, b) => b.weekViews - a.weekViews)[0];
  document.getElementById('title').textContent = weekViews ? fmt(weekViews) + ' views this week, ' + posted + ' of ' + cs.length + ' creators posted today' : posted + ' of ' + cs.length + ' creators posted today';
  document.getElementById('sub').innerHTML = 'Week of ' + esc(dS(D.weekStart)) + (top && top.weekViews ? ' · leading: <b>' + esc(top.name) + '</b> with ' + esc(fmt(top.weekViews)) + ' views' : '') + ' · <a href="https://kanishkthakar.github.io/curry-ugc-live/" target="_blank" rel="noopener">open the always-on board</a>';
  document.getElementById('kpis').innerHTML = [
    ['Creators', cs.length], ['Total followers', fmt(sum((c) => c.followers))], ['Instagram posts', fmt(sum((c) => c.posts))], ['Videos this week', fmt(sum((c) => c.week))], ['Views this week', fmt(weekViews)],
  ].map(([l, v]) => '<div class="kpi"><small>' + esc(l) + '</small><b>' + esc(v) + '</b></div>').join('');
  const spark = (h) => {
    if (!h || h.length < 2) return '<svg class="sp"></svg>';
    const v = h.map((x) => x[1]), mx = Math.max(...v), mn = Math.min(...v), W = 130, H = 36;
    const pts = v.map((y, i) => ((i / (v.length - 1)) * (W - 6) + 3).toFixed(1) + ',' + (H - 4 - ((y - mn) / Math.max(1, mx - mn)) * (H - 8)).toFixed(1));
    const last = pts[pts.length - 1].split(',');
    return '<svg class="sp" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Followers, last ' + v.length + ' days"><polyline points="' + pts.join(' ') + '" fill="none" stroke="var(--hot)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="3" fill="var(--hot)"/></svg>';
  };
  const tag = (c) => {
    if (!c.handle) return '<span class="tag mute">No Instagram yet</span>';
    if (c.today) return '<span class="tag ok">Posted ' + c.today + ' today</span>';
    if (c.postingStart && D.today < c.postingStart) return '<span class="tag mute">Warm-up till ' + esc(dS(c.postingStart)) + '</span>';
    if (c.posts) return '<span class="tag hot">Not posted today</span>';
    return '<span class="tag hot">No posts yet</span>';
  };
  document.getElementById('rows').innerHTML = cs.length ? cs.map((c) => {
    const h = c.history, delta = h.length > 1 ? h[h.length - 1][1] - h[0][1] : 0;
    return '<article class="row"><div class="av" style="background:hsl(' + hue(c.name) + ' 55% 42%)">' + esc(ini(c.name)) + '</div>'
      + '<div class="who"><b>' + esc(c.name) + '</b><span>' + (c.handle ? '<a href="https://www.instagram.com/' + esc(c.handle) + '/" target="_blank" rel="noopener">@' + esc(c.handle) + '</a>' : esc(c.niche || c.status)) + (c.youtube ? ' · <a href="' + esc(c.youtube) + '" target="_blank" rel="noopener">YouTube</a>' : '') + '</span><br>' + tag(c) + '</div>'
      + '<div class="fig"><b>' + fmt(c.followers) + '</b><small>followers' + (delta ? ' · ' + (delta > 0 ? '+' : '') + fmt(delta) : '') + '</small></div>'
      + '<div class="fig"><b>' + fmt(c.posts) + '</b><small>IG posts</small></div>'
      + '<div class="fig v2"><b>' + c.week + '/' + c.perDay * 7 + '</b><small>videos this week</small></div>'
      + '<div class="fig v2"><b>' + fmt(c.weekViews) + '</b><small>views this week</small></div>'
      + '<div class="sp-wrap">' + spark(h) + '</div></article>';
  }).join('') : '<div class="empty">No creators yet.</div>';
  document.getElementById('vids').innerHTML = D.videos.length ? D.videos.map((v) => '<tr><td>' + esc(dS(v.date)) + '</td><td>' + esc(v.creator) + '</td><td>' + (v.link ? '<a href="' + esc(v.link) + '" target="_blank" rel="noopener">' + esc(v.topic || 'Open ' + v.platform + ' video') + '</a>' : esc(v.topic)) + (v.pending ? ' <span class="tag mute">stats pending</span>' : '') + '</td><td class="n">' + fmt(v.views) + '</td><td class="n">' + fmt(v.likes) + '</td><td class="n">' + fmt(v.comments) + '</td></tr>').join('') : '<tr><td colspan="6" class="empty">No videos yet. They appear here as creators post.</td></tr>';
  document.getElementById('foot').textContent = 'Data as of ' + tS(D.updatedAt) + '. Reel views last fetched ' + tS(D.lastApify) + '. Shares, Curry clicks and signups are not public on Instagram and are not shown.';
}
</script>
</body>
</html>
`;
fs.mkdirSync('artifact', { recursive: true });
fs.writeFileSync('artifact/index.html', html);
console.log('built artifact/index.html', `${data.creators.length} creators, ${data.videos.length} videos`);
