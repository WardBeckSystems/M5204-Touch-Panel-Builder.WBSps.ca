/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The face of the TOUCH PANEL BUILDER rack (LOGIC → TOUCH PANEL BUILDER).
 *
 * Why: the user asked for it (user, 2026-12-16: "I would like to create a module under the logic controller called Touch
 * Panel Builder", "the buttons should become actions in the scratch"). The model is the builder of APK:OS.
 *
 * Ten modules wide:
 * - PAGES: the pages and their wheel; EDIT; NEW and DEL; FULL (the glass on the whole screen).
 * - ADD: one key for each kind of control, and the control that is picked: COPY, DEL, smaller and larger.
 * - The GLASS: the panel itself. With EDIT off, the controls work. With EDIT on, a drag moves a control, its corner
 *   changes its size, and a click picks it (arrows move it, Shift + arrows size it, Delete deletes it).
 * - CONTROL: the picked control: its name, how it acts, its range or choices, the parameter that it drives, and TO
 *   LOGIC, which puts its block on the LOGIC canvas.
 *
 * Used by: the XTM's src/app.ts (TouchPanelView). panel.ts holds the state.
 */
import { registerApiHover, type ApiTarget } from '../../src/app/api-hover';
import { dotName, twoLines, setDotAlarm, clearDotAlarm } from '../../src/views/xtm/lib/dot-name';
import { openDotMenu, dotMenuOpenFrom, closeDotMenu, type DotChoice } from '../../src/views/xtm/lib/dot-select';
import { openDotKeyboard } from '../../src/views/xtm/lib/dot-keyboard';
import { wheelArt } from '../../src/modules/wheel-art';
import { knobDrag, knobDragT, wheelT } from '../../src/modules/knob-drag';
import { blocksToLogic } from '../../src/modules/logic/to-canvas';
import { KINDS, panel, type Control, type Kind, type Page, type ParamInfo } from './panel';

/** Escapes text for HTML. */
const esc = (v: unknown): string => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
/** The model number on each face (the words at the foot tell them apart). Why: hold it for the module's board. */
const MODEL = 'M5204';
/** The pages on the list, and the degrees of one detent of the wheel. */
const LIST = 5, DETENT = 36;
/** The kinds that have a range. */
const ranged = (c: Control) => c.kind === 'fader' || c.kind === 'knob' || c.kind === 'meter';
/** The place (0 … 1) of value `v` in the range of `c`. */
const place = (c: Control, v: unknown): number => Math.min(1, Math.max(0, (Number(v ?? c.min) - c.min!) / (c.max! - c.min!)));
/** Gives a number with its unit, for a screen. */
const shown = (c: Control, v: unknown): string => (v == null ? '--' : `${+Number(v).toFixed(1)}${c.unit ? ` ${c.unit}` : ''}`);
/** The kinds of parameter that each control can follow. */
const BINDS: Record<Kind, string[]> = { button: ['bool', 'action'], lamp: ['bool'], fader: ['number'], knob: ['number'], meter: ['number'], selector: ['enum'] };

/** The view of the rack. Why: src/app.ts makes one for the rack's element. */
export class TouchPanelView {
  private edit = false;
  private picked: string | null = null;
  private spin = 0;
  private held = new Set<string>();
  /** A hand moves this control: the poll does not draw it. */
  private hand: string | null = null;
  private dragging = false;
  /** When a drag ended. Why: the browser sends a click on the glass after it, and that click must not let the control go. */
  private movedAt = 0;

  constructor(private el: HTMLElement) {}

  /** Connects the view and draws it. */
  build(): this {
    // The controls are parameters of the Tap (touchpanel/<id>), so they are tallies already: not read from the page again.
    this.el.setAttribute('data-is07-skip', '');
    panel.onChange(() => this.render());
    panel.onValues(() => this.paint());
    panel.onError((m) => this.alarm(m));
    panel.watch(this.el);
    this.render();
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.el.addEventListener(t, (e) => this.release(e as PointerEvent));
    this.el.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    this.el.addEventListener('keydown', (e) => this.key(e));
    this.el.addEventListener('keyup', (e) => this.release(e));
    // A button never stays held when the page goes away.
    const letGo = () => { for (const id of this.held) panel.post({ press: { id, down: false } }); this.held.clear(); this.paint(); };
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
    document.addEventListener('fullscreenchange', () => this.fit());
    registerApiHover((el) => this.apiOf(el));
    return this;
  }

  /** The page shown. */
  private get page(): Page { return panel.d.pages[panel.d.page] ?? { name: '', controls: [] }; }
  /** The picked control, when it is on the page shown. */
  private get pick(): Control | undefined { return this.edit ? this.page.controls.find((c) => c.id === this.picked) : undefined; }
  /** Gives the control of an element of the glass. */
  private of(t: EventTarget | null): [HTMLElement, Control] | null {
    const el = (t as HTMLElement | null)?.closest?.<HTMLElement>('[data-tp]');
    const c = el && this.page.controls.find((x) => x.id === el.dataset.tp);
    return el && c ? [el, c] : null;
  }

  /** The ids before an ADD or a COPY. The control that comes is then the picked one. */
  private had: Set<string> | null = null;
  /** Remembers the ids, so that the next new control gets picked. */
  private pickNew(): void { this.had = new Set(this.page.controls.map((c) => c.id)); }

  /** Draws the rack again. Not while a menu is open, and not under a hand that moves a control. */
  private render(): void {
    if (this.dragging || this.hand || this.held.size || document.querySelector('.dm-menu, .dm-kbd')) { this.late = true; return; }
    this.late = false;
    const came = this.had && this.page.controls.find((x) => !this.had!.has(x.id));
    if (came) { this.picked = came.id; this.had = null; }
    const { pages, page, cols, rows } = panel.d, idle = panel.online ? '' : ' ir-idle', c = this.pick;
    const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-tp]')?.dataset.tp;
    const full = document.fullscreenElement?.classList.contains('tp-glass');
    const top = Math.floor(page / LIST) * LIST;
    const list = Array.from({ length: LIST }, (_, i) => {
      const p = pages[top + i], on = top + i === page;
      return p ? `<button type="button" class="tp-scr${on ? ' on' : ''}" data-tp-page="${top + i}" aria-pressed="${on}" title="${esc(p.name)}${on && this.edit ? ': click to rename' : ''}">${dotName(p.name, 8, '', on ? 'green' : 'red')}</button>` : `<div class="tp-scr tp-none">${dotName(' ', 8)}</div>`;
    }).join('');
    const key = (act: string, label: string, title: string, on = false, off = false) =>
      `<button type="button" class="wbs-key${on ? ' active' : ''}" data-tp-do="${act}" aria-pressed="${on}" title="${esc(title)}"${off || !panel.online ? ' disabled' : ''}>${label}</button>`;
    const keys = (n: number, ...k: string[]) => `<div class="wbs-keys" style="--wbs-keys:${n}">${k.join('')}</div>`;
    const grp = (title: string, body: string) => `<div class="wbs-mod-grp${idle}" data-title="${title}">${body}</div>`;
    // data-card: the card of the face (module.json name); the foot of the glass is a page name that the user changes
    const mod = (u: number, cls: string, card: string, does: string, body: string) => `<section class="wbs-mod ir-mod tp-mod ${cls}" data-card="${card}" data-rack-units="${u}" style="--rack-units:${u}" aria-label="TOUCH PANEL ${does}">
      <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${MODEL}</span></div>${body}<div class="wbs-mod-does">${does}</div></section>`;
    const scr = (act: string, text: string, title: string, colour: 'yellow' | 'red' = 'red') => `<button type="button" class="tp-scr" data-tp-do="${act}" title="${esc(title)}"${panel.online ? '' : ' disabled'}>${dotName(text, 8, '', colour)}</button>`;

    const about = !c ? '' : [
      grp('NAME', scr('name', c.label, 'Click to rename. LOGIC keeps its blocks: they know the control by its id', 'yellow')),
      c.kind === 'button' ? grp('ACTS', keys(1, key('momentary', 'MOMENTARY', 'On while it is held', c.mode !== 'latch'), key('latch', 'LATCH', 'Each press changes it', c.mode === 'latch'))) : '',
      ranged(c) && !c.path ? grp('MAX · MIN · UNIT', scr('max', String(c.max), 'The largest value') + scr('min', String(c.min), 'The smallest value') + scr('unit', c.unit || 'NONE', 'The unit')) : '',
      c.kind === 'selector' && !c.path ? grp('CHOICES', scr('options', (c.options ?? []).join(','), 'The choices, with commas between them')) : '',
      grp('DRIVES', scr('bind', c.path ?? 'LOGIC', c.path ? `It drives ${c.path}. Click to change` : 'Only LOGIC uses it. Click to have it drive a parameter of the Tap')),
      grp('SCRATCH', keys(1, key('logic', 'TO LOGIC', `Put “${c.label}” on the LOGIC canvas as a block`))),
    ].join('');

    this.el.innerHTML = `<div class="wbs-bay ir-bay tp-bay">
      ${mod(1, 'tp-pages', 'Touch Panel Pages', 'PAGES', grp('PAGES', `<div class="tp-list">${list}</div>`)
        + `<div class="tp-wheel lg-wheel" role="slider" tabindex="0" aria-label="Pages" aria-valuemin="1" aria-valuemax="${pages.length}" aria-valuenow="${page + 1}">${wheelArt('tpWheel')}</div>`
        + grp('PANEL', keys(1, key('edit', 'EDIT', this.edit ? 'Editing. Push to use the panel' : 'Edit the panel', this.edit))
        + keys(2, key('new', 'NEW', 'A new page', false, !this.edit), key('del', 'DEL', 'Delete this page (asks first)', false, !this.edit || pages.length < 2)) + keys(1, key('full', 'FULL', 'The glass on the whole screen (Esc ends it)'))))}
      ${mod(1, 'tp-adds', 'Touch Panel Add', 'ADD', grp('ADD', keys(1, ...KINDS.map((k) => key(`add-${k}`, k.toUpperCase(), `Add a ${k} to the page`, false, !this.edit))))
        + grp('PICKED', keys(2, key('copy', 'COPY', 'Copy the picked control', false, !c), key('delete', 'DEL', 'Delete the picked control', false, !c))))}
      ${mod(7, 'tp-panel', 'Touch Panel', esc(this.page.name), `<div class="tp-glass${this.edit ? ' tp-edit' : ''}${idle}" style="--tp-c:${cols};--tp-r:${rows}" role="group" aria-label="Panel ${esc(this.page.name)}">${this.page.controls.map((x) => this.html(x)).join('')}
        ${panel.online ? '' : `<div class="tp-away">${dotName('NO TAP', 8)}</div>`}</div>`)}
      ${mod(1, 'tp-about', 'Touch Panel Control', 'CONTROL', about || grp('CONTROL', `<div class="tp-scr">${dotName(this.edit ? 'PICK ONE' : 'EDIT', 8)}</div>`))}
    </div>`;
    // The browser leaves the full screen when its element goes: ask for the new glass (allowed only right after a hand).
    if (full) void this.el.querySelector('.tp-glass')?.requestFullscreen().catch(() => {});
    if (focus) this.el.querySelector<HTMLElement>(`[data-tp="${focus}"]`)?.focus({ preventScroll: true });
    this.fit();
    this.paint();
  }
  /** A draw waits for the end of a hand or a menu. */
  private late = false;

  /** Gives the HTML of one control. */
  private html(c: Control): string {
    // As many letters as the width gives, and never fewer than the longest word of a button needs.
    const wide = Math.max(3, Math.round(c.w * 2), ...c.label.split(' ').map((t) => t.length)), small = this.letters(c), on = c.id === this.picked && this.edit;
    const two = c.h >= 2, lines = two ? twoLines(c.label, wide) : [c.label, ''];
    const ink = (col: 'red' | 'green') => `<span class="tp-ink tp-${col[0]}">${lines.filter((t, i) => t || !i).map((t) => dotName(t, wide, '', col)).join('')}</span>`;
    const name = `<span class="tp-name">${dotName(c.label, small, '', 'yellow')}</span>`;
    const body = {
      button: () => ink('red') + ink('green'),
      lamp: () => `<i class="tp-lamp"></i>${name}`,
      fader: () => `<span class="tp-track"><i class="tp-cap"></i></span><span class="tp-val"></span>${name}`,
      meter: () => `<span class="tp-bar"><i></i></span>${name}`,
      knob: () => `<span class="tp-knob">${wheelArt(`tp-${c.id}`)}</span><span class="tp-val"></span>${name}`,
      selector: () => `<span class="tp-val"></span>${name}`,
    }[c.kind]();
    const role = { button: 'button', lamp: 'img', fader: 'slider', knob: 'slider', meter: 'meter', selector: 'button' }[c.kind];
    const range = ranged(c) ? ` aria-valuemin="${c.min}" aria-valuemax="${c.max}"${c.kind === 'fader' ? ' aria-orientation="vertical"' : ''}` : '';
    return `<div class="tp-c tp-k-${c.kind}${on ? ' picked' : ''}" data-tp="${c.id}" role="${role}"${c.kind === 'lamp' || c.kind === 'meter' ? (this.edit ? ' tabindex="0"' : '') : ' tabindex="0"'}${range} aria-label="${esc(c.label)}"
      title="${esc(`${c.label}${c.path ? ` → ${c.path}` : ''}`)}" style="${this.at(c)}">${body}${this.edit ? '<i class="tp-size" title="Drag to change the size"></i>' : ''}</div>`;
  }
  /** Gives the letters of the small screens of a control (its name and its value). */
  private letters(c: Control): number { return Math.max(6, Math.round(c.w * 3.5)); }
  /** Gives the place of a control on the glass. */
  private at(c: Pick<Control, 'x' | 'y' | 'w' | 'h'>): string {
    const { cols, rows } = panel.d;
    return `left:${(c.x / cols) * 100}%;top:${(c.y / rows) * 100}%;width:${(c.w / cols) * 100}%;height:${(c.h / rows) * 100}%`;
  }

  /** Puts the live values on the controls. */
  private paint(): void {
    if (this.late) this.render();
    for (const c of this.page.controls) {
      if (this.hand === c.id) continue;
      this.show(c, panel.v[c.id]);
    }
  }
  /** Shows value `v` on control `c`. Why: the poll and a hand both use it. */
  private show(c: Control, v: unknown): void {
    const el = this.el.querySelector<HTMLElement>(`[data-tp="${c.id}"]`);
    if (!el) return;
    if (c.kind === 'button' || c.kind === 'lamp') {
      const on = v === true || (c.mode !== 'latch' && this.held.has(c.id));
      el.classList.toggle('lit', on);
      el.classList.toggle('held', this.held.has(c.id));
      if (c.kind === 'button') el.setAttribute('aria-pressed', String(on));
      else el.setAttribute('aria-label', `${c.label} ${on ? 'on' : 'off'}`);
      return;
    }
    if (ranged(c)) {
      const t = place(c, v);
      el.style.setProperty('--tp-v', t.toFixed(4));
      if (v != null) { el.setAttribute('aria-valuenow', String(v)); el.setAttribute('aria-valuetext', shown(c, v)); }
      el.querySelector('.wr-hp-rotor')?.setAttribute('transform', `rotate(${(t * 270 - 135).toFixed(1)})`);
      const leds = el.querySelectorAll('.wr-hp-leds circle');
      leds.forEach((x, i) => x.classList.toggle('lit', i <= t * (leds.length - 1)));
    }
    const s = el.querySelector('.tp-val'), text = ranged(c) ? shown(c, v) : String(v ?? '--');
    if (s && s.getAttribute('data-v') !== text) { s.setAttribute('data-v', text); s.innerHTML = dotName(text, this.letters(c), '', 'green'); }
  }
  /** Lights the LEDs of the page wheel. */
  private fit(): void {
    const w = this.el.querySelector<HTMLElement>('.tp-wheel'), n = panel.d.pages.length;
    const leds = w?.querySelectorAll('.wr-hp-leds circle');
    w?.querySelector('.wr-hp-rotor')?.setAttribute('transform', `rotate(${this.spin % 360})`);
    leds?.forEach((x, i) => x.classList.toggle('lit', n < 2 || i <= (panel.d.page / (n - 1)) * (leds.length - 1)));
  }
  /** Shows a refusal of the Tap on the list of pages for 4 s. */
  private alarm(m: string): void {
    const s = this.el.querySelector('.tp-about .dm-name');
    setDotAlarm(s, m, 8);
    setTimeout(() => { clearDotAlarm(s); this.render(); }, 4000);
  }

  // ── the hands ──
  /** Sets a value from a hand: it shows at once, then goes to the Tap. */
  private set(c: Control, v: unknown): void { panel.v[c.id] = v; this.show(c, v); panel.post({ set: { id: c.id, value: v } }); }
  /** Sets a ranged control to place `t`, on its step. */
  private turn(c: Control, t: number): void {
    const v = Math.min(c.max!, c.min! + Math.round((Math.min(1, Math.max(0, t)) * (c.max! - c.min!)) / c.step!) * c.step!);
    if (v !== panel.v[c.id]) this.set(c, +v.toFixed(3));
  }
  /** Presses a button. */
  private press(c: Control): void {
    if (this.held.has(c.id)) return;
    this.held.add(c.id);
    panel.post({ press: { id: c.id, down: true } });
    this.show(c, c.mode === 'latch' ? panel.v[c.id] !== true : true);
  }
  /** Ends a press (a finger up, a key up). */
  private release(e: Event): void {
    if (e instanceof KeyboardEvent && e.key !== ' ' && e.key !== 'Enter') return;
    const id = this.of(e.target)?.[1].id;
    if (!id || !this.held.delete(id)) return;
    panel.post({ press: { id, down: false } });
    if (this.late) this.render();
    else this.paint();
  }

  /** A pointer goes down: EDIT moves or sizes the control, else the control works. */
  private down(e: PointerEvent): void {
    if (e.button > 0) return;
    const wheel = (e.target as HTMLElement).closest<HTMLElement>('.tp-wheel');
    if (wheel) { knobDrag(e, wheel, { steps: Infinity, from: 0, to: (_i, d) => this.go(d) }); return; }
    const hit = this.of(e.target);
    if (!hit || !panel.online) return;
    const [el, c] = hit;
    if (this.edit) { this.move(e, el, c); return; }
    if (c.kind === 'button') { el.setPointerCapture(e.pointerId); this.press(c); return; }
    if (c.kind === 'knob') {
      this.hand = c.id;
      knobDragT(e, el, { min: c.min!, max: c.max!, step: c.step }, place(c, panel.v[c.id]), (t) => this.turn(c, t), () => this.drop());
    } else if (c.kind === 'fader') {
      // The cap stays under the finger: its way is the way of the track.
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.hand = c.id;
      const way = Math.max(40, el.querySelector('.tp-track')!.getBoundingClientRect().height), y0 = e.clientY, t0 = place(c, panel.v[c.id]);
      const mv = (m: PointerEvent) => { if (m.pointerId === e.pointerId) this.turn(c, t0 + (y0 - m.clientY) / way); };
      const up = (m: PointerEvent) => { if (m.pointerId !== e.pointerId) return; el.removeEventListener('pointermove', mv); el.removeEventListener('lostpointercapture', up); this.drop(); };
      el.addEventListener('pointermove', mv);
      el.addEventListener('lostpointercapture', up);
    }
  }
  /** The hand is off the fader or the knob. */
  private drop(): void { this.hand = null; if (this.late) this.render(); }

  /** EDIT: a drag moves the control (its corner changes its size) on the squares of the glass. A click picks it. */
  private move(e: PointerEvent, el: HTMLElement, c: Control): void {
    e.preventDefault();
    el.focus({ preventScroll: true });
    const size = !!(e.target as HTMLElement).closest('.tp-size'), glass = el.parentElement!;
    const box = glass.getBoundingClientRect(); // as it is on the screen: the console can scale a rack
    const { cols, rows } = panel.d, sx = box.width / cols, sy = box.height / rows;
    const to = { x: c.x, y: c.y, w: c.w, h: c.h };
    el.setPointerCapture(e.pointerId);
    this.dragging = true;
    const lim = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const mv = (m: PointerEvent) => {
      const dx = Math.round((m.clientX - e.clientX) / sx), dy = Math.round((m.clientY - e.clientY) / sy);
      if (size) { to.w = lim(c.w + dx, 1, cols - c.x); to.h = lim(c.h + dy, 1, rows - c.y); }
      else { to.x = lim(c.x + dx, 0, cols - c.w); to.y = lim(c.y + dy, 0, rows - c.h); }
      el.style.cssText = `${this.at(to)};--tp-v:${el.style.getPropertyValue('--tp-v')}`;
    };
    const up = () => {
      el.removeEventListener('pointermove', mv); el.removeEventListener('lostpointercapture', up);
      this.dragging = false;
      this.picked = c.id;
      this.movedAt = performance.now();
      if (to.x !== c.x || to.y !== c.y || to.w !== c.w || to.h !== c.h) { Object.assign(c, to); panel.post({ edit: { id: c.id, ...to } }); }
      this.render();
    };
    el.addEventListener('pointermove', mv);
    el.addEventListener('lostpointercapture', up);
  }

  /** The mouse wheel: the pages, a knob or a fader. */
  private roll(e: WheelEvent): void {
    if ((e.target as HTMLElement).closest('.tp-wheel')) { e.preventDefault(); this.go(Math.sign(e.deltaY)); return; }
    const c = this.of(e.target)?.[1];
    if (!c || this.edit || !panel.online || (c.kind !== 'knob' && c.kind !== 'fader')) return;
    e.preventDefault();
    this.turn(c, place(c, panel.v[c.id]) + wheelT(e, { min: c.min!, max: c.max!, step: c.step }));
  }

  /** The keys: the same work without a pointer. */
  private key(e: KeyboardEvent): void {
    const dir = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[e.key];
    if ((e.target as HTMLElement).closest('.tp-wheel')) { if (dir) { e.preventDefault(); this.go(dir[0] + dir[1]); } return; }
    const c = this.of(e.target)?.[1];
    if (!c || !panel.online) return;
    const enter = e.key === 'Enter' || e.key === ' ';
    if (this.edit) {
      if (enter) { this.picked = c.id; this.render(); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { this.picked = null; panel.post({ delete: c.id }); }
      else if (dir) { this.picked = c.id; panel.post({ edit: e.shiftKey ? { id: c.id, w: c.w + dir[0], h: c.h + dir[1] } : { id: c.id, x: c.x + dir[0], y: c.y + dir[1] } }); }
      else return;
    } else if (enter && c.kind === 'button') { if (!e.repeat) this.press(c); }
    else if (enter && c.kind === 'selector') this.choose(c);
    else if (dir && (c.kind === 'fader' || c.kind === 'knob')) this.turn(c, place(c, panel.v[c.id]) + ((dir[0] - dir[1]) * c.step!) / (c.max! - c.min!));
    else return;
    e.preventDefault();
  }

  /** Goes `d` pages on. */
  private go(d: number): void {
    this.spin += d * DETENT;
    const to = Math.min(panel.d.pages.length - 1, Math.max(0, panel.d.page + d));
    if (to !== panel.d.page) panel.post({ page: to });
    this.fit();
  }
  /** Opens the choices of a selector. */
  private choose(c: Control): void {
    const el = this.el.querySelector<HTMLElement>(`[data-tp="${c.id}"]`);
    if (!el) return;
    if (dotMenuOpenFrom(el)) { closeDotMenu(); return; }
    openDotMenu(el, (c.options ?? []).map((o) => ({ value: o, label: o })), String(panel.v[c.id] ?? ''), (v) => this.set(c, v), undefined, c.label);
  }

  /** A click on a key, a page or a selector. */
  private click(e: Event): void {
    if (!panel.online) return;
    const t = e.target as HTMLElement;
    const pg = t.closest<HTMLElement>('[data-tp-page]')?.dataset.tpPage;
    if (pg !== undefined) {
      if (+pg !== panel.d.page) panel.post({ page: +pg });
      else if (this.edit) openDotKeyboard({ title: 'PAGE NAME', value: this.page.name, max: 16, done: (name) => panel.post({ name_page: { page: +pg, name } }) });
      return;
    }
    const key = t.closest<HTMLElement>('[data-tp-do]'), act = key?.dataset.tpDo;
    if (!key || !act) {
      const hit = this.of(t);
      if (hit && !this.edit && hit[1].kind === 'selector') this.choose(hit[1]);
      else if (!hit && this.edit && t.closest('.tp-glass') && performance.now() - this.movedAt > 100) { this.picked = null; this.render(); }
      return;
    }
    if (act.startsWith('add-')) {
      this.pickNew();
      panel.post({ add: { kind: act.slice(4), x: 1, y: 1 } });
      return;
    }
    const c = this.pick;
    switch (act) {
      case 'edit': this.edit = !this.edit; this.render(); return;
      case 'full': void this.el.querySelector('.tp-glass')?.requestFullscreen().catch(() => {}); return;
      case 'new': panel.post({ new_page: '' }); return;
      case 'del':
        if (dotMenuOpenFrom(key)) { closeDotMenu(); return; }
        openDotMenu(key, [{ value: '', label: 'KEEP IT' }, { value: 'y', label: `DELETE ${this.page.name}` }], '', (v) => { if (v) panel.post({ delete_page: panel.d.page }); }, undefined, 'delete the page');
        return;
    }
    if (!c) return;
    const ask = (title: string, value: string, max: number, done: (v: string) => Record<string, unknown> | null) =>
      openDotKeyboard({ title, value, max, done: (v) => { const f = done(v); if (f) panel.post({ edit: { id: c.id, ...f } }); } });
    const num = (k: 'min' | 'max') => ask(k.toUpperCase(), String(c[k]), 8, (v) => (v.trim() && Number.isFinite(+v) ? { [k]: +v } : null));
    switch (act) {
      case 'copy': this.pickNew(); panel.post({ copy: c.id }); return;
      case 'delete': this.picked = null; panel.post({ delete: c.id }); return;
      case 'momentary': case 'latch': panel.post({ edit: { id: c.id, mode: act } }); return;
      case 'name': ask('NAME', c.label, 16, (label) => ({ label })); return;
      case 'min': case 'max': num(act); return;
      case 'unit': ask('UNIT', c.unit ?? '', 6, (unit) => ({ unit: unit === 'DB' ? 'dB' : unit })); return;
      case 'options': ask('CHOICES: A,B,C', (c.options ?? []).join(','), 64, (v) => ({ options: v.split(',').map((s) => s.trim()).filter(Boolean) })); return;
      case 'bind': void this.bind(key, c); return;
      case 'logic': this.toLogic(c); return;
    }
  }

  /** Puts the control on the LOGIC canvas as a block: its event, or (a lamp, a meter) the block that sets it. */
  private toLogic(c: Control): void {
    const shows = c.kind === 'lamp' || c.kind === 'meter';
    blocksToLogic([shows
      ? { type: 'wbs_panel_set', fields: { CONTROL: c.id }, inputs: { V: { shadow: c.kind === 'lamp' ? { type: 'logic_boolean', fields: { BOOL: 'TRUE' } } : { type: 'math_number', fields: { NUM: 0 } } } } }
      : { type: 'wbs_when_panel', fields: { CONTROL: c.id, EDGE: c.kind === 'button' ? 'press' : 'change' } }]);
  }

  /** Picks the parameter that the control drives: a module, then one of its parameters. LOGIC ONLY takes it away. */
  private async bind(anchor: HTMLElement, c: Control): Promise<void> {
    if (dotMenuOpenFrom(anchor)) { closeDotMenu(); return; }
    const all = (await panel.params()).filter((p) => BINDS[c.kind].includes(p.kind));
    const mods = [...new Set(all.map((p) => p.module))].sort();
    openDotMenu(anchor, [{ value: '', label: 'LOGIC ONLY' }, ...mods.map((m) => ({ value: m, label: m.toUpperCase() }))], '', (m) => {
      if (!m) { panel.post({ edit: { id: c.id, path: null } }); return; }
      const list: DotChoice[] = all.filter((p) => p.module === m).map((p) => ({ value: p.path, label: p.label, title: p.path }));
      // The second list opens from the same place, after this one closed.
      requestAnimationFrame(() => openDotMenu(anchor, list, c.path ?? '', (path) => {
        const p = all.find((x) => x.path === path) as ParamInfo;
        panel.post({ edit: { id: c.id, path, ...(ranged(c) ? { min: p.min, max: p.max, step: p.step, unit: p.unit ?? '' } : {}), ...(p.options ? { options: p.options } : {}) } });
      }, undefined, m));
    }, undefined, 'what it drives');
  }

  /** Gives the API call of the control under the pointer. */
  private apiOf(el: Element): ApiTarget | null {
    const c = this.el.contains(el) ? this.of(el)?.[1] : undefined;
    if (!c) return null;
    const button = c.kind === 'button';
    return { module: 'TOUCH PANEL', does: 'Pages of controls that start LOGIC programs', control: c.label, value: String(panel.v[c.id] ?? '--'),
      range: button ? 'down true / false' : ranged(c) ? `${c.min} … ${c.max} ${c.unit ?? ''}` : c.options?.join(' · ') ?? 'true / false', method: 'POST', path: '/api/touchpanel',
      body: button ? { press: { id: c.id, down: true } } : { set: { id: c.id, value: panel.v[c.id] ?? c.min ?? false } }, read: `/api/touchpanel/values → by.${c.id}` };
  }
}
