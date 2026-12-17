'use strict';
/* ลุ่มน้ำโก-ลก: ตัวแปลงข้อมูล (adapter) + ระบบ 2 ภาษา
   หน้าเว็บใช้โค้ดแสดงผลชุดเดียวกับ Water-Monitoring (app.js) แต่แทนที่การอ่านไฟล์ data/*.json ด้วยข้อมูลที่ประกอบขึ้นในเบราว์เซอร์จาก
   1) ระบบโทรมาตร กรมชลประทาน telerid.rid.go.th (WebSocket สาธารณะ: ws/public = ค่าล่าสุดทุกสถานี, ws/station/{id} = ระดับน้ำ/ฝนราย 15 นาทีย้อนหลังประมาณ 7 วัน)
   2) ชุดข้อมูลของ Water-Monitoring (hydro8rid.github.io) สำหรับสถานี X.274 X.119A X.119 (ย้อนหลัง 15 วัน)
   ถ้าเชื่อมต่อไม่ได้ (เช่น เปิดในหน้าพรีวิวที่ห้ามเชื่อมต่อภายนอก) จะใช้ชุดข้อมูลตัวอย่างที่ฝังไว้ (GOLOK_SNAP) และแจ้งบนหน้าเว็บ */
let LANG = (() => { try { return localStorage.getItem('golok-lang') === 'en' ? 'en' : 'th'; } catch { return 'th'; } })();
let LOC = LANG === 'en' ? 'en-GB' : 'th-TH';
const GOLOK = (() => {
  const WMB = 'https://hydro8rid.github.io/Water-Monitoring/data/';
  const WSB = 'wss://telerid.rid.go.th/ws/';
  const XC = ['X.274', 'X.119A', 'X.119'];
  // สถานีโทรมาตรที่ตั้งอยู่ในขอบเขตลุ่มน้ำโก-ลก (ตรวจจากพิกัดเทียบรูปขอบเขต RE_DA_Golok)
  const TIDS = [690, 692, 696, 697, 813, 814, 815, 816, 817, 818, 819, 820, 821, 822, 823, 824, 825, 826, 827, 828, 829, 830, 831, 832, 833, 834, 835, 836];
  const BASIN = 'ลุ่มน้ำโก-ลก', XSUB = 'แม่น้ำโก-ลก';
  const STEP = 900e3, H = 3600e3, DAY = 864e5;
  const TSRC = 'ระบบโทรมาตร กรมชลประทาน (telerid)';
  const AMP_EN = { 'แว้ง': 'Waeng', 'สุไหงโก-ลก': 'Su-ngai Kolok', 'ตากใบ': 'Tak Bai', 'สุไหงปาดี': 'Su-ngai Padi', 'ระแงะ': 'Ra-ngae' };
  let DATA = null, RAW = null, BUILT = 0, WMSER = {};
  const SS_KEY = 'golok-raw-v1', REFRESH = 9.5 * 60e3;

  // ------------------------------------------------------------ การดึงข้อมูล
  function wsGet(path, ms = 25000) {
    return new Promise((res, rej) => {
      let w; try { w = new WebSocket(WSB + path); } catch (e) { rej(e); return; }
      const to = setTimeout(() => { try { w.close(); } catch { } rej(new Error('timeout')); }, ms);
      w.onmessage = e => { clearTimeout(to); try { w.close(); } catch { } try { const m = JSON.parse(e.data); res(typeof m.message === 'string' ? JSON.parse(m.message) : m.message); } catch (er) { rej(er); } };
      w.onerror = () => { clearTimeout(to); rej(new Error('WebSocket error')); };
    });
  }
  async function fj(u) { const r = await fetch(u + (u.includes('?') ? '&' : '?') + 'v=' + Date.now(), { cache: 'no-store' }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }
  async function pool(items, n, fn) { const q = items.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }
  const num = v => { if (v == null || v === '' || v === '-') return null; const x = +v; return isNaN(x) || x <= -9 ? null : Math.round(x * 1000) / 1000; };
  const slim = d => ({ code: d.code, name: d.name, tambon: d.tambon, amphur: d.amphur, province: d.province, x: d.location && d.location.x, y: d.location && d.location.y,
    wl: !!(d.measure && d.measure.wl), r: !!(d.measure && d.measure.r), warn: num(d.water_level_warning), crit: num(d.water_level_critical) });
  const slimG = v => { v = v || {}; const w = (v.water_level_graph || {})['0'], r = v.rain_graph;
    return { w: w && w.time ? [w.time, w.value.map(num)] : null, r: r && r.time ? [r.time, r.value.map(num)] : null }; };
  async function fetchTele() {
    const init = await wsGet('public/', 40000);
    const all = (init && init.data) || {}; const tele = {};
    TIDS.forEach(id => { if (all[id]) tele[id] = slim(all[id]); });
    if (!Object.keys(tele).length) throw new Error('no stations');
    const graphs = {};
    await pool(TIDS.filter(id => tele[id]), 6, async id => { try { graphs[id] = slimG((await wsGet('station/' + id + '/')).values); } catch { } });
    return { tele, graphs };
  }
  async function fetchWM() {
    const [meta, st, r15] = await Promise.all([fj(WMB + 'meta.json'), fj(WMB + 'stations.json'), fj(WMB + 'rain15.json').catch(() => null)]);
    return { meta: { generated_at: meta.generated_at, data_time: meta.data_time }, stations: st.stations.filter(s => XC.includes(s.code)),
      rain15: r15 && { end: r15.end, step: r15.step, n: r15.n, stations: r15.stations.filter(s => XC.includes(s.code)) } };
  }
  // ชุดข้อมูลตัวอย่าง: กราฟเก็บแบบย่อ "t0|ผลต่าง,..." (g<n> = ช่วงที่ขาด, n = ไม่มีค่า, x*k = ซ้ำ k ครั้ง)
  function decG(s, scale) {
    if (!s || !/^\d/.test(s)) return null;
    const [t0, body] = s.split('|'); let t = +t0, prev = 0, first = true; const ts = [], vs = [];
    body.split(',').forEach(tok => { let n = 1; if (tok.includes('*')) { [tok, n] = tok.split('*'); n = +n; }
      for (let i = 0; i < n; i++) { if (tok[0] === 'g') { t += 900 * +tok.slice(1); continue; } if (!first) t += 900; first = false;
        if (tok === 'n') { ts.push(t); vs.push(null); continue; } prev += +tok; ts.push(t); vs.push(Math.round(prev) / scale); } });
    return [ts, vs];
  }
  let SNAP = null;
  function snapData() {
    const S = window.GOLOK_SNAP; if (!S) return null; if (SNAP) return SNAP;
    const graphs = {}; Object.entries(S.genc || {}).forEach(([id, g]) => { graphs[id] = { w: decG(g.w, 100), r: decG(g.r, 10) }; });
    return (SNAP = { ...S, graphs });
  }
  async function refresh() {
    if (DATA && Date.now() - BUILT < REFRESH) return;
    let raw = null;
    if (!DATA) { try { const c = JSON.parse(sessionStorage.getItem(SS_KEY) || 'null'); if (c && Date.now() - c.at < REFRESH) raw = c; } catch { } }
    if (!raw) {
      const snap = snapData();
      const [t, w] = await Promise.allSettled([fetchTele(), fetchWM()]);
      raw = { at: Date.now(), live: { tele: t.status === 'fulfilled', wm: w.status === 'fulfilled' } };
      if (t.status === 'fulfilled') Object.assign(raw, t.value); else if (RAW && RAW.live.tele) { raw.tele = RAW.tele; raw.graphs = RAW.graphs; raw.live.tele = true; raw.teleAt = RAW.teleAt || RAW.at; } else if (snap) { raw.tele = snap.tele; raw.graphs = snap.graphs; raw.teleAt = snap.at; }
      if (w.status === 'fulfilled') raw.wm = w.value; else if (RAW && RAW.live.wm) { raw.wm = RAW.wm; raw.live.wm = true; } else if (snap) raw.wm = snap.wm;
      if (!raw.tele && !raw.wm) throw new Error('เชื่อมต่อแหล่งข้อมูลไม่ได้');
      if (!raw.live.tele && !raw.live.wm && snap) raw.at = snap.at;   // ใช้ข้อมูลตัวอย่างทั้งหมด: อ้างอิงเวลาของชุดตัวอย่าง
      if (raw.live.tele || raw.live.wm) { WMSER = {}; try { sessionStorage.setItem(SS_KEY, JSON.stringify(raw)); } catch { } }
    }
    RAW = raw; DATA = build(raw); BUILT = Date.now();
  }

  // ------------------------------------------------------------ แปลงเป็นรูปแบบข้อมูลของ Water-Monitoring
  const r1 = v => v == null ? null : Math.round(v * 10) / 10, r3 = v => v == null ? null : Math.round(v * 1000) / 1000;
  const day0 = t => Math.floor((t + 7 * H) / DAY) * DAY - 7 * H;   // 00:00 น. เวลาประเทศไทยของวันที่ t
  function rainStats(pts, T) {
    const sum = (a, b) => { let s = 0, n = 0; for (const [t, v] of pts) if (t > a && t <= b && v != null) { s += v; n++; } return [s, n]; };
    const S = w => r1(sum(T - w, T)[0]);
    const D0 = day0(T), D07 = T >= D0 + 7 * H ? D0 + 7 * H : D0 - 17 * H;
    const day = [], cov = [];
    for (let k = 0; k < 7; k++) { const [s, n] = sum(D0 - (k + 1) * DAY, D0 - k * DAY); const c = Math.round(n / 96 * 100); day.push(n ? r1(s) : null); cov.push(n ? c : null); }
    const [s00, n00] = sum(D0, T), exp00 = Math.max(1, Math.round((T - D0) / STEP));
    return { r15: S(STEP), r1h: S(H), r3h: S(3 * H), r6h: S(6 * H), r12h: S(12 * H), r24h: S(24 * H), r07: r1(sum(D07, T)[0]), r00: r1(s00), r00_cov: Math.min(100, Math.round(n00 / exp00 * 100)), day, day_cov: cov };
  }
  const offOf = (t, now, never) => t == null ? (never ? { k: 'lost', t: null } : null) : now - t > 24 * H ? { k: 'lost', t } : now - t > 3 * H ? { k: 'stale', t } : null;
  // ตรวจคุณภาพข้อมูลโทรมาตร: ตัดค่าที่เปลี่ยนแปลงผิดธรรมชาติ
  // ระดับน้ำ: เปลี่ยนเกิน 0.5 ม. ต่อ 15 นาที เทียบกับค่าที่ผ่านการตรวจก่อนหน้า = ค่าผิดปกติ (เช่น ค่ากระโดดขึ้นแล้วกลับทันที)
  //   ถ้าค่าระดับใหม่คงที่ต่อเนื่อง 4 ค่า (1 ชม.) ถือว่าเป็นระดับจริง (เช่น ปรับตั้งเครื่องวัด) และยอมรับ
  // ฝน: เกิน 60 มม. ใน 15 นาที (240 มม./ชม.) = ค่าผิดปกติ
  const QC_WL = 0.5, QC_RAIN = 60;
  function qcWL(pts, qc) {
    let last = null, pend = [];
    const out = pts.map(p => [p[0], p[1]]);
    out.forEach((p, i) => {
      if (p[1] == null) return;
      if (!last) { last = p; return; }
      const allow = QC_WL * Math.max(1, (p[0] - last[0]) / STEP);
      if (Math.abs(p[1] - last[1]) <= allow) { pend.forEach(x => { qc.push([x[0], x[1], 'wl']); out[x[2]][1] = null; }); pend = []; last = p; return; }
      pend.push([p[0], p[1], i]);
      const vs = pend.map(x => x[1]);
      if (pend.length >= 4 && Math.max(...vs) - Math.min(...vs) <= QC_WL) { last = [p[0], p[1]]; pend = []; }
    });
    pend.forEach(x => { qc.push([x[0], x[1], 'wl']); out[x[2]][1] = null; });
    return out;
  }
  const qcRain = (pts, qc) => pts.map(p => { if (p[1] != null && (p[1] < 0 || p[1] > QC_RAIN)) { qc.push([p[0], p[1], 'rain']); return [p[0], null]; } return p; });
  function teleStation(id, t, g, now) {
    const dist = String(t.amphur || '').replace(/^อ(ำเภอ|\.)\s*/, '');
    const s = { code: t.code, tid: id, tele: true, name: t.name, river: null, location: null, subdistrict: t.tambon || null, district: dist || null, province: t.province || null,
      basin: BASIN, subbasin: 'พื้นที่ อ.' + dist, lat: t.y, lon: t.x, has_wl: t.wl, has_rain: t.r,
      watch_level: t.wl ? t.warn : null, flood_level: t.wl ? t.crit : null, bank_level: null,
      threshold_note: t.wl ? 'เกณฑ์เฝ้าระวัง (สีเหลือง) และเกณฑ์สีแดง ใช้ค่าเกณฑ์เตือนภัยและเกณฑ์วิกฤตที่ตั้งไว้ในระบบโทรมาตร telerid.rid.go.th สถานีนี้ยังไม่มีค่าระดับตลิ่งในระบบ' : null,
      wl_src: t.wl ? TSRC : null, rain_src: t.r ? TSRC : null, rating: null, q: null, q_source: null, q_pct: null, to_bank: null };
    const qc = [];
    const wl = qcWL(g && g.w ? g.w[0].map((tt, i) => [tt * 1000, g.w[1][i]]) : [], qc);
    const rn = qcRain(g && g.r ? g.r[0].map((tt, i) => [tt * 1000, g.r[1][i]]) : [], qc);
    s._wl = wl; s._rain = rn; s._qc = qc;
    if (s.has_wl) {
      const good = wl.filter(p => p[1] != null), last = good[good.length - 1];
      s.wl_last = last ? r3(last[1]) : null; s.wl_time = last ? last[0] : null;
      s.off_wl = offOf(s.wl_time, now, true);
      s.stale = !!(s.off_wl && s.wl_time);
      s.wl = s.off_wl ? null : s.wl_last;
      const at = tt => { let best = null; for (const p of good) if (Math.abs(p[0] - tt) <= 20 * 60e3 && (!best || Math.abs(p[0] - tt) < Math.abs(best[0] - tt))) best = p; return best ? best[1] : null; };
      const dd = h => s.wl == null ? null : (v => v == null ? null : r3(s.wl - v))(at(s.wl_time - h * H));
      s.d1h = dd(1); s.d3h = dd(3); s.d24h = dd(24);
      s.trend = s.d1h == null ? null : Math.abs(s.d1h) <= 0.02 ? 'steady' : s.d1h > 0 ? 'up' : 'down';
      const w24 = good.filter(p => s.wl_time && p[0] > s.wl_time - 24 * H).map(p => p[1]);
      s.wl_max24 = w24.length ? r3(Math.max(...w24)) : null;
      s.status = s.wl == null ? 'nodata' : s.flood_level != null && s.wl >= s.flood_level ? 'flood' : s.watch_level != null && s.wl >= s.watch_level ? 'watch' : 'normal';
    } else { s.status = 'nodata'; s.wl = null; s.off_wl = null; }
    if (s.has_rain) {
      const lastR = rn.length ? rn[rn.length - 1][0] : null;
      s.rain_time = lastR; s.off_rain = offOf(lastR, now, true);
      s.rain = s.off_rain ? null : rainStats(rn, lastR);
    } else { s.rain = null; s.off_rain = null; }
    return s;
  }
  const order = c => { const m = String(c).match(/^(\D+)\.?(\d+)/); return m ? (m[1] === 'Tkol' ? 0 : 1) * 1000 + +m[2] : 9999; };
  function build(raw) {
    const now = raw.teleAt || raw.at, out = [];
    // X.274 X.119A X.119 จาก Water-Monitoring
    const wm = raw.wm || { stations: [] };
    XC.forEach(c => { const s = (wm.stations || []).find(x => x.code === c); if (s) out.push({ ...s, basin: BASIN, subbasin: XSUB, wm: true }); });
    // สถานีโทรมาตร telerid
    const tl = [];
    if (raw.tele) TIDS.forEach(id => { const t = raw.tele[id]; if (t) tl.push(teleStation(id, t, (raw.graphs || {})[id], now)); });
    // ไม่แสดงสถานี/ตัววัดที่ไม่มีข้อมูลเข้ามาใน 24 ชม. ล่าสุด (ขาดการติดต่อหรือไม่เคยมีข้อมูล)
    const lost = o => o && o.k === 'lost';
    const keep = s => {
      if (s.has_wl && lost(s.off_wl)) { s.has_wl = false; s.off_wl = null; s.status = 'nodata'; s.wl = null; }
      if (s.has_rain && lost(s.off_rain)) { s.has_rain = false; s.off_rain = null; s.rain = null; }
      return s.has_wl || s.has_rain;
    };
    const tk = tl.filter(keep); tl.length = 0; tl.push(...tk);
    for (let i = out.length - 1; i >= 0; i--) { const s = out[i]; const wlLost = s.has_wl && (s.wl_time == null || now - s.wl_time > 24 * H), rLost = !s.rain;
      if ((!s.has_wl || wlLost) && rLost) out.splice(i, 1); }
    tl.sort((a, b) => order(a.code) - order(b.code));
    out.push(...tl);
    const ST = out.filter(s => !s.map_only);
    // ลุ่มน้ำย่อย: แม่น้ำโก-ลก (สถานีหลัก) + กลุ่มสถานีโทรมาตรรายอำเภอ
    const groups = [[XSUB, out.filter(s => s.wm).map(s => s.code)]];
    [...new Set(tl.map(s => s.subbasin))].forEach(n => groups.push([n, tl.filter(s => s.subbasin === n).map(s => s.code)]));
    const by = Object.fromEntries(out.map(s => [s.code, s]));
    const RK = { flood: 3, watch: 2, normal: 1, nodata: 0 };
    const subs = groups.map(([name, codes], i) => {
      const rows = codes.map(c => by[c]), wl = rows.filter(s => s.has_wl);
      const counts = { flood: 0, watch: 0, normal: 0, nodata: 0 }; wl.forEach(s => counts[s.status]++);
      const live = wl.filter(s => s.status !== 'nodata');
      const status = live.length ? live.reduce((m, s) => RK[s.status] > RK[m] ? s.status : m, 'normal') : 'nodata';
      const worst = live.slice().sort((a, b) => RK[b.status] - RK[a.status] || ((b.wl - (b.watch_level ?? b.wl)) - (a.wl - (a.watch_level ?? a.wl))))[0];
      const r24 = rows.filter(s => s.rain && s.rain.r24h != null).map(s => s.rain.r24h);
      const al = live.filter(s => s.status === 'flood' || s.status === 'watch');
      const summary = !wl.length ? `สถานีวัดฝนอย่างเดียว (${rows.length} สถานี)`
        : !live.length ? 'ไม่มีข้อมูลระดับน้ำปัจจุบัน'
          : al.length ? `ระดับน้ำถึงเกณฑ์ ${al.length} สถานี: ${al.map(s => s.code).join(', ')}`
            : `ระดับน้ำปกติทุกสถานีที่มีข้อมูล (${live.length} สถานี)`;
      return { name, river: i ? null : XSUB, stations: codes, status, counts, rising: live.filter(s => s.trend === 'up').length, falling: live.filter(s => s.trend === 'down').length,
        worst: worst ? worst.code : null, rain24_max: r24.length ? Math.max(...r24) : null, summary, order: i };
    });
    const counts = { flood: 0, watch: 0, normal: 0, nodata: 0 }; ST.filter(s => s.has_wl).forEach(s => counts[s.status]++);
    const bc = { ...counts };
    const off_counts = { stale: 0, lost: 0, maint: 0 }; ST.forEach(s => { const o = s.off_wl || s.off_rain; if (o) off_counts[o.k]++; });
    const times = ST.flatMap(s => [s.wl != null ? s.wl_time : null, s.rain ? s.rain_time : null]).filter(Boolean);
    const data_time = times.length ? Math.min(Math.max(...times), raw.at) : null;
    const live = raw.live || {};
    const snapNote = !live.tele || !live.wm ? `ขณะนี้เชื่อมต่อแหล่งข้อมูลสด${!live.tele && !live.wm ? 'ไม่ได้' : !live.tele ? ' telerid ไม่ได้' : ' Water-Monitoring ไม่ได้'} จึงแสดงข้อมูลตัวอย่างที่บันทึกไว้${window.GOLOK_SNAP ? ' ณ ' + tFull(window.GOLOK_SNAP.at) : ''} · ` : '';
    const meta = { generated_at: raw.at, data_time, rain_day_end: day0(data_time || raw.at), version: 'golok-0.2', org_name: 'คณะทำงานประเมินผลการสำรวจร่วมโครงการปรับปรุงปากแม่น้ำโก-ลก', org_sub: 'จัดทำโดย ศูนย์อุทกวิทยาชลประทานภาคใต้ สำนักบริหารจัดการน้ำและอุทกวิทยา กรมชลประทาน',
      site_title: 'สถานการณ์น้ำ โครงการปรับปรุงปากแม่น้ำโก-ลก', notice: snapNote + 'ข้อมูลจากระบบโทรมาตรเป็นข้อมูลเบื้องต้นที่ยังไม่ผ่านการตรวจสอบ อาจคลาดเคลื่อนได้', stale_hours: 3, lost_hours: 24, series_days: 15,
      counts, off_counts, n_stations: ST.length, n_rain: ST.filter(s => s.rain).length, show_nodata: false, poll_sec: 120, alerts: [], center_note: null, interval_min: 15, live };
    // ฝนราย 15 นาที 24 ชม. ล่าสุด (96 ช่อง) ทุกสถานีให้สิ้นสุดเวลาเดียวกัน
    const rts = tl.filter(s => s.rain).map(s => s.rain_time);
    const end = rts.length ? Math.max(...rts) : (wm.rain15 && wm.rain15.end) || data_time;
    const n = 96, t0 = end - (n - 1) * STEP, r15 = [];
    out.filter(s => s.wm).forEach(s => { const x = wm.rain15 && wm.rain15.stations.find(y => y.code === s.code); if (!x || !s.rain) return;
      const v = Array(n).fill(null); x.v.forEach((val, i) => { const t = wm.rain15.end - (wm.rain15.n - 1 - i) * wm.rain15.step, j = Math.round((t - t0) / STEP); if (j >= 0 && j < n) v[j] = val; });
      r15.push({ code: s.code, name: s.name, subbasin: s.subbasin, basin: BASIN, v }); });
    tl.filter(s => s.rain).forEach(s => { const v = Array(n).fill(null); s._rain.forEach(([t, val]) => { const j = Math.round((t - t0) / STEP); if (j >= 0 && j < n) v[j] = val; });
      r15.push({ code: s.code, name: s.name, subbasin: s.subbasin, basin: BASIN, v }); });
    return { meta, stations: out, basins: [{ name: BASIN, subbasins: subs, counts: bc }], rain15: { generated_at: raw.at, end, step: STEP, n, stations: r15 }, by };
  }
  async function series(code) {
    const s = DATA.by[code]; if (!s) throw new Error('no station');
    if (s.tele) return { code, name: s.name, t0: (s._wl[0] || s._rain[0] || [null])[0], step: STEP, wl: s.has_wl ? s._wl.map(([t, v]) => [t, v]) : [], q: [], rain: s.has_rain ? s._rain.map(([t, v]) => [t, v]) : [], qc: s._qc, wl_src: s.wl_src, rain_src: s.rain_src };
    if (WMSER[code]) return WMSER[code];
    const snap = window.GOLOK_SNAP && window.GOLOK_SNAP.series && window.GOLOK_SNAP.series[code];
    if (RAW.live && RAW.live.wm) { try { return (WMSER[code] = await fj(WMB + 'series/' + encodeURIComponent(code) + '.json')); } catch (e) { if (!snap) throw e; } }
    if (snap) return (WMSER[code] = snap);
    throw new Error('no series');
  }
  async function get(p) {
    p = p.split('?')[0];
    if (p === 'data/meta.json') { await refresh(); return DATA.meta; }
    if (!DATA) await refresh();
    if (p === 'data/stations.json') return { stations: DATA.stations };
    if (p === 'data/basins.json') return { basins: DATA.basins };
    if (p === 'data/rain15.json') return DATA.rain15;
    const m = p.match(/^data\/series\/(.+)\.json$/); if (m) return series(decodeURIComponent(m[1]));
    throw new Error('not found: ' + p);
  }

  // ------------------------------------------------------------ ขอบเขตลุ่มน้ำ + Thiessen บนแผนที่
  function overlay(map) {
    const G = window.GOLOK_GEO; if (!G || typeof L === 'undefined') return;
    if (!map.getPane('golok')) { map.createPane('golok'); map.getPane('golok').style.zIndex = 340; }
    G.thiessen.forEach(t => L.polygon(t.g, { pane: 'golok', color: '#5b6b78', weight: 1, dashArray: '4 4', fill: false, interactive: false }).addTo(map));
    L.polygon(G.basin, { pane: 'golok', color: '#0b62a4', weight: 2.2, fillColor: '#0b62a4', fillOpacity: 0.04, interactive: false }).addTo(map);
  }
  // ฝนเฉลี่ยลุ่มน้ำด้วยวิธี Thiessen (6 สถานีตามไฟล์ thiessen-golok)
  function thiessenPanel() {
    const G = window.GOLOK_GEO; if (!G || !DATA) return '';
    const T = G.thiessen.map(t => ({ code: t.p.Code, area: t.p.Shape_Area })), tot = T.reduce((a, t) => a + t.area, 0);
    const cols = [['r24h', 'ฝน 24 ชม.', s => s.rain.r24h], ['r00', 'วันนี้ (ตั้งแต่ 00:00)', s => s.rain.r00], ['d1', 'เมื่อวาน (00:00–24:00)', s => (s.rain.day || [])[0]],
      ['c7', 'ฝนสะสม 7 วัน', s => { const d = (s.rain.day || []).slice(0, 6); return s.rain.r00 == null || d.some(v => v == null) ? null : r1(s.rain.r00 + d.reduce((a, v) => a + v, 0)); }]];
    const val = (code, f) => { const s = DATA.by[code]; return s && s.rain ? f(s) ?? null : null; };
    const avg = f => { let a = 0, w = 0; T.forEach(t => { const v = val(t.code, f); if (v != null) { a += v * t.area; w += t.area; } }); return w ? [r1(a / w), Math.round(w / tot * 100)] : [null, 0]; };
    const avgs = cols.map(c => avg(c[2]));
    return `<div class="panel" style="margin-top:14px"><h3>ฝนเฉลี่ยทั้งลุ่มน้ำโก-ลก (วิธี Thiessen Polygon)</h3>
    <div class="kpis" style="margin:4px 0 10px">${cols.map((c, i) => `<div class="kpi rain"><div class="k">${c[1]}</div><div class="v">${avgs[i][0] != null ? nf(avgs[i][0], 1) : '–'}<small> มม.</small></div><div class="s">ข้อมูลครอบคลุม ${avgs[i][1]}% ของพื้นที่</div></div>`).join('')}</div>
    <div class="tbl"><table class="t"><thead><tr><th>สถานี</th><th class="num">พื้นที่ (ตร.กม.)</th><th class="num">สัดส่วน</th>${cols.map(c => `<th class="num">${c[1]}</th>`).join('')}</tr></thead><tbody>
    ${T.map(t => `<tr class="click" data-go="${esc(t.code)}"><td><span class="code">${esc(t.code)}</span><div class="sub">${esc((DATA.by[t.code] || {}).name || '')}</div></td><td class="num">${nf(t.area, 1)}</td><td class="num">${nf(t.area / tot * 100, 1)}%</td>${cols.map(c => { const v = val(t.code, c[2]); return `<td class="num">${v == null ? '<span class="muted">–</span>' : nf(v, 1)}</td>`; }).join('')}</tr>`).join('')}
    <tr><td><b>ค่าเฉลี่ยลุ่มน้ำ</b></td><td class="num"><b>${nf(tot, 1)}</b></td><td class="num">100%</td>${avgs.map(a => `<td class="num"><b>${a[0] != null ? nf(a[0], 1) : '–'}</b></td>`).join('')}</tr></tbody></table></div>
    <p class="muted small">ฝนเฉลี่ย = Σ(ฝนสถานี × พื้นที่ Thiessen) ÷ พื้นที่รวมของสถานีที่มีข้อมูล (พื้นที่จากไฟล์ thiessen-golok รวม ${nf(tot, 1)} ตร.กม.) · ถ้าบางสถานีไม่มีข้อมูล ค่าเฉลี่ยคิดจากพื้นที่ส่วนที่มีข้อมูลเท่านั้น</p></div>`;
  }

  // ------------------------------------------------------------ หน้าคำอธิบาย (เขียนแยก 2 ภาษา)
  function about() {
    const en = LANG === 'en', tel = 'https://telerid.rid.go.th/', wmu = 'https://hydro8rid.github.io/Water-Monitoring/';
    const th = `<div class="panel about">
    <h2>เกี่ยวกับลุ่มน้ำโก-ลก</h2><p>แม่น้ำโก-ลกเป็นแม่น้ำชายแดนระหว่างประเทศไทยกับมาเลเซีย ยาวประมาณ 103 กม. พื้นที่รับน้ำ 2,136 ตร.กม. (ฝั่งไทย 1,090 ตร.กม. 51% ฝั่งมาเลเซีย 1,046 ตร.กม. 49%) ปริมาณน้ำท่ารายปีประมาณ 3,597.8 ล้าน ลบ.ม. (ข้อมูลจากเอกสารโครงการ 39th JET) · เว็บไซต์ร่วมไทย–มาเลเซีย: <a href="http://h2o.water.gov.my/golok/main.html" target="_blank" rel="noopener">h2o.water.gov.my/golok</a> · เว็บเดิมของโครงการ: <a href="https://hydro-8.com/Golok/" target="_blank" rel="noopener">hydro-8.com/Golok</a></p>
    <h2>แหล่งข้อมูล</h2><p>• สถานี X.274 (บ้านบูเก๊ะตา) X.119A (สะพานลันตู) X.119 (บ้านมูโน๊ะ): ระดับน้ำ ปริมาณน้ำ ฝน ย้อนหลัง 15 วัน จากชุดข้อมูลของ <a href="${wmu}" target="_blank" rel="noopener">Water-Monitoring</a> ศูนย์อุทกวิทยาชลประทานภาคใต้ ซึ่งใช้เกณฑ์เฝ้าระวัง/ระดับตลิ่งของศูนย์ฯ<br>
    • สถานีโทรมาตร Tkol และ BNR ที่ตั้งอยู่ในขอบเขตลุ่มน้ำ: ระดับน้ำและฝนราย 15 นาทีย้อนหลังประมาณ 7 วัน จาก <a href="${tel}" target="_blank" rel="noopener">ระบบโทรมาตร กรมชลประทาน (telerid.rid.go.th)</a> ดึงจากเบราว์เซอร์โดยตรงทุกประมาณ 10 นาที (ปุ่ม 15 วันจึงแสดงได้ประมาณ 7 วันสำหรับสถานีกลุ่มนี้)<br>
    • ขอบเขตลุ่มน้ำและรูปหลายเหลี่ยม Thiessen จากไฟล์ Thiessen-Golok ของโครงการ · ภาพเรดาร์ฝนจาก <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a></p>
    <h2>สถานะระดับน้ำ</h2><p><span class="badge normal"><i>✓</i>ปกติ</span> ต่ำกว่าเกณฑ์เฝ้าระวัง · <span class="badge watch"><i>●</i>เฝ้าระวัง</span> ถึงเกณฑ์สีเหลือง · <span class="badge flood"><i>▲</i>ล้นตลิ่ง</span> ถึงเกณฑ์สีแดง<br>
    สถานี X: เกณฑ์สีเหลือง = ระดับเฝ้าระวัง, เกณฑ์สีแดง = ระดับตลิ่ง ตามชุดข้อมูล Water-Monitoring · สถานี Tkol/BNR: เกณฑ์สีเหลือง = ค่าเกณฑ์เตือนภัย (warning) และเกณฑ์สีแดง = ค่าเกณฑ์วิกฤต (critical) ที่ตั้งไว้ในระบบ telerid ซึ่งไม่จำเป็นต้องเท่ากับระดับตลิ่ง จึงไม่แสดงค่า "เทียบตลิ่ง" ให้สถานีกลุ่มนี้</p>
    <h2>แนวโน้ม</h2><p>สถานี Tkol/BNR: เปรียบเทียบระดับน้ำล่าสุดกับ 1 ชม. ก่อนหน้า เปลี่ยนไม่เกิน ±2 ซม. = ทรงตัว (ตั้งค่าให้ใกล้เคียงกับที่พบในข้อมูลของ Water-Monitoring) · ข้อมูลเก่ากว่า 3 ชม. = ไม่เป็นปัจจุบัน · สถานีหรือตัววัด (ระดับน้ำ/ฝน) ที่ไม่มีข้อมูลเข้ามาใน 24 ชม. ล่าสุด จะไม่แสดงบนเว็บ</p>
    <h2>การกรองค่าผิดปกติ</h2><p>ค่าจากโทรมาตร telerid ผ่านการกรองอัตโนมัติก่อนแสดง: ระดับน้ำที่เปลี่ยนเกิน 0.5 ม. ภายใน 15 นาทีเทียบกับค่าก่อนหน้า (เช่น กระโดดขึ้นแล้วกลับทันที) จะไม่แสดง ถ้าระดับใหม่คงที่ต่อเนื่อง 1 ชม. ถือเป็นค่าจริง · ฝนเกิน 60 มม. ใน 15 นาทีจะไม่แสดง · หน้าสถานีจะบอกจำนวนค่าที่ถูกกรอง · สถานี X ใช้ค่าที่ผ่านการตรวจของ Water-Monitoring</p>
    <h2>ฝน</h2><p>ฝนรายวันนับตามวันปฏิทิน 00:00–24:00 น. (ระบบ telerid เองสรุปฝนรายวันช่วง 07:00–07:00 น. ตัวเลขจึงอาจต่างจากหน้า telerid) · สีปริมาณฝน 24 ชม. ตามเกณฑ์กรมอุตุนิยมวิทยา: <span class="rc c1">0.1–10.0</span> เล็กน้อย <span class="rc c2">10.1–35.0</span> ปานกลาง <span class="rc c3">35.1–90.0</span> หนัก <span class="rc c4">≥ 90.1</span> หนักมาก · สีความเข้มฝนใช้ชุดสี Universal Blue ของ RainViewer ชุดเดียวกับภาพเรดาร์</p>
    <h2>เวลา</h2><p>เวลาทั้งหมดเป็นเวลาประเทศไทย ข้อมูลล่าสุด ${tFull(META.data_time)} · ปรับปรุงชุดข้อมูล ${tFull(META.generated_at)}</p></div>`;
    const enH = `<div class="panel about">
    <h2>About the Golok River Basin</h2><p>The Golok River forms the border between Thailand and Malaysia. It is about 103 km long with a drainage area of 2,136 km² (Thailand 1,090 km², 51%; Malaysia 1,046 km², 49%) and a mean annual runoff of about 3,597.8 MCM (from the 39th JET project document). Joint Thailand–Malaysia website: <a href="http://h2o.water.gov.my/golok/main.html" target="_blank" rel="noopener">h2o.water.gov.my/golok</a> · Former project website: <a href="https://hydro-8.com/Golok/" target="_blank" rel="noopener">hydro-8.com/Golok</a></p>
    <h2>Data sources</h2><p>• Stations X.274 (Ban Bukaeta), X.119A (Rantau bridge), X.119 (Ban Muno): water level, discharge and rainfall for the last 15 days from the <a href="${wmu}" target="_blank" rel="noopener">Water-Monitoring</a> dataset of the Southern Regional Hydrology Center, using the center's watch and bank levels.<br>
    • Telemetry stations Tkol and BNR located inside the basin boundary: 15-minute water level and rainfall for about the last 7 days from the <a href="${tel}" target="_blank" rel="noopener">RID telemetry system (telerid.rid.go.th)</a>, read directly by the browser about every 10 minutes (so the 15-day button shows only about 7 days for these stations).<br>
    • Basin boundary and Thiessen polygons from the project's Thiessen-Golok files · Rain radar imagery from <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>.</p>
    <h2>Water level status</h2><p><span class="badge normal"><i>✓</i>Normal</span> below the watch level · <span class="badge watch"><i>●</i>Watch</span> at or above the yellow threshold · <span class="badge flood"><i>▲</i>Overflow</span> at or above the red threshold<br>
    X stations: yellow = watch level, red = bank level, from the Water-Monitoring dataset · Tkol/BNR stations: yellow = the warning value and red = the critical value set in the telerid system. These are not necessarily the bank level, so no "vs. bank" value is shown for these stations.</p>
    <h2>Trend</h2><p>Tkol/BNR stations: latest water level compared with 1 hour earlier; a change within ±2 cm is shown as steady (set close to what is observed in the Water-Monitoring data) · Data older than 3 h = not current · Stations or sensors (water level/rain) with no data in the last 24 hours are not shown.</p>
    <h2>Outlier filtering</h2><p>Telerid values are filtered automatically before display: a water level change of more than 0.5 m within 15 minutes from the previous value (e.g. a spike that jumps and returns) is hidden; if the new level stays steady for 1 hour it is accepted as real · Rainfall over 60 mm in 15 minutes is hidden · The station page shows how many values were filtered · X stations use the quality-checked values of Water-Monitoring.</p>
    <h2>Rainfall</h2><p>Daily rainfall uses calendar days 00:00–24:00 (the telerid site itself sums daily rain 07:00–07:00, so figures may differ from telerid) · 24-hour rainfall colours follow the Thai Meteorological Department classes: <span class="rc c1">0.1–10.0</span> light <span class="rc c2">10.1–35.0</span> moderate <span class="rc c3">35.1–90.0</span> heavy <span class="rc c4">≥ 90.1</span> very heavy · Rain intensity colours use RainViewer's Universal Blue scheme, the same as the radar layer.</p>
    <h2>Time</h2><p>All times are Thailand time (UTC+7). Latest data ${tFull(META.data_time)} · Dataset updated ${tFull(META.generated_at)}</p></div>`;
    $('#view').innerHTML = pageHead(en ? 'About this website' : 'คำอธิบาย', en ? 'Data sources, thresholds and how to read the pages' : 'แหล่งข้อมูล เกณฑ์ และวิธีอ่านข้อมูล') + (en ? enH : th);
  }

  // ------------------------------------------------------------ ระบบ 2 ภาษา (แปลข้อความไทยบนหน้าจอเป็นอังกฤษด้วยพจนานุกรม)
  let RE = null, DICT = null;
  function prep() {
    DICT = window.GOLOK_DICT || {};
    const keys = Object.keys(DICT).sort((a, b) => b.length - a.length).map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    RE = keys.length ? new RegExp(keys.join('|'), 'g') : null;
  }
  const tr = s => (RE && /[\u0E00-\u0E7F]/.test(s)) ? s.replace(RE, m => DICT[m]) : s;
  const ATTR = ['title', 'aria-label', 'placeholder', 'alt'];
  function walk(root) {
    if (!RE) return;
    if (root.nodeType === 3) { const v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; return; }
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest('[data-notr]')) return;
    const fix = el => ATTR.forEach(a => { const v = el.getAttribute && el.getAttribute(a); if (v && /[\u0E00-\u0E7F]/.test(v)) el.setAttribute(a, tr(v)); });
    fix(root); root.querySelectorAll('*').forEach(fix);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (n.parentNode && n.parentNode.closest && n.parentNode.closest('[data-notr]')) continue; const v = tr(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
  }
  function i18nStart() {
    document.documentElement.lang = LANG;
    const b = document.getElementById('langBtn');
    if (b) { b.textContent = LANG === 'en' ? 'ไทย' : 'EN'; b.title = LANG === 'en' ? 'เปลี่ยนเป็นภาษาไทย' : 'Switch to English'; b.onclick = () => { try { localStorage.setItem('golok-lang', LANG === 'en' ? 'th' : 'en'); } catch { } location.reload(); }; }
    if (LANG !== 'en') return;
    prep(); walk(document.body);
    const OPT = { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR };
    const mo = new MutationObserver(ms => { mo.disconnect();
      for (const m of ms) { if (m.type === 'childList') m.addedNodes.forEach(walk); else walk(m.target); }
      mo.takeRecords(); mo.observe(document.body, OPT); });
    mo.observe(document.body, OPT);
    const t = new MutationObserver(() => { const v = tr(document.title); if (v !== document.title) document.title = v; });
    t.observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true }); document.title = tr(document.title);
  }
  const district = d => LANG === 'en' ? (AMP_EN[d] || d) : d;
  return { get, overlay, thiessenPanel, about, i18nStart, tr, district, get data() { return DATA; }, get raw() { return RAW; } };
})();
