// ============================================================================
//  UIManager — HUD tactique façon XCOM / Advance Wars (DOM pur, sans framework)
// ============================================================================
import * as THREE from 'three';
import { AMMO, AMMO_KEYS, CLASSES, DIFFICULTIES, DIFFICULTY_ORDER, MAPS, TEAMS, STATE } from './constants.js';

const SHIELD_FULL =
  '<svg viewBox="0 0 24 28"><path class="sh-fill" d="M12 1 L22 5 V13 C22 20 17 25 12 27 C7 25 2 20 2 13 V5 Z"/><path class="sh-line" d="M12 1 L22 5 V13 C22 20 17 25 12 27 C7 25 2 20 2 13 V5 Z"/></svg>';
const SHIELD_HALF =
  '<svg viewBox="0 0 24 28"><path class="sh-fill" d="M2 13 H22 C22 20 17 25 12 27 C7 25 2 20 2 13 Z"/><path class="sh-line" d="M12 1 L22 5 V13 C22 20 17 25 12 27 C7 25 2 20 2 13 V5 Z"/></svg>';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

export class UIManager {
  constructor(root, handlers) {
    this.root = root;
    this.h = handlers;
    this.floaters = new Map();
    this.ports = new Map();
    this.popups = [];
    this.feedItems = [];
    this._v = new THREE.Vector3();
    this.selectedMap = MAPS[0].id;
    this.selectedDifficulty = 'normal';
    this.settingsOpen = false;
    this.currentSettings = { music: 0.7, sfx: 0.85, muted: false, quality: 'auto' };
    this._build();
  }

