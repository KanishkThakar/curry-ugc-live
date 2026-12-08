// Curry UGC Live: updates state.json from Instagram (Apify or public profile counts) and YouTube.
// Usage:
//   node scripts/update.mjs --apify     (GitHub Actions: needs APIFY_TOKEN; reels, views, likes, comments, followers + YouTube)
//   node scripts/update.mjs --counts    (Mac helper: free public follower/post counts from a home connection)
import fs from 'node:fs';

const MODE = process.argv.includes('--apify') ? 'apify' : 'counts';
const TZ = 'Asia/Kolkata';
const ymd = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(d));
const num = (v) => { const n = Number(String(v ?? '').replace(/[, ]/g, '')); return Number.isFinite(n) ? n : 0; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const https = (u) => (/^https:\/\//.test(String(u || '')) ? u : '');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const creators = JSON.parse(fs.readFileSync('creators.json', 'utf8'));
const state = JSON.parse(fs.readFileSync('state.json', 'utf8'));
state.creators ||= {}; state.videos ||= []; state.snapshots ||= [];
const active = creators.filter((c) => !['Dropped', 'Paused'].includes(c.status));
const log = (...a) => console.log(new Date().toISOString(), ...a);
const newVideos = [];

function snapshot(id, followers) {
  if (!followers && followers !== 0) return;
  const date = ymd();
  const ex = state.snapshots.find((s) => s.date === date && s.creatorId === id && s.platform === 'Instagram');
  if (ex) ex.followers = followers; else state.snapshots.push({ date, creatorId: id, platform: 'Instagram', followers });
}
function upsert(c, platform, p) {
  const id = `${platform}:${p.id}`;
  const ex = state.videos.find((v) => v.id === id);
  const t = new Date().toISOString();
  if (ex) {
    ex.views = Math.max(num(ex.views), num(p.views)); ex.likes = Math.max(num(ex.likes), num(p.likes)); ex.comments = Math.max(num(ex.comments), num(p.comments));
    if (https(p.thumb)) ex.thumb = https(p.thumb); ex.updated = t;
    ex.history = [...(ex.history || []), { t, v: ex.views }].slice(-60);
    return;
  }
  const date = ymd(p.ts);
  if (c.onboarded && date < c.onboarded) return;
  state.videos.push({ id, date, creatorId: c.id, platform, link: https(p.url), topic: (p.caption || '').split('\n')[0].slice(0, 90), format: p.type, views: num(p.views), likes: num(p.likes), comments: num(p.comments), thumb: https(p.thumb), updated: t, history: [{ t, v: num(p.views) }] });
  newVideos.push(`${c.name} (${platform})`);
  // real reels replace "new post detected" placeholders for this creator
  if (platform === 'Instagram') state.videos = state.videos.filter((v) => !(v.placeholder && v.creatorId === c.id));
}

// ---------- Instagram via Apify (cloud) ----------
async function apify(handles, token) {
  const call = async (actor, body) => {
    const r = await fetch(`https://api.apify.com/v2/acts/${actor}/run-sync-get-dataset-items?token=${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(280000) });
    if (!r.ok) throw new Error(`${actor} HTTP ${r.status}: ${(await r.text()).slice(0, 160)}`);
    return r.json();
  };
  const out = {};
  for (const it of await call('apify~instagram-profile-scraper', { usernames: handles })) {
    const u = String(it.username || '').toLowerCase(); if (!u) continue;
    if (it.error) { out[u] = { error: it.errorDescription || it.error }; continue; }
    out[u] = {
      profile: { followers: num(it.followersCount), following: num(it.followsCount), posts: num(it.postsCount), pic: it.profilePicUrlHD || it.profilePicUrl || '', fullName: it.fullName || '' },
      posts: (it.latestPosts || []).map((p) => ({ id: p.shortCode, url: p.url, ts: p.timestamp, type: p.productType === 'clips' ? 'Reel' : p.type === 'Sidecar' ? 'Carousel' : p.type === 'Video' ? 'Video' : 'Post', views: num(p.videoPlayCount || p.videoViewCount), likes: Math.max(0, num(p.likesCount)), comments: num(p.commentsCount), caption: p.caption || '', thumb: p.displayUrl || '' })),
    };
  }
  const withPosts = handles.filter((h) => out[h] && !out[h].error && out[h].profile.posts > 0);
  if (withPosts.length) {
    try {
      for (const it of await call('apify~instagram-reel-scraper', { username: withPosts, resultsLimit: 5 })) {
        const owner = String(it.ownerUsername || it.inputUrl || '').toLowerCase().replace(/.*instagram\.com\//, '').replace(/\/.*$/, '');
        const tgt = out[owner] || Object.values(out).find((o) => o.posts?.some((p) => p.id === it.shortCode));
        if (!tgt || tgt.error || !it.shortCode) continue;
        const rec = { id: it.shortCode, url: it.url, ts: it.timestamp, type: 'Reel', views: num(it.videoPlayCount || it.videoViewCount), likes: Math.max(0, num(it.likesCount)), comments: num(it.commentsCount), caption: it.caption || '', thumb: it.displayUrl || '' };
        const ex = tgt.posts.find((p) => p.id === it.shortCode);
        if (ex) Object.assign(ex, { views: Math.max(ex.views, rec.views), likes: Math.max(ex.likes, rec.likes), comments: Math.max(ex.comments, rec.comments), type: 'Reel', thumb: rec.thumb || ex.thumb });
        else tgt.posts.push(rec);
      }
    } catch (e) { log('reel scraper:', e.message); }
  }
  return out;
}

// ---------- Instagram public counts (home connection only) ----------
const dec = (s) => String(s || '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const cnt = (s) => { const m = String(s).replace(/,/g, '').trim().match(/^([\d.]+)\s*([KMB])?$/i); return m ? Math.round(+m[1] * ({ K: 1e3, M: 1e6, B: 1e9 }[(m[2] || '').toUpperCase()] || 1)) : 0; };
async function publicCounts(h) {
  for (const ua of ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'Twitterbot/1.0', 'WhatsApp/2.23.20.0']) {
    try {
      const r = await fetch(`https://www.instagram.com/${encodeURIComponent(h)}/`, { headers: { 'User-Agent': ua, 'Accept-Language': 'en-US' }, signal: AbortSignal.timeout(20000) });
      const html = await r.text();
      const meta = (p) => dec((html.match(new RegExp(`<meta[^>]+property="${p}"[^>]+content="([^"]*)"`, 'i')) || [])[1]);
      const m = meta('og:description').match(/([\d.,]+\s*[KMB]?)\s+Followers?,\s*([\d.,]+\s*[KMB]?)\s+Following,\s*([\d.,]+\s*[KMB]?)\s+Posts?/i);
      if (m) return { followers: cnt(m[1]), following: cnt(m[2]), posts: cnt(m[3]), pic: meta('og:image') };
    } catch {}
    await sleep(1500);
  }
  return null;
}

// ---------- YouTube (public feed) ----------
async function ytChannelId(input) {
  let m = String(input).match(/(UC[\w-]{22})/); if (m) return m[1];
  const url = /^https?:/.test(input) ? input : 'https://www.youtube.com/' + (input.startsWith('@') ? input : '@' + input);
  const html = await (await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'en', Cookie: 'CONSENT=YES+1' } })).text();
  m = html.match(/"(?:externalId|browseId)":"(UC[\w-]{22})"/) || html.match(/channel\/(UC[\w-]{22})/);
  if (!m) throw new Error('channel not found'); return m[1];
}
async function youtube(c, st) {
  st.yt ||= {};
  if (!st.yt.channelId) st.yt.channelId = await ytChannelId(c.youtube);
  const xml = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${st.yt.channelId}`, { headers: { 'User-Agent': UA } })).text();
  st.yt.title = dec((xml.match(/<title>([^<]*)<\/title>/) || [])[1]);
  for (const [, e] of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const g = (re) => (e.match(re) || [])[1] || '';
    const id = g(/<yt:videoId>([^<]+)</), link = g(/<link rel="alternate" href="([^"]+)"/);
    upsert(c, 'YouTube', { id, url: link, ts: g(/<published>([^<]+)</), type: link.includes('/shorts/') ? 'Short' : 'Video', views: num(g(/<media:statistics views="(\d+)"/)), likes: num(g(/<media:starRating count="(\d+)"/)), comments: 0, caption: dec(g(/<media:title>([^<]*)</)), thumb: g(/<media:thumbnail url="([^"]+)"/) });
  }
}

// ---------- run ----------
const igList = active.filter((c) => c.instagram);
if (MODE === 'apify') {
  const token = process.env.APIFY_TOKEN;
  if (!token) log('APIFY_TOKEN not set: skipping Instagram reels');
  else {
    try {
      const res = await apify(igList.map((c) => c.instagram), token);
      for (const c of igList) {
        const r = res[c.instagram]; const st = (state.creators[c.id] ||= {});
        if (!r || r.error) { log(`@${c.instagram}:`, r?.error || 'no data'); continue; }
        st.ig = { ...(st.ig || {}), ...r.profile, pic: https(r.profile.pic) || st.ig?.pic || '', lastFetched: new Date().toISOString() };
        snapshot(c.id, r.profile.followers);
        for (const p of r.posts) upsert(c, 'Instagram', p);
      }
      state.lastApify = new Date().toISOString();
    } catch (e) { log('Apify failed:', e.message); }
  }
  for (const c of active.filter((c) => c.youtube)) {
    try { await youtube(c, (state.creators[c.id] ||= {})); } catch (e) { log(`${c.name} YouTube:`, e.message); }
  }
} else {
  for (const c of igList) {
    const r = await publicCounts(c.instagram); const st = (state.creators[c.id] ||= {});
    if (!r) { log(`@${c.instagram}: Instagram showed a login page`); continue; }
    const prev = st.ig?.posts;
    st.ig = { ...(st.ig || {}), followers: r.followers, following: r.following, posts: r.posts, pic: https(r.pic) || st.ig?.pic || '', lastFetched: new Date().toISOString() };
    snapshot(c.id, r.followers);
    if (typeof prev === 'number' && r.posts > prev) {
      for (let i = prev + 1; i <= Math.min(r.posts, prev + 10); i++) {
        const id = `Instagram:count:${c.instagram}:${i}`;
        if (state.videos.some((v) => v.id === id)) continue;
        state.videos.push({ id, date: ymd(), creatorId: c.id, platform: 'Instagram', link: `https://www.instagram.com/${c.instagram}/`, topic: 'New post detected (stats arrive with the next cloud fetch)', format: 'Reel', views: 0, likes: 0, comments: 0, thumb: '', placeholder: true, updated: new Date().toISOString() });
        newVideos.push(`${c.name} (Instagram)`);
      }
    }
    await sleep(1500 + Math.random() * 1500);
  }
  state.lastCounts = new Date().toISOString();
}
// Instagram image links expire within hours and refuse other sites, so the board keeps its own copies in thumbs/.
async function keep(url, file) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return false;
    const b = Buffer.from(await r.arrayBuffer());
    if (b.length < 500) return false;
    fs.mkdirSync('thumbs', { recursive: true }); fs.writeFileSync(file, b); return true;
  } catch { return false; }
}
for (const v of state.videos) {
  if (v.platform !== 'Instagram' || !v.thumb || v.thumb === v.thumbSrc) continue;
  const file = `thumbs/${v.id.replace(/[^\w-]/g, '_')}.jpg`;
  if (await keep(v.thumb, file)) { v.thumbFile = file; v.thumbSrc = v.thumb; }
}
// Mac helper: a reel still without a saved thumbnail gets one through yt-dlp, when it is installed.
if (MODE === 'counts') {
  const { execFileSync } = await import('node:child_process');
  for (const v of state.videos) {
    if (v.platform !== 'Instagram' || v.thumbFile || v.placeholder || !/\/(p|reel)\//.test(v.link || '')) continue;
    const base = `thumbs/${v.id.replace(/[^\w-]/g, '_')}`;
    try {
      fs.mkdirSync('thumbs', { recursive: true });
      execFileSync('yt-dlp', ['-q', '--no-warnings', '--skip-download', '--write-thumbnail', '--convert-thumbnails', 'jpg', '-o', `${base}.%(ext)s`, v.link], { timeout: 60000, stdio: 'ignore', env: { ...process.env, PATH: `/opt/homebrew/bin:/usr/local/bin:${process.env.PATH || ''}` } });
      if (fs.existsSync(`${base}.jpg`)) { v.thumbFile = `${base}.jpg`; v.thumbSrc = v.thumb || ''; }
    } catch { /* try again on the next run */ }
    await sleep(3000);
  }
}
for (const [cid, st] of Object.entries(state.creators || {})) {
  const ig = st?.ig; if (!ig?.pic || ig.pic === ig.picSrc) continue;
  const file = `thumbs/pic_${cid.replace(/[^\w-]/g, '_')}.jpg`;
  if (await keep(ig.pic, file)) { ig.picFile = file; ig.picSrc = ig.pic; }
}
state.updatedAt = new Date().toISOString();
state.videos.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
fs.writeFileSync('state.json', JSON.stringify(state, null, 1));
log(`mode=${MODE} creators=${active.length} new=${newVideos.length}`, newVideos.join(', '));
