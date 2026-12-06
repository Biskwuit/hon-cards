/*!
 * hOn Cards — animated Lovelace cards for the gvigroux/hon Home Assistant integration
 *   custom:hon-washer-card      (washing machines & washer-dryers)
 *   custom:hon-dishwasher-card  (dishwashers)
 * No build step, no dependencies.
 */
const HON_CARDS_VERSION = '1.0.0';

/* ---------- hOn code tables (from the integration's translations/en.json) ---------- */
const WM_MODE = {
  0: ['off', 'Disconnected'], 1: ['ready', 'Ready'], 2: ['running', 'Running'],
  3: ['paused', 'Paused'], 4: ['scheduled', 'Scheduled'], 5: ['scheduled', 'Scheduled'],
  6: ['error', 'Error'], 7: ['finished', 'Finished'], 8: ['running', 'Test'], 9: ['running', 'Finishing'],
};
const DW_MODE = {
  0: ['off', 'Disconnected'], 1: ['ready', 'Ready'], 2: ['running', 'Running'],
  3: ['scheduled', 'Delayed start'], 4: ['scheduled', 'Delayed start'], 5: ['ready', 'Ready'],
  6: ['error', 'Error'], 7: ['finished', 'Finished'],
};
const WM_PHASE = {};
[
  [[0, 10], 'idle', 'Ready'], [[1, 2, 14, 15, 16, 25, 27], 'wash', 'Washing'], [[3, 11], 'spin', 'Spinning'],
  [[4, 5, 6, 17, 18], 'rinse', 'Rinsing'], [[7, 8], 'dry', 'Drying'], [[9], 'steam', 'Steam'],
  [[24], 'steam', 'Refresh'], [[12, 13], 'weigh', 'Weighing'], [[19], 'idle', 'Scheduled'],
  [[20], 'tumble', 'Anti-crease'], [[26], 'heat', 'Heating'],
].forEach(([codes, act, label]) => codes.forEach((c) => (WM_PHASE[c] = [act, label])));
const WM_ERRORS = {
  '100000000000': 'E2: check that the door is closed',
  '8000000000000': 'E4: check the water supply',
  '400000000000000': 'Unbalanced: the drum may be overloaded',
};

/* Entity id templates; "%" is the device prefix (the slug of the appliance's nickname). */
const ENT = {
  mode: 'sensor.%_mode', program: 'sensor.%_program_name', phase: 'sensor.%_program_phase',
  remaining: 'sensor.%_remaining_time', duration: 'sensor.%_program_duration', end: 'sensor.%_end_time',
  delay: 'sensor.%_delay_time', temp: 'sensor.%_temperature', spin: 'sensor.%_spin_speed',
  water: 'sensor.%_current_water_used', energy: 'sensor.%_current_electricity_used',
  weight: 'sensor.%_estimated_weight', detergent: 'sensor.%_detergent_level', error: 'sensor.%_error',
  power: 'binary_sensor.%_status', door: 'binary_sensor.%_door_status', door_lock: 'binary_sensor.%_door_lock',
  paused: 'binary_sensor.%_paused', salt: 'binary_sensor.%_salt', rinse_aid: 'binary_sensor.%_rinse_aid',
};