  // ------------------------------------------------------------------ construction
  _build() {
    const r = this.root;
    r.classList.add('st-root');
    r.innerHTML = '';
    this.layerFloat = el('div', 'st-floaters');
    r.appendChild(this.layerFloat);

    // ---------------- Titre ----------------
    this.title = el(
      'div',
      'st-title',
      `
      <div class="st-title-panel">
        <div class="st-logo">
          <div class="st-logo-flake">❄</div>
          <div class="st-logo-a">LA GUERRE</div>
          <div class="st-logo-b">DES FORTS</div>
          <div class="st-logo-sub"><span></span>Bataille de boules de neige<span></span></div>
        </div>
        <div class="st-title-mid">
          <div class="st-vs">
            <div class="st-vs-team red"><b>🧢 Les Bonnets Rouges</b><small>Vous · 4 enfants</small></div>
            <div class="st-vs-mid">VS</div>
            <div class="st-vs-team blue"><b>🧣 Les Écharpes Bleues</b><small>IA tactique · 4 enfants</small></div>
          </div>
          <div class="st-maps-label">CHOISIR LE CHAMP DE BATAILLE</div>
          <div class="st-maps"></div>
        </div>
        <div class="st-title-bottom">
          <div class="st-diff" role="group" aria-label="Difficulté de l'adversaire">
            <span class="st-diff-label">DIFFICULTÉ DE L'ADVERSAIRE</span>
            <div class="st-diff-opts">
              ${DIFFICULTY_ORDER.map((id) => `<button class="st-diff-btn" type="button" data-diff="${id}" aria-pressed="${id === this.selectedDifficulty ? 'true' : 'false'}" title="${DIFFICULTIES[id].desc}">${DIFFICULTIES[id].name}</button>`).join('')}
            </div>
          </div>
          <div class="st-title-tools">
            <div class="st-record" aria-live="polite"></div>
            <button class="st-settings-open st-title-settings" id="st-settings-open" type="button" aria-label="Réglages" title="Réglages" aria-expanded="false">⚙ Réglages</button>
          </div>
          <button class="st-start" type="button"><span>COMMENCER LA BATAILLE</span></button>
          <div class="st-title-help">
            <span><kbd>Clic gauche</kbd> sélectionner / se déplacer</span>
            <span><kbd>1</kbd>–<kbd>4</kbd> munitions</span>
            <span><kbd>B</kbd> mur</span>
            <span><kbd>G</kbd> se couvrir</span>
            <span><kbd>Espace</kbd> fin du tour</span>
            <span><kbd>Clic droit</kbd> orbiter</span>
          </div>
          <div class="st-touch-hint">Au doigt : touchez une unité puis une case pour vous déplacer, glissez sur le terrain pour viser, puis utilisez les boutons du bas.</div>
          <div class="st-credits">Jeu imaginé et dirigé par Geoffroy Streit (Hylst), avec l'aide d'une IA. Graphismes générés par IA, sons synthétisés en Web Audio.</div>
        </div>
      </div>`,
    );
    r.appendChild(this.title);
    const maps = this.title.querySelector('.st-maps');
    MAPS.forEach((m) => {
      const c = el(
        'button',
        'st-map' + (m.id === this.selectedMap ? ' sel' : ''),
        `<div class="st-map-ic">${m.icon}</div><div class="st-map-name">${m.name}</div><div class="st-map-diff">${m.diff}</div><div class="st-map-desc">${m.desc}</div>`,
      );
      c.type = 'button';
      c.dataset.id = m.id;
      c.addEventListener('click', () => {
        this.setMapSelected(m.id);
        this.h.onMapSelect(m.id);
      });
      maps.appendChild(c);
    });
    this.title.querySelectorAll('.st-diff-btn').forEach((button) => {
      button.addEventListener('click', () => this.h.onDifficultySelect(button.dataset.diff));
    });
    this.title.querySelector('.st-start').addEventListener('click', () => this.h.onStart(this.selectedMap));

    // ---------------- HUD ----------------
    this.hud = el('div', 'st-hud hidden');
    this.hud.innerHTML = `
      <div class="st-top">
        <div class="st-roster t0"></div>
        <div class="st-center">
          <div class="st-turn"><span class="st-turn-no">TOUR 1</span><i></i><span class="st-turn-team">BONNETS ROUGES</span></div>
          <div class="st-wind">
            <svg class="st-compass" viewBox="0 0 80 80">
              <circle cx="40" cy="40" r="37" class="c-bg"/>
              <circle cx="40" cy="40" r="37" class="c-ring"/>
              <g class="c-ticks"></g>
              <text x="40" y="14" class="c-n">N</text>
              <text x="68" y="44" class="c-l">E</text>
              <text x="40" y="74" class="c-l">S</text>
              <text x="12" y="44" class="c-l">O</text>
              <g class="c-arrow"><path d="M40 10 L49 44 L40 38 L31 44 Z"/><path class="c-tail" d="M40 38 L40 62" /></g>
              <circle cx="40" cy="40" r="3.5" class="c-hub"/>
            </svg>
            <div class="st-wind-txt">
              <small>VENT <b class="st-wind-name">Nord-Est</b></small>
              <div class="st-wind-speed"><b>12</b> km/h</div>
              <div class="st-wind-bars"><i></i><i></i><i></i><i></i><i></i><i></i></div>
            </div>
          </div>
        </div>
        <div class="st-roster t1"></div>
      </div>
      <button class="st-mute" type="button" title="Son (M)" aria-label="Couper le son" aria-pressed="false">🔊</button>
      <button class="st-mute st-settings-btn" id="st-settings-btn" type="button" title="Réglages" aria-label="Réglages" aria-expanded="false">⚙</button>
      <div class="st-feed"></div>
      <div class="st-aim hidden">
        <div class="st-aim-head"><span class="st-aim-ammo"></span><span class="st-aim-prec"></span></div>
        <div class="st-aim-grid">
          <div><small>AZIMUT</small><b class="st-az">0°</b><em>← →</em></div>
          <div><small>ÉLÉVATION</small><b class="st-el">0°</b><em>↑ ↓</em></div>
          <div><small>DISTANCE</small><b class="st-dist">0</b><em>cases</em></div>
          <div><small>TIR VS</small><b class="st-tgt">—</b><em class="st-tgt-sub"></em></div>
        </div>
        <div class="st-power">
          <small>PUISSANCE</small>
          <div class="st-power-track"><div class="st-power-fill"></div><input type="range" min="0" max="100" value="60" /></div>
          <b class="st-power-val">60%</b>
        </div>
        <div class="st-aim-btns">
          <button class="st-btn-ghost" data-k="cancel" type="button">Annuler (Échap)</button>
          <button class="st-btn-ghost" data-k="target" type="button">Cible suivante (Tab)</button>
          <button class="st-btn-ghost" data-k="view" type="button">Vue (V)</button>
          <button class="st-btn-fire" data-k="fire" type="button">LANCER <kbd>Entrée</kbd></button>
        </div>
        <div class="st-aim-hint">Molette / <kbd>+</kbd><kbd>−</kbd> puissance · glisser la souris pour viser · le vent dévie la boule</div>
      </div>
      <div class="st-bottom">
        <div class="st-unitcard hidden">
          <div class="st-uc-ic"></div>
          <div class="st-uc-body">
            <div class="st-uc-name"></div>
            <div class="st-uc-class"></div>
            <div class="st-hpbar big"><i></i><span></span></div>
            <div class="st-uc-pa"><small>PA</small><div class="st-pa-dots"></div></div>
            <div class="st-uc-status"></div>
          </div>
        </div>
        <div class="st-dock"></div>
        <div class="st-right">
          <div class="st-cam" role="group" aria-label="Caméra">
            <button class="st-cam-btn" data-cam="left" type="button" aria-label="Tourner la caméra à gauche">⟲</button>
            <button class="st-cam-btn" data-cam="right" type="button" aria-label="Tourner la caméra à droite">⟳</button>
            <button class="st-cam-btn" data-cam="in" type="button" aria-label="Zoomer la caméra">+</button>
            <button class="st-cam-btn" data-cam="out" type="button" aria-label="Dézoomer la caméra">−</button>
          </div>
          <button class="st-endturn" type="button"><span>FIN DU TOUR</span><kbd>Espace</kbd></button>
          <div class="st-ctrl">
            <span><kbd>Clic droit</kbd> Orbiter</span>
            <span><kbd>Molette</kbd> Zoom</span>
            <span><kbd>ZQSD</kbd> Déplacer caméra</span>
            <span><kbd>Tab</kbd> Unité suivante</span>
          </div>
        </div>
      </div>`;
    r.appendChild(this.hud);
    this.q = (s) => this.hud.querySelector(s);

    this.hud.querySelectorAll('[data-cam]').forEach((button) => {
      button.addEventListener('click', () => this.h.onCamera(button.dataset.cam));
    });

    // boussole : graduations
    const ticks = this.q('.c-ticks');
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r1 = i % 6 === 0 ? 30 : 33;
      const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      l.setAttribute('x1', 40 + Math.sin(a) * r1);
      l.setAttribute('y1', 40 - Math.cos(a) * r1);
      l.setAttribute('x2', 40 + Math.sin(a) * 36);
      l.setAttribute('y2', 40 - Math.cos(a) * 36);
      ticks.appendChild(l);
    }

