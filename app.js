'use strict';
/* หน้าเว็บเผยแพร่ (อ่านอย่างเดียว) — อ่านไฟล์ data/*.json ที่ระบบจัดการข้อมูลสร้างให้ ไม่มีการส่งข้อมูลกลับ */
const $ = (s, el = document) => el.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const TZ = { timeZone: 'Asia/Bangkok' };
const nf = (v, d = 2) => v == null || isNaN(v) ? '–' : Number(v).toLocaleString(LOC, { minimumFractionDigits: d, maximumFractionDigits: d });
const tFull = ms => ms ? new Date(ms).toLocaleString(LOC, { ...TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' น.' : '–';
const tShort = ms => ms ? new Date(ms).toLocaleString(LOC, { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
const tHM = ms => new Date(ms).toLocaleTimeString(LOC, { ...TZ, hour: '2-digit', minute: '2-digit' });
const LBL = { flood: 'ล้นตลิ่ง', watch: 'เฝ้าระวัง', normal: 'ปกติ', nodata: 'ไม่มีข้อมูล' };
const ICON = { flood: '▲', watch: '●', normal: '✓', nodata: '–' };
const RANK = { flood: 3, watch: 2, normal: 1, nodata: 0 };
const badge = s => `<span class="badge ${s}"><i>${ICON[s]}</i>${LBL[s]}</span>`;
const TREND = { up: ['▲', 'เพิ่มขึ้น'], down: ['▼', 'ลดลง'], steady: ['▬', 'ทรงตัว'] };
const sgn = (d, n = 2) => { if (d == null) return '–'; const r = Math.round(d * 10 ** n) / 10 ** n; return (r > 0 ? '+' : '') + nf(r === 0 ? 0 : r, n); };
const trend = (t, d) => t ? `<span class="trend ${t}" title="${TREND[t][1]} ${sgn(d)} ม. ใน 1 ชม.">${TREND[t][0]} ${sgn(d)}</span>` : '<span class="muted">–</span>';
// เกณฑ์ปริมาณฝน 24 ชม. ของกรมอุตุนิยมวิทยา
const rainClass = v => v == null ? '' : v >= 90.1 ? 'c4' : v >= 35.1 ? 'c3' : v >= 10.1 ? 'c2' : v >= 0.1 ? 'c1' : '';
const rainName = v => v == null ? '' : v >= 90.1 ? 'ฝนหนักมาก' : v >= 35.1 ? 'ฝนหนัก' : v >= 10.1 ? 'ฝนปานกลาง' : v >= 0.1 ? 'ฝนเล็กน้อย' : 'ไม่มีฝน';

// ความเข้มฝน (มม./ชม.): ปรอยๆ 0.1 · เล็กน้อย 0.5 · ปานกลาง 2.5 · หนัก 10 · หนัก 50 · หนักมาก 100 · หนักมาก (อาจมีลูกเห็บ) 205 มม./ชม. ขึ้นไป
// สี: ชุดสี Universal Blue ของ RainViewer (rainviewer_api_colors_table.csv) ณ ค่า dBZ ของขอบล่างแต่ละช่วง
// แปลง มม./ชม. → dBZ ด้วย Marshall–Palmer Z = 200R^1.6: 0.1→7 · 0.5→18 · 2.5→29 · 10→39 · 50→50 · 100→55 · 205→60 dBZ
// (ช่วงแรกในตารางเป็นสีโปร่งแสง #aa9e7978 แสดงบนพื้นขาวเป็น #d7d1c0)
const IBINS = [[0.5, 'i1', 'ฝนตกปรอยๆ'], [2.5, 'i2', 'ฝนตกเล็กน้อย'], [10, 'i3', 'ฝนตกปานกลาง'], [50, 'i4', 'ฝนตกหนัก'], [100, 'i5', 'ฝนตกหนัก'], [205, 'i6', 'ฝนตกหนักมาก'], [Infinity, 'i7', 'ฝนตกหนักมาก (อาจมีลูกเห็บ)']];
const ILEG = [['i1', 'ปรอยๆ 0.1–0.5'], ['i2', 'เล็กน้อย 0.5–2.5'], ['i3', 'ปานกลาง 2.5–10'], ['i4', 'หนัก 10–50'], ['i5', 'หนัก 50–100'], ['i6', 'หนักมาก 100–205'], ['i7', 'หนักมาก ≥ 205 (อาจมีลูกเห็บ)']];
const HEAVY = 10;   // ฝนตกหนักตั้งแต่ 10 มม./ชม.
const ICOL = { i0: '#f1f4f6', i1: '#d7d1c0', i2: '#36bae5', i3: '#005b8e', i4: '#ffb700', i5: '#c10000', i6: '#ffaaff', i7: '#ff77ff', na: '#e6e9ec' };
const irate = (mm, stepMs) => mm == null ? null : mm * 3600e3 / stepMs;          // มม. ต่อช่วง → มม./ชม.
const iclass = r => r == null ? 'na' : r <= 0 ? 'i0' : IBINS.find(b => r < b[0])[1];
const iname = r => r == null ? 'ไม่มีข้อมูล' : r <= 0 ? 'ไม่มีฝน' : IBINS.find(b => r < b[0])[2];
// ไอคอนหัวหน้า (เส้นเดียว ใช้สีจาก CSS) แยกตามหน้า
const PICON = {
  home: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  map: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.3"/>',
  basins: '<path d="M3 8c2.2 0 2.2-2 4.5-2S9.8 8 12 8s2.3-2 4.5-2S18.8 8 21 8M3 13c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2M3 18c2.2 0 2.2-2 4.5-2s2.3 2 4.5 2 2.3-2 4.5-2 2.3 2 4.5 2"/>',
  stations: '<path d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14"/>',
  station: '<path d="M8 3v18M8 6h5M8 10h3M8 14h5M8 18h3"/><path d="M14 21c1.5 0 1.5-1.4 3-1.4s1.5 1.4 3 1.4"/>',
  compare: '<path d="M4 4v16h16"/><path d="m7 15 4-5 3 3 5-6"/><path d="m7 18 4-3 3 1 5-4" opacity=".55"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.5A3.3 3.3 0 0 1 17 15Z"/><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/>',
  about: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6v.2"/>',
};
// กล่องข้อมูลสถานีตามทะเบียน (การสำรวจ อิทธิพลน้ำทะเลหนุน/อาคารชลประทาน)
function stInfo(s) {
  const sv = [['ระดับน้ำ', s.survey_wl], ['ปริมาณน้ำ', s.survey_q], ['ตะกอนแขวนลอย', s.survey_sed], ['รูปตัดขวาง', s.survey_xs]]
    .filter(x => x[1]).map(([k, v]) => `<span class="itag sv"><b>${k}</b> ${esc(String(v).replace(/^สำรวจ(ระดับน้ำ|ปริมาณน้ำ|ตะกอนแขวนลอย|รูปตัดขวาง)\s*/, '') || 'มี')}</span>`);
  const inf = [s.tide_influence ? `<span class="itag tide">${esc(s.tide_influence)}</span>` : '',
    s.irr_influence ? `<span class="itag irr">${esc(s.irr_influence)}${s.structure ? ` · ${esc(s.structure)}` : ''}</span>` : (s.structure ? `<span class="itag irr">${esc(s.structure)}</span>` : '')].filter(Boolean);
  if (!sv.length && !inf.length) return '';
  return `<div class="panel stinfo"><h3>ข้อมูลสถานี</h3><div class="stinfo-b">
    ${inf.length ? `<div><span class="k">ปัจจัยที่มีผลต่อระดับน้ำ</span>${inf.join('')}</div>` : ''}
    ${sv.length ? `<div><span class="k">การสำรวจของศูนย์ฯ</span>${sv.join('')}</div>` : ''}</div></div>`;
}
const picon = k => `<span class="picon" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${PICON[k] || PICON.home}</svg></span>`;
const pageHead = (title, desc = '', extra = '') => `<header class="phead">${picon(STATE.page)}<div class="phm"><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ''}</div>${extra ? `<div class="phx">${extra}</div>` : ''}</header>`;
const cm = d => Math.round(Math.abs(d) * 100);
const trendWords = s => s.trend == null ? '<span class="muted">–</span>' : s.trend === 'steady' ? '<span class="tw steady">▬ ทรงตัว</span>'
  : `<span class="tw ${s.trend}">${s.trend === 'up' ? '▲ เพิ่มขึ้น' : '▼ ลดลง'} ${cm(s.d1h)} ซม.</span>`;
const bankWords = s => s.to_bank == null ? (s.wl == null ? '<span class="muted">ไม่มีข้อมูลล่าสุด</span>' : '<span class="muted">ยังไม่มีระดับตลิ่ง</span>')
  : s.to_bank >= 0 ? `<b class="bw over">สูงกว่าตลิ่ง ${nf(s.to_bank, 2)} ม.</b>` : `<b class="bw ${s.status}">ต่ำกว่าตลิ่ง ${nf(-s.to_bank, 2)} ม.</b>`;
const rainChip = v => v == null ? '<span class="muted">–</span>' : `<span class="rchip"><span class="rc ${rainClass(v)}">${nf(v, 1)}</span><small>${v >= 0.1 ? rainName(v) : 'ไม่มีฝน'}</small></span>`;

let META = null, ST = [], STM = [], BASINS = [], BYCODE = {}, MAP = null, SERIES = {};
const STATE = { sort: { stations: ['status', -1], rain: ['r24h', -1] }, basin: '', range: 3 };
const RANGES = () => [1, 3, 7, 15].filter(d => d <= (META.series_days || 15));
const SK = () => META.show_nodata ? ['flood', 'watch', 'normal', 'nodata'] : ['flood', 'watch', 'normal'];   // สถานะที่แสดงบนเว็บ
const bankOf = s => s.bank_level ?? s.flood_level;

async function getJSON(p) { return GOLOK.get(p); }   // ลุ่มน้ำโก-ลก: ข้อมูลประกอบในเบราว์เซอร์ (golok.js)
async function load() {
  const meta = await getJSON('data/meta.json');
  if (META && meta.generated_at === META.generated_at) return false;
  const [s, b] = await Promise.all([getJSON('data/stations.json'), getJSON('data/basins.json')]);
  META = meta; STM = s.stations; ST = STM.filter(x => !x.map_only); BASINS = b.basins; BYCODE = Object.fromEntries(STM.map(x => [x.code, x])); SERIES = {};
  $('#orgName').textContent = META.org_name || 'ลุ่มน้ำโก-ลก';
  $('#orgSub').textContent = META.org_sub || 'กรมชลประทาน';
  $('#dataTime').textContent = tFull(META.data_time);
  $('#pubTime').textContent = 'ปรับปรุง ' + tShort(META.generated_at);
  document.title = META.site_title || document.title;
  $('#foot').innerHTML = `${esc(META.org_name)} ${esc(META.org_sub)} · ${esc(META.notice || '')} · ระบบเผยแพร่ v${esc(META.version)}`;
  return true;
}

// ---------------------------------------------------------------- router
const ROUTES = { '': home, map: mapPage, basins, stations, rain, station, compare, about };
function route(auto = false) {
  const [name, arg] = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
  document.querySelectorAll('#tabs a').forEach(a => a.classList.toggle('on', a.dataset.r === (name || 'home') || (name === 'station' && a.dataset.r === 'stations')));
  const keep = auto && MAP ? { c: MAP.getCenter(), z: MAP.getZoom() } : null, y = window.scrollY;
  STATE.keepMap = !!keep;
  if (MAP) { MAP.remove(); MAP = null; }
  const fn = ROUTES[name] || home;
  STATE.prevPage = STATE.page; STATE.page = ROUTES[name] ? (name || 'home') : 'home';
  try { fn(decodeURIComponent(arg || '')); } catch (e) { $('#view').innerHTML = `<div class="empty">แสดงผลไม่ได้: ${esc(e.message)}</div>`; console.error(e); }
  if (auto) { window.scrollTo(0, y); if (keep && MAP) MAP.setView(keep.c, keep.z, { animate: false }); } else window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => route());
// แถบเมนูลอยด้านล่างบนมือถือ (Dock) และแถบบอกตำแหน่งการอ่าน (Scroll Progress)
(function chrome() {
  const DK = [['home', '#/', 'ภาพรวม'], ['map', '#/map', 'แผนที่'], ['stations', '#/stations', 'ระดับน้ำ'], ['rain', '#/rain', 'ฝน'], ['compare', '#/compare', 'กราฟ'], ['about', '#/about', 'คำอธิบาย']];
  const d = document.createElement('nav'); d.className = 'dock'; d.setAttribute('aria-label', 'เมนูหลัก');
  d.innerHTML = DK.map(([k, h, t]) => `<a href="${h}" data-r="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${PICON[k]}</svg>${t}</a>`).join('');
  document.body.append(d);
  const sp = document.createElement('div'); sp.className = 'sprog'; sp.setAttribute('aria-hidden', 'true'); document.body.append(sp);
  addEventListener('scroll', () => { const h = document.documentElement; sp.style.transform = `scaleX(${(h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)).toFixed(4)})`; }, { passive: true });
  addEventListener('hashchange', mark); function mark() { const n = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0] || 'home'; d.querySelectorAll('a').forEach(a => a.classList.toggle('on', a.dataset.r === n || (n === 'station' && a.dataset.r === 'stations'))); }
  mark();
})();
document.addEventListener('click', e => { const bs = e.target.closest('[data-basin]'); if (bs) { location.hash = '#/basins/' + encodeURIComponent(bs.dataset.basin); return; } const tr = e.target.closest('[data-go]'); if (tr && !e.target.closest('a')) location.hash = '#/station/' + encodeURIComponent(tr.dataset.go); });

function staleBanner() {
  if (!META.show_nodata) return '';
  if (!META.data_time) return '<div class="stale-banner">ยังไม่มีข้อมูลจากระบบโทรมาตร</div>';
  const h = (META.generated_at - META.data_time) / 3600e3;
  return h > (META.stale_hours || 3) ? `<div class="stale-banner">ข้อมูลล่าสุดเมื่อ ${tFull(META.data_time)} (${nf(h, 1)} ชม. ก่อนการปรับปรุง) — ระบบโทรมาตรอาจขัดข้อง</div>` : '';
}
const notice = () => META.notice ? `<div class="notice"><span class="nicon" aria-hidden="true">i</span><span>${esc(META.notice)}</span></div>` : '';
const wlCell = s => s.wl != null ? `<b>${nf(s.wl, 2)}</b>` : (s.wl_last != null ? `<span class="muted" title="ข้อมูลเก่า ${tShort(s.wl_time)}">${nf(s.wl_last, 2)}*</span>` : '<span class="muted">–</span>');
function qCell(s) {
  if (!s.rating) return s.q_source === 'hydroflow' && s.q != null ? `<span title="วัดจาก HydroFlow">${nf(s.q, 1)}</span>` : '<span class="muted" title="ยังไม่มีตาราง Rating">–</span>';
  if (s.q_flag === 'above') return `<span title="ระดับน้ำสูงกว่าตาราง Rating">&gt; ${nf(s.q_bound, 1)}</span>`;
  if (s.q_flag === 'below') return '<span class="muted" title="ระดับน้ำต่ำกว่าตาราง Rating">ต่ำกว่าตาราง</span>';
  return s.q != null ? nf(s.q, 1) : '<span class="muted">–</span>';
}
const bankCell = s => s.to_bank == null ? '<span class="muted">–</span>' : `<span class="${s.to_bank >= 0 ? 'trend up' : ''}">${s.to_bank > 0 ? '+' : ''}${nf(s.to_bank, 2)}</span>`;
function pctBar(s) {
  if (s.q_pct == null) return '';
  const p = Math.max(0, Math.min(100, s.q_pct)), c = s.q_pct >= 100 ? 'var(--s-flood)' : s.q_pct >= 80 ? 'var(--s-watch)' : 'var(--s-normal)';
  return `<div class="bar" title="${nf(s.q_pct, 0)}% ของปริมาณน้ำที่ระดับล้นตลิ่ง"><b style="width:${p}%;background:${c}"></b></div>`;
}

// ---------------------------------------------------------------- แถบข้อความวิ่ง / วงคลื่น / เมนูมือถือ (แนวคิดจาก Magic UI · MIT · ทำใหม่ด้วย JS/CSS ล้วน)
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
// ข้อความสำคัญจากข้อมูล (ใช้ทั้งหัวข้อสลับคำ แถบข้อความวิ่ง และรายการที่ต้องติดตาม)
function situation() {
  const wl = ST.filter(s => s.has_wl), fl = wl.filter(s => s.status === 'flood'), wa = wl.filter(s => s.status === 'watch');
  const heavy = ST.filter(s => s.rain && s.rain.r1h != null && s.rain.r1h >= HEAVY).sort((a, b) => b.rain.r1h - a.rain.r1h);
  const fast = wl.filter(s => s.d1h != null && s.d1h >= 0.10 && s.status !== 'nodata').sort((a, b) => b.d1h - a.d1h);
  const nm = s => `${s.code} ${s.name}`;
  const events = [
    ...fl.map(s => ({ k: 'flood', ic: '!', t: `${nm(s)} ระดับน้ำล้นตลิ่ง${s.to_bank != null && s.to_bank >= 0 ? ` +${nf(s.to_bank, 2)} ม.` : ''}`, at: s.wl_time, go: s.code })),
    ...wa.map(s => ({ k: 'watch', ic: '●', t: `${nm(s)} ระดับน้ำถึงเกณฑ์เฝ้าระวัง`, at: s.wl_time, go: s.code })),
    ...heavy.map(s => ({ k: 'rain', ic: 'ฝ', t: `${nm(s)} ฝน 1 ชม. ${nf(s.rain.r1h, 1)} มม. (${rainName(s.rain.r1h)})`, at: s.rain_time, go: s.code, c: RAMP[s.rain.r1h >= 20 ? 3 : 2] })),
    ...fast.filter(s => s.status === 'normal').map(s => ({ k: 'up', ic: '▲', t: `${nm(s)} ระดับน้ำขึ้นเร็ว +${nf(s.d1h * 100, 0)} ซม. ใน 1 ชม.`, at: s.wl_time, go: s.code })),
  ];
  return { wl, fl, wa, heavy, fast, events };
}
// แถบข้อความวิ่ง: ประกาศด่วน + หมายเหตุศูนย์ฯ (ผู้ดูแลพิมพ์) + สถานการณ์จากข้อมูล
function marquee() {
  const sit = situation();
  const mq = [...(META.alerts || []).map(t => `<span class="mi al"><b>ประกาศ</b> ${esc(t)}</span>`),
    ...(META.center_note ? [`<span class="mi nt"><b>ศูนย์ฯ</b> ${esc(META.center_note)}</span>`] : []),
    ...sit.events.slice(0, 12).map(e => `<a class="mi ${e.k}" href="#/station/${encodeURIComponent(e.go)}"><b>${{ flood: 'ล้นตลิ่ง', watch: 'เฝ้าระวัง', rain: 'ฝนตกหนัก', up: 'น้ำขึ้นเร็ว' }[e.k]}</b> ${esc(e.t)}</a>`)];
  // สรุปสถานการณ์จากข้อมูล (แสดงทุกครั้ง แถบวิ่งจึงไม่หายไปแม้ไม่มีประกาศหรือเหตุที่ต้องติดตาม)
  const c = META.counts || {}, oc = META.off_counts || {};
  const rmax = ST.filter(s => s.rain && s.rain.r24h != null).sort((a, b) => b.rain.r24h - a.rain.r24h)[0];
  if (!sit.events.length) mq.push(`<span class="mi ok"><b>สถานการณ์</b> ระดับน้ำทุกสถานีต่ำกว่าเกณฑ์เฝ้าระวัง · ไม่มีฝนตกหนักใน 1 ชม. ล่าสุด</span>`);
  mq.push(`<a class="mi sum" href="#/stations"><b>สรุป</b> ล้นตลิ่ง ${c.flood || 0} · เฝ้าระวัง ${c.watch || 0} · ปกติ ${c.normal || 0} สถานี</a>`);
  if (rmax) mq.push(`<a class="mi sum" href="#/station/${encodeURIComponent(rmax.code)}"><b>ฝน 24 ชม. สูงสุด</b> ${nf(rmax.rain.r24h, 1)} มม. ${esc(rmax.code + ' ' + rmax.name)}</a>`);
  const offn = (oc.stale || 0) + (oc.lost || 0) + (oc.maint || 0);
  if (offn) mq.push(`<a class="mi sum" href="#/map"><b>สถานีไม่มีข้อมูลปัจจุบัน</b> ${[oc.stale && `ไม่เป็นปัจจุบัน ${oc.stale}`, oc.lost && `ขาดการติดต่อ ${oc.lost}`, oc.maint && `รอการแก้ไข ${oc.maint}`].filter(Boolean).join(' · ')} สถานี</a>`);
  mq.push(`<span class="mi sum"><b>ข้อมูลล่าสุด</b> ${tShort(META.data_time)} น.</span>`);
  const sep = '<span class="ms">•</span>';
  return `<div class="mq${REDUCED ? ' still' : ''}" role="region" aria-label="ประกาศและสถานการณ์ที่ต้องติดตาม"><div class="mqt" style="--dur:${Math.max(20, mq.length * 7)}s">${mq.join(sep)}${REDUCED ? '' : sep + `<span class="mqd" aria-hidden="true">${mq.join(sep)}</span>`}</div></div>`;
}

function home() {
  const c = META.counts, wlS = ST.filter(s => s.has_wl);
  const rains = ST.filter(s => s.rain && s.rain.r24h != null).sort((a, b) => b.rain.r24h - a.rain.r24h);
  const top = rains[0];
  const watch = wlS.filter(s => s.status === 'flood' || s.status === 'watch' || (s.trend === 'up' && s.to_bank != null && s.to_bank > -1))
    .sort((a, b) => RANK[b.status] - RANK[a.status] || (b.to_bank ?? -99) - (a.to_bank ?? -99));
  $('#view').innerHTML = `${pageHead('สถานการณ์น้ำภาพรวม', `ข้อมูลล่าสุด ${tFull(META.data_time)} · สถานีวัดระดับน้ำ ${wlS.length} สถานี · สถานีวัดฝน ${ST.filter(s => s.rain).length} สถานี`)}${marquee()}${notice()}${staleBanner()}
  <div class="kpis">
    <a class="kpi flood" href="#/stations?f=flood"><div class="k"><span class="dot flood"></span>ล้นตลิ่ง</div><div class="v">${c.flood}</div><div class="s">สถานี (ระดับน้ำ ≥ เกณฑ์สีแดง)</div></a>
    <a class="kpi watch" href="#/stations?f=watch"><div class="k"><span class="dot watch"></span>เฝ้าระวัง</div><div class="v">${c.watch}</div><div class="s">สถานี (ระดับน้ำ ≥ เกณฑ์สีเหลือง)</div></a>
    <a class="kpi normal" href="#/stations?f=normal"><div class="k"><span class="dot normal"></span>ปกติ</div><div class="v">${c.normal}</div><div class="s">สถานี (ต่ำกว่าเกณฑ์สีเหลือง)</div></a>
    ${META.show_nodata ? `<a class="kpi nodata" href="#/stations?f=nodata"><div class="k"><span class="dot nodata"></span>ไม่มีข้อมูลปัจจุบัน</div><div class="v">${c.nodata}</div><div class="s">สถานี (ไม่มีข้อมูลใน ${nf(META.stale_hours, 0)} ชม.)</div></a>` : ''}
    <a class="kpi rain" href="#/rain"><div class="k">ฝนสะสม 24 ชม. สูงสุด</div><div class="v">${top ? nf(top.rain.r24h, 1) : '–'}<small> มม.</small></div><div class="s">${top ? esc(top.code + ' ' + top.name) + ' · ' + rainName(top.rain.r24h) : 'ไม่มีข้อมูล'}</div></a>
  </div>
  <div class="layout home">
    <div class="panel mapp"><h3 class="hrow">แผนที่สถานี <a class="small" href="#/map">แผนที่สถานการณ์น้ำ/ฝน (เต็มจอ) ›</a></h3><div id="map" role="region" aria-label="แผนที่สถานีวัดน้ำ"></div>
      <div class="legend">${SK().map(k => `<span><span class="dot ${k}"></span>${LBL[k]}</span>`).join('')}<span>วงกลมขนาดเล็ก = สถานีวัดฝนอย่างเดียว</span></div></div>
    <div class="side">
      <div class="panel"><h3>สถานีที่ต้องติดตาม <small class="hcount">${watch.length} สถานี</small></h3><div class="watchlist scroll">${watch.length ? watch.slice(0, 20).map(s => `<div class="item" data-go="${esc(s.code)}"><div><span class="code">${esc(s.code)}</span> ${esc(s.name)}<div class="sub">${esc(s.subbasin || '')} · ${tShort(s.wl_time)}</div></div><div class="num">${badge(s.status)}<div class="sub">${nf(s.wl, 2)} ม. · ${bankWords(s)} ${trend(s.trend, s.d1h)}</div></div></div>`).join('') : '<p class="muted">ไม่มีสถานีที่ระดับน้ำถึงเกณฑ์เฝ้าระวังหรือกำลังเพิ่มขึ้นใกล้ตลิ่ง</p>'}</div></div>
      <div class="panel"><h3 class="hrow">ฝนสะสม 24 ชม. สูงสุด <a class="small" href="#/rain">ดูความเข้มฝนราย 15 นาที ›</a></h3><div class="toplist">${rains.slice(0, 5).map((s, i) => `<div class="item" data-go="${esc(s.code)}"><span class="rank">${i + 1}</span><div><span class="code">${esc(s.code)}</span> ${esc(s.name)}<div class="sub">${esc(s.subbasin || s.province || '')}</div></div>${rainChip(s.rain.r24h)}</div>`).join('') || '<p class="muted">ไม่มีข้อมูลฝน</p>'}</div></div>
      <div class="panel"><h3>สรุปรายลุ่มน้ำหลัก</h3><div class="tbl"><table class="t sumt"><thead><tr><th>ลุ่มน้ำ</th>${SK().map(k => `<th class="num"><span class="dot ${k}"></span> ${LBL[k]}</th>`).join('')}</tr></thead><tbody>
      ${BASINS.map(b => `<tr class="click" data-basin="${esc(b.name)}"><td>${esc(b.name)}</td>${SK().map(k => `<td class="num">${b.counts[k] ? (k === 'flood' || k === 'watch' ? `<b class="cnt ${k}">${b.counts[k]}</b>` : b.counts[k]) : '<span class="muted">0</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    </div>
  </div>`;
  drawMap();
}
// วงคลื่น (Ripple) ใต้จุดสถานี: ระดับน้ำ = เหลือง/แดง · ฝน = 2 ระดับสูงสุด
function ripplePane(map) { if (!map.getPane('ripple')) { map.createPane('ripple'); map.getPane('ripple').style.zIndex = 390; map.getPane('ripple').style.pointerEvents = 'none'; } }
function ripple(lat, lon, color, size, layer) {
  if (REDUCED) return;
  L.marker([lat, lon], { pane: 'ripple', interactive: false, keyboard: false,
    icon: L.divIcon({ className: 'rpl', iconSize: [size, size], iconAnchor: [size / 2, size / 2], html: `<i style="--c:${color}"></i>` }) }).addTo(layer);
}
function drawMap() {
  if (typeof L === 'undefined') { $('#map').innerHTML = '<div class="empty">โหลดแผนที่ไม่ได้</div>'; return; }
  MAP = L.map('map', { scrollWheelZoom: true, attributionControl: true });
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap contributors' }).addTo(MAP); GOLOK.overlay(MAP);
  const col = { flood: '#dc3c3d', watch: '#fbb315', normal: '#0aac23', nodata: '#9aa4ae' };
  const pts = STM.filter(s => s.lat && s.lon).sort((a, b) => RANK[a.status] - RANK[b.status]);
  const bounds = [];
  ripplePane(MAP);
  pts.forEach(s => {
    const off = s.has_wl || s.off_wl ? (s.wl == null && s.off_wl) : (!s.rain && s.off_rain);
    if (off) {
      offPane(MAP);
      const m = L.marker([s.lat, s.lon], { icon: offIcon(off.k, 16), pane: 'offp' }).addTo(MAP);
      m.bindTooltip(`<div class="mk-tip"><b>${esc(s.code)}</b> ${esc(s.name)}<br>${offText(off)}</div>`);
      m.on('click', () => location.hash = '#/station/' + encodeURIComponent(s.code));
      bounds.push([s.lat, s.lon]); return;
    }
    const onlyRain = !s.has_wl;
    if (s.has_wl && (s.status === 'flood' || s.status === 'watch')) ripple(s.lat, s.lon, col[s.status], s.status === 'flood' ? 58 : 48, MAP);
    const m = L.circleMarker([s.lat, s.lon], { radius: onlyRain ? 5 : (s.status === 'flood' || s.status === 'watch' ? 10 : 8), color: '#fff', weight: 2, fillColor: onlyRain ? '#005b8e' : col[s.status], fillOpacity: .95 }).addTo(MAP);
    m.bindTooltip(`<div class="mk-tip"><b>${esc(s.code)}</b> ${esc(s.name)}<br>${s.has_wl ? `${LBL[s.status]} · ระดับน้ำ ${nf(s.wl, 2)} ม.${s.q != null ? ` · Q ${nf(s.q, 1)}` : ''}<br>` : ''}${s.rain && s.rain.r24h != null ? `ฝน 24 ชม. ${nf(s.rain.r24h, 1)} มม.` : ''}</div>`);
    m.on('click', () => location.hash = '#/station/' + encodeURIComponent(s.code));
    bounds.push([s.lat, s.lon]);
  });
  if (bounds.length) MAP.fitBounds(bounds, { padding: [20, 20] }); else MAP.setView([6.0, 101.95], 10);
  const refit = !STATE.keepMap; STATE.keepMap = false;
  setTimeout(() => { if (!MAP) return; MAP.invalidateSize(); if (refit && bounds.length) MAP.fitBounds(bounds, { padding: [24, 24] }); }, 60);   // แผงแผนที่ยืดเต็มความสูงหลังจัดวาง
}


// ---------------------------------------------------------------- สถานีที่ไม่มีข้อมูลปัจจุบัน: แสดงตำแหน่งบนแผนที่ พร้อมเหตุผล
const OFF = {
  stale: { lbl: 'ข้อมูลไม่เป็นปัจจุบัน', col: '#4f6d8a', svg: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M12 7.2V12l3.2 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' },
  lost: { lbl: 'ขาดการติดต่อ', col: '#3f4650', svg: '<path d="M7 7l10 10M17 7L7 17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' },
  maint: { lbl: 'รอการแก้ไข', col: '#7c3aed', svg: '<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2l-4.6 4.6a1.6 1.6 0 0 0 2.3 2.3l4.6-4.6a4 4 0 0 0 5.2-5.2l-2.4 2.4-2.3-.4-.4-2.3z" fill="currentColor"/>' },
};
// ชั้นของสัญลักษณ์อยู่ใต้จุดสถานะน้ำ/ฝน (จุดที่มีข้อมูลปัจจุบันไม่ถูกบัง)
function offPane(map) { if (!map.getPane('offp')) { map.createPane('offp'); map.getPane('offp').style.zIndex = 390; } }
const offIcon = (k, sz = 18) => L.divIcon({ className: 'offmk-wrap', iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2],
  html: `<div class="offmk ${k}" style="width:${sz}px;height:${sz}px"><svg viewBox="0 0 24 24" aria-hidden="true">${OFF[k].svg}</svg></div>` });
function offText(off, what) {
  if (!off) return '';
  const h = off.t ? (Date.now() - off.t) / 3600e3 : null;
  const age = h == null ? '' : h < 48 ? `${nf(h, 0)} ชม.ที่แล้ว` : `${nf(h / 24, 0)} วันที่แล้ว`;
  const t = off.k === 'maint' ? `รอการแก้ไข${off.note ? ': ' + esc(off.note) : ''}`
    : off.k === 'lost' ? `ขาดการติดต่อ${off.t ? ` · ข้อมูลล่าสุด ${tShort(off.t)} (${age})` : ' · ยังไม่เคยได้รับข้อมูล'}`
    : `ข้อมูลไม่เป็นปัจจุบัน · ข้อมูลล่าสุด ${tShort(off.t)} (${age})`;
  return `<span class="offtag ${off.k}">${what ? what + ': ' : ''}${t}</span>`;
}
const offLegend = (list, key) => Object.keys(OFF).map(k => [k, list.filter(s => (s[key] || {}).k === k).length]).filter(([, n]) => n)
  .map(([k, n]) => `<span><span class="offmk ${k} lg"><svg viewBox="0 0 24 24">${OFF[k].svg}</svg></span>${OFF[k].lbl} (${n})</span>`).join('');
function offPopup(s, off, what) {
  return `<div class="mk-tip"><b>${esc(s.code)}</b> ${esc(s.name)}<br><span class="sub">${esc(s.subbasin || '')}</span><br>${offText(off, what)}
    ${off.k === 'stale' && what === 'ระดับน้ำ' && s.wl_last != null ? `<br><span class="sub">ค่าล่าสุดที่ได้รับ ${nf(s.wl_last, 2)} ม.รทก. (ไม่ใช้ประเมินสถานการณ์)</span>` : ''}
    <br><a href="#/station/${encodeURIComponent(s.code)}">ดูข้อมูลสถานี ›</a></div>`;
}

// ---------------------------------------------------------------- แผนที่สถานการณ์น้ำ / ฝน
const STCOL = { flood: '#dc3c3d', watch: '#fbb315', normal: '#0aac23', nodata: '#9aa4ae' };
const RAMP = ['#36bae5', '#005b8e', '#ffaa00', '#c10000'];   // ฝนเล็กน้อย/ปานกลาง/หนัก/หนักมาก: ไล่ตามลำดับกลุ่มสีของ Universal Blue (RainViewer) ฟ้า→น้ำเงินเข้ม→เหลืองส้ม→แดง
const RP = { r00: 'วันนี้ (ตั้งแต่ 00:00)', d1: 'เมื่อวาน (00:00–24:00)', r1h: '1 ชม.ล่าสุด', r3h: '3 ชม.ล่าสุด', r6h: '6 ชม.ล่าสุด', r24h: '24 ชม.ล่าสุด' };
const rv = (s, k) => !s.rain ? null : k === 'd1' ? (s.rain.day || [])[0] ?? null : s.rain[k];
// ช่วงสี: 24 ชม. ใช้เกณฑ์กรมอุตุนิยมวิทยา ช่วงอื่นเป็นช่วงสีเพื่อการแสดงผลเท่านั้น
const RBINS = { r24h: [0.1, 10.1, 35.1, 90.1], r00: [0.1, 10.1, 35.1, 90.1], d1: [0.1, 10.1, 35.1, 90.1], r1h: [0.1, 5, 10, 20], r3h: [0.1, 10, 20, 40], r6h: [0.1, 10, 25, 50] };
const rbin = (v, k) => v == null || v < RBINS[k][0] ? -1 : RBINS[k].filter(b => v >= b).length - 1;
// ---------------------------------------------------------------- ภาพเรดาร์ฝน (RainViewer Weather Maps API)
// ภาพย้อนหลัง 2 ชม. ทุก 10 นาที · แผ่นภาพมีถึงซูม 7 (ซูมมากกว่านั้นขยายจากซูม 7) · ต้องแสดงที่มา "Weather data by RainViewer"
const RADAR = { frames: [], host: '', at: 0, idx: -1, layers: {}, timer: null, err: '' };
async function radarLoad() {
  if (RADAR.frames.length && Date.now() - RADAR.at < 5 * 60e3) return;
  try {
    const r = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = await r.json();
    const frames = [...((j.radar || {}).past || []), ...((j.radar || {}).nowcast || []).map(f => ({ ...f, nowcast: true }))];
    if (!frames.length) throw new Error('ไม่มีภาพ');
    RADAR.frames = frames; RADAR.host = j.host || 'https://tilecache.rainviewer.com'; RADAR.at = Date.now(); RADAR.err = '';
    RADAR.layers = {}; RADAR.idx = -1;
  } catch (e) { RADAR.err = 'โหลดภาพเรดาร์ไม่ได้ (' + e.message + ')'; }
}
function radarLayer(i) {
  const f = RADAR.frames[i];
  if (!RADAR.layers[f.path]) RADAR.layers[f.path] = L.tileLayer(`${RADAR.host}${f.path}/256/{z}/{x}/{y}/2/1_0.png`,
    { pane: 'radar', tileSize: 256, maxNativeZoom: 7, maxZoom: 17, opacity: 0, attribution: '<a href="https://www.rainviewer.com/" target="_blank" rel="noopener">Weather data by RainViewer</a>' });
  return RADAR.layers[f.path];
}
function radarFrame(i) {
  if (!MAP || !$('#rdFrame')) { radarStop(); return; }
  if (!RADAR.frames.length) return;
  i = Math.max(0, Math.min(RADAR.frames.length - 1, i));
  const op = (STATE.radarOp || 65) / 100, ly = radarLayer(i);
  if (!MAP.hasLayer(ly)) ly.addTo(MAP);
  ly.setOpacity(op);
  Object.values(RADAR.layers).forEach(l => { if (l !== ly) l.setOpacity(0); });
  RADAR.idx = i;
  const f = RADAR.frames[i], ago = Math.round((Date.now() / 1000 - f.time) / 60);
  $('#rdFrame').value = i;
  $('#rdTime').innerHTML = `ภาพเรดาร์ <b>${tHM(f.time * 1000)} น.</b> ${f.nowcast ? '(คาดการณ์)' : ago > 0 ? `(${ago} นาทีก่อน)` : '(ล่าสุด)'}`;
}
function radarStop() { clearInterval(RADAR.timer); RADAR.timer = null; const b = $('#rdPlay'); if (b) b.textContent = '▶ เล่น'; }
async function radarShow() {
  const on = STATE.mapLayer === 'rain' && STATE.radarOn;
  if (!on) { radarStop(); Object.values(RADAR.layers).forEach(l => MAP && MAP.hasLayer(l) && MAP.removeLayer(l)); $('#rdTime') && ($('#rdTime').textContent = ''); return; }
  $('#rdTime').textContent = 'กำลังโหลดภาพเรดาร์…';
  await radarLoad();
  if (RADAR.err) { $('#rdTime').innerHTML = `<span class="bad">${esc(RADAR.err)}</span>`; return; }
  const last = RADAR.frames.map(f => !f.nowcast).lastIndexOf(true);
  $('#rdFrame').max = RADAR.frames.length - 1;
  radarFrame(RADAR.idx >= 0 && RADAR.idx < RADAR.frames.length ? RADAR.idx : last);
}
function radarSetup() {
  RADAR.layers = {};   // แผนที่สร้างใหม่ → ชั้นภาพเดิมใช้ไม่ได้
  $('#rdOn').onchange = e => { STATE.radarOn = e.target.checked; radarShow(); };
  $('#rdOp').oninput = e => { STATE.radarOp = +e.target.value; if (RADAR.idx >= 0) radarFrame(RADAR.idx); };
  $('#rdFrame').oninput = e => { radarStop(); radarFrame(+e.target.value); };
  if (RADAR.timer) $('#rdPlay').textContent = '⏸ หยุด';
  $('#rdPlay').onclick = async () => {
    if (RADAR.timer) return radarStop();
    if (!STATE.radarOn) { STATE.radarOn = true; $('#rdOn').checked = true; await radarShow(); }
    if (!RADAR.frames.length) return;
    $('#rdPlay').textContent = '⏸ หยุด';
    RADAR.frames.forEach((_, i) => { const l = radarLayer(i); if (!MAP.hasLayer(l)) l.addTo(MAP); });   // โหลดทุกภาพไว้ก่อน ไม่ให้กระพริบ
    RADAR.timer = setInterval(() => radarFrame((RADAR.idx + 1) % RADAR.frames.length), 700);
  };
  radarShow();
}

// แผนที่ฝน: ตัวเลขที่ทับกันให้แสดงค่าที่มากกว่า ค่าที่ถูกทับแสดงเป็นจุดสี (ซูมเข้าเพื่อดูครบ)
let RLBL = [];
function declutter() {
  if (!MAP || !RLBL.length) return;
  const placed = [];
  RLBL.slice().sort((a, b) => b.v - a.v).forEach(o => {
    const p = MAP.latLngToContainerPoint(o.m.getLatLng());
    const hit = placed.some(q => Math.abs(q.x - p.x) < (q.sz + o.sz) * 0.55 + 8 && Math.abs(q.y - p.y) < (q.sz + o.sz) * 0.32);
    o.m.setIcon(hit ? o.small : o.big);
    if (!hit) placed.push({ x: p.x, y: p.y, sz: o.sz });
  });
}
function mapPage() {
  STATE.mapLayer = STATE.mapLayer || 'water'; STATE.rainP = RP[STATE.rainP] ? STATE.rainP : 'r00';
  const noXYs = STM.filter(s => !(s.lat && s.lon)), noXY = noXYs.length;
  $('#view').innerHTML = `${pageHead('แผนที่สถานการณ์น้ำและฝน', 'สลับดูสถานการณ์น้ำหรือฝน คลิกจุดสถานีเพื่อดูรายละเอียด')}${staleBanner()}
  <div class="filters"><div class="seg" id="mLayer"><button data-l="water" class="${STATE.mapLayer === 'water' ? 'on' : ''}">สถานการณ์น้ำ</button><button data-l="rain" class="${STATE.mapLayer === 'rain' ? 'on' : ''}">สถานการณ์ฝน</button></div>
   <select id="mRain" class="${STATE.mapLayer === 'rain' ? '' : 'hidden'}">${Object.entries(RP).map(([k, l]) => `<option value="${k}" ${STATE.rainP === k ? 'selected' : ''}>ฝน ${l}</option>`).join('')}</select>
   <select id="mBasin"><option value="">ทุกลุ่มน้ำหลัก</option>${BASINS.map(b => `<option>${esc(b.name)}</option>`).join('')}</select>
   <label class="small ${STATE.mapLayer === 'rain' ? 'hidden' : ''}" id="mLblW"><input type="checkbox" id="mLbl" ${STATE.mapLbl ? 'checked' : ''}> แสดงค่าบนแผนที่</label></div>
  <div class="radarbar ${STATE.mapLayer === 'rain' ? '' : 'hidden'}" id="rdBar">
   <label class="chk"><input type="checkbox" id="rdOn" ${STATE.radarOn ? 'checked' : ''}> <b>ซ้อนภาพเรดาร์ฝน</b></label>
   <button class="btn sm" id="rdPlay" title="เล่น/หยุดภาพย้อนหลัง 2 ชม.">▶ เล่น</button>
   <input type="range" id="rdFrame" min="0" max="0" value="0" aria-label="เลือกเวลาภาพเรดาร์">
   <span id="rdTime" class="small"></span>
   <label class="small">ความทึบ <input type="range" id="rdOp" min="20" max="100" value="${STATE.radarOp || 65}" aria-label="ความทึบของภาพเรดาร์"></label>
   <span class="small muted">สีฝนทั้งเว็บใช้ชุดสี Universal Blue ชุดเดียวกับภาพเรดาร์ · ภาพเรดาร์: <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">Weather data by RainViewer</a> · <a href="https://weather.tmd.go.th/" target="_blank" rel="noopener">ภาพเรดาร์กรมอุตุนิยมวิทยา ›</a></span>
  </div>
  <div class="maplayout"><div class="panel"><div id="map" class="bigmap" role="region" aria-label="แผนที่สถานี"></div><div id="mDist" class="rdist"></div><div class="legend" id="mLegend"></div>
   ${noXY ? `<p class="muted small">มี ${noXY} สถานีที่ยังไม่มีพิกัดจึงไม่แสดงบนแผนที่: ${noXYs.map(s => `<a href="#/station/${encodeURIComponent(s.code)}">${esc(s.code)}${s.name && s.name !== s.code ? ' ' + esc(s.name) : ''}</a>`).join(' · ')}</p>` : ''}</div>
   <div class="panel"><h3 id="mListTitle"></h3><div id="mList" class="watchlist maplist"></div></div></div>`;
  MAP = L.map('map', { scrollWheelZoom: true });
  MAP.on('zoomend', declutter);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap contributors' }).addTo(MAP); GOLOK.overlay(MAP);
  MAP.createPane('radar'); MAP.getPane('radar').style.zIndex = 350; MAP.getPane('radar').style.pointerEvents = 'none';
  radarSetup();
  ripplePane(MAP);
  const layer = L.layerGroup().addTo(MAP); let fitted = false;
  const draw = () => {
    layer.clearLayers();
    const bf = $('#mBasin').value, rain = STATE.mapLayer === 'rain', k = STATE.rainP, lbl = $('#mLbl').checked;
    const all = STM.filter(s => (!bf || s.basin === bf) && (rain ? (s.rain || s.off_rain) : (s.has_wl || s.off_wl)));
    const offOf = s => rain ? (!s.rain ? s.off_rain : null) : (s.wl == null ? s.off_wl : null);
    const sts = all.filter(s => !offOf(s));
    const offs = all.filter(s => offOf(s));
    const pts = []; RLBL = [];
    offs.filter(s => s.lat && s.lon).forEach(s => {
      const off = offOf(s);
      offPane(MAP);
      const m = L.marker([s.lat, s.lon], { icon: offIcon(off.k), pane: 'offp' }).addTo(layer);
      m.bindPopup(offPopup(s, off, rain ? 'ฝน' : 'ระดับน้ำ'));
      if (lbl && !rain) m.bindTooltip(`${esc(s.code)} ${OFF[off.k].lbl}`, { permanent: true, direction: 'right', offset: [10, 0], className: 'mlbl off' });
      else m.bindTooltip(`${esc(s.code)} ${esc(s.name)} · ${OFF[off.k].lbl}`, { direction: 'top', offset: [0, -10] });
      pts.push([s.lat, s.lon]);
    });
    sts.filter(s => s.lat && s.lon).sort((a, b) => rain ? (rv(a, k) ?? -1) - (rv(b, k) ?? -1) : RANK[a.status] - RANK[b.status]).forEach(s => {
      let color, radius, text;
      let m;
      if (rain) {
        // ค่าฝนบนแผนที่: วงรัศมีสีตามระดับฝน (ใหญ่ขึ้นตามปริมาณ) + ตัวเลขกลางวง
        const v = rv(s, k), bi = rbin(v, k);
        if (v == null) m = L.circleMarker([s.lat, s.lon], { radius: 3, color: '#9aa6b1', weight: 1, fillColor: '#fff', fillOpacity: 1 }).addTo(layer);
        else if (bi < 0) m = L.circleMarker([s.lat, s.lon], { radius: 4, color: '#8a96a1', weight: 1, fillColor: '#eef1f4', fillOpacity: 1 }).addTo(layer);
        else {
          const sz = Math.round(30 + Math.min(1, Math.sqrt(v / 120)) * 24);
          const big = L.divIcon({ className: 'rhalo-wrap', iconSize: [sz, sz], iconAnchor: [sz / 2, sz / 2],
            html: `<div class="rhalo" style="--c:${RAMP[bi]};width:${sz}px;height:${sz}px"><b>${nf(v, 1)}</b><small>มม.</small></div>` });
          const small = L.divIcon({ className: 'rhalo-wrap', iconSize: [12, 12], iconAnchor: [6, 6], html: `<div class="rdot" style="--c:${RAMP[bi]}"></div>` });
          if (bi >= 2) ripple(s.lat, s.lon, RAMP[bi], sz + 30, layer);   // ฝน 2 ระดับสูงสุด
          m = L.marker([s.lat, s.lon], { zIndexOffset: Math.round(v * 10), riseOnHover: true, icon: big }).addTo(layer);
          RLBL.push({ m, v, sz, big, small });
        }
      } else {
        color = STCOL[s.status]; radius = s.status === 'flood' || s.status === 'watch' ? 10 : 7; text = s.wl != null ? nf(s.wl, 2) : '–';
        if (s.status === 'flood' || s.status === 'watch') ripple(s.lat, s.lon, color, s.status === 'flood' ? 58 : 48, layer);
        m = L.circleMarker([s.lat, s.lon], { radius, color: '#fff', weight: 2, fillColor: color, fillOpacity: .95 }).addTo(layer);
      }
      m.bindPopup(`<div class="mk-tip"><b>${esc(s.code)}</b> ${esc(s.name)}<br><span class="sub">${esc(s.subbasin || '')}</span><br>
        ${s.has_wl ? `${badge(s.status)} ระดับน้ำ <b>${nf(s.wl, 2)}</b> ม.รทก. · เทียบตลิ่ง ${s.to_bank != null ? sgn(s.to_bank) : '–'} ม.<br>${s.q != null ? `ปริมาณน้ำ ${nf(s.q, 1)} ลบ.ม./วิ${s.q_pct != null ? ` (${nf(s.q_pct, 0)}%)` : ''}<br>` : ''}` : ''}
        ${s.rain ? `ฝน 1 ชม. ${nf(s.rain.r1h, 1)} · 24 ชม. <b>${nf(s.rain.r24h, 1)}</b> มม.${s.rain.r24h != null ? ` (${rainName(s.rain.r24h)})` : ''}<br>` : ''}
        <span class="sub">${tShort(s.has_wl ? s.wl_time : s.rain_time)} · ที่มา: ${esc([s.wl_src && 'ระดับน้ำ ' + s.wl_src, s.rain_src && 'ฝน ' + s.rain_src].filter(Boolean).join(', '))}</span><br><a href="#/station/${encodeURIComponent(s.code)}">ดูกราฟสถานี ›</a></div>`);
      if (lbl && !rain) m.bindTooltip(`${esc(s.code)} ${text}`, { permanent: true, direction: 'right', offset: [8, 0], className: 'mlbl' });
      else if (rain) m.bindTooltip(`${esc(s.code)} ${esc(s.name)}`, { direction: 'top', offset: [0, -10] });
      pts.push([s.lat, s.lon]);
    });
    if (!fitted || bf) { if (pts.length) MAP.fitBounds(pts, { padding: [24, 24] }); else MAP.setView([6.0, 101.95], 10); fitted = true; }
    declutter();
    if (rain) {
      const b = RBINS[k], tmd = k === 'r24h' || k === 'r00', lab = i => i < 3 ? `${nf(b[i], 1)}–${nf(tmd ? b[i + 1] - 0.1 : b[i + 1], 1)}` : `≥ ${nf(b[3], 1)}`;
      const names = k === 'r24h' ? ['ฝนเล็กน้อย', 'ฝนปานกลาง', 'ฝนหนัก', 'ฝนหนักมาก'] : null;
      const vals = sts.map(s => rv(s, k)).filter(v => v != null), cnt = [-1, 0, 1, 2, 3].map(bi => vals.filter(v => rbin(v, k) === bi).length);
      const dc = ['#dfe4e8', ...RAMP], dn = ['ไม่มีฝน', 'ฝนเล็กน้อย', 'ฝนปานกลาง', 'ฝนหนัก', 'ฝนหนักมาก'];
      $('#mDist').innerHTML = vals.length ? `<div class="rdist-h"><b>ฝน ${esc(RP[k])}</b> · ${vals.length} สถานี · สูงสุด ${nf(Math.max(...vals), 1)} มม.</div><div class="rdist-bar">${cnt.map((n, i) => n ? `<span style="flex:${n};background:${dc[i]}" title="${dn[i]} ${n} สถานี">${n}</span>` : '').join('')}</div>` : '';
      $('#mLegend').innerHTML = `<span><span class="dot" style="background:#eef1f4;border:1px solid #8a96a1"></span>ไม่มีฝน</span>` + RAMP.map((c, i) => `<span><span class="dot" style="background:${c}"></span>${names ? names[i] + ' ' : ''}${lab(i)} มม.</span>`).join('') + offLegend(offs, 'off_rain') +
        `<span>${k === 'r24h' ? 'เกณฑ์ฝน 24 ชม. ของกรมอุตุนิยมวิทยา' : k === 'r00' ? 'ใช้ช่วงสีเดียวกับเกณฑ์ 24 ชม. (ยังไม่ครบวัน)' : k === 'd1' ? 'เกณฑ์ปริมาณฝนของกรมอุตุนิยมวิทยา' : 'ช่วงสีเพื่อการแสดงผลเท่านั้น'}</span>`;
      const top = sts.filter(s => rv(s, k) != null).sort((a, b) => rv(b, k) - rv(a, k)).slice(0, 15);
      $('#mListTitle').textContent = `ฝนสูงสุด ${RP[k]}`;
      $('#mList').innerHTML = top.length ? top.map(s => `<div class="item" data-ll="${s.lat || ''},${s.lon || ''}" data-go2="${esc(s.code)}"><div><span class="code">${esc(s.code)}</span> ${esc(s.name)}<div class="sub">${esc(s.subbasin || '')}</div></div><div class="num"><span class="rc ${['r24h', 'r00', 'd1'].includes(k) ? rainClass(rv(s, k)) : ''}">${nf(rv(s, k), 1)}</span> มม.</div></div>`).join('') : '<p class="muted">ไม่มีข้อมูลฝน</p>';
    } else {
      $('#mLegend').innerHTML = SK().filter(x => x !== 'nodata' || sts.some(s => s.status === 'nodata')).map(x => `<span><span class="dot ${x}"></span>${LBL[x]} (${sts.filter(s => s.status === x).length})</span>`).join('') + offLegend(offs, 'off_wl');
      const top = sts.slice().sort((a, b) => RANK[b.status] - RANK[a.status] || (b.to_bank ?? -99) - (a.to_bank ?? -99)).slice(0, 15);
      $('#mListTitle').textContent = 'สถานีที่ระดับน้ำใกล้ตลิ่งที่สุด';
      $('#mList').innerHTML = top.map(s => `<div class="item" data-ll="${s.lat || ''},${s.lon || ''}" data-go2="${esc(s.code)}"><div><span class="dot ${s.status}"></span> <span class="code">${esc(s.code)}</span> ${esc(s.name)}<div class="sub">${esc(s.subbasin || '')}</div></div><div class="num">${s.to_bank != null ? sgn(s.to_bank) + ' ม.' : '–'}<div class="sub">${trend(s.trend, s.d1h)}</div></div></div>`).join('');
    }
  };
  $('#mLayer').onclick = e => { const b = e.target.closest('button'); if (!b) return; STATE.mapLayer = b.dataset.l; $('#mLayer').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); $('#mRain').classList.toggle('hidden', STATE.mapLayer !== 'rain'); $('#rdBar').classList.toggle('hidden', STATE.mapLayer !== 'rain'); radarShow(); $('#mLblW').classList.toggle('hidden', STATE.mapLayer === 'rain'); if (STATE.mapLayer !== 'rain') $('#mDist').innerHTML = ''; fitted = false; draw(); };
  $('#mRain').onchange = e => { STATE.rainP = e.target.value; draw(); };
  $('#mBasin').onchange = draw;
  $('#mLbl').onchange = e => { STATE.mapLbl = e.target.checked; draw(); };
  $('#mList').onclick = e => { const it = e.target.closest('[data-go2]'); if (!it) return; const [la, lo] = it.dataset.ll.split(',').map(Number); if (la && lo) { MAP.setView([la, lo], 11); layer.eachLayer(m => { const p = m.getLatLng(); if (Math.abs(p.lat - la) < 1e-9 && Math.abs(p.lng - lo) < 1e-9) m.openPopup(); }); } else location.hash = '#/station/' + encodeURIComponent(it.dataset.go2); };
  draw();
}

// ---------------------------------------------------------------- สรุปรายลุ่มน้ำย่อย
function basins(sel) {
  const list = sel ? BASINS.filter(b => b.name === sel) : BASINS;
  $('#view').innerHTML = `${pageHead('สรุปสถานการณ์น้ำรายลุ่มน้ำย่อย', 'แยกตามแม่น้ำ/คลองสายเดียวกัน เรียงสถานีจากต้นน้ำไปท้ายน้ำ ลำน้ำที่มีสถานการณ์รุนแรงกว่าแสดงก่อน',
    `<select id="bSel" aria-label="เลือกลุ่มน้ำหลัก"><option value="">ทุกลุ่มน้ำหลัก</option>${BASINS.map(b => `<option ${b.name === sel ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>`)}
  ${notice()}${staleBanner()}
  <div class="howto"><b>วิธีอ่าน</b>
    <span><span class="dot normal"></span> ปกติ = ระดับน้ำยังต่ำกว่าเกณฑ์เฝ้าระวัง</span><span><span class="dot watch"></span> เฝ้าระวัง = ใกล้ตลิ่ง ควรติดตาม</span><span><span class="dot flood"></span> ล้นตลิ่ง = น้ำสูงถึงเกณฑ์น้ำท่วม</span>
    <span>“ต่ำกว่าตลิ่ง 2.50 ม.” = ระดับน้ำยังต้องสูงขึ้นอีก 2.50 เมตรจึงจะถึงตลิ่ง</span><span>แนวโน้ม = ระดับน้ำเปลี่ยนไปเท่าใดใน 1 ชั่วโมง</span></div>
  ${list.map(b => `<section class="basin"><div class="bhead"><h2>${esc(b.name)}</h2><div class="bcounts">${SK().filter(k => b.counts[k]).map(k => `<span class="badge ${k}"><i>${ICON[k]}</i>${LBL[k]} ${b.counts[k]}</span>`).join('')}</div></div>
    <div class="subgrid">${b.subbasins.map(subCard).join('')}</div></section>`).join('')}`;
  $('#bSel').onchange = e => location.hash = '#/basins' + (e.target.value ? '/' + encodeURIComponent(e.target.value) : '');
}
const PIN = '<svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>';
// ที่ตั้งสถานี: บ้าน/จุดสังเกต · ต. · อ. · จ. (แสดงเฉพาะส่วนที่กรอกไว้)
const placeParts = s => [s.location, s.subdistrict && 'ต.' + s.subdistrict.replace(/^ต(ำบล|\.)\s*/, ''), s.district && 'อ.' + s.district.replace(/^อ(ำเภอ|\.)\s*/, ''), s.province && 'จ.' + s.province.replace(/^จ(ังหวัด|\.)\s*/, '')].filter(Boolean);
// ข้อมูลตามทะเบียนสถานี: อิทธิพลน้ำทะเลหนุน / อาคารชลประทาน
const infTags = s => [s.tide_influence ? `<span class="itag tide" title="${esc(s.tide_influence)}">น้ำทะเลหนุน</span>` : '',
  s.irr_influence || s.structure ? `<span class="itag irr" title="${esc([s.irr_influence, s.structure].filter(Boolean).join(': '))}">${esc(s.structure ? 'อาคาร: ' + s.structure : 'อาคารชลประทาน')}</span>` : ''].join('');
function subCard(sb) {
  const rows = sb.stations.map(c => BYCODE[c]).filter(Boolean);
  const nwl = rows.filter(s => s.has_wl).length;
  const st = sb.status || 'nodata';
  return `<article class="subcard">
  <div class="subhead ${st}"><span class="sicon" aria-hidden="true">${{ flood: '▲', watch: '!', normal: '✓', nodata: '–' }[st]}</span><div class="stitle"><h3>${esc(sb.name)}</h3><div class="sub">${rows.length} สถานี${sb.rain24_max != null ? ` · ฝน 24 ชม. สูงสุด ${nf(sb.rain24_max, 1)} มม. (${rainName(sb.rain24_max)})` : ''}</div></div><span class="spill ${st}">${LBL[st]}</span></div>
  <div class="subsum">${esc(sb.summary)}${nwl >= 2 ? ` <a class="cmp" href="#/compare/${encodeURIComponent(sb.name)}">เปรียบเทียบกราฟในลำน้ำนี้ ›</a>` : ''}</div>
  <div class="srows">
   <div class="srow shead"><span>สถานี</span><span class="r">ระดับน้ำ<small>ม.รทก.</small></span><span>เทียบตลิ่ง / ปริมาณน้ำ</span><span>แนวโน้ม 1 ชม.</span><span class="r">ฝน 24 ชม.<small>มม.</small></span></div>
   ${rows.map(s => { const pl = placeParts(s), nm = s.name && s.name !== sb.name && s.name !== s.code ? s.name : '';
     return `<a class="srow" href="#/station/${encodeURIComponent(s.code)}">
     <span class="sname"><span class="dot ${s.has_wl ? s.status : 'rainonly'}"></span><span><b>${esc(s.code)}</b>${nm ? `<small>${esc(nm)}</small>` : ''}</span></span>
     <span class="r big" data-l="ระดับน้ำ">${s.has_wl ? (s.wl != null ? nf(s.wl, 2) : '<span class="muted">–</span>') : '<span class="muted small">วัดฝน</span>'}</span>
     <span class="bankc" data-l="เทียบตลิ่ง">${s.has_wl ? bankWords(s) + (s.q != null ? `<small>ปริมาณน้ำ ${nf(s.q, 1)} ลบ.ม./วิ${s.q_pct != null ? ` · ${nf(s.q_pct, 0)}% ของความจุลำน้ำ` : ''}</small>${pctBar(s)}` : '') : '<span class="muted">สถานีวัดฝนอย่างเดียว</span>'}</span>
     <span data-l="แนวโน้ม">${s.has_wl ? trendWords(s) : ''}</span>
     <span class="r" data-l="ฝน 24 ชม.">${s.rain ? rainChip(s.rain.r24h) : '<span class="muted">–</span>'}</span>
     ${pl.length || infTags(s) ? `<span class="sloc" title="${esc(pl.join(' '))}">${PIN}<span>${pl.map(x => `<em>${esc(x)}</em>`).join('')}${infTags(s)}</span></span>` : ''}</a>`; }).join('')}
  </div></article>`;
}

// ---------------------------------------------------------------- ตารางระดับน้ำ-ปริมาณน้ำ
function stations() {
  const f = new URLSearchParams(location.hash.split('?')[1] || '').get('f') || '';
  const draw = () => {
    const q = ($('#sQ')?.value || '').trim().toLowerCase(), bf = $('#sB')?.value || '', sf = $('#sS')?.value || '';
    const [k, dir] = STATE.sort.stations;
    const val = s => k === 'status' ? RANK[s.status] * 1000 + (s.to_bank ?? -99) : k === 'code' ? s.code : k === 'q' ? (s.q ?? -1) : k === 'pct' ? (s.q_pct ?? -1) : k === 'd1h' ? (s.d1h ?? -99) : k === 'rain' ? (s.rain?.r24h ?? -1) : (s[k] ?? -99);
    const rows = ST.filter(s => s.has_wl && (!q || [s.code, s.name, s.river, s.subbasin, s.province].join(' ').toLowerCase().includes(q)) && (!bf || s.basin === bf) && (!sf || s.status === sf))
      .sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    const th = (key, label, cls = '') => `<th class="sort ${cls}" data-k="${key}">${label}${k === key ? (dir > 0 ? ' ▴' : ' ▾') : ''}</th>`;
    $('#sT').innerHTML = `<thead><tr>${th('code', 'สถานี')}<th>ลุ่มน้ำย่อย</th>${th('status', 'สถานะ')}${th('wl', 'ระดับน้ำ (ม.รทก.)', 'num')}<th class="num">เฝ้าระวัง / ตลิ่ง (เกณฑ์สีแดง)</th>${th('to_bank', 'เทียบตลิ่ง (ม.)', 'num')}${th('q', 'ปริมาณน้ำ (ลบ.ม./วิ)', 'num')}${th('pct', '% ความจุลำน้ำ', 'num')}${th('d1h', 'เปลี่ยนแปลง 1 ชม.', 'num')}${th('rain', 'ฝน 24 ชม.', 'num')}<th>เวลา</th></tr></thead><tbody>
    ${rows.map(s => `<tr class="click" data-go="${esc(s.code)}"><td><span class="code">${esc(s.code)}</span><div class="sub">${esc(s.name)} ${esc(s.province || '')}</div></td><td class="sub">${esc(s.subbasin || '')}</td><td>${badge(s.status)}</td>
      <td class="num">${wlCell(s)}</td><td class="num sub">${s.watch_level != null || bankOf(s) != null ? nf(s.watch_level, 2) + ' / ' + nf(bankOf(s), 2) : '–'}</td><td class="num">${bankCell(s)}</td><td class="num">${qCell(s)}</td>
      <td class="num">${s.q_pct != null ? nf(s.q_pct, 0) + '%' + pctBar(s) : '<span class="muted">–</span>'}</td><td class="num">${trend(s.trend, s.d1h)}</td>
      <td class="num">${s.rain?.r24h != null ? `<span class="rc ${rainClass(s.rain.r24h)}">${nf(s.rain.r24h, 1)}</span>` : '<span class="muted">–</span>'}</td><td class="sub">${s.wl_time ? tShort(s.wl_time) : '–'}<div class="src">${esc(s.wl_src || '')}</div></td></tr>`).join('') || '<tr><td colspan="11" class="empty">ไม่พบสถานี</td></tr>'}</tbody>`;
    $('#sN').textContent = `${rows.length} สถานี`;
  };
  $('#view').innerHTML = `${pageHead('ระดับน้ำและปริมาณน้ำ', 'ทุกสถานีวัดระดับน้ำ คลิกหัวตารางเพื่อเรียงลำดับ คลิกแถวเพื่อดูกราฟ')}${notice()}${staleBanner()}
  <div class="filters"><input id="sQ" placeholder="ค้นหารหัส ชื่อ ลำน้ำ จังหวัด" style="min-width:240px"><select id="sB"><option value="">ทุกลุ่มน้ำหลัก</option>${BASINS.map(b => `<option>${esc(b.name)}</option>`).join('')}</select>
  <select id="sS"><option value="">ทุกสถานะ</option>${SK().map(k => `<option value="${k}" ${f === k ? 'selected' : ''}>${LBL[k]}</option>`).join('')}</select><span id="sN" class="muted small"></span></div>
  <div class="panel tbl"><table class="t" id="sT"></table></div>
  <p class="muted small">* ข้อมูลเก่ากว่า ${nf(META.stale_hours, 0)} ชม. · ปริมาณน้ำคำนวณจากตาราง Rating ของแต่ละสถานี · % ความจุลำน้ำ = ปริมาณน้ำ ÷ ปริมาณน้ำที่ระดับล้นตลิ่ง</p>`;
  ['#sQ', '#sB', '#sS'].forEach(id => $(id).addEventListener('input', draw));
  $('#sT').addEventListener('click', e => { const h = e.target.closest('th[data-k]'); if (!h) return; const [k, d] = STATE.sort.stations; STATE.sort.stations = [h.dataset.k, k === h.dataset.k ? -d : (h.dataset.k === 'code' ? 1 : -1)]; draw(); });
  draw();
}

// ---------------------------------------------------------------- ฝน
async function rain() {
  const cols = [['r15', '15 นาทีล่าสุด'], ['r1h', '1 ชม.'], ['r3h', '3 ชม.'], ['r6h', '6 ชม.'], ['r12h', '12 ชม.'], ['r24h', '24 ชม.'], ['r00', 'ตั้งแต่ 00:00']];
  $('#view').innerHTML = `${pageHead('ฝนจากระบบโทรมาตร', `ฝนราย 15 นาทีถึง ${tFull(META.generated_at)} · วิเคราะห์ความเข้มฝนเพื่อดูว่าฝนตกหนักช่วงเวลาใด`,
    `<select id="rB" aria-label="เลือกลุ่มน้ำหลัก"><option value="">ทุกลุ่มน้ำหลัก</option>${BASINS.map(b => `<option>${esc(b.name)}</option>`).join('')}</select>`)}
  ${notice()}${staleBanner()}
  <div class="panel"><h3>ความเข้มฝนราย 15 นาที · 24 ชั่วโมงล่าสุด</h3>
    <div class="ilegend"><span class="muted">ความเข้มฝน (มม./ชม.)</span>${[['i0', 'ไม่มีฝน'], ...ILEG].map(([k, l]) => `<span><i class="sw ${k}"></i>${l}</span>`).join('')}</div>
    <p class="muted small">แต่ละช่องคือฝนใน 15 นาที แปลงเป็นความเข้มต่อชั่วโมง (มม. ใน 15 นาที × 4) · สีความเข้มฝนใช้ชุดสี Universal Blue ของ RainViewer ชุดเดียวกับภาพเรดาร์ · ช่องฝน 24 ชม. ใช้เกณฑ์ปริมาณฝนของกรมอุตุนิยมวิทยา · ชี้ที่ช่องเพื่อดูค่า คลิกชื่อสถานีเพื่อดูกราฟ</p>
    <div id="hm"><div class="empty">กำลังโหลด…</div></div></div>
  <div class="panel" style="margin-top:14px"><h3>ช่วงที่ฝนตกหนัก (ความเข้ม ≥ 10 มม./ชม.)</h3><div id="heavy"></div></div>
  <div class="panel" style="margin-top:14px"><h3>ฝนรายวันและฝนสะสม 7 วัน (มม.)</h3>
    <div class="filters" style="justify-content:space-between;margin:0 0 6px"><div class="seg" id="accMode"><button data-m="day">ฝนรายวัน</button><button data-m="cum">ฝนสะสม</button></div>
      <span><button class="btn" id="accCsv">ดาวน์โหลด CSV (Excel)</button> <button class="btn" id="accPng">บันทึกภาพตาราง</button></span></div>
    <p class="muted small" id="accNote" style="margin:0 0 6px"></p>
    <div class="tbl"><table class="t" id="aT"></table></div></div>
  <div class="panel" style="margin-top:14px"><h3>ปริมาณฝนสะสม (มม.)</h3>
    <div class="legend" style="margin:0 0 8px"><span class="muted">สีช่อง 24 ชม. ตามเกณฑ์กรมอุตุนิยมวิทยา:</span><span><span class="rc c1">&nbsp;</span> เล็กน้อย 0.1–10.0</span><span><span class="rc c2">&nbsp;</span> ปานกลาง 10.1–35.0</span><span><span class="rc c3">&nbsp;</span> หนัก 35.1–90.0</span><span><span class="rc c4">&nbsp;</span> หนักมาก ≥ 90.1</span></div>
    <div class="tbl"><table class="t" id="rT"></table></div></div>${GOLOK.thiessenPanel()}`;
  let R15 = null;
  try { R15 = await getJSON('data/rain15.json'); } catch { R15 = null; }
  const drawTable = () => {
    const bf = $('#rB').value, [k, dir] = STATE.sort.rain;
    const rows = ST.filter(s => s.rain && (!bf || s.basin === bf)).sort((a, b) => k === 'code' ? a.code.localeCompare(b.code) * dir : ((a.rain[k] ?? -1) - (b.rain[k] ?? -1)) * dir);
    $('#rT').innerHTML = `<thead><tr><th class="sort" data-k="code">สถานี</th><th>ลุ่มน้ำย่อย</th>${cols.map(([c, l]) => `<th class="sort num" data-k="${c}">${l}${k === c ? (dir > 0 ? ' ▴' : ' ▾') : ''}</th>`).join('')}<th>ล่าสุด</th></tr></thead><tbody>
    ${rows.map(s => `<tr class="click" data-go="${esc(s.code)}"><td><span class="code">${esc(s.code)}</span><div class="sub">${esc(s.name)} ${esc(s.province || '')}</div></td><td class="sub">${esc(s.subbasin || '')}</td>
      ${cols.map(([c]) => `<td class="num">${s.rain[c] == null ? '<span class="muted">–</span>' : c === 'r24h' ? `<span class="rc ${rainClass(s.rain[c])}" title="${rainName(s.rain[c])}">${nf(s.rain[c], 1)}</span>` : c === 'r15' && s.rain[c] > 0 ? `<span title="${iname(s.rain[c] * 4)} (${nf(s.rain[c] * 4, 1)} มม./ชม.)"><i class="sw ${iclass(s.rain[c] * 4)}"></i> ${nf(s.rain[c], 1)}</span>` : nf(s.rain[c], 1)}</td>`).join('')}
      <td class="sub">${s.rain_time ? tShort(s.rain_time) : '–'}<div class="src">${esc(s.rain_src || '')}</div></td></tr>`).join('') || '<tr><td colspan="10" class="empty">ไม่มีสถานีวัดฝน</td></tr>'}</tbody>`;
  };
  const drawHeat = () => {
    const bf = $('#rB').value;
    if (!R15 || !R15.stations) { $('#hm').innerHTML = '<div class="empty">ไม่มีข้อมูลฝนราย 15 นาที</div>'; $('#heavy').innerHTML = ''; return; }
    const step = R15.step, t0 = R15.end - (R15.n - 1) * step;
    const sts = R15.stations.filter(x => !bf || x.basin === bf).map(x => {
      const rates = x.v.map(v => irate(v, step));
      let pk = -1; rates.forEach((r, i) => { if (r != null && (pk < 0 || r > rates[pk])) pk = i; });
      const total = x.v.reduce((a, v) => a + (v || 0), 0);
      return { ...x, rates, pk, peak: pk >= 0 ? rates[pk] : 0, total, heavyMin: rates.filter(r => r != null && r >= HEAVY).length * step / 60e3 };
    }).filter(x => x.total > 0).sort((a, b) => b.peak - a.peak || b.total - a.total);
    if (!sts.length) { $('#hm').innerHTML = '<div class="empty">ไม่มีฝนใน 24 ชั่วโมงล่าสุด</div>'; $('#heavy').innerHTML = '<p class="muted">ไม่มีช่วงที่ฝนตกหนัก</p>'; return; }
    const ticks = []; for (let i = 0; i < R15.n; i++) { const t = t0 + i * step; if (new Date(t).getUTCMinutes() === 0 && (new Date(t + 7 * 3600e3).getUTCHours()) % 3 === 0) ticks.push([i, tHM(t)]); }
    const lbl = i => `${tHM(t0 + (i - 1) * step)}–${tHM(t0 + i * step)}`;
    $('#hm').innerHTML = `<div class="hm"><div class="hmrow hmhead"><span>สถานี</span><span class="hmcells hmticks">${ticks.map(([i, l]) => `<i style="left:${(i + 0.5) / R15.n * 100}%">${l}</i>`).join('')}</span><span class="r">ฝนแรงสุด</span><span class="r">ฝนหนักรวม</span><span class="r">ฝน 24 ชม.</span></div>
      ${sts.slice(0, STATE.hmAll ? 999 : 15).map(x => `<div class="hmrow"><a class="hmname" href="#/station/${encodeURIComponent(x.code)}"><b>${esc(x.code)}</b><small>${esc(x.name)}</small></a>
        <span class="hmcells">${x.v.map((v, i) => `<i class="${iclass(x.rates[i])}" title="${lbl(i)} น. · ${v == null ? 'ไม่มีข้อมูล' : `${nf(v, 1)} มม. (${nf(x.rates[i], 1)} มม./ชม. ${iname(x.rates[i])})`}"></i>`).join('')}</span>
        <span class="r"><b>${nf(x.peak, 1)}</b> <span class="u">มม./ชม.</span><small>${iname(x.peak)} · ${lbl(x.pk)} น.</small></span>
        <span class="r">${x.heavyMin ? `<b>${x.heavyMin >= 60 ? `${Math.floor(x.heavyMin / 60)} ชม. ${x.heavyMin % 60 ? (x.heavyMin % 60) + ' นาที' : ''}` : x.heavyMin + ' นาที'}</b>` : '<span class="muted">–</span>'}</span>
        <span class="r">${rainChip(x.total)}</span></div>`).join('')}</div>
      ${sts.length > 15 ? `<div class="more"><button class="btn" id="hmMore">${STATE.hmAll ? 'แสดงเฉพาะ 15 สถานีที่ฝนแรงที่สุด' : `แสดงทั้งหมด ${sts.length} สถานีที่มีฝน`}</button></div>` : ''}`;
    if ($('#hmMore')) $('#hmMore').onclick = () => { STATE.hmAll = !STATE.hmAll; drawHeat(); };
    // ช่วงฝนตกหนักต่อเนื่อง
    const per = [];
    sts.forEach(x => { let st = -1; x.rates.concat([null]).forEach((r, i) => { const h = r != null && r >= HEAVY; if (h && st < 0) st = i; if (!h && st >= 0) { const seg = x.v.slice(st, i); per.push({ x, a: st, b: i - 1, mm: seg.reduce((p, v) => p + (v || 0), 0), max: Math.max(...x.rates.slice(st, i)) }); st = -1; } }); });
    per.sort((p, q) => q.b - p.b || q.max - p.max);
    $('#heavy').innerHTML = per.length ? `<div class="tbl"><table class="t"><thead><tr><th>ช่วงเวลา</th><th>สถานี</th><th class="num">นาน</th><th class="num">ฝนในช่วงนี้ (มม.)</th><th class="num">ความเข้มสูงสุด (มม./ชม.)</th><th>ระดับ</th></tr></thead><tbody>
      ${per.slice(0, STATE.hvAll ? 999 : 12).map(p => `<tr class="click" data-go="${esc(p.x.code)}"><td><b>${tHM(t0 + (p.a - 1) * step)}–${tHM(t0 + p.b * step)} น.</b><div class="sub">${new Date(t0 + p.b * step).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' })}</div></td><td><span class="code">${esc(p.x.code)}</span> <span class="sub">${esc(p.x.name)}</span></td>
        <td class="num">${(p.b - p.a + 1) * 15} นาที</td><td class="num">${nf(p.mm, 1)}</td><td class="num"><b>${nf(p.max, 1)}</b></td><td><i class="sw ${iclass(p.max)}"></i> ${iname(p.max)}</td></tr>`).join('')}</tbody></table></div>${per.length > 12 ? `<div class="more"><button class="btn" id="hvMore">${STATE.hvAll ? 'แสดงเฉพาะ 12 ช่วงล่าสุด' : `แสดงทั้งหมด ${per.length} ช่วง`}</button></div>` : ''}`
      : '<p class="muted">ใน 24 ชั่วโมงล่าสุดไม่มีช่วงที่ความเข้มฝนถึงระดับฝนตกหนัก (≥ 10 มม./ชม.)</p>';
  };
  $('#heavy').addEventListener('click', e => { if (e.target.id === 'hvMore') { STATE.hvAll = !STATE.hvAll; drawHeat(); } });
  // วันตามปฏิทิน 00:00–24:00: ช่วงที่ k (1 = เมื่อวาน) สิ้นสุด 24:00 ของวันนั้น
  const E = META.rain_day_end, DAY = 864e5;
  const dShort = t => new Date(t).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' });
  STATE.accMode = STATE.accMode || 'day';
  STATE.sort.acc = STATE.sort.acc || ['c1', -1];
  // คอลัมน์: [key, หัวบรรทัด 1, หัวบรรทัด 2, ฟังก์ชันค่า, ฟังก์ชัน % ความครบ]
  const accCols = () => {
    const today = ['c0', 'วันนี้', `${dShort(E)} 00:00 – ปัจจุบัน`, s => s.rain.r00, () => null];
    if (STATE.accMode === 'day') return [...[7, 6, 5, 4, 3, 2, 1].map(k => [`c${k}`, dShort(E - k * DAY), `00:00 – 24:00`,
      s => (s.rain.day || [])[k - 1], s => (s.rain.day_cov || [])[k - 1]]), today];
    // ฝนสะสม k วัน = ฝนวันนี้ (00:00–ปัจจุบัน) + ฝนรายวันย้อนหลัง k−1 วัน → ทุกคอลัมน์สิ้นสุดที่เวลาปัจจุบัน
    const upto = tHM(META.data_time || META.generated_at);
    return [1, 2, 3, 4, 5, 6, 7].map(k => [`c${k}`, `${k} วัน`, k === 1 ? `${dShort(E)} (ถึง ${upto} น.)` : `${dShort(E - (k - 1) * DAY)} – ${dShort(E)} ${upto} น.`,
      s => { if (s.rain.r00 == null) return null; const d = (s.rain.day || []).slice(0, k - 1); return d.some(v => v == null) ? null : Math.round((s.rain.r00 + d.reduce((a, v) => a + v, 0)) * 10) / 10; },
      s => { const c = [s.rain.r00_cov, ...(s.rain.day_cov || []).slice(0, k - 1)].filter(v => v != null); return c.length ? Math.min(...c) : null; }]);
  };
  const accRows = () => {
    const bf = $('#rB').value, [k, dir] = STATE.sort.acc, col = accCols().find(c => c[0] === k);
    return ST.filter(s => s.rain && (s.rain.day || []).some(v => v != null) && (!bf || s.basin === bf))
      .sort((a, b) => !col ? a.code.localeCompare(b.code) * dir : ((col[3](a) ?? -1) - (col[3](b) ?? -1)) * dir || a.code.localeCompare(b.code));
  };
  const accCell = (s, c) => {
    const v = c[3](s), cv = c[4](s), mark = cv != null && cv < 90 ? `<sup title="ข้อมูลครบ ${cv}%">*</sup>` : '';
    if (v == null) return '<span class="muted">–</span>';
    return (STATE.accMode === 'day' && c[0] !== 'c0' ? `<span class="rc ${rainClass(v)}" title="${rainName(v)}">${nf(v, 1)}</span>`
      : `<span class="accv" style="--a:${Math.min(1, v / (STATE.accMode === 'day' ? 90 : 300)).toFixed(2)}">${nf(v, 1)}</span>`) + mark;
  };
  const drawAcc = () => {
    const cols = accCols(), rows = accRows(), [k, dir] = STATE.sort.acc;
    document.querySelectorAll('#accMode button').forEach(b => b.classList.toggle('on', b.dataset.m === STATE.accMode));
    $('#accNote').innerHTML = (STATE.accMode === 'day'
      ? 'ฝนรายวันนับตามวันปฏิทิน 00:00–24:00 · สีตามเกณฑ์ปริมาณฝนของกรมอุตุนิยมวิทยา (เล็กน้อย 0.1–10.0 · ปานกลาง 10.1–35.0 · หนัก 35.1–90.0 · หนักมาก ≥ 90.1 มม.)'
      : 'ฝนสะสม N วัน = ฝน N วันล่าสุดนับย้อนจากปัจจุบัน (วันนี้ตั้งแต่ 00:00 ถึงเวลาข้อมูลล่าสุด + ฝนรายวันย้อนหลัง N−1 วัน) ทุกคอลัมน์สิ้นสุดที่เวลาปัจจุบัน · ใช้ดูว่าพื้นที่มีฝนสะสมมากแค่ไหนในช่วงที่ผ่านมา (ดินอิ่มน้ำ เสี่ยงน้ำหลาก/น้ำท่วม) · <a href="#/about">วิธีอ่าน</a>')
      + (STATE.accMode === 'day' ? ' · "วันนี้" = ฝนตั้งแต่ 00:00 ถึงเวลาปรับปรุงล่าสุด (ยังไม่ครบวัน)' : '') + ' · * ข้อมูลราย 15 นาทีในช่วงนั้นไม่ครบ 90% ค่าจริงอาจสูงกว่านี้';
    $('#aT').innerHTML = `<thead><tr><th class="sort" data-k="code">สถานี</th><th>ลุ่มน้ำย่อย</th><th>จังหวัด</th>${cols.map(c => `<th class="sort num${c[0] === 'c0' ? ' today' : ''}" data-k="${c[0]}">${c[1]}${k === c[0] ? (dir > 0 ? ' ▴' : ' ▾') : ''}<div class="thsub">${c[2].replace(' – ', '<br>– ')}</div></th>`).join('')}</tr></thead><tbody>
      ${rows.map(s => `<tr class="click" data-go="${esc(s.code)}"><td><span class="code">${esc(s.code)}</span><div class="sub">${esc(s.name)}</div></td><td class="sub">${esc(s.subbasin || '')}</td><td class="sub">${esc(s.province || '')}</td>${cols.map(c => `<td class="num${c[0] === 'c0' ? ' today' : ''}">${accCell(s, c)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="11" class="empty">ไม่มีข้อมูลฝน</td></tr>'}</tbody>`;
  };
  $('#accMode').onclick = e => { const b = e.target.closest('button[data-m]'); if (!b) return; STATE.accMode = b.dataset.m; STATE.sort.acc = ['c' + (b.dataset.m === 'day' ? 1 : 7), -1]; drawAcc(); };
  $('#aT').addEventListener('click', e => { const h = e.target.closest('th[data-k]'); if (h) { const [k, d] = STATE.sort.acc; STATE.sort.acc = [h.dataset.k, k === h.dataset.k ? -d : -1]; drawAcc(); return; } const tr = e.target.closest('tr[data-go]'); if (tr) location.hash = '#/station/' + encodeURIComponent(tr.dataset.go); });
  const csvq = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
  $('#accCsv').onclick = () => {
    const at = new Date(META.generated_at).toLocaleString('sv-SE', TZ), mode = STATE.accMode, cols = accCols();
    const head = ['รหัสสถานี', 'ชื่อ', 'ลุ่มน้ำหลัก', 'ลุ่มน้ำย่อย', 'อำเภอ', 'จังหวัด', ...cols.map(c => `${mode === 'day' ? 'ฝนรายวัน' : 'ฝนสะสม'} ${c[1]} (${c[2]}) มม.`), ...cols.filter(c => c[0] !== 'c0').map(c => `ข้อมูลครบ ${c[1]} (%)`), 'แหล่งข้อมูล'];
    const lines = accRows().map(s => [s.code, s.name, s.basin || '', s.subbasin || '', s.district || '', s.province || '',
      ...cols.map(c => c[3](s) ?? ''), ...cols.filter(c => c[0] !== 'c0').map(c => c[4](s) ?? ''), s.rain_src || ''].map(csvq).join(','));
    const title = `${mode === 'day' ? 'ฝนรายวัน (วันปฏิทิน 00:00–24:00)' : 'ฝนสะสม 1–7 วัน นับย้อนจากปัจจุบัน (รวมฝนวันนี้)'} ข้อมูล ณ ${at} (เวลาประเทศไทย) · ${META.org_name || ''}`;
    const blob = new Blob(['\ufeff' + csvq(title) + '\n' + head.map(csvq).join(',') + '\n' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${mode === 'day' ? 'ฝนรายวัน' : 'ฝนสะสม'}_${at.slice(0, 10)}_${at.slice(11, 16).replace(':', '')}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#accPng').onclick = () => accPNG(accRows(), accCols(), STATE.accMode);
  $('#rB').onchange = () => { drawHeat(); drawTable(); drawAcc(); };
  $('#rT').addEventListener('click', e => { const h = e.target.closest('th[data-k]'); if (!h) return; const [k, d] = STATE.sort.rain; STATE.sort.rain = [h.dataset.k, k === h.dataset.k ? -d : -1]; drawTable(); });
  drawHeat(); drawTable(); drawAcc();
}

// ---------------------------------------------------------------- สถานี
async function station(code) {
  const s = BYCODE[code];
  if (!s) { $('#view').innerHTML = `<div class="empty">ไม่พบสถานี ${esc(code)} — <a href="#/stations">กลับไปหน้ารายการ</a></div>`; return; }
  $('#view').innerHTML = `${staleBanner()}${s.off_wl || s.off_rain ? `<div class="offnote">${[s.off_wl && offText(s.off_wl, 'ระดับน้ำ'), s.off_rain && offText(s.off_rain, 'ฝน')].filter(Boolean).join(' ')}${s.off_wl && s.off_wl.k === 'stale' && s.wl_last != null ? ` <span class="sub">ค่าระดับน้ำล่าสุดที่ได้รับ ${nf(s.wl_last, 2)} ม.รทก. ไม่ใช้ประเมินสถานการณ์</span>` : ''}</div>` : ''}<div class="st-head ${s.has_wl ? s.status : ''}">${picon('station')}<div class="phm"><div class="sub"><a href="#/basins/${encodeURIComponent(s.basin || '')}">${esc(s.basin || '')}</a> › ${esc(s.subbasin || '')}</div>
    <h1>${esc(s.code)} ${esc(s.name)}</h1><div class="muted small">${esc([s.river, ...placeParts(s)].filter(Boolean).join(' · '))}</div></div>
    <div>${s.has_wl ? `<span class="spill ${s.off_wl ? 'off ' + s.off_wl.k : s.status}">${s.off_wl ? OFF[s.off_wl.k].lbl : LBL[s.status]}</span>` : '<span class="spill rainst">สถานีวัดฝน</span>'}</div></div>
  <div class="facts">
   ${s.has_wl ? `<div class="fact"><div class="k">ระดับน้ำ</div><div class="v">${s.wl != null ? nf(s.wl, 2) : '–'} <small style="font-size:13px">ม.รทก.</small></div><div class="s">${s.wl_time ? tShort(s.wl_time) : ''}${s.stale ? ' (ข้อมูลเก่า)' : ''}</div></div>
   <div class="fact"><div class="k">เทียบระดับตลิ่ง</div><div class="v">${s.to_bank != null ? (s.to_bank > 0 ? '+' : '') + nf(s.to_bank, 2) : '–'} <small style="font-size:13px">ม.</small></div><div class="s">${s.tele ? 'เกณฑ์สีแดง' : 'ตลิ่ง'} ${nf(bankOf(s), 2)} · เฝ้าระวัง ${nf(s.watch_level, 2)}${s.flood_level != null && s.flood_level !== bankOf(s) ? ' · เกณฑ์แดง ' + nf(s.flood_level, 2) : ''}</div></div>
   <div class="fact"><div class="k">ปริมาณน้ำ</div><div class="v">${qCell(s)} <small style="font-size:13px">ลบ.ม./วิ</small></div><div class="s">${s.q_pct != null ? nf(s.q_pct, 0) + '% ของความจุลำน้ำ (' + nf(s.q_flood, 1) + ')' : s.rating ? 'Rating ' + esc(s.rating.label || '') : s.q_source === 'hydroflow' ? 'วัดจาก HydroFlow' : 'ยังไม่มีตาราง Rating'}</div></div>
   <div class="fact"><div class="k">แนวโน้ม</div><div class="v">${trend(s.trend, s.d1h)}</div><div class="s">3 ชม. ${sgn(s.d3h)} · 24 ชม. ${sgn(s.d24h)} ม.</div></div>` : ''}
   ${s.rain ? `<div class="fact"><div class="k">ฝน 24 ชม.</div><div class="v">${nf(s.rain.r24h, 1)} <small style="font-size:13px">มม.</small></div><div class="s">${rainName(s.rain.r24h)} · 1 ชม. ${nf(s.rain.r1h, 1)} · ตั้งแต่ 00:00 ${nf(s.rain.r00, 1)}</div></div>` : ''}
   ${s.warn_time_h ? `<div class="fact"><div class="k">ระยะเวลาเตือนภัย</div><div class="v">${esc(s.warn_time_h)} <small style="font-size:13px">ชม.</small></div><div class="s">ตามแนวทางการเฝ้าระวังฯ</div></div>` : ''}
  </div>
  ${stInfo(s)}
  <div class="panel"><div class="filters" style="justify-content:space-between"><div class="seg" id="rg">${RANGES().map(d => `<button data-d="${d}" class="${STATE.range === d ? 'on' : ''}">${d} วัน</button>`).join('')}</div>${s.has_wl ? `<label class="small chk" title="ขยายแกนกราฟให้เห็นเส้นระดับตลิ่ง/เฝ้าระวัง และเส้นความจุลำน้ำเสมอ"><input type="checkbox" id="thrChk" ${STATE.showThr !== false ? 'checked' : ''}> แสดงเส้นตลิ่งและความจุลำน้ำ</label>` : ''}
   <span>${s.has_wl && ST.filter(x => x.has_wl && x.subbasin === s.subbasin).length >= 2 ? `<a class="btn" href="#/compare/${encodeURIComponent(s.subbasin)}?with=${encodeURIComponent(s.code)}">เปรียบเทียบกับสถานีในลำน้ำเดียวกัน</a> ` : ''}<button class="btn" id="png" title="บันทึกกราฟทั้งหมดของสถานีนี้เป็นภาพ PNG">บันทึกภาพกราฟ</button> <button class="btn" id="csv">ดาวน์โหลด CSV</button></span></div><div id="charts"><div class="empty">กำลังโหลดกราฟ…</div></div></div>
  <p class="muted small" id="srcNote">แหล่งข้อมูล: ${[s.has_wl ? `ระดับน้ำจาก ${esc(s.wl_src)}` : '', s.q_source === 'hydroflow' ? 'ปริมาณน้ำวัดจาก HydroFlow' : s.rating ? `ปริมาณน้ำคำนวณจากตาราง Rating ${esc(s.rating.rname || '')}${s.rating.label ? ' (' + esc(s.rating.label) + ')' : ''}` : '', s.rain ? `ฝนจาก ${esc(s.rain_src)}` : ''].filter(Boolean).join(' · ') || '–'}</p>
  ${s.threshold_note ? `<p class="muted small">หมายเหตุเกณฑ์: ${esc(s.threshold_note)}</p>` : ''}`;
  let ser;
  try { ser = SERIES[code] || (SERIES[code] = await getJSON(`data/series/${encodeURIComponent(code)}.json`)); }
  catch { $('#charts').innerHTML = '<div class="empty">ไม่มีข้อมูลอนุกรมเวลา</div>'; return; }
  const qcn = (ser.qc || []).length, qfn = (ser.qc_fix || []).length;
  if (qfn && $('#srcNote')) $('#srcNote').insertAdjacentHTML('afterend', `<p class="muted small">มีค่าที่ผู้ดูแลระบบตรวจสอบและแก้ไขแล้ว ${qfn} ค่าในช่วงที่แสดง</p>`);
  if (qcn && $('#srcNote')) $('#srcNote').insertAdjacentHTML('afterend', `<p class="muted small">ตรวจคุณภาพข้อมูลแล้ว: ไม่แสดงค่าผิดปกติจากเครื่องวัด ${qcn} ค่าในช่วงที่แสดง (${[...new Set(ser.qc.map(x => x[2] === 'rain' ? 'ฝน' : 'ระดับน้ำ'))].join(', ')})</p>`);
  const ru = (ser.rating_use || []).filter(x => x[2] || x[0]);
  if (ru.length > 1 && $('#srcNote')) $('#srcNote').insertAdjacentHTML('afterend', `<p class="muted small">ปริมาณน้ำในช่วงที่แสดงคำนวณจากตาราง Rating ต่างชุดตามช่วงเวลา: ${ru.map(x => `${x[2] ? esc(x[2]) : 'ไม่คำนวณ'}${x[3] ? ' (' + esc(x[3]) + ')' : ''} ${x[0] ? 'ตั้งแต่ ' + tShort(x[0]) : ''}`).join(' → ')}</p>`);
  const drawCharts = () => {
    const t0 = META.generated_at - STATE.range * 86400e3, cut = a => a.filter(p => p[0] >= t0);
    const box = $('#charts'); box.innerHTML = '';
    const srcLbl = x => x ? ` · ที่มา: ${x}` : '';
    if (s.has_wl) box.append(chart(cut(ser.wl), { title: 'ระดับน้ำ (ม.รทก.)' + srcLbl(s.wl_src), unit: 'ม.', d: 2, color: 'var(--series)', lines: thrLines(s), allLines: STATE.showThr !== false, t0 }));
    if (s.has_wl) box.append(ser.q.length ? chart(cut(ser.q), { title: ser.q_source === 'hydroflow' ? 'ปริมาณน้ำ (ลบ.ม./วินาที) · ที่มา: HydroFlow (ค่าวัด)' : 'ปริมาณน้ำ (ลบ.ม./วินาที) แปลงจากระดับน้ำด้วยตาราง Rating' + srcLbl(s.wl_src), unit: 'ลบ.ม./วิ', d: 1, color: 'var(--q)', lines: [[s.q_flood, '#dc3c3d', 'ความจุลำน้ำ']], allLines: STATE.showThr !== false, t0 })
      : Object.assign(document.createElement('div'), { className: 'chart', innerHTML: '<div class="ctitle"><span>ปริมาณน้ำ (ลบ.ม./วินาที)</span></div><div class="empty">สถานีนี้ยังไม่มีตาราง Rating จึงยังแสดงปริมาณน้ำไม่ได้</div>' }));
    if (s.rain) {
      const hourly = STATE.range > 1, src = cut(ser.rain);
      let pts = src;
      if (hourly) { const m = {}; src.forEach(([t, v]) => { const h = Math.ceil(t / 3600e3) * 3600e3; m[h] = (m[h] || 0) + v; }); pts = Object.entries(m).map(([t, v]) => [+t, +v.toFixed(1)]).sort((a, b) => a[0] - b[0]); }
      const stp = hourly ? 3600e3 : 900e3;
      const rc = box.appendChild(chart(pts, { title: (hourly ? 'ฝนรายชั่วโมง (มม.) รวมจากค่าราย 15 นาที' : 'ฝนราย 15 นาที (มม.)') + srcLbl(s.rain_src), unit: 'มม.', d: 1, bars: true, step: stp, t0,
        barColor: v => ICOL[iclass(irate(v, stp))] }));
      const pk = pts.reduce((m, p) => p[1] != null && (!m || p[1] > m[1]) ? p : m, null);
      const heavyN = pts.filter(p => irate(p[1], stp) >= HEAVY).length;
      rc.insertAdjacentHTML('beforeend', `<div class="ianalysis"><span class="ilegend">${ILEG.map(([k, l]) => `<span><i class="sw ${k}"></i>${l}</span>`).join('')} <span class="muted">มม./ชม.</span></span>
        <span>${pk && pk[1] > 0 ? `ฝนแรงสุดในช่วงที่แสดง <b>${nf(pk[1], 1)} มม.</b> ใน ${hourly ? '1 ชม.' : '15 นาที'} (${nf(irate(pk[1], stp), 1)} มม./ชม. · <b>${iname(irate(pk[1], stp))}</b>) เวลา ${tHM(pk[0] - stp)}–${tHM(pk[0])} น. ${new Date(pk[0]).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' })}${heavyN ? ` · ความเข้มระดับฝนหนักขึ้นไป ${heavyN * stp / 60e3} นาที` : ''}` : 'ไม่มีฝนในช่วงที่แสดง'}</span></div>`);
    }
    box.querySelectorAll('.chart').forEach(c => addSaveBtn(c, `${s.code}_${c.querySelector('.ctitle span').textContent.split(' ')[0]}`, `${s.code} ${s.name}`));
    if (!box.children.length) box.innerHTML = '<div class="empty">ไม่มีข้อมูล</div>';
  };
  drawCharts();
  $('#rg').onclick = e => { const b = e.target.closest('button'); if (!b) return; STATE.range = +b.dataset.d; $('#rg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); drawCharts(); };
  if ($('#thrChk')) $('#thrChk').onchange = e => { STATE.showThr = e.target.checked; drawCharts(); };
  $('#png').onclick = () => exportPNG([...$('#charts').querySelectorAll('.chart')], `${s.code}_กราฟ_${STATE.range}วัน`, `${s.code} ${s.name}`, `ย้อนหลัง ${STATE.range} วัน`);
  $('#csv').onclick = () => {
    const m = {}; const put = (arr, i) => arr.forEach(([t, v]) => { (m[t] = m[t] || [t, '', '', ''])[i] = v ?? ''; });
    put(ser.wl, 1); put(ser.q, 2); put(ser.rain, 3);
    const rows = Object.values(m).sort((a, b) => a[0] - b[0]).map(r => [new Date(r[0]).toLocaleString('sv-SE', TZ), ...r.slice(1)].join(','));
    const blob = new Blob(['﻿เวลา (เวลาประเทศไทย),ระดับน้ำ (ม.รทก.),ปริมาณน้ำ (ลบ.ม./วิ),ฝน 15 นาที (มม.)\n' + rows.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${s.code}_${new Date(META.generated_at).toLocaleDateString('sv-SE', TZ)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
}

// ภาพตารางฝนรายวัน/ฝนสะสม (PNG) วาดด้วย canvas
function accPNG(rows, cols, mode) {
  const W = 1360, rh = 30, top = 112, H = top + 58 + rh * rows.length + 50, dpr = 2;
  const cv = document.createElement('canvas'); cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext('2d'); g.scale(dpr, dpr); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  const F = 'Sarabun, "Noto Sans Thai", Tahoma, sans-serif';
  g.fillStyle = '#0b3d62'; g.font = `bold 22px ${F}`; g.fillText(mode === 'day' ? 'ฝนรายวัน (มม.) — วันปฏิทิน 00:00–24:00' : 'ฝนสะสม 1–7 วัน (มม.) — นับย้อนจากปัจจุบัน รวมฝนวันนี้', 24, 38);
  g.fillStyle = '#5b6b78'; g.font = `14px ${F}`;
  g.fillText(`${META.org_name || ''} · ข้อมูล ณ ${new Date(META.generated_at).toLocaleString(LOC, TZ)} · ${mode === 'day' ? '"วันนี้" = ตั้งแต่ 00:00 ถึงเวลาข้อมูลล่าสุด' : 'ฝนสะสม N วัน = ฝน N วันล่าสุด สิ้นสุดที่เวลาข้อมูลล่าสุด'} · * ข้อมูลไม่ครบ`, 24, 64);
  const xs = [24, 100, 260, 380], x0 = 490, cw = (W - 24 - x0) / cols.length; cols.forEach((_, i) => xs.push(x0 + i * cw));
  const y0 = top; g.fillStyle = '#eaf6fc'; g.fillRect(16, y0 - 10, W - 32, 58);
  g.fillStyle = '#0b3d62'; g.font = `bold 14px ${F}`;
  ['สถานี', 'ลำน้ำ', 'ลุ่มน้ำย่อย', 'จังหวัด'].forEach((t, i) => g.fillText(t, xs[i], y0 + 14));
  g.textAlign = 'right';
  cols.forEach((c, i) => { g.font = `bold 14px ${F}`; g.fillStyle = '#0b3d62'; g.fillText(c[1], xs[4 + i] + cw - 8, y0 + 8); g.font = `10.5px ${F}`; g.fillStyle = '#5b6b78'; const [p1, p2] = c[2].split(' – '); g.fillText(p1, xs[4 + i] + cw - 8, y0 + 24); g.fillText('– ' + (p2 || ''), xs[4 + i] + cw - 8, y0 + 38); });
  g.textAlign = 'left';
  const clip = (t, w) => { t = String(t || ''); while (t && g.measureText(t).width > w) t = t.slice(0, -1); return t; };
  rows.forEach((s, r) => {
    const y = y0 + 48 + rh * r;
    if (r % 2) { g.fillStyle = '#f7fafc'; g.fillRect(16, y, W - 32, rh); }
    g.fillStyle = '#1d2b36'; g.font = `bold 14px ${F}`; g.fillText(s.code, xs[0], y + 20);
    g.font = `13px ${F}`; g.fillStyle = '#33475b';
    g.fillText(clip(s.name, 150), xs[1], y + 20); g.fillText(clip(s.subbasin, 112), xs[2], y + 20); g.fillText(clip(s.province, 105), xs[3], y + 20);
    g.textAlign = 'right';
    cols.forEach((c, i) => { const v = c[3](s), cvg = c[4](s), daily = mode === 'day' && c[0] !== 'c0' && v != null;
      g.fillStyle = daily && v >= 90.1 ? '#c10000' : daily && v >= 35.1 ? '#b86e00' : '#1d2b36'; g.font = `${daily && v > 35 ? 'bold ' : ''}14px ${F}`;
      g.fillText(v == null ? '–' : nf(v, 1) + (cvg != null && cvg < 90 ? '*' : ''), xs[4 + i] + cw - 8, y + 20); });
    g.textAlign = 'left';
  });
  g.fillStyle = '#8a99a6'; g.font = `12px ${F}`; g.fillText('ข้อมูลจากระบบโทรมาตรเป็นข้อมูลเบื้องต้นที่ยังไม่ผ่านการตรวจสอบ' + (mode === 'day' ? ' · สีตัวเลข: แดงส้ม = ฝนหนัก 35.1–90.0 มม., แดงเข้ม = ฝนหนักมาก ≥ 90.1 มม. (เกณฑ์กรมอุตุนิยมวิทยา)' : ''), 24, H - 18);
  cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${mode === 'day' ? 'ฝนรายวัน' : 'ฝนสะสม'}_${new Date(META.generated_at).toLocaleDateString('sv-SE', TZ)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); });
}

// พื้นที่หลังเวลาปัจจุบัน (1/4 ทางขวาของกราฟ) + เส้นบอกเวลาปัจจุบัน
function futureBg(X, nowT, x1, W, R, T, H, B) {
  return `<rect x="${X(nowT)}" y="${T}" width="${X(x1) - X(nowT)}" height="${H - T - B}" fill="#f6f8fb"/>` +
    `<line x1="${X(nowT)}" x2="${X(nowT)}" y1="${T}" y2="${H - B}" stroke="#56636f" stroke-width="1" stroke-dasharray="3 3"/>` +
    `<text x="${X(nowT) + 6}" y="${T + 14}" font-size="12" fill="#56636f">ปัจจุบัน ${tHM(nowT)} น.</text>`;
}
// กราฟเส้น/แท่งแกนเดียว พร้อมเส้นเกณฑ์และ tooltip
function chart(pts, o) {
  const W = 1000, H = 250, Lm = 58, R = 16, T = 12, B = 30;
  const el = document.createElement('div'); el.className = 'chart';
  const good = pts.filter(p => p[1] != null);
  const legend = (o.lines || []).filter(l => l[0] != null).map(([v, c, n]) => `<span><i class="dash" style="border-color:${c}"></i>${n} ${nf(v, o.d)}</span>`).join('');
  el.innerHTML = `<div class="ctitle"><span>${esc(o.title)}</span><span class="lg">${legend}</span></div>`;
  if (!good.length) { el.innerHTML += '<div class="empty">ไม่มีข้อมูลในช่วงนี้</div>'; return el; }
  const nowT = o.bars ? META.generated_at : Math.max(META.generated_at, good[good.length - 1][0]), x0 = o.t0, x1 = nowT + (nowT - x0) / 3;   // เวลาปัจจุบันอยู่ที่ 3/4 ของกราฟ
  const ys = good.map(p => p[1]), ymaxD = Math.max(...ys), yminD = Math.min(...ys);
  const span = Math.max(ymaxD - yminD, o.bars ? 1 : 0.5);
  // allLines: ขยายแกนให้เห็นเส้นเกณฑ์ (ตลิ่ง/ความจุลำน้ำ) เสมอ · ไม่ตั้ง = แสดงเฉพาะเส้นที่อยู่ใกล้ช่วงข้อมูล
  const thr = (o.lines || []).map(l => l[0]).filter(v => v != null && (o.allLines || (v <= ymaxD + span * 1.5 && v >= yminD - span * 1.5)));
  let y0 = o.bars ? 0 : Math.min(yminD, ...thr), y1 = Math.max(ymaxD, ...thr, o.bars ? 1 : -Infinity);
  const pad = (y1 - y0 || 1) * .08; y1 += pad; if (!o.bars) y0 -= pad;
  el.querySelector('.lg').innerHTML = (o.lines || []).filter(l => l[0] != null).map(([v, c, n]) => `<span><i class="dash" style="border-color:${c}"></i>${n} ${nf(v, o.d)}${v > y1 ? ' (สูงกว่าช่วงกราฟ)' : v < y0 ? ' (ต่ำกว่าช่วงกราฟ)' : ''}</span>`).join('');
  const X = v => Lm + (v - x0) / (x1 - x0) * (W - Lm - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const stepV = (() => { const s = (y1 - y0) / 4, p = 10 ** Math.floor(Math.log10(s)); return [1, 2, 2.5, 5, 10].find(k => k * p >= s) * p; })();
  let g = futureBg(X, nowT, x1, W, R, T, H, B);
  for (let v = Math.ceil(y0 / stepV) * stepV; v <= y1 + 1e-9; v += stepV) g += `<line x1="${Lm}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e7e7e7"/><text x="${Lm - 7}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="#56636f">${nf(Math.abs(v) < 1e-9 ? 0 : v, Number.isInteger(+stepV.toFixed(6)) ? 0 : stepV < .1 ? 2 : 1)}</text>`;
  const day = 86400e3, tstep = (x1 - x0) <= 1.1 * day ? 3 * 3600e3 : day;
  for (let t = Math.ceil((x0 + 7 * 3600e3) / tstep) * tstep - 7 * 3600e3; t <= x1; t += tstep) {
    const lab = tstep === day ? new Date(t).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' }) : tHM(t);
    g += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="#f0f0f0"/><text x="${X(t)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="#56636f">${lab}</text>`;
  }
  // เส้นเกณฑ์ + ป้ายชื่อ (ป้ายที่ชิดกันเกินไปย้ายไปใต้เส้น)
  let lastLy = -1e9;
  (o.lines || []).filter(l => l[0] != null && l[0] >= y0 && l[0] <= y1).sort((a, b) => b[0] - a[0]).forEach(([v, c, n]) => {
    let ly = Y(v) - 5; if (ly - lastLy < 14) ly = Y(v) + 15; lastLy = ly;
    g += `<line x1="${Lm}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="${c}" stroke-width="1.6" stroke-dasharray="7 5"/>`
      + `<text x="${Lm + 6}" y="${ly}" font-size="12" font-weight="600" fill="${c}" paint-order="stroke" stroke="#fff" stroke-width="3">${esc(n || '')} ${nf(v, o.d)}</text>`;
  });
  if (o.bars) {
    const bw = Math.max(1.2, (W - Lm - R) * o.step / (x1 - x0) - (o.step > 900e3 ? 2 : 0.6));
    good.forEach(([t, v]) => { if (v > 0) { const h = Math.max(1, Y(0) - Y(v)); g += `<rect x="${(X(t) - bw).toFixed(1)}" y="${(Y(0) - h).toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="${bw > 6 ? 2 : 0}" fill="${o.barColor ? o.barColor(v) : '#257de0'}"${o.barColor ? ' stroke="#2370cd" stroke-width="0.4"' : ''}/>`; } });
  } else {
    let d = '', prev = null; pts.forEach(([t, v]) => { if (v == null) { prev = null; return; } d += (prev == null || t - prev > 3 * 900e3 ? 'M' : 'L') + X(t).toFixed(1) + ' ' + Y(v).toFixed(1); prev = t; });
    g += `<path d="${d}" fill="none" stroke="${o.color}" stroke-width="2" stroke-linejoin="round"/>`;
    const last = good[good.length - 1]; g += `<circle cx="${X(last[0])}" cy="${Y(last[1])}" r="4.5" fill="${o.color}" stroke="#fff" stroke-width="2"/>`;
  }
  g += `<line x1="${Lm}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#c2c2c2"/><line class="cx" y1="${T}" y2="${H - B}" stroke="#8a96a3" visibility="hidden"/><circle class="cd" r="4" fill="#17202b" visibility="hidden"/>`;
  el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">${g}</svg><div class="tip hidden"></div>`);
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), cx = svg.querySelector('.cx'), cd = svg.querySelector('.cd');
  const move = ev => {
    const r = svg.getBoundingClientRect(), px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * W;
    const vx = x0 + (px - Lm) / (W - Lm - R) * (x1 - x0);
    let lo = 0, hi = good.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; good[m][0] < vx ? lo = m : hi = m; }
    const p = Math.abs(good[lo][0] - vx) < Math.abs(good[hi][0] - vx) ? good[lo] : good[hi];
    cx.setAttribute('x1', X(p[0])); cx.setAttribute('x2', X(p[0])); cx.setAttribute('visibility', 'visible');
    if (!o.bars) { cd.setAttribute('cx', X(p[0])); cd.setAttribute('cy', Y(p[1])); cd.setAttribute('visibility', 'visible'); }
    const lbl = o.bars ? `${tHM(p[0] - o.step)}–${tHM(p[0])} น.` : `${tHM(p[0])} น.`;
    tip.innerHTML = `${new Date(p[0]).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' })} ${lbl}<br><b>${nf(p[1], o.d)}</b> ${o.unit}`;
    tip.classList.remove('hidden');
    const left = X(p[0]) / W * r.width; tip.style.left = Math.max(0, Math.min(r.width - 170, left + 12)) + 'px'; tip.style.top = '30px';
  };
  svg.addEventListener('mousemove', move); svg.addEventListener('touchmove', move, { passive: true });
  svg.addEventListener('mouseleave', () => { tip.classList.add('hidden'); cx.setAttribute('visibility', 'hidden'); cd.setAttribute('visibility', 'hidden'); });
  return el;
}

// ---------------------------------------------------------------- เปรียบเทียบกราฟในลำน้ำเดียวกัน
// ลำดับสีคงที่ตามลำดับสถานี (ต้นน้ำ→ท้ายน้ำ) ผ่านการตรวจ CVD แล้ว ไม่ใช้สีแดง/เขียวสถานะ
const CAT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2', '#008a17', '#7a8794'];
const MODES = {
  bank: { label: 'เทียบระดับตลิ่ง', title: 'ระดับน้ำเทียบระดับตลิ่ง (ม.) — 0 = ระดับตลิ่ง, ค่าบวก = สูงกว่าตลิ่ง', unit: 'ม.', d: 2, need: s => bankOf(s) != null },
  wl: { label: 'ระดับน้ำ (ม.รทก.)', title: 'ระดับน้ำ (ม.รทก.)', unit: 'ม.', d: 2, need: () => true },
  delta: { label: 'การเปลี่ยนแปลง', title: 'ระดับน้ำเปลี่ยนแปลงจากต้นช่วงเวลา (ม.) — ดูจังหวะน้ำขึ้น-ลงจากต้นน้ำถึงท้ายน้ำ', unit: 'ม.', d: 2, need: () => true },
  q: { label: 'ปริมาณน้ำ', title: 'ปริมาณน้ำ (ลบ.ม./วินาที) จากตาราง Rating หรือวัดจาก HydroFlow', unit: 'ลบ.ม./วิ', d: 1, need: s => !!s.rating || s.q_source === 'hydroflow' },
};
async function compare(name) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const subOf = s => s.subbasin || s.river || 'ไม่ระบุลำน้ำย่อย';
  const wls = ST.filter(s => s.has_wl);
  const subs = [...new Set(wls.map(subOf))].sort((a, b) => a.localeCompare(b, 'th'));
  const basinOf = n => (wls.find(s => subOf(s) === n) || {}).basin || 'อื่นๆ';
  const groups = [...new Set(subs.map(basinOf))].sort((a, b) => a.localeCompare(b, 'th'));
  const cnt = n => wls.filter(s => subOf(s) === n).length;
  if (!name) name = subs[0] || '';
  const list = wls.filter(s => subOf(s) === name).sort((a, b) => (a.sort_order ?? 9999) - (b.sort_order ?? 9999) || a.code.localeCompare(b.code));
  if (STATE.prevPage !== 'compare' || !STATE.cmpMode) STATE.cmpMode = 'wl';   // เปิดหน้าใหม่ → เริ่มที่ระดับน้ำ (ม.รทก.)
  if (!STATE.cmpOff || STATE.cmpSub !== name) { STATE.cmpOff = new Set(); STATE.cmpSub = name; }
  $('#view').innerHTML = `${pageHead('เปรียบเทียบกราฟในลำน้ำเดียวกัน', 'สถานีเรียงจากต้นน้ำไปท้ายน้ำ สีของแต่ละสถานีคงที่ · คลิกชื่อสถานีเพื่อซ่อน/แสดง')}${staleBanner()}
  <div class="filters"><select id="cSub">${groups.map(g => `<optgroup label="${esc(g)}">${subs.filter(n => basinOf(n) === g).map(n => `<option value="${esc(n)}" ${n === name ? 'selected' : ''}>${esc(n)} (${cnt(n)} สถานี)</option>`).join('')}</optgroup>`).join('')}</select>
   <div class="seg" id="cMode">${Object.entries(MODES).map(([k, m]) => `<button data-m="${k}" class="${STATE.cmpMode === k ? 'on' : ''}">${m.label}</button>`).join('')}</div>
   <div class="seg" id="cRange">${RANGES().map(d => `<button data-d="${d}" class="${STATE.range === d ? 'on' : ''}">${d} วัน</button>`).join('')}</div>
   <div class="seg" id="cView"><button data-v="all" class="${STATE.cmpView !== 'split' ? 'on' : ''}">รวมในกราฟเดียว</button><button data-v="split" class="${STATE.cmpView === 'split' ? 'on' : ''}">แยกรายสถานี</button></div>
   <button class="btn" id="cPng">บันทึกภาพกราฟ</button><span class="csvbox"><select id="cStep" aria-label="ความถี่ข้อมูลที่ส่งออก"><option value="15">ราย 15 นาที</option><option value="60" ${STATE.cmpStep === 60 ? 'selected' : ''}>รายชั่วโมง</option></select><button class="btn" id="cCsv" title="ข้อมูลทุกสถานีในลำน้ำนี้ ตามจำนวนวันที่เลือก">ส่งออก CSV</button></span>
   <select id="cOnly" aria-label="เลือกดูสถานี"><option value="">ทุกสถานี</option>${list.map(s => `<option value="${esc(s.code)}">ดูเฉพาะ ${esc(s.code)} ${esc(s.name)}</option>`).join('')}</select></div>
  <div class="panel"><div id="cLegend" class="clegend"></div><div id="cChart"><div class="empty">กำลังโหลดกราฟ…</div></div><div id="cNote" class="muted small"></div></div>
  <div class="panel" style="margin-top:14px"><h3>ค่าล่าสุด</h3><div class="tbl"><table class="t" id="cTable"></table></div></div>`;
  $('#cSub').onchange = e => location.hash = '#/compare/' + encodeURIComponent(e.target.value);
  if (!list.length) { $('#cChart').innerHTML = '<div class="empty">ไม่มีสถานีวัดระดับน้ำในลุ่มน้ำย่อยนี้</div>'; return; }
  const sers = await Promise.all(list.map(s => SERIES[s.code] ? Promise.resolve(SERIES[s.code]) : getJSON(`data/series/${encodeURIComponent(s.code)}.json`).then(j => (SERIES[s.code] = j)).catch(() => null)));
  const color = Object.fromEntries(list.map((s, i) => [s.code, CAT[i % CAT.length]]));
  const draw = () => {
    const m = MODES[STATE.cmpMode], t0 = META.generated_at - STATE.range * 86400e3;
    const lines = [], skipped = [];
    list.forEach((s, i) => {
      const ser = sers[i];
      if (!ser || !m.need(s)) { skipped.push(s.code); return; }
      let pts = (STATE.cmpMode === 'q' ? ser.q : ser.wl).filter(p => p[0] >= t0 && p[1] != null);
      if (STATE.cmpMode === 'bank') pts = pts.map(([t, v]) => [t, +(v - bankOf(s)).toFixed(3)]);
      if (STATE.cmpMode === 'delta' && pts.length) { const b = pts[0][1]; pts = pts.map(([t, v]) => [t, +(v - b).toFixed(3)]); }
      lines.push({ code: s.code, name: s.name, color: color[s.code], pts, off: STATE.cmpOff.has(s.code) });
    });
    $('#cLegend').innerHTML = list.map(s => `<button class="li ${STATE.cmpOff.has(s.code) ? 'off' : ''} ${skipped.includes(s.code) ? 'na' : ''}" data-c="${esc(s.code)}" ${skipped.includes(s.code) ? 'disabled' : ''}><i style="background:${color[s.code]}"></i><b>${esc(s.code)}</b> ${esc(s.name)}</button>`).join('');
    $('#cChart').innerHTML = '';
    const vis = lines.filter(l => !l.off);
    const only = vis.length === 1 && list.length > 1 ? vis[0].code : '';
    $('#cOnly').value = only;
    if (STATE.cmpView === 'split') {
      // แยกรายสถานี: แต่ละสถานีมีกราฟของตัวเอง (แกน y ของตัวเอง) พร้อมเส้นเกณฑ์ตามมุมมอง
      if (!vis.length) $('#cChart').innerHTML = '<div class="empty">ยังไม่ได้เลือกสถานี</div>';
      vis.forEach(l => {
        const st = BYCODE[l.code];
        const thr = STATE.cmpMode === 'wl' ? thrLines(st)
          : STATE.cmpMode === 'bank' ? [[st.watch_level != null ? +(st.watch_level - bankOf(st)).toFixed(2) : null, '#b07a00', 'เฝ้าระวัง'], [0, '#dc3c3d', 'ตลิ่ง']]
            : STATE.cmpMode === 'q' ? [[st.q_flood, '#dc3c3d', 'ความจุลำน้ำ']] : [];
        const c = chart(l.pts, { title: `${l.code} ${l.name} — ${m.label}`, unit: m.unit, d: m.d, color: l.color, lines: thr, allLines: true, t0 });
        c.classList.add('split'); c.querySelector('.ctitle span').insertAdjacentHTML('afterbegin', `<i class="sw" style="background:${l.color}"></i> `);
        c.querySelector('.ctitle span').insertAdjacentHTML('beforeend', ` · <a href="#/station/${encodeURIComponent(l.code)}">หน้าสถานี ›</a>`);
        $('#cChart').append(c);
      });
    } else $('#cChart').append(multiChart(vis, { title: m.title + (STATE.cmpMode === 'wl' ? ' · เส้นประ = ระดับตลิ่งของแต่ละสถานี (สีเดียวกับเส้นสถานี)' : STATE.cmpMode === 'q' ? ' · เส้นประ = ความจุลำน้ำของแต่ละสถานี' : ''), unit: m.unit, d: m.d, t0,
      refs: STATE.cmpMode === 'wl' ? vis.map(l => ({ v: bankOf(BYCODE[l.code]), color: l.color, label: `ตลิ่ง ${l.code}` }))
        : STATE.cmpMode === 'q' ? vis.map(l => ({ v: BYCODE[l.code].q_flood, color: l.color, label: `ความจุ ${l.code}` })) : [], zero: STATE.cmpMode === 'bank' || STATE.cmpMode === 'delta', zeroLabel: STATE.cmpMode === 'bank' ? 'ระดับตลิ่ง' : 'ต้นช่วง' }));
    $('#cNote').textContent = skipped.length ? `ไม่แสดง ${skipped.join(', ')} ในมุมมองนี้ (${STATE.cmpMode === 'bank' ? 'ยังไม่มีเกณฑ์ระดับตลิ่ง' : STATE.cmpMode === 'q' ? 'ยังไม่มีตาราง Rating' : 'ไม่มีข้อมูล'})` : '';
    $('#cTable').innerHTML = `<thead><tr><th>สถานี</th><th>สถานะ</th><th class="num">ระดับน้ำ (ม.รทก.)</th><th class="num">เทียบตลิ่ง (ม.)</th><th class="num">ปริมาณน้ำ (ลบ.ม./วิ)</th><th class="num">1 ชม.</th><th class="num">24 ชม.</th><th class="num">สูงสุด 24 ชม.</th><th>เวลา</th></tr></thead><tbody>
    ${list.map(s => `<tr class="click" data-go="${esc(s.code)}"><td><i class="sw" style="background:${color[s.code]}"></i> <span class="code">${esc(s.code)}</span> <span class="sub">${esc(s.name)}</span></td><td>${badge(s.status)}</td><td class="num">${wlCell(s)}</td><td class="num">${bankCell(s)}</td><td class="num">${qCell(s)}</td><td class="num">${trend(s.trend, s.d1h)}</td><td class="num">${sgn(s.d24h)}</td><td class="num">${nf(s.wl_max24, 2)}</td><td class="sub">${tShort(s.wl_time)}</td></tr>`).join('')}</tbody>`;
  };
  $('#cMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; STATE.cmpMode = b.dataset.m; $('#cMode').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  $('#cRange').onclick = e => { const b = e.target.closest('button'); if (!b) return; STATE.range = +b.dataset.d; $('#cRange').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  $('#cLegend').onclick = e => { const b = e.target.closest('button[data-c]'); if (!b) return; const c = b.dataset.c; STATE.cmpOff.has(c) ? STATE.cmpOff.delete(c) : STATE.cmpOff.add(c); draw(); };
  $('#cView').onclick = e => { const b = e.target.closest('button'); if (!b) return; STATE.cmpView = b.dataset.v; $('#cView').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  $('#cOnly').onchange = e => { const c = e.target.value; STATE.cmpOff = new Set(c ? list.map(s => s.code).filter(x => x !== c) : []); draw(); };
  $('#cPng').onclick = () => exportPNG([...$('#cChart').querySelectorAll('.chart')], `เปรียบเทียบ_${name}_${STATE.range}วัน`, `เปรียบเทียบกราฟ ${name}`, `${MODES[STATE.cmpMode].label} · ย้อนหลัง ${STATE.range} วัน`, $('#cLegend'));
  $('#cStep').onchange = e => STATE.cmpStep = +e.target.value;
  $('#cCsv').onclick = async e => {
    // ส่งออก CSV: วันเวลา | ระดับน้ำ, ปริมาณน้ำ ทีละสถานีจากต้นน้ำไปท้ายน้ำ | ฝน ไว้คอลัมน์ท้าย · ย้อนหลังตามจำนวนวันที่เลือก
    // รายชั่วโมง: ระดับน้ำ/ปริมาณน้ำ = ค่า ณ ต้นชั่วโมง (HH:00) · ฝน = ผลรวม 4 ค่า 15 นาที ในชั่วโมงก่อนเวลานั้น (ไม่ครบ 4 ค่า = เว้นว่าง)
    const b = e.target; b.disabled = true;
    try {
      const hourly = +$('#cStep').value === 60, H = 3600e3, Q15 = 900e3;
      const t0 = META.generated_at - STATE.range * 86400e3;
      const rainOnly = ST.filter(x => !x.has_wl && x.has_rain && subOf(x) === name).sort((a, c) => a.code.localeCompare(c.code));
      const rs = await Promise.all(rainOnly.map(x => SERIES[x.code] ? Promise.resolve(SERIES[x.code]) : getJSON(`data/series/${encodeURIComponent(x.code)}.json`).then(j => (SERIES[x.code] = j)).catch(() => null)));
      const idx = a => new Map((a || []).filter(p => p[0] >= t0 && p[1] != null).map(p => [p[0], p[1]]));
      const wq = list.map((st, i) => ({ st, wl: idx(sers[i] && sers[i].wl), q: idx(sers[i] && sers[i].q) }));
      const rn = [...list.map((st, i) => ({ st, r: idx(sers[i] && sers[i].rain) })), ...rainOnly.map((st, i) => ({ st, r: idx(rs[i] && rs[i].rain) }))].filter(x => x.r.size);
      let ts = [...new Set([...wq.flatMap(x => [...x.wl.keys(), ...x.q.keys()]), ...rn.flatMap(x => [...x.r.keys()])])];
      if (hourly) ts = [...new Set(ts.map(t => Math.ceil(t / H) * H))].filter(t => t >= t0);
      ts.sort((a, c) => a - c);
      if (!ts.length) throw new Error('ไม่มีข้อมูลในช่วงที่เลือก');
      const rainAt = (m, t) => {
        if (!hourly) return m.get(t);
        const v = [t - 3 * Q15, t - 2 * Q15, t - Q15, t].map(k => m.get(k));
        return v.every(x => x != null) ? v.reduce((a, c) => a + c, 0) : null;
      };
      const csvq = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
      const fx = (v, d) => v == null ? '' : (+v).toFixed(d);
      const head = ['วันเวลา', ...wq.flatMap(x => [`${x.st.code} ${x.st.name} ระดับน้ำ (ม.รทก.)`, `${x.st.code} ${x.st.name} ปริมาณน้ำ (ลบ.ม./วินาที)`]),
        ...rn.map(x => `${x.st.code} ${x.st.name} ${hourly ? 'ฝนรายชั่วโมง' : 'ฝน 15 นาที'} (มม.)`)];
      const lines = ts.map(t => [new Date(t).toLocaleString('sv-SE', TZ).slice(0, 16),
        ...wq.flatMap(x => [fx(x.wl.get(t), 2), fx(x.q.get(t), 2)]), ...rn.map(x => fx(rainAt(x.r, t), 1))].map(csvq).join(','));
      const at = new Date(META.generated_at).toLocaleString('sv-SE', TZ);
      const title = `ข้อมูลลำน้ำ ${name} ${hourly ? 'รายชั่วโมง' : 'ราย 15 นาที'} ย้อนหลัง ${STATE.range} วัน (${new Date(t0).toLocaleString('sv-SE', TZ).slice(0, 16)} ถึง ${at.slice(0, 16)} เวลาประเทศไทย) · สถานีเรียงจากต้นน้ำไปท้ายน้ำ`
        + (hourly ? ' · ระดับน้ำ/ปริมาณน้ำ = ค่า ณ เวลานั้น (ต้นชั่วโมง) · ฝนรายชั่วโมง = ฝนรวม 1 ชม. ก่อนเวลานั้น (เช่น 08:00 = ฝน 07:00–08:00) เว้นว่างถ้าข้อมูล 15 นาทีไม่ครบ 4 ค่า' : '')
        + ' · ช่องว่าง = ไม่มีข้อมูล';
      const blob = new Blob(['﻿' + csvq(title) + '\n' + head.map(csvq).join(',') + '\n' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `ลำน้ำ_${name}_${hourly ? 'รายชั่วโมง' : 'ราย15นาที'}_${STATE.range}วัน_${at.slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (err) { alert(err.message); } finally { b.disabled = false; }
  };
  const w = qs.get('with'); if (w && BYCODE[w]) STATE.cmpOff.delete(w);
  draw();
}
function multiChart(lines, o) {
  const W = 1000, H = 380, Lm = 58, R = 16, T = 12, B = 30;
  const el = document.createElement('div'); el.className = 'chart';
  el.innerHTML = `<div class="ctitle"><span>${esc(o.title)}</span></div>`;
  const all = lines.flatMap(l => l.pts);
  if (!all.length) { el.innerHTML += '<div class="empty">ไม่มีข้อมูลในช่วงนี้</div>'; return el; }
  const nowT = Math.max(META.generated_at, ...lines.map(l => l.pts.length ? l.pts[l.pts.length - 1][0] : 0)), x0 = o.t0, x1 = nowT + (nowT - x0) / 3;
  const refs = (o.refs || []).filter(r => r.v != null);   // เส้นเกณฑ์รายสถานี (ตลิ่ง/ความจุลำน้ำ) สีเดียวกับเส้นสถานี
  let y0 = Math.min(...all.map(p => p[1]), ...refs.map(r => r.v), o.zero ? 0 : Infinity), y1 = Math.max(...all.map(p => p[1]), ...refs.map(r => r.v), o.zero ? 0 : -Infinity);
  if (y1 - y0 < 0.2) { const c = (y0 + y1) / 2; y0 = c - 0.1; y1 = c + 0.1; }
  const pad = (y1 - y0) * .06; y0 -= pad; y1 += pad;
  const X = v => Lm + (v - x0) / (x1 - x0) * (W - Lm - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const st = (() => { const s = (y1 - y0) / 6, p = 10 ** Math.floor(Math.log10(s)); return [1, 2, 2.5, 5, 10].find(k => k * p >= s) * p; })();
  let g = futureBg(X, nowT, x1, W, R, T, H, B);
  for (let v = Math.ceil(y0 / st) * st; v <= y1 + 1e-9; v += st) g += `<line x1="${Lm}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e7e7e7"/><text x="${Lm - 7}" y="${Y(v) + 4}" text-anchor="end" font-size="12" fill="#56636f">${nf(Math.abs(v) < 1e-9 ? 0 : v, Number.isInteger(+st.toFixed(6)) ? 0 : st < .1 ? 2 : 1)}</text>`;
  const day = 86400e3, ts = (x1 - x0) <= 1.1 * day ? 3 * 3600e3 : day;
  for (let t = Math.ceil((x0 + 7 * 3600e3) / ts) * ts - 7 * 3600e3; t <= x1; t += ts) g += `<line x1="${X(t)}" x2="${X(t)}" y1="${T}" y2="${H - B}" stroke="#f0f0f0"/><text x="${X(t)}" y="${H - 10}" text-anchor="middle" font-size="12" fill="#56636f">${ts === day ? new Date(t).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' }) : tHM(t)}</text>`;
  if (o.zero && y0 <= 0 && y1 >= 0) g += `<line x1="${Lm}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="#56636f" stroke-width="1.4" stroke-dasharray="7 5"/><text x="${X(nowT) - 6}" y="${Y(0) + 15}" text-anchor="end" font-size="12" fill="#56636f">${esc(o.zeroLabel)}</text>`;
  let lastRy = -1e9;
  refs.slice().sort((a, b) => b.v - a.v).forEach(r => {
    let ly = Y(r.v) - 4; if (ly - lastRy < 13) ly = Y(r.v) + 13; lastRy = ly;
    g += `<line x1="${Lm}" x2="${W - R}" y1="${Y(r.v)}" y2="${Y(r.v)}" stroke="${r.color}" stroke-width="1.3" stroke-dasharray="6 5" opacity=".85"/>`
      + `<text x="${W - R - 4}" y="${ly}" text-anchor="end" font-size="11.5" font-weight="600" fill="${r.color}" paint-order="stroke" stroke="#fff" stroke-width="3">${esc(r.label)} ${nf(r.v, o.d)}</text>`;
  });
  const ends = [];
  lines.forEach(l => {
    let d = '', prev = null; l.pts.forEach(([t, v]) => { d += (prev == null || t - prev > 3 * 900e3 ? 'M' : 'L') + X(t).toFixed(1) + ' ' + Y(v).toFixed(1); prev = t; });
    g += `<path d="${d}" fill="none" stroke="${l.color}" stroke-width="2" stroke-linejoin="round"/>`;
    if (l.pts.length) { const p = l.pts[l.pts.length - 1]; g += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${l.color}" stroke="#fff" stroke-width="2"/>`; ends.push({ y: Y(p[1]), x: X(p[0]), code: l.code }); }
  });
  // ป้ายชื่อท้ายเส้น (กันทับกัน)
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  ends.forEach(e => g += `<text x="${e.x + 9}" y="${e.y + 4}" font-size="12.5" font-weight="600" fill="#17202b">${esc(e.code)}</text>`);
  g += `<line x1="${Lm}" x2="${W - R}" y1="${H - B}" y2="${H - B}" stroke="#c2c2c2"/><line class="cx" y1="${T}" y2="${H - B}" stroke="#8a96a3" visibility="hidden"/>`;
  el.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(o.title)}">${g}</svg><div class="tip hidden"></div>`);
  const svg = el.querySelector('svg'), tip = el.querySelector('.tip'), cx = svg.querySelector('.cx');
  const near = (pts, vx) => { if (!pts.length) return null; let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; pts[m][0] < vx ? lo = m : hi = m; } const p = Math.abs(pts[lo][0] - vx) < Math.abs(pts[hi][0] - vx) ? pts[lo] : pts[hi]; return Math.abs(p[0] - vx) <= 20 * 60e3 ? p : null; };
  const move = ev => {
    const r = svg.getBoundingClientRect(), px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width * W;
    const vx = Math.min(Math.floor(nowT / 900e3) * 900e3, Math.round((x0 + (px - Lm) / (W - Lm - R) * (x1 - x0)) / 900e3) * 900e3);
    cx.setAttribute('x1', X(vx)); cx.setAttribute('x2', X(vx)); cx.setAttribute('visibility', 'visible');
    const rows = lines.map(l => [l, near(l.pts, vx)]).filter(x => x[1]);
    tip.innerHTML = `${new Date(vx).toLocaleDateString(LOC, { ...TZ, day: 'numeric', month: 'short' })} ${tHM(vx)} น.` + rows.map(([l, p]) => `<br><i class="sw" style="background:${l.color}"></i> ${esc(l.code)} <b>${p[1] > 0 && o.zero ? '+' : ''}${nf(p[1], o.d)}</b> ${o.unit}`).join('');
    tip.classList.remove('hidden');
    const left = X(vx) / W * r.width; tip.style.left = (left > r.width / 2 ? left - 210 : left + 12) + 'px'; tip.style.top = '24px';
  };
  svg.addEventListener('mousemove', move); svg.addEventListener('touchmove', move, { passive: true });
  svg.addEventListener('mouseleave', () => { tip.classList.add('hidden'); cx.setAttribute('visibility', 'hidden'); });
  return el;
}

// ---------------------------------------------------------------- คำอธิบาย
function about() { GOLOK.about(); }

// ---------------------------------------------------------------- start
(async function start() {
  try { await load(); route(); }
  catch (e) { $('#view').innerHTML = `<div class="empty">ยังไม่มีข้อมูลเผยแพร่ หรือโหลดข้อมูลไม่ได้ (${esc(e.message)})</div>`; }
  // ตรวจหาชุดข้อมูลใหม่อัตโนมัติ (ไฟล์ meta.json ขนาดเล็ก) ถ้ามีการเผยแพร่ใหม่จะแสดงผลใหม่ทันทีโดยไม่ต้องรีเฟรชหน้า
  const poll = async () => {
    try { const changed = await load(); setLive(true); if (changed) route(true); } catch { setLive(false); }
    clearTimeout(poll.h); poll.h = setTimeout(poll, Math.max(15, (META && META.poll_sec) || 60) * 1000);
  };
  poll.h = setTimeout(poll, Math.max(15, (META && META.poll_sec) || 60) * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
})();
function setLive(ok) {
  const el = $('#live'); if (!el) return;
  el.className = 'live ' + (ok ? 'on' : 'off');
  el.title = ok ? `อัปเดตอัตโนมัติ · ตรวจล่าสุด ${tHM(Date.now())} น.` : 'เชื่อมต่อไม่ได้ชั่วคราว จะลองใหม่อัตโนมัติ';
  el.textContent = ok ? 'อัปเดตอัตโนมัติ' : 'กำลังเชื่อมต่อใหม่…';
}

// เส้นเกณฑ์บนกราฟระดับน้ำ: เฝ้าระวัง, ตลิ่ง และเกณฑ์สีแดงถ้าต่างจากตลิ่ง
function thrLines(s) {
  const out = [[s.watch_level, '#b07a00', 'เฝ้าระวัง'], ...(s.tele ? [] : [[bankOf(s), '#dc3c3d', 'ตลิ่ง']])];
  if (s.flood_level != null && (s.tele || s.flood_level !== bankOf(s))) out.push([s.flood_level, '#8e1b1b', 'เกณฑ์สีแดง']);
  return out;
}

// ---------------------------------------------------------------- บันทึกกราฟเป็นภาพ PNG
function addSaveBtn(el, file, heading) {
  const t = el.querySelector('.ctitle'); if (!t || !el.querySelector('svg')) return;
  const b = document.createElement('button'); b.className = 'csave'; b.type = 'button'; b.textContent = 'PNG'; b.title = 'บันทึกกราฟนี้เป็นภาพ PNG';
  b.onclick = () => exportPNG([el], file, heading, `ย้อนหลัง ${STATE.range} วัน`);
  t.append(b);
}
function svgImage(svg) {
  // แทนค่าสีจากตัวแปร CSS ให้เป็นค่าจริง เพราะภาพ SVG ที่แยกออกมาไม่รู้จักตัวแปรของหน้าเว็บ
  const cs = getComputedStyle(document.documentElement), font = getComputedStyle(document.body).fontFamily;
  let xml = new XMLSerializer().serializeToString(svg).replace(/var\((--[\w-]+)\)/g, (m, v) => cs.getPropertyValue(v).trim() || '#257de0');
  xml = xml.replace('<svg', `<svg font-family="${font.replace(/"/g, "'")}"`);
  if (!/xmlns=/.test(xml)) xml = xml.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
  return new Promise((ok, bad) => { const img = new Image(); img.onload = () => ok(img); img.onerror = bad; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); });
}
async function exportPNG(els, file, heading, sub, legendEl) {
  els = els.filter(e => e.querySelector('svg'));
  if (!els.length) { alert('ไม่มีกราฟให้บันทึก'); return; }
  const S = 2, W = 1000, pad = 24, font = getComputedStyle(document.body).fontFamily;
  const parts = [];
  for (const el of els) {
    const svg = el.querySelector('svg'), vb = svg.viewBox.baseVal, img = await svgImage(svg);
    const title = el.querySelector('.ctitle span')?.textContent || '';
    const lg = [...el.querySelectorAll('.ctitle .lg > span')].map(x => x.textContent.trim()).join('   ');
    parts.push({ img, h: vb.height, title, lg });
  }
  const legend = legendEl ? [...legendEl.querySelectorAll('button:not(.off):not(.na)')].map(b => ({ c: b.querySelector('i')?.style.background, t: b.textContent.trim() })) : [];
  const headH = 78 + (legend.length ? 26 : 0), H = headH + parts.reduce((a, p) => a + p.h + 34, 0) + 36;
  const cv = document.createElement('canvas'); cv.width = (W + pad * 2) * S; cv.height = H * S;
  const g = cv.getContext('2d'); g.scale(S, S); g.fillStyle = '#fff'; g.fillRect(0, 0, W + pad * 2, H);
  g.fillStyle = '#0b3a5c'; g.font = `700 20px ${font}`; g.fillText(heading, pad, 34);
  g.fillStyle = '#526170'; g.font = `14px ${font}`; g.fillText(`${sub} · ข้อมูลถึง ${tFull(META.data_time)}`, pad, 58);
  let y = headH;
  if (legend.length) { let x = pad; g.font = `13px ${font}`; legend.forEach(l => { g.fillStyle = l.c || '#257de0'; g.fillRect(x, y - 30, 12, 12); g.fillStyle = '#17202b'; g.fillText(l.t, x + 16, y - 20); x += g.measureText(l.t).width + 34; }); }
  for (const p of parts) {
    g.fillStyle = '#17202b'; g.font = `600 15px ${font}`; g.fillText(p.title, pad, y + 4);
    if (p.lg) { g.fillStyle = '#526170'; g.font = `12.5px ${font}`; g.textAlign = 'right'; g.fillText(p.lg, W + pad, y + 4); g.textAlign = 'left'; }
    g.drawImage(p.img, pad, y + 14, W, p.h); y += p.h + 34;
  }
  g.fillStyle = '#8a96a3'; g.font = `12px ${font}`; g.fillText(`${META.org_name || ''} ${META.org_sub || ''} · ${META.notice || ''}`.slice(0, 160), pad, H - 14);
  cv.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = file.replace(/[\\/:*?"<>|]/g, '_') + '.png'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }, 'image/png');
}