const BAD = new Set(['unavailable', 'unknown', 'none', '']);
const ok = (s) => s && !BAD.has(String(s.state).toLowerCase());
const num = (s) => { if (!ok(s)) return null; const n = parseFloat(s.state); return Number.isFinite(n) ? n : null; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const titleCase = (s) => s.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const durHTML = (m) => {
  m = Math.max(0, Math.round(m));
  if (m < 60) return `<b>${m}</b><i>min</i>`;
  return `<b>${Math.floor(m / 60)}</b><i>h</i><b>${String(m % 60).padStart(2, '0')}</b><i>m</i>`;
};
const durShort = (m) => { m = Math.max(0, Math.round(m)); return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`; };

function detectPrefix(hass, kind) {
  const cands = Object.keys(hass.states)
    .filter((id) => id.startsWith('sensor.') && id.endsWith('_remaining_time'))
    .map((id) => id.slice(7, -15))
    .filter((p) => hass.states[`sensor.${p}_mode`]);
  const isDw = (p) => !!(hass.states[`binary_sensor.${p}_salt`] || hass.states[`binary_sensor.${p}_rinse_aid`]) || /dish/.test(p);
  const isWm = (p) => !isDw(p) && (!!hass.states[`sensor.${p}_spin_speed`] || /wash|laundry|dryer/.test(p));
  return cands.find(kind === 'dishwasher' ? isDw : isWm) || null;
}

/* ---------------------------------- shared styles ---------------------------------- */
const STYLE = `
:host { --hon-accent: #29b6f6; --water: #4fc3f7; }
ha-card { display:block; padding:16px; overflow:hidden; container-type:inline-size; cursor:pointer; }
.wrap { display:flex; gap:18px; align-items:center;
  --body: color-mix(in srgb, var(--primary-text-color,#000) 6%, var(--card-background-color,#fff));
  --line: color-mix(in srgb, var(--primary-text-color,#000) 16%, var(--card-background-color,#fff));
  --deep: color-mix(in srgb, var(--primary-text-color,#000) 28%, var(--card-background-color,#fff));
  --st: var(--secondary-text-color,#888); }
.st-running { --st: var(--hon-accent); } .st-paused { --st:#ffa726; } .st-scheduled { --st:#ab47bc; }
.st-finished { --st:#66bb6a; } .st-error { --st:#ef5350; } .st-off { --st: var(--disabled-text-color,#bdbdbd); }
@container (max-width: 330px) { .wrap { flex-direction:column; align-items:stretch; } .art { max-width:170px; margin:0 auto; } }
.art { flex:0 0 40%; max-width:190px; }
.art svg { width:100%; height:auto; display:block; overflow:visible; transition: filter .6s, opacity .6s; }
.st-off .art svg { filter:grayscale(.8); opacity:.55; }
.info { flex:1; min-width:0; display:flex; flex-direction:column; gap:6px; }
.head { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.title { font-size:1.05em; font-weight:600; color:var(--primary-text-color); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.badge { display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:999px; font-size:.78em; font-weight:600;
  color:var(--st); background:color-mix(in srgb, var(--st) 14%, transparent); white-space:nowrap; transition:color .4s, background .4s; }
.badge .dot { width:7px; height:7px; border-radius:50%; background:var(--st); }
.st-running .badge .dot { animation: blink 1.4s ease-in-out infinite; }
.program { color:var(--secondary-text-color); font-size:.92em; min-height:1.2em; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.time { color:var(--primary-text-color); line-height:1; margin-top:2px; }
.time b { font-size:2.3em; font-weight:700; letter-spacing:-.02em; }
.time i { font-style:normal; font-size:.95em; color:var(--secondary-text-color); margin:0 6px 0 2px; }
.time .word { font-size:1.6em; font-weight:700; }
.sub { font-size:.85em; color:var(--secondary-text-color); min-height:1.1em; }
.sub .ph { color:var(--st); font-weight:600; }
.bar { height:6px; border-radius:3px; background:var(--line); overflow:hidden; margin:4px 0 2px; }
.bar .fill { height:100%; width:100%; border-radius:3px; background:var(--st); transform-origin:left; transform:scaleX(var(--p,0));
  transition: transform 1s ease, background .4s; position:relative; overflow:hidden; }
.st-running .bar .fill::after { content:''; position:absolute; inset:0;
  background:linear-gradient(90deg,transparent,rgba(255,255,255,.55),transparent); animation: sheen 2.2s ease-in-out infinite; }
.chips, .alerts { display:flex; flex-wrap:wrap; gap:6px; }
.chips:empty, .alerts:empty { display:none; }
.chip { display:inline-flex; align-items:center; gap:4px; padding:3px 8px; border-radius:8px; font-size:.8em;
  background:var(--body); color:var(--primary-text-color); }
.chip ha-icon { --mdc-icon-size:16px; color:var(--secondary-text-color); }
.alert { background:color-mix(in srgb, #ffa726 16%, transparent); color:#ef8f00; font-weight:600; }
.alert.err { background:color-mix(in srgb, #ef5350 16%, transparent); color:#e53935; }
.alert ha-icon { color:inherit; }

/* svg common */
.body { fill:var(--body); stroke:var(--line); stroke-width:2; }
.panel-line { stroke:var(--line); stroke-width:2; }
.screen { fill:#0d1b24; }
.screen-t { fill:var(--st); font: 700 11px ui-monospace, Menlo, Consolas, monospace; text-anchor:middle; dominant-baseline:central; }
.led { fill:var(--st); }
.st-running .led { animation: blink 1.6s ease-in-out infinite; }
.knob { fill:var(--card-background-color,#fff); stroke:var(--deep); stroke-width:2; }
.btn { fill:var(--deep); }
.feet { fill:var(--deep); }
.sparkles g path { fill:#ffd54f; opacity:0; transform-box:fill-box; transform-origin:center; }
.st-finished .sparkles g path { animation: twinkle 1.8s ease-in-out infinite; }
.st-paused *, .st-paused *::after { animation-play-state: paused !important; }
.st-paused .led { animation: blink 2.4s ease-in-out infinite !important; animation-play-state: running !important; }

/* ---- washer ---- */
.machine, .drum, .water, .water-in, .ring-prog { transform-box:view-box; }
.ring-track { fill:none; stroke:var(--line); stroke-width:5; }
.ring-prog { fill:none; stroke:var(--st); stroke-width:5; stroke-linecap:round; transition: stroke-dashoffset 1s ease, stroke .4s; }
.st-finished .ring-prog { filter: drop-shadow(0 0 4px #66bb6a); }
.rim { fill:var(--deep); }
.rim-in { fill:var(--line); }
.st-error .rim { animation: errpulse 1s ease-in-out infinite; }
.drum-bg { fill:#263238; }
.drum { transform-origin:100px 150px; }
.hole { fill:#37474f; }
.baffle { fill:#546e7a; }
.water { transform: translateY(215px); transition: transform 1.8s cubic-bezier(.45,.05,.3,1); }
.act-wash .water, .act-steam .water { transform: translateY(166px); }
.act-rinse .water { transform: translateY(160px); }
.act-heat .water { transform: translateY(168px); }
.wave { fill:var(--water); opacity:.72; animation: wave 2.2s linear infinite; }
.wave.back { opacity:.4; animation-duration:3.4s; animation-direction:reverse; }
.act-rinse .wave { fill:#b3e5fc; }
.bubbles circle, .heat path, .steam ellipse, .jets rect, .wisps ellipse { opacity:0; transform-box:fill-box; }
.act-wash .bubbles circle, .act-rinse .bubbles circle { animation: rise 2.6s ease-in infinite; }
.bubbles circle { fill:#fff; }
.heat path { fill:none; stroke:#ff8a65; stroke-width:2; stroke-linecap:round; }
.act-dry .heat path, .act-heat .heat path, .act-tumble .heat path { animation: wisp 2.4s ease-out infinite; }
.steam ellipse, .wisps ellipse { fill:#fff; }
.act-steam .steam ellipse { animation: wisp 2.8s ease-out infinite; }
.act-wash .drum, .act-steam .drum { animation: rock 3s cubic-bezier(.45,0,.55,1) infinite; }
.act-rinse .drum { animation: rock 4s cubic-bezier(.45,0,.55,1) infinite; }
.act-weigh .drum { animation: rock-small 1.4s ease-in-out infinite; }
.act-dry .drum, .act-tumble .drum { animation: spin 3.2s linear infinite; }
.act-spin .drum { animation: spin var(--spin-dur, .35s) linear infinite; filter: blur(.7px); }
.act-spin.st-running .machine { animation: shake .11s linear infinite; }
.glass { fill:url(#hon-glass); pointer-events:none; }
.glint { fill:none; stroke:#fff; stroke-width:4; stroke-linecap:round; opacity:.35; }

/* ---- dishwasher ---- */
.tub { fill:#263238; }
.rack { stroke:#78909c; stroke-width:2; fill:none; }
.plate { fill:#eceff1; stroke:#b0bec5; stroke-width:1.2; }
.arm { fill:#90a4ae; transform-box:fill-box; transform-origin:center; }
.act-wash .arm, .act-rinse .arm, .act-fill .arm.low { animation: twirl .55s linear infinite; }
.act-wash .arm.up, .act-rinse .arm.up { animation-duration:.7s; }
.jets rect { fill:var(--water); }
.act-rinse .jets rect { fill:#b3e5fc; }
.act-wash .jets rect, .act-rinse .jets rect, .act-fill .jets.low rect { animation: jet .9s ease-out infinite; }
.mist { fill:var(--water); opacity:0; transition:opacity 1s; }
.act-wash .mist, .act-rinse .mist { opacity:.12; animation: glow 2s ease-in-out infinite; }
.warm { fill:#ff8a65; opacity:0; transition:opacity 1.2s; }
.act-dry .warm { opacity:.12; }
.act-dry .wisps ellipse { animation: wisp 3s ease-out infinite; }
.pool { fill:var(--water); transform-box:fill-box; transform-origin:bottom; transform:scaleY(0); transition:transform 1.5s; opacity:.7; }
.act-fill .pool, .act-wash .pool, .act-rinse .pool { transform:scaleY(1); }
.sheen { fill:#fff; opacity:.06; }
.ptrack { fill:var(--line); }
.pfill { fill:var(--st); transform-box:fill-box; transform-origin:left; transform:scaleX(var(--p,0)); transition: transform 1s ease, fill .4s; }
.floor { fill:var(--st); opacity:0; filter:blur(4px); transition:opacity 1s; }
.st-running .floor { opacity:.45; animation: glow 3s ease-in-out infinite; }

@keyframes blink { 50% { opacity:.25; } }
@keyframes sheen { from { transform:translateX(-100%); } to { transform:translateX(100%); } }
@keyframes spin { to { transform:rotate(360deg); } }
@keyframes rock { 0%,100% { transform:rotate(0); } 42%,50% { transform:rotate(210deg); } 92% { transform:rotate(-10deg); } }
@keyframes rock-small { 0%,100% { transform:rotate(-12deg); } 50% { transform:rotate(12deg); } }
@keyframes wave { to { transform:translateX(-30px); } }
@keyframes rise { 0% { transform:translateY(0); opacity:0; } 15% { opacity:.85; } 100% { transform:translateY(-58px); opacity:0; } }
@keyframes wisp { 0% { transform:translateY(0) scaleX(1); opacity:0; } 25% { opacity:.6; } 100% { transform:translateY(-38px) scaleX(1.7); opacity:0; } }
@keyframes shake { 0%,100% { transform:translate(0,0); } 25% { transform:translate(-.7px,.4px); } 50% { transform:translate(.6px,-.5px); } 75% { transform:translate(-.4px,-.3px); } }
@keyframes twinkle { 0%,100% { opacity:0; transform:scale(.2) rotate(0); } 50% { opacity:1; transform:scale(1) rotate(90deg); } }
@keyframes errpulse { 50% { fill:#ef5350; } }
@keyframes twirl { 0%,100% { transform:scaleX(1); } 50% { transform:scaleX(-1); } }
@keyframes jet { 0% { transform:translateY(0); opacity:0; } 15% { opacity:.95; } 100% { transform:translateY(var(--h,-55px)); opacity:0; } }
@keyframes glow { 50% { opacity:.25; } }
@media (prefers-reduced-motion: reduce) {
  *, *::after { animation:none !important; transition:none !important; }
  .st-finished .sparkles g path { opacity:1; }
}
`;

const SPARKLES = (pts) => `<g class="sparkles">${pts.map(([x, y, s, d]) =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0-7L1.8-1.8 7 0 1.8 1.8 0 7-1.8 1.8-7 0-1.8-1.8Z" style="animation-delay:${d}s"/></g>`).join('')}</g>`;

/* ------------------------------------ base card ------------------------------------ */
class HonCardBase extends HTMLElement {
  constructor() { super(); this.attachShadow({ mode: 'open' }); }

  static getConfigForm() {
    return {
      schema: [
        { name: 'prefix', selector: { text: {} } },
        { name: 'name', selector: { text: {} } },
        { name: 'show_stats', selector: { boolean: {} } },
        { name: 'accent_color', selector: { text: {} } },
      ],
      computeLabel: (s) => ({
        prefix: 'Entity prefix (e.g. washing_machine for sensor.washing_machine_mode). Empty = auto-detect',
        name: 'Name', show_stats: 'Show stat chips', accent_color: 'Accent color (CSS)',
      })[s.name],
    };
  }

  setConfig(config) {
    if (!config) throw new Error('Invalid configuration');
    this._config = { show_stats: true, ...config };
    this._prefix = config.prefix ? String(config.prefix).replace(/^(sensor|binary_sensor)\./, '') : null;
    this._built = false;
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._prefix) this._prefix = detectPrefix(hass, this.constructor.kind);
    this._render();
  }
  get hass() { return this._hass; }
  getCardSize() { return 4; }

  _id(key) {
    const o = this._config.entities && this._config.entities[key];
    if (o) return o;
    return ENT[key] && this._prefix ? ENT[key].replace('%', this._prefix) : null;
  }
  _s(key) { const id = this._id(key); return id ? this._hass.states[id] : undefined; }
  _fmt(s) {
    try { if (this._hass.formatEntityState) return this._hass.formatEntityState(s); } catch (e) { /* older HA */ }
    const u = s.attributes.unit_of_measurement;
    return u ? `${s.state} ${u}` : s.state;
  }
  _time(date) {
    const lang = (this._hass.locale && this._hass.locale.language) || this._hass.language || undefined;
    return date.toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._prefix || (!this._s('mode') && !this._s('remaining'))) {
      this._built = false;
      const kind = this.constructor.kind;
      this.shadowRoot.innerHTML = `<style>ha-card{display:block;padding:16px}</style><ha-card>
        <b>hOn ${kind} card</b><br>No hOn ${kind} entities found${this._prefix ? ` for prefix <code>${esc(this._prefix)}</code>` : ''}.
        Set <code>prefix:</code> to the part between <code>sensor.</code> and <code>_mode</code> of your appliance's Mode sensor.</ha-card>`;
      return;
    }
    if (!this._built) this._build();
    this._apply(this._model());
  }

  _build() {
    const accent = this._config.accent_color ? `:host{--hon-accent:${esc(this._config.accent_color)}}` : '';
    this.shadowRoot.innerHTML = `<style>${STYLE}${accent}</style>
      <ha-card><div class="wrap">
        <div class="art" data-key="remaining">${this._art()}</div>
        <div class="info">
          <div class="head"><div class="title"></div><div class="badge" data-key="mode"><span class="dot"></span><span class="badge-t"></span></div></div>
          <div class="program" data-key="program"></div>
          <div class="time"></div>
          <div class="sub"></div>
          <div class="bar"><div class="fill"></div></div>
          <div class="chips"></div>
          <div class="alerts"></div>
        </div>
      </div></ha-card>`;
    const $ = (q) => this.shadowRoot.querySelector(q);
    this._el = {
      wrap: $('.wrap'), title: $('.title'), badge: $('.badge-t'), program: $('.program'), time: $('.time'),
      sub: $('.sub'), chips: $('.chips'), alerts: $('.alerts'), screen: $('.screen-t'),
      ring: $('.ring-prog'),
    };
    this._last = {};
    this.shadowRoot.querySelector('ha-card').addEventListener('click', (ev) => {
      const t = ev.composedPath().find((n) => n.dataset && n.dataset.key);
      const id = (t && (t.dataset.entity || this._id(t.dataset.key))) || this._id('mode');
      if (id && this._hass.states[id]) {
        this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true }));
      }
    });
    this._built = true;
  }

  _set(key, prop, val) {
    if (this._last[key] === val) return;
    this._last[key] = val;
    this._el[key][prop] = val;
  }

  _model() {
    const kind = this.constructor.kind;
    const modeS = this._s('mode');
    const table = kind === 'dishwasher' ? DW_MODE : WM_MODE;
    let [status, label] = ok(modeS) ? (table[modeS.state] || ['ready', `Mode ${modeS.state}`]) : ['off', 'Unavailable'];
    if (this._s('power') && this._s('power').state === 'off' && status === 'ready') [status, label] = ['off', 'Off'];
    if (this._s('paused') && this._s('paused').state === 'on' && status === 'running') [status, label] = ['paused', 'Paused'];
    const active = status === 'running' || status === 'paused';

    const remaining = num(this._s('remaining'));
    const duration = num(this._s('duration'));
    const delay = num(this._s('delay'));
    let progress = 0;
    if (status === 'finished') progress = 1;
    else if (active && duration > 0 && remaining != null) progress = clamp(1 - remaining / duration, 0, 1);

    let act = 'idle', phase = '';
    if (active) {
      if (kind === 'washer') {
        const ph = this._s('phase');
        const p = ok(ph) && WM_PHASE[ph.state];
        [act, phase] = p && p[0] !== 'idle' ? p : ['wash', ''];
      } else {
        act = progress < 0.06 ? 'fill' : progress < 0.72 ? 'wash' : progress < 0.85 ? 'rinse' : 'dry';
      }
    }

    let endAt = null;
    const endS = this._s('end');
    if (ok(endS)) { const d = new Date(endS.state); if (!isNaN(d)) endAt = d; }
    if (!endAt && remaining > 0 && active) endAt = new Date(Date.now() + remaining * 60000);

    let error = null;
    const errS = this._s('error');
    if (ok(errS) && !/^0+$/.test(errS.state)) {
      const f = this._fmt(errS);
      error = WM_ERRORS[errS.state] || (f !== errS.state ? f : `Error code ${errS.state}`);
    }
    if (status === 'error' && !error) error = 'The appliance reported an error';

    const progS = this._s('program');
    let program = '';
    if (ok(progS) && !/^no program$/i.test(progS.state)) {
      program = this._fmt(progS);
      if (program === progS.state) program = titleCase(program);
    }
    const rpm = num(this._s('spin'));
    const spinDur = rpm > 0 ? clamp(240 / rpm, 0.16, 1.2) : 0.35;

    return { kind, status, label, active, remaining, duration, delay, progress, act, phase, endAt, error, program, spinDur };
  }

  _apply(m) {
    const { wrap } = this._el;
    const cls = `wrap st-${m.status} act-${m.act}`;
    if (wrap.className !== cls) wrap.className = cls;
    wrap.style.setProperty('--p', m.progress.toFixed(4));
    wrap.style.setProperty('--spin-dur', `${m.spinDur.toFixed(3)}s`);
    if (this._el.ring) {
      const C = 2 * Math.PI * 70;
      this._el.ring.style.strokeDasharray = `${C}`;
      this._el.ring.style.strokeDashoffset = `${C * (1 - m.progress)}`;
    }

    let title = this._config.name;
    if (!title) {
      const fn = this._s('mode') && this._s('mode').attributes.friendly_name;
      title = fn ? fn.replace(/\s*mode$/i, '') : titleCase(this._prefix);
    }
    this._set('title', 'textContent', title);
    this._set('badge', 'textContent', m.label);
    this._set('program', 'textContent', m.program);

    let time, sub = '', screen = '';
    const done = m.endAt ? this._time(m.endAt) : null;
    if (m.active && m.remaining != null) {
      time = durHTML(m.remaining);
      screen = durShort(m.remaining);
      const bits = [];
      if (m.phase) bits.push(`<span class="ph">${esc(m.phase)}</span>`);
      if (done) bits.push(`Done at ${esc(done)}`);
      sub = bits.join(' · ');
    } else if (m.status === 'scheduled') {
      const wait = m.delay != null ? m.delay : m.remaining;
      time = wait != null ? durHTML(wait) : `<span class="word">Scheduled</span>`;
      screen = wait != null ? `+${durShort(wait)}` : '--:--';
      sub = wait != null ? 'until the program starts' : '';
    } else if (m.status === 'finished') {
      time = `<span class="word">All done ✓</span>`;
      sub = m.kind === 'dishwasher' ? 'Dishes are clean' : 'Ready to unload';
      screen = 'End';
    } else if (m.status === 'error') {
      time = `<span class="word">Error</span>`;
      screen = 'Err';
    } else if (m.status === 'ready' && m.duration > 0 && m.program) {
      time = durHTML(m.duration);
      sub = 'Program duration';
      screen = durShort(m.duration);
    } else {
      time = `<span class="word">${esc(m.label)}</span>`;
      screen = m.status === 'off' ? '' : '--:--';
    }
    this._set('time', 'innerHTML', time);
    this._set('sub', 'innerHTML', sub);
    if (this._el.screen) this._set('screen', 'textContent', screen);

    this._set('chips', 'innerHTML', this._config.show_stats === false ? '' : this._chips(m));
    this._set('alerts', 'innerHTML', this._alerts(m));
  }

  _chip(key, icon, hideZero = true) {
    const s = this._s(key);
    const n = num(s);
    if (n == null || (hideZero && n <= 0)) return '';
    return `<span class="chip" data-key="${key}"><ha-icon icon="${icon}"></ha-icon>${esc(this._fmt(s))}</span>`;
  }

  _alerts(m) {
    const a = [];
    const al = (key, icon, text, err) => a.push(`<span class="chip alert${err ? ' err' : ''}" data-key="${key}"><ha-icon icon="${icon}"></ha-icon>${esc(text)}</span>`);
    if (m.error) al('error', 'mdi:alert-circle', m.error, true);
    const door = this._s('door');
    if (door && door.state === 'on' && m.active) al('door', 'mdi:door-open', 'Door open');
    const lock = this._s('door_lock'); // HA lock class: off = locked
    if (lock && lock.state === 'off' && m.active) a.push(`<span class="chip" data-key="door_lock"><ha-icon icon="mdi:lock"></ha-icon>Door locked</span>`);
    if (this._s('salt') && this._s('salt').state === 'on') al('salt', 'mdi:shaker-outline', 'Refill salt');
    if (this._s('rinse_aid') && this._s('rinse_aid').state === 'on') al('rinse_aid', 'mdi:water-alert', 'Refill rinse aid');
    const det = num(this._s('detergent'));
    if (det != null && det < 15) al('detergent', 'mdi:bottle-tonic-outline', `Detergent ${Math.round(det)}%`);
    return a.join('');
  }
}

/* ------------------------------------ washer card ---------------------------------- */
class HonWasherCard extends HonCardBase {
  static get kind() { return 'washer'; }
  static getStubConfig(hass) { return { prefix: detectPrefix(hass, 'washer') || 'washing_machine' }; }

  _chips() {
    return [
      this._chip('temp', 'mdi:thermometer'), this._chip('spin', 'mdi:rotate-right'),
      this._chip('weight', 'mdi:weight-kilogram'), this._chip('water', 'mdi:water'),
      this._chip('energy', 'mdi:lightning-bolt'),
    ].join('');
  }

  _art() {
    const holes = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      return `<circle class="hole" cx="${(100 + 41 * Math.cos(a)).toFixed(1)}" cy="${(150 + 41 * Math.sin(a)).toFixed(1)}" r="2.6"/>`;
    }).join('');
    const baffles = [0, 120, 240].map((d) => `<rect class="baffle" x="96" y="100" width="8" height="10" rx="3" transform="rotate(${d} 100 150)"/>`).join('');
    const wave = (cls) => `<path class="wave ${cls}" d="M40 0q7.5-4 15 0${' t15 0'.repeat(11)} V60 H40Z"/>`;
    const bubbles = [[72, 0], [86, 1.1], [100, .5], [113, 1.7], [126, .9], [93, 2.1], [118, .25]]
      .map(([x, d], i) => `<circle cx="${x}" cy="196" r="${1.6 + (i % 3) * .8}" style="animation-delay:${d}s"/>`).join('');
    const heat = [80, 100, 120].map((x, i) => `<path d="M${x} 190q4-5 0-10t0-10" style="animation-delay:${i * .7}s"/>`).join('');
    const steam = [84, 104, 120].map((x, i) => `<ellipse cx="${x}" cy="170" rx="9" ry="5" style="animation-delay:${i * .8}s"/>`).join('');
    return `<svg viewBox="0 0 200 250" aria-hidden="true">
      <defs>
        <clipPath id="hon-glass-clip"><circle cx="100" cy="150" r="50"/></clipPath>
        <radialGradient id="hon-glass" cx=".35" cy=".3" r=".85">
          <stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".6" stop-color="#fff" stop-opacity=".04"/>
          <stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
      </defs>
      <g class="machine">
        <rect class="feet" x="30" y="232" width="22" height="10" rx="3"/><rect class="feet" x="148" y="232" width="22" height="10" rx="3"/>
        <rect class="body" x="12" y="8" width="176" height="228" rx="20"/>
        <line class="panel-line" x1="13" y1="52" x2="187" y2="52"/>
        <circle class="knob" cx="40" cy="30" r="12"/><line x1="40" y1="30" x2="40" y2="21" stroke="var(--deep)" stroke-width="2.5" stroke-linecap="round"/>
        <circle class="btn" cx="66" cy="30" r="3.2"/><circle class="btn" cx="78" cy="30" r="3.2"/>
        <circle class="led" cx="96" cy="30" r="3.4"/>
        <rect class="screen" x="108" y="19" width="66" height="22" rx="5"/><text class="screen-t" x="141" y="30"></text>
        <circle class="ring-track" cx="100" cy="150" r="70"/>
        <circle class="ring-prog" cx="100" cy="150" r="70" transform="rotate(-90 100 150)"/>
        <circle class="rim" cx="100" cy="150" r="61"/><circle class="rim-in" cx="100" cy="150" r="55"/>
        <g clip-path="url(#hon-glass-clip)">
          <circle class="drum-bg" cx="100" cy="150" r="50"/>
          <g class="drum">
            ${holes}${baffles}
            <ellipse cx="84" cy="178" rx="13" ry="7" fill="#ef5350" transform="rotate(-20 84 178)"/>
            <ellipse cx="111" cy="182" rx="14" ry="6.5" fill="#5c6bc0" transform="rotate(14 111 182)"/>
            <ellipse cx="98" cy="170" rx="10" ry="6" fill="#ffca28"/>
            <ellipse cx="122" cy="167" rx="8" ry="5.5" fill="#66bb6a" transform="rotate(35 122 167)"/>
          </g>
          <g class="water">${wave('back')}${wave('front')}</g>
          <g class="bubbles">${bubbles}</g>
          <g class="heat">${heat}</g>
          <g class="steam">${steam}</g>
          <circle class="glass" cx="100" cy="150" r="50"/>
          <path class="glint" d="M70 128a36 36 0 0 1 22-20"/>
        </g>
        ${SPARKLES([[34, 92, 1, 0], [168, 104, .8, .6], [160, 206, 1.1, 1.1], [40, 200, .7, .35], [100, 62, .6, .9]])}
      </g></svg>`;
  }
}

/* ---------------------------------- dishwasher card -------------------------------- */
class HonDishwasherCard extends HonCardBase {
  static get kind() { return 'dishwasher'; }
  static getStubConfig(hass) { return { prefix: detectPrefix(hass, 'dishwasher') || 'dish_washer' }; }

  _chips() {
    return [this._chip('temp', 'mdi:thermometer'), this._chip('water', 'mdi:water'), this._chip('energy', 'mdi:lightning-bolt')].join('');
  }

  _art() {
    const cupColors = ['#ef5350', '#ffca28', '#42a5f5', '#66bb6a'];
    const cups = [44, 70, 112, 138].map((x, i) =>
      `<path d="M${x} 110h20l-3-18h-14z" fill="${cupColors[i]}"/>`).join('');
    const plates = Array.from({ length: 8 }, (_, i) =>
      `<ellipse class="plate" cx="${46 + i * 15.4}" cy="166" rx="6.5" ry="${i % 2 ? 17 : 19}"/>`).join('');
    const jet = (x, y, h, d) => `<rect x="${x}" y="${y}" width="2" height="6" rx="1" style="--h:${h}px;animation-delay:${d}s"/>`;
    const lowJets = [58, 70, 82, 94, 106, 118, 130, 142].map((x, i) => jet(x, 186, -48 - (i % 3) * 10, (i * .17) % .9)).join('');
    const upJets = [68, 82, 96, 110, 124].map((x, i) => jet(x, 114, -36 - (i % 2) * 8, (i * .23) % .9)).join('');
    const wisps = [[56, 150], [90, 146], [124, 150], [70, 92], [118, 90]]
      .map(([x, y], i) => `<ellipse cx="${x}" cy="${y}" rx="10" ry="5" style="animation-delay:${i * .6}s"/>`).join('');
    const posts = (y) => Array.from({ length: 13 }, (_, i) => `<line x1="${40 + i * 10}" y1="${y}" x2="${40 + i * 10}" y2="${y - 7}"/>`).join('');
    return `<svg viewBox="0 0 200 250" aria-hidden="true">
      <defs><clipPath id="hon-win"><rect x="32" y="58" width="136" height="142" rx="12"/></clipPath></defs>
      <ellipse class="floor" cx="100" cy="246" rx="62" ry="4"/>
      <g class="machine">
        <rect class="feet" x="28" y="232" width="20" height="9" rx="3"/><rect class="feet" x="152" y="232" width="20" height="9" rx="3"/>
        <rect class="body" x="12" y="8" width="176" height="228" rx="18"/>
        <line class="panel-line" x1="13" y1="46" x2="187" y2="46"/>
        <circle class="btn" cx="34" cy="27" r="4"/><circle class="btn" cx="50" cy="27" r="4"/><circle class="btn" cx="66" cy="27" r="4"/>
        <circle class="led" cx="90" cy="27" r="3.4"/>
        <rect class="screen" x="106" y="16" width="66" height="22" rx="5"/><text class="screen-t" x="139" y="27"></text>
        <g clip-path="url(#hon-win)">
          <rect class="tub" x="32" y="58" width="136" height="142"/>
          <rect class="warm" x="32" y="58" width="136" height="142"/>
          ${cups}
          <g class="rack">${posts(112)}<line x1="36" y1="112" x2="164" y2="112"/></g>
          <g class="arm up"><rect x="64" y="119" width="72" height="4" rx="2"/><circle cx="100" cy="121" r="4"/></g>
          ${plates}
          <g class="rack">${posts(186)}<line x1="36" y1="186" x2="164" y2="186"/></g>
          <g class="arm low"><rect x="52" y="191" width="96" height="4.5" rx="2.2"/><circle cx="100" cy="193" r="4.5"/></g>
          <g class="jets low">${lowJets}</g><g class="jets up">${upJets}</g>
          <rect class="pool" x="32" y="196" width="136" height="4"/>
          <g class="wisps">${wisps}</g>
          <rect class="mist" x="32" y="58" width="136" height="142"/>
          <path class="sheen" d="M32 58h46l-46 80z"/>
        </g>
        <rect x="32" y="58" width="136" height="142" rx="12" fill="none" stroke="var(--line)" stroke-width="3"/>
        <rect class="ptrack" x="32" y="212" width="136" height="6" rx="3"/>
        <rect class="pfill" x="32" y="212" width="136" height="6" rx="3"/>
        ${SPARKLES([[50, 140, 1, 0], [150, 160, .8, .5], [100, 96, .9, 1], [130, 132, .6, .3], [70, 176, .7, 1.3]])}
      </g></svg>`;
  }
}

customElements.get('hon-washer-card') || customElements.define('hon-washer-card', HonWasherCard);
customElements.get('hon-dishwasher-card') || customElements.define('hon-dishwasher-card', HonDishwasherCard);

window.customCards = window.customCards || [];
window.customCards.push(
  { type: 'hon-washer-card', name: 'hOn Washing Machine', description: 'Animated card for hOn washing machines & washer-dryers', preview: true },
  { type: 'hon-dishwasher-card', name: 'hOn Dishwasher', description: 'Animated card for hOn dishwashers', preview: true },
);
console.info(`%c hOn Cards %c v${HON_CARDS_VERSION} `, 'background:#29b6f6;color:#fff;border-radius:3px 0 0 3px;padding:2px 4px',
  'background:#263238;color:#fff;border-radius:0 3px 3px 0;padding:2px 4px');