    // dock d'actions
    const dock = this.q('.st-dock');
    this.dockBtns = {};
    const acts = [
      ...AMMO_KEYS.map((k) => ({ id: k, key: AMMO[k].slot, icon: AMMO[k].icon, label: AMMO[k].name, tip: AMMO[k].desc })),
      { id: 'build', key: 'B', icon: '🧱', label: 'Construire Mur', tip: 'Mur de 2 blocs (3 de large) · 1 PA' },
      { id: 'cover', key: 'G', icon: '🛡', label: 'Se Couvrir', tip: 'Accroupi +30 % défense, boule renforcée · 1 PA' },
    ];
    acts.forEach((a) => {
      const b = el(
        'button',
        'st-act',
        `<kbd>${a.key}</kbd><span class="ic">${a.icon}</span><span class="lb">${a.label}</span><span class="sub"></span>`,
      );
      b.type = 'button';
      b.title = a.tip;
      b.addEventListener('click', () => this.h.onAction(a.id));
      dock.appendChild(b);
      this.dockBtns[a.id] = b;
    });

    this.q('.st-endturn').addEventListener('click', () => this.h.onEndTurn());
    this.q('.st-mute').addEventListener('click', () => this.h.onMute());

    // panneau de visée
    this.aim = this.q('.st-aim');
    const range = this.aim.querySelector('input[type=range]');
    this.powerInput = range;
    range.addEventListener('input', () => this.h.onPowerChange(range.value / 100));
    this.aim.querySelectorAll('[data-k]').forEach((b) =>
      b.addEventListener('click', () => this.h.onAimButton(b.dataset.k)),
    );

    // bannière
    this.banner = el('div', 'st-banner');
    r.appendChild(this.banner);

    // victoire
    this.victory = el('div', 'st-victory hidden');
    r.appendChild(this.victory);

    this.toastEl = el('div', 'st-toast');
    r.appendChild(this.toastEl);

    // panneau Reglages (volumes separes et qualite graphique)
    this.settings = el(
      'section',
      'st-settings',
      `
      <div class="st-settings-head">
        <span id="st-settings-heading">Réglages</span>
        <button class="st-settings-close" id="st-settings-close" type="button" aria-label="Fermer les réglages">✕</button>
      </div>
      <label class="st-setting" for="st-music-volume">
        <span class="st-setting-label">Musique</span>
        <input id="st-music-volume" type="range" min="0" max="100" step="5" value="70">
        <output id="st-music-out" for="st-music-volume">70 %</output>
      </label>
      <label class="st-setting" for="st-sfx-volume">
        <span class="st-setting-label">Effets</span>
        <input id="st-sfx-volume" type="range" min="0" max="100" step="5" value="85">
        <output id="st-sfx-out" for="st-sfx-volume">85 %</output>
      </label>
      <div class="st-setting st-setting-col">
        <span class="st-setting-label" id="st-quality-label">Qualité graphique</span>
        <div class="st-qbtns" role="group" aria-labelledby="st-quality-label">
          <button class="st-qbtn" data-quality="auto" type="button" aria-pressed="true">Auto</button>
          <button class="st-qbtn" data-quality="low" type="button" aria-pressed="false">Basse</button>
          <button class="st-qbtn" data-quality="high" type="button" aria-pressed="false">Haute</button>
        </div>
      </div>`,
    );
    this.settings.id = 'st-settings';
    this.settings.setAttribute('aria-labelledby', 'st-settings-heading');
    this.settings.hidden = true;
    r.appendChild(this.settings);
    const openers = [this.title.querySelector('.st-title-settings'), this.hud.querySelector('.st-settings-btn')];
    openers.forEach((btn) => btn && btn.addEventListener('click', () => this.toggleSettings()));
    this.settings.querySelector('#st-settings-close').addEventListener('click', () => this.toggleSettings(false));
    const music = this.settings.querySelector('#st-music-volume');
    const sfx = this.settings.querySelector('#st-sfx-volume');
    music.addEventListener('input', () => {
      const v = Number(music.value) / 100;
      this.settings.querySelector('#st-music-out').textContent = `${Math.round(v * 100)} %`;
      this.h.onSettings && this.h.onSettings({ music: v });
    });
    sfx.addEventListener('input', () => {
      const v = Number(sfx.value) / 100;
      this.settings.querySelector('#st-sfx-out').textContent = `${Math.round(v * 100)} %`;
      this.h.onSettings && this.h.onSettings({ sfx: v });
    });
    this.settings.querySelectorAll('.st-qbtn').forEach((btn) => {
      btn.addEventListener('click', () => this.h.onSettings && this.h.onSettings({ quality: btn.dataset.quality }));
    });
  }

  toggleSettings(force) {
    const open = typeof force === 'boolean' ? force : !this.settingsOpen;
    this.settingsOpen = open;
    this.settings.hidden = !open;
    [this.title.querySelector('.st-title-settings'), this.hud.querySelector('.st-settings-btn')].forEach((btn) => {
      if (btn) btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    if (open) {
      const slider = this.settings.querySelector('#st-music-volume');
      if (slider) slider.focus({ preventScroll: true });
    }
  }

  setSettings(settings) {
    this.currentSettings = { ...this.currentSettings, ...settings };
    const music = Math.round(Math.max(0, Math.min(1, Number(this.currentSettings.music))) * 100);
    const sfx = Math.round(Math.max(0, Math.min(1, Number(this.currentSettings.sfx))) * 100);
    this.settings.querySelector('#st-music-volume').value = String(music);
    this.settings.querySelector('#st-music-out').textContent = `${music} %`;
    this.settings.querySelector('#st-sfx-volume').value = String(sfx);
    this.settings.querySelector('#st-sfx-out').textContent = `${sfx} %`;
    this.settings.querySelectorAll('.st-qbtn').forEach((btn) => {
      btn.setAttribute('aria-pressed', btn.dataset.quality === this.currentSettings.quality ? 'true' : 'false');
    });
    this.setMuted(this.currentSettings.muted);
  }

  // ------------------------------------------------------------------ unités
  buildUnits(units) {
    this.layerFloat.innerHTML = '';
    this.floaters.clear();
    this.ports.clear();
    this.popups.length = 0;
    const rosters = [this.q('.st-roster.t0'), this.q('.st-roster.t1')];
    rosters.forEach((r) => (r.innerHTML = ''));
    units.forEach((u) => {
      // flottant 3D
      const f = el(
        'div',
        'st-fl t' + u.team,
        `<div class="st-fl-cover"></div>
         <div class="st-fl-name"><span>${u.cls.icon}</span>${u.name}</div>
         <div class="st-hpbar"><i></i></div>
         <div class="st-fl-st"></div>`,
      );
      this.layerFloat.appendChild(f);
      this.floaters.set(u.id, {
        root: f,
        cover: f.querySelector('.st-fl-cover'),
        hp: f.querySelector('.st-hpbar i'),
        st: f.querySelector('.st-fl-st'),
        key: '',
        coverKey: -1,
      });
      // portrait
      const p = el(
        'div',
        'st-port t' + u.team,
        `<div class="st-port-ic">${u.cls.icon}</div>
         <div class="st-port-body">
           <div class="st-port-name">${u.name}</div>
           <div class="st-hpbar"><i></i></div>
           <div class="st-port-pa"><b></b><b></b></div>
         </div>
         <div class="st-port-x">❄</div>`,
      );
      p.title = `${u.name} — ${u.cls.name}`;
      p.addEventListener('click', () => this.h.onSelectUnit(u.id));
      rosters[u.team].appendChild(p);
      this.ports.set(u.id, {
        root: p,
        hp: p.querySelector('.st-hpbar i'),
        pas: p.querySelectorAll('.st-port-pa b'),
        key: '',
      });
    });
  }

  // ------------------------------------------------------------------ titre / HUD
  showTitle(v) {
    this.title.classList.toggle('hidden', !v);
  }

  setMapSelected(id) {
    this.selectedMap = id;
    this.title.querySelectorAll('.st-map').forEach((c) => c.classList.toggle('sel', c.dataset.id === id));
  }

  setDifficultySelected(id) {
    this.selectedDifficulty = DIFFICULTY_ORDER.includes(id) ? id : 'normal';
    this.title.querySelectorAll('.st-diff-btn').forEach((button) => {
      const on = button.dataset.diff === this.selectedDifficulty;
      button.classList.toggle('sel', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  setRecord(stats) {
    const target = this.title.querySelector('.st-record');
    if (!target) return;
    const n = (value) => Math.max(0, Math.floor(Number(value) || 0));
    const s = stats || {};
    const matches = n(s.matches);
    if (!matches) {
      target.textContent = 'Aucune bataille enregistrée pour le moment.';
      return;
    }
    const plural = (value, word) => `${value} ${word}${value > 1 ? 's' : ''}`;
    const parts = [];
    const wins = n(s.wins);
    const losses = n(s.losses);
    const draws = n(s.draws);
    const shots = n(s.shots);
    const hits = Math.min(n(s.hits), shots);
    if (wins) parts.push(plural(wins, 'victoire'));
    if (losses) parts.push(plural(losses, 'défaite'));
    if (draws) parts.push(plural(draws, 'égalité'));
    parts.push(plural(matches, 'bataille'));
    parts.push(`précision ${shots ? Math.round((hits / shots) * 100) + ' %' : '—'}`);
    target.textContent = parts.join(' · ');
  }

  showHUD(v) {
    this.hud.classList.toggle('hidden', !v);
  }

  setTurn(turn, team) {
    const T = TEAMS[team];
    this.q('.st-turn-no').textContent = `TOUR ${turn}`;
    const t = this.q('.st-turn-team');
    t.textContent = T.short;
    this.q('.st-turn').className = 'st-turn t' + team;
  }

  setWind(w) {
    this.q('.c-arrow').setAttribute('transform', `rotate(${(((w.bearing * 180) / Math.PI + 180) % 360).toFixed(1)} 40 40)`);
    this.q('.st-wind-name').textContent = w.name;
    this.q('.st-wind-speed').innerHTML = `<b>${Math.round(w.speed)}</b> km/h`;
    const bars = this.q('.st-wind-bars').children;
    const n = Math.max(1, Math.round(w.strength * 6));
    for (let i = 0; i < bars.length; i++) bars[i].className = i < n ? 'on l' + Math.min(5, i) : '';
    this.q('.st-wind').classList.remove('flash');
    void this.q('.st-wind').offsetWidth;
    this.q('.st-wind').classList.add('flash');
  }

  setMuted(m) {
    this.currentSettings.muted = !!m;
    const b = this.q('.st-mute');
    b.textContent = m ? '🔇' : '🔊';
    b.setAttribute('aria-label', m ? 'Activer le son' : 'Couper le son');
    b.setAttribute('aria-pressed', m ? 'true' : 'false');
  }

  setEndTurnEnabled(v) {
    this.q('.st-endturn').disabled = !v;
  }

  // ------------------------------------------------------------------ roster / carte unité / dock
  updateRoster(units, selected, currentTeam) {
    units.forEach((u) => {
      const p = this.ports.get(u.id);
      if (!p) return;
      const key = `${u.hp}|${u.pa}|${u.alive}|${selected === u}|${currentTeam}`;
      if (key === p.key) return;
      p.key = key;
      const pct = Math.max(0, (u.hp / u.maxHp) * 100);
      p.hp.style.width = pct + '%';
      p.hp.className = pct > 55 ? '' : pct > 25 ? 'mid' : 'low';
      p.pas.forEach((b, i) => (b.className = u.alive && i < u.pa ? 'on' : ''));
      p.root.classList.toggle('dead', !u.alive);
      p.root.classList.toggle('sel', selected === u);
      p.root.classList.toggle('active', u.team === currentTeam && u.alive && u.pa > 0);
    });
  }

  updateUnitCard(u) {
    const card = this.q('.st-unitcard');
    if (!u) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    card.className = 'st-unitcard t' + u.team + (u.alive ? '' : ' dead');
    this.q('.st-uc-ic').textContent = u.cls.icon;
    this.q('.st-uc-name').textContent = u.name;
    this.q('.st-uc-class').textContent = `${u.cls.name} — ${u.cls.desc}`;
    const pct = Math.max(0, (u.hp / u.maxHp) * 100);
    const hp = this.q('.st-hpbar.big i');
    hp.style.width = pct + '%';
    hp.className = pct > 55 ? '' : pct > 25 ? 'mid' : 'low';
    this.q('.st-hpbar.big span').textContent = `${u.hp} / ${u.maxHp} PV`;
    let dots = '';
    for (let i = 0; i < 2; i++) dots += `<span class="${i < u.pa ? 'on' : ''}">●</span>`;
    this.q('.st-pa-dots').innerHTML = dots;
    const st = [];
    if (u.status.frozen) st.push('<span class="b frozen">❄ GELÉ −1 PA</span>');
    if (u.status.stunned) st.push('<span class="b stun">💫 ÉTOURDI</span>');
    if (u.status.motivated) st.push('<span class="b mot">🔥 MOTIVÉ +30 %</span>');
    if (u.crouched) st.push('<span class="b cov">🛡 COUVERT +30 %</span>');
    this.q('.st-uc-status').innerHTML = st.join('');
  }

  updateDock(unit, ctx) {
    const { charges, activeAction, playerTurn } = ctx;
    const can = !!unit && unit.alive && playerTurn && unit.pa > 0 && unit.team === 0;
    AMMO_KEYS.forEach((k) => {
      const b = this.dockBtns[k];
      const a = AMMO[k];
      const left = a.charges === Infinity ? Infinity : charges[k];
      let dis = !can || left <= 0;
      if (a.tankOnly && unit && unit.classId !== 'tank') dis = true;
      b.disabled = dis;
      b.classList.toggle('active', activeAction === k);
      b.querySelector('.sub').textContent = left === Infinity ? '∞' : `×${left}`;
    });
    this.dockBtns.build.disabled = !can;
    this.dockBtns.build.classList.toggle('active', activeAction === 'build');
    this.dockBtns.build.querySelector('.sub').textContent = unit && unit.classId === 'builder' ? 'portée 5' : '1 PA';
    this.dockBtns.cover.disabled = !can || (unit && unit.crouched);
    this.dockBtns.cover.querySelector('.sub').textContent = '1 PA';
    this.q('.st-endturn').disabled = !playerTurn;
  }

  // ------------------------------------------------------------------ visée
  showAim(v) {
    this.aim.classList.toggle('hidden', !v);
  }

  updateAim(d) {
    this.q('.st-aim-ammo').innerHTML = `${d.ammo.icon} ${d.ammo.name}`;
    this.q('.st-aim-prec').innerHTML = `Précision <b>±${d.radius.toFixed(1)}</b> case${d.radius >= 1.5 ? 's' : ''}`;
    this.q('.st-az').textContent = `${Math.round(d.azDeg)}°`;
    this.q('.st-el').textContent = `${Math.round(d.elDeg)}°`;
    this.q('.st-dist').textContent = d.dist.toFixed(1);
    const t = this.q('.st-tgt');
    t.textContent = d.targetText;
    t.className = 'st-tgt ' + (d.targetClass || '');
    this.q('.st-tgt-sub').textContent = d.targetSub || '';
    const pv = Math.round(d.power * 100);
    this.q('.st-power-fill').style.width = pv + '%';
    this.q('.st-power-val').textContent = pv + '%';
    if (document.activeElement !== this.powerInput) this.powerInput.value = pv;
  }

  // ------------------------------------------------------------------ messages
  showBanner(text, team, sub = '') {
    const b = this.banner;
    b.className = 'st-banner';
    b.innerHTML = `<div class="st-banner-in ${team === 0 ? 'red' : team === 1 ? 'blue' : 'neutral'}"><span>${text}</span>${sub ? `<small>${sub}</small>` : ''}</div>`;
    void b.offsetWidth;
    b.classList.add('show');
  }

  log(text, team = -1) {
    const f = this.q('.st-feed');
    const d = el('div', 'st-feed-i' + (team >= 0 ? ' t' + team : ''), text);
    f.appendChild(d);
    while (f.children.length > 5) f.removeChild(f.firstChild);
    setTimeout(() => d.classList.add('old'), 6000);
    setTimeout(() => d.remove(), 9500);
  }

  toast(text) {
    const t = this.toastEl;
    t.textContent = text;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
  }

  popup(world, text, kind = 'dmg') {
    const e = el('div', 'st-pop ' + kind, text);
    this.layerFloat.appendChild(e);
    this.popups.push({ e, pos: world.clone(), age: 0, jitter: (Math.random() - 0.5) * 36 });
  }

  // ------------------------------------------------------------------ flottants
  updateFloaters(units, camera, w, h, dt, ctx) {
    const v = this._v;
    units.forEach((u) => {
      const f = this.floaters.get(u.id);
      if (!f) return;
      const head = u.headWorld();
      v.copy(head).project(camera);
      const vis = v.z < 1 && v.z > -1 && this.hud && !this.hud.classList.contains('hidden');
      if (!vis) {
        f.root.style.display = 'none';
        return;
      }
      f.root.style.display = '';
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      f.root.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
      const key = `${u.hp}|${u.alive}|${u.status.frozen}|${u.status.stunned}|${u.status.motivated}|${u.crouched}|${u === ctx.selected}|${ctx.currentTeam}`;
      if (key !== f.key) {
        f.key = key;
        const pct = Math.max(0, (u.hp / u.maxHp) * 100);
        f.hp.style.width = pct + '%';
        f.hp.className = pct > 55 ? '' : pct > 25 ? 'mid' : 'low';
        f.root.classList.toggle('dead', !u.alive);
        f.root.classList.toggle('sel', u === ctx.selected);
        let s = '';
        if (u.status.frozen) s += '<i title="Gelé">❄</i>';
        if (u.status.stunned) s += '<i title="Étourdi">💫</i>';
        if (u.status.motivated) s += '<i title="Motivé">🔥</i>';
        if (u.crouched) s += '<i title="À couvert">🛡</i>';
        f.st.innerHTML = s;
      }
      const lvl = u.alive ? u.coverLevel : 0;
      if (lvl !== f.coverKey) {
        f.coverKey = lvl;
        f.cover.innerHTML = lvl === 2 ? SHIELD_FULL : lvl === 1 ? SHIELD_HALF : '';
        f.cover.className = 'st-fl-cover' + (lvl === 2 ? ' full' : lvl === 1 ? ' half' : '');
      }
    });

    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.age += dt;
      v.copy(p.pos).project(camera);
      if (p.age > 2.0) {
        p.e.remove();
        this.popups.splice(i, 1);
        continue;
      }
      const x = (v.x * 0.5 + 0.5) * w + p.jitter;
      const rise = Math.min(1, p.age / 0.6);
      const y = (-v.y * 0.5 + 0.5) * h - 30 - rise * 46 - Math.max(0, p.age - 0.6) * 18;
      p.e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${(0.6 + 0.6 * Math.min(1, p.age / 0.18)).toFixed(2)})`;
      p.e.style.opacity = p.age > 1.3 ? String(Math.max(0, 1 - (p.age - 1.3) / 0.7)) : '1';
      p.e.style.display = v.z < 1 ? '' : 'none';
    }
  }

  // ------------------------------------------------------------------ victoire
  showVictory(winner, stats, units) {
    const rows = (label, a, b) => `<tr><td class="r">${a}</td><th>${label}</th><td class="b">${b}</td></tr>`;
    const acc = (t) => (stats.shots[t] ? Math.round((stats.hits[t] / stats.shots[t]) * 100) + ' %' : '—');
    const frozen = (t) => units.filter((u) => u.team !== t && !u.alive).length;
    let best = null;
    units.forEach((u) => {
      const score = u.stats.damage + u.stats.kills * 20;
      if (u.stats.shots > 0 && (!best || score > best.score)) best = { u, score };
    });
    const title =
      winner < 0
        ? 'ÉGALITÉ !'
        : winner === 0
          ? 'VICTOIRE DES BONNETS ROUGES !'
          : 'VICTOIRE DES ÉCHARPES BLEUES !';
    const cls = winner < 0 ? 'neutral' : winner === 0 ? 'red' : 'blue';
    const bestHtml = best
      ? `<div class="st-best t${best.u.team}"><small>MEILLEUR TIREUR</small><b>${best.u.cls.icon} ${best.u.name}</b><span>${best.u.cls.name} · ${TEAMS[best.u.team].name}<br>${best.u.stats.damage} PV infligés · ${best.u.stats.hits}/${best.u.stats.shots} touches${best.u.stats.kills ? ` · ${best.u.stats.kills} gelé(s)` : ''}</span></div>`
      : '';
    this.victory.innerHTML = `
      <div class="st-vic-card ${cls}">
        <div class="st-vic-bell">🔔 Fin de la récré !</div>
        <h1>${title}</h1>
        <table>
          <thead><tr><td class="r">🧢 Rouges</td><th>STATISTIQUES</th><td class="b">Bleus 🧣</td></tr></thead>
          <tbody>
            ${rows('Précision des tirs', acc(0), acc(1))}
            ${rows('Boules lancées', stats.shots[0], stats.shots[1])}
            ${rows('Blocs de neige détruits', stats.blocks[0], stats.blocks[1])}
            ${rows('PV infligés', Math.round(stats.damage[0]), Math.round(stats.damage[1]))}
            ${rows('Enfants gelés', frozen(0), frozen(1))}
          </tbody>
        </table>
        ${bestHtml}
        <div class="st-vic-btns">
          <button class="st-start small" data-k="replay" type="button"><span>REJOUER</span></button>
          <button class="st-btn-ghost" data-k="menu" type="button">Menu principal</button>
        </div>
        <div class="st-credits">Geoffroy Streit (Hylst), avec l'aide d'une IA. Graphismes générés par IA, sons synthétisés en Web Audio.</div>
      </div>`;
    this.victory.querySelector('[data-k=replay]').addEventListener('click', () => this.h.onReplay());
    this.victory.querySelector('[data-k=menu]').addEventListener('click', () => this.h.onMenu());
    this.victory.classList.remove('hidden');
  }

  hideVictory() {
    this.victory.classList.add('hidden');
  }

  dispose() {
    this.root.innerHTML = '';
  }
}

export { STATE, CLASSES };
