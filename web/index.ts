/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The face of the TOUCH PANEL BUILDER rack (LOGIC → TOUCH PANEL BUILDER).
 *
 * Why: the user asked for it (user, 2026-12-16: "I would like to create a module under the logic controller called Touch
 * Panel Builder", "the buttons should become actions in the scratch"). The model is the builder of `APK:OS`.
 *
 * Ten modules wide:
 * - PAGES: the pages and their wheel; EDIT; NEW and `DEL`; FULL (the glass on the whole screen).
 * - ADD: one key for each kind of control, and the control that is picked: COPY, `DEL`, smaller and larger.
 * - The GLASS: the panel itself. With EDIT off, the controls work. With EDIT on, a drag moves a control, its corner
 *   changes its size, and a click picks it (arrows move it, Shift + arrows size it, Delete deletes it).
 * - CONTROL: the picked control: its name, how it acts, its range or choices, the parameter that it drives, and TO
 *   LOGIC, which puts its block on the LOGIC canvas.
 *
 * Used by: the XTM's (Ward-Beck XTM console) src/app.ts (TouchPanelView). panel.ts holds the state.
 */
import { registerApiHover, type ApiTarget } from '../../src/app/api-hover';
import { dotName, twoLines, setDotAlarm, clearDotAlarm } from '../../src/views/xtm/lib/dot-name';
import { openDotMenu, dotMenuOpenFrom, closeDotMenu, type DotChoice } from '../../src/views/xtm/lib/dot-select';
import { openDotKeyboard } from '../../src/views/xtm/lib/dot-keyboard';
import { wheelArt } from '../../src/modules/wheel-art';
import { knobDrag, knobDragTravel, wheelTravel } from '../../src/modules/knob-drag';
import { blocksToLogic } from '../../src/modules/logic/to-canvas';
import { KINDS, panel, type Control, type Kind, type Page, type ParameterInformation } from './panel';
import { escapeMarkup } from '../../src/core/escape-markup';
import { mayAct, type TwoPressRow } from '../../src/core/two-presses';

/** The model number on each face (the words at the foot tell them apart). Why: hold it for the module's board. */
const MODEL = 'M5204';
/** The pages on the list, and the degrees of one detent of the wheel. */
const LIST = 5, DETENT = 36;
/** The kinds that have a range. */
const ranged = (control: Control) => control.kind === 'fader' || control.kind === 'knob' || control.kind === 'meter';
/** The place (0 … 1) of value `v` in the range of `c`. */
const place = (control: Control, value: unknown): number => Math.min(1, Math.max(0, (Number(value ?? control.min) - control.min!) / (control.max! - control.min!)));
/** Gives a number with its unit, for a screen. */
const shown = (control: Control, value: unknown): string => (value == null ? '--' : `${+Number(value).toFixed(1)}${control.unit ? ` ${control.unit}` : ''}`);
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

  constructor(private element: HTMLElement) {}

  /** Connects the view and draws it. */
  build(): this {
    // The controls are parameters of the Tap (touchpanel/<id>), so they are tallies already: not read from the page again.
    this.element.setAttribute('data-is07-skip', '');
    panel.onChange(() => this.render());
    panel.onValues(() => this.paint());
    panel.onError((message) => this.alarm(message));
    panel.watch(this.element);
    this.render();
    this.element.addEventListener('click', (event) => this.click(event));
    this.element.addEventListener('pointerdown', (event) => this.down(event));
    for (const eventType of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.element.addEventListener(eventType, (event) => this.release(event as PointerEvent));
    this.element.addEventListener('wheel', (event) => this.roll(event), { passive: false });
    this.element.addEventListener('keydown', (event) => this.key(event));
    this.element.addEventListener('keyup', (event) => this.release(event));
    // A button never stays held when the page goes away.
    const letGo = () => { for (const id of this.held) panel.post({ press: { id, down: false } }); this.held.clear(); this.paint(); };
    window.addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', () => { if (document.hidden) letGo(); });
    document.addEventListener('fullscreenchange', () => this.fit());
    registerApiHover((element) => this.apiOf(element));
    return this;
  }

  /** The page shown. */
  private get page(): Page { return panel.reply.pages[panel.reply.page] ?? { name: '', controls: [] }; }
  /** The picked control, when it is on the page shown. */
  private get pick(): Control | undefined { return this.edit ? this.page.controls.find((control) => control.id === this.picked) : undefined; }
  /** Gives the control of an element of the glass. */
  private of(target: EventTarget | null): [HTMLElement, Control] | null {
    const element = (target as HTMLElement | null)?.closest?.<HTMLElement>('[data-tp]');
    const control = element && this.page.controls.find((candidate) => candidate.id === element.dataset.tp);
    return element && control ? [element, control] : null;
  }

  /** The ids before an ADD or a COPY. The control that comes is then the picked one. */
  private had: Set<string> | null = null;
  /** Remembers the ids, so that the next new control gets picked. */
  private pickNew(): void { this.had = new Set(this.page.controls.map((control) => control.id)); }

  /** Draws the rack again. Not while a menu is open, and not under a hand that moves a control. */
  private render(): void {
    if (this.dragging || this.hand || this.held.size || document.querySelector('.dm-menu, .dm-kbd')) { this.late = true; return; }
    this.late = false;
    const came = this.had && this.page.controls.find((control) => !this.had!.has(control.id));
    if (came) { this.picked = came.id; this.had = null; }
    const { pages, page, cols: columns, rows } = panel.reply, idle = panel.online ? '' : ' ir-idle', chosen = this.pick;
    const focus = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('[data-tp]')?.dataset.tp;
    const full = document.fullscreenElement?.classList.contains('tp-glass');
    const top = Math.floor(page / LIST) * LIST;
    const list = Array.from({ length: LIST }, (_, offset) => {
      const listedPage = pages[top + offset], on = top + offset === page;
      return listedPage ? `<button type="button" class="tp-scr${on ? ' on' : ''}" data-tp-page="${top + offset}" aria-pressed="${on}" title="${escapeMarkup(listedPage.name)}${on && this.edit ? ': click to rename' : ''}">${dotName(listedPage.name, 8, '', on ? 'green' : 'red')}</button>` : `<div class="tp-scr tp-none">${dotName(' ', 8)}</div>`;
    }).join('');
    const key = (action: string, label: string, title: string, on = false, off = false) =>
      `<button type="button" class="wbs-key${on ? ' active' : ''}" data-tp-do="${action}" aria-pressed="${on}" title="${escapeMarkup(title)}"${off || !panel.online ? ' disabled' : ''}>${label}</button>`;
    const keys = (keyCount: number, ...keyHtmls: string[]) => `<div class="wbs-keys" style="--wbs-keys:${keyCount}">${keyHtmls.join('')}</div>`;
    const group = (title: string, body: string) => `<div class="wbs-mod-grp${idle}" data-title="${title}">${body}</div>`;
    // data-card: the card of the face (module.json name); the foot of the glass is a page name that the user changes
    const moduleHtml = (units: number, className: string, card: string, does: string, body: string) => `<section class="wbs-mod ir-mod tp-mod ${className}" data-card="${card}" data-rack-units="${units}" style="--rack-units:${units}" aria-label="TOUCH PANEL ${does}">
      <div class="wbs-mod-top"><span>WBS</span><i class="wbs-screw"></i><span>${MODEL}</span></div>${body}<div class="wbs-mod-does">${does}</div></section>`;
    const screen = (action: string, text: string, title: string, colour: 'yellow' | 'red' = 'red') => `<button type="button" class="tp-scr" data-tp-do="${action}" title="${escapeMarkup(title)}"${panel.online ? '' : ' disabled'}>${dotName(text, 8, '', colour)}</button>`;

    const about = !chosen ? '' : [
      group('NAME', screen('name', chosen.label, 'Click to rename. LOGIC keeps its blocks: they know the control by its id', 'yellow')),
      chosen.kind === 'button' ? group('ACTS', keys(1, key('momentary', 'MOMENTARY', 'On while it is held', chosen.mode !== 'latch'), key('latch', 'LATCH', 'Each press changes it', chosen.mode === 'latch'))) : '',
      ranged(chosen) && !chosen.path ? group('MAX · MIN · UNIT', screen('max', String(chosen.max), 'The largest value') + screen('min', String(chosen.min), 'The smallest value') + screen('unit', chosen.unit || 'NONE', 'The unit')) : '',
      chosen.kind === 'selector' && !chosen.path ? group('CHOICES', screen('options', (chosen.options ?? []).join(','), 'The choices, with commas between them')) : '',
      group('DRIVES', screen('bind', chosen.path ?? 'LOGIC', chosen.path ? `It drives ${chosen.path}. Click to change` : 'Only LOGIC uses it. Click to have it drive a parameter of the Tap')),
      group('SCRATCH', keys(1, key('logic', 'TO LOGIC', `Put “${chosen.label}” on the LOGIC canvas as a block`))),
    ].join('');

    this.element.innerHTML = `<div class="wbs-bay ir-bay tp-bay">
      ${moduleHtml(1, 'tp-pages', 'Touch Panel Pages', 'PAGES', group('PAGES', `<div class="tp-list">${list}</div>`)
        + `<div class="tp-wheel lg-wheel" role="slider" tabindex="0" aria-label="Pages" aria-valuemin="1" aria-valuemax="${pages.length}" aria-valuenow="${page + 1}">${wheelArt('tpWheel')}</div>`
        + group('PANEL', keys(1, key('edit', 'EDIT', this.edit ? 'Editing. Push to use the panel' : 'Edit the panel', this.edit))
        + keys(2, key('new', 'NEW', 'A new page', false, !this.edit), key('del', 'DEL', 'Delete this page (asks first)', false, !this.edit || pages.length < 2)) + keys(1, key('full', 'FULL', 'The glass on the whole screen (Esc ends it)'))))}
      ${moduleHtml(1, 'tp-adds', 'Touch Panel Add', 'ADD', group('ADD', keys(1, ...KINDS.map((kind) => key(`add-${kind}`, kind.toUpperCase(), `Add a ${kind} to the page`, false, !this.edit))))
        + group('PICKED', keys(2, key('copy', 'COPY', 'Copy the picked control', false, !chosen), key('delete', 'DEL', 'Delete the picked control', false, !chosen))))}
      ${moduleHtml(7, 'tp-panel', 'Touch Panel', escapeMarkup(this.page.name), `<div class="tp-glass${this.edit ? ' tp-edit' : ''}${idle}" style="--tp-c:${columns};--tp-r:${rows}" role="group" aria-label="Panel ${escapeMarkup(this.page.name)}">${this.page.controls.map((control) => this.html(control)).join('')}
        ${panel.online ? '' : `<div class="tp-away">${dotName('NO TAP', 8)}</div>`}</div>`)}
      ${moduleHtml(1, 'tp-about', 'Touch Panel Control', 'CONTROL', about || group('CONTROL', `<div class="tp-scr">${dotName(this.edit ? 'PICK ONE' : 'EDIT', 8)}</div>`))}
    </div>`;
    // The browser leaves the full screen when its element goes: ask for the new glass (allowed only right after a hand).
    if (full) void this.element.querySelector('.tp-glass')?.requestFullscreen().catch(() => {});
    if (focus) this.element.querySelector<HTMLElement>(`[data-tp="${focus}"]`)?.focus({ preventScroll: true });
    this.fit();
    this.paint();
  }
  /** A draw waits for the end of a hand or a menu. */
  private late = false;

  /** Gives the HTML (HyperText Markup Language) of one control. */
  private html(control: Control): string {
    // As many letters as the width gives, and never fewer than the longest word of a button needs.
    const wide = Math.max(3, Math.round(control.w * 2), ...control.label.split(' ').map((word) => word.length)), small = this.letters(control), on = control.id === this.picked && this.edit;
    const two = control.h >= 2, lines = two ? twoLines(control.label, wide) : [control.label, ''];
    const ink = (colour: 'red' | 'green') => `<span class="tp-ink tp-${colour[0]}">${lines.filter((line, lineIndex) => line || !lineIndex).map((line) => dotName(line, wide, '', colour)).join('')}</span>`;
    const name = `<span class="tp-name">${dotName(control.label, small, '', 'yellow')}</span>`;
    const body = {
      button: () => ink('red') + ink('green'),
      lamp: () => `<i class="tp-lamp"></i>${name}`,
      fader: () => `<span class="tp-track"><i class="tp-cap"></i></span><span class="tp-val"></span>${name}`,
      meter: () => `<span class="tp-bar"><i></i></span>${name}`,
      knob: () => `<span class="tp-knob">${wheelArt(escapeMarkup(`tp-${control.id}`))}</span><span class="tp-val"></span>${name}`,
      selector: () => `<span class="tp-val"></span>${name}`,
    }[control.kind]();
    const role = { button: 'button', lamp: 'img', fader: 'slider', knob: 'slider', meter: 'meter', selector: 'button' }[control.kind];
    const range = ranged(control) ? ` aria-valuemin="${escapeMarkup(control.min)}" aria-valuemax="${escapeMarkup(control.max)}"${control.kind === 'fader' ? ' aria-orientation="vertical"' : ''}` : '';
    return `<div class="tp-c tp-k-${control.kind}${on ? ' picked' : ''}" data-tp="${escapeMarkup(control.id)}" role="${role}"${control.kind === 'lamp' || control.kind === 'meter' ? (this.edit ? ' tabindex="0"' : '') : ' tabindex="0"'}${range} aria-label="${escapeMarkup(control.label)}"
      title="${escapeMarkup(`${control.label}${control.path ? ` → ${control.path}` : ''}`)}" style="${this.at(control)}">${body}${this.edit ? '<i class="tp-size" title="Drag to change the size"></i>' : ''}</div>`;
  }
  /** Gives the letters of the small screens of a control (its name and its value). */
  private letters(control: Control): number { return Math.max(6, Math.round(control.w * 3.5)); }
  /** Gives the place of a control on the glass. */
  private at(area: Pick<Control, 'x' | 'y' | 'w' | 'h'>): string {
    const { cols: columns, rows } = panel.reply;
    return `left:${(area.x / columns) * 100}%;top:${(area.y / rows) * 100}%;width:${(area.w / columns) * 100}%;height:${(area.h / rows) * 100}%`;
  }

  /** Puts the live values on the controls. */
  private paint(): void {
    if (this.late) this.render();
    for (const control of this.page.controls) {
      if (this.hand === control.id) continue;
      this.show(control, panel.values[control.id]);
    }
  }
  /** Shows value `v` on control `c`. Why: the poll and a hand both use it. */
  private show(control: Control, value: unknown): void {
    const element = this.element.querySelector<HTMLElement>(`[data-tp="${control.id}"]`);
    if (!element) return;
    if (control.kind === 'button' || control.kind === 'lamp') {
      const on = value === true || (control.mode !== 'latch' && this.held.has(control.id));
      element.classList.toggle('lit', on);
      element.classList.toggle('held', this.held.has(control.id));
      if (control.kind === 'button') element.setAttribute('aria-pressed', String(on));
      else element.setAttribute('aria-label', `${control.label} ${on ? 'on' : 'off'}`);
      return;
    }
    if (ranged(control)) {
      const fraction = place(control, value);
      element.style.setProperty('--tp-v', fraction.toFixed(4));
      if (value != null) { element.setAttribute('aria-valuenow', String(value)); element.setAttribute('aria-valuetext', shown(control, value)); }
      element.querySelector('.wr-hp-rotor')?.setAttribute('transform', `rotate(${(fraction * 270 - 135).toFixed(1)})`);
      const leds = element.querySelectorAll('.wr-hp-leds circle');
      leds.forEach((led, ledIndex) => led.classList.toggle('lit', ledIndex <= fraction * (leds.length - 1)));
    }
    const valueElement = element.querySelector('.tp-val'), text = ranged(control) ? shown(control, value) : String(value ?? '--');
    if (valueElement && valueElement.getAttribute('data-v') !== text) { valueElement.setAttribute('data-v', text); valueElement.innerHTML = dotName(text, this.letters(control), '', 'green'); }
  }
  /** Lights the LEDs of the page wheel. */
  private fit(): void {
    const wheel = this.element.querySelector<HTMLElement>('.tp-wheel'), pageCount = panel.reply.pages.length;
    const leds = wheel?.querySelectorAll('.wr-hp-leds circle');
    wheel?.querySelector('.wr-hp-rotor')?.setAttribute('transform', `rotate(${this.spin % 360})`);
    leds?.forEach((led, ledIndex) => led.classList.toggle('lit', pageCount < 2 || ledIndex <= (panel.reply.page / (pageCount - 1)) * (leds.length - 1)));
  }
  /** Shows a refusal of the Tap on the list of pages for 4 seconds. */
  private alarm(message: string): void {
    const screen = this.element.querySelector('.tp-about .dm-name');
    setDotAlarm(screen, message, 8);
    setTimeout(() => { clearDotAlarm(screen); this.render(); }, 4000);
  }

  // ── the hands ──
  /** Sets a value from a hand: it shows at once, then goes to the Tap. */
  private set(control: Control, value: unknown): void { panel.values[control.id] = value; this.show(control, value); panel.post({ set: { id: control.id, value: value } }); }
  /** Sets a ranged control to place `t`, on its step. */
  private turn(control: Control, fraction: number): void {
    const value = Math.min(control.max!, control.min! + Math.round((Math.min(1, Math.max(0, fraction)) * (control.max! - control.min!)) / control.step!) * control.step!);
    if (value !== panel.values[control.id]) this.set(control, +value.toFixed(3));
  }
  /**
   * Asks for the second press when the button drives a parameter that the Tap marks for two presses, a show is ON AIR
   * and the press would turn the thing on (XTM (Ward-Beck XTM console) issue 400). All else: true, act now.
   */
  private mayPress(control: Control, event?: Event): boolean {
    const row = panel.rowOf(control.path);
    if (!row || (control.mode === 'latch' && panel.values[control.id] === true)) return true;
    const channel = Number(/^faders\/(\d+)\//.exec(control.path ?? '')?.[1]);
    return mayAct({ row: row as TwoPressRow, target: control.path!, root: this.element, selector: `[data-tp=${JSON.stringify(control.id)}]`, channel: Number.isInteger(channel) ? channel : undefined, words: control.label || control.path!, event });
  }
  /** Presses a button. */
  private press(control: Control, event?: Event): void {
    if (this.held.has(control.id)) return;
    if (!this.mayPress(control, event)) return;
    this.held.add(control.id);
    panel.post({ press: { id: control.id, down: true } });
    this.show(control, control.mode === 'latch' ? panel.values[control.id] !== true : true);
  }
  /** Ends a press (a finger up, a key up). */
  private release(event: Event): void {
    if (event instanceof KeyboardEvent && event.key !== ' ' && event.key !== 'Enter') return;
    const id = this.of(event.target)?.[1].id;
    if (!id || !this.held.delete(id)) return;
    panel.post({ press: { id, down: false } });
    if (this.late) this.render();
    else this.paint();
  }

  /** A pointer goes down: EDIT moves or sizes the control, else the control works. */
  private down(pointerEvent: PointerEvent): void {
    if (pointerEvent.button > 0) return;
    const wheel = (pointerEvent.target as HTMLElement).closest<HTMLElement>('.tp-wheel');
    if (wheel) { knobDrag(pointerEvent, wheel, { steps: Infinity, from: 0, to: (_step, pageSteps) => this.go(pageSteps) }); return; }
    const hit = this.of(pointerEvent.target);
    if (!hit || !panel.online) return;
    const [element, control] = hit;
    if (this.edit) { this.move(pointerEvent, element, control); return; }
    if (control.kind === 'button') { element.setPointerCapture(pointerEvent.pointerId); this.press(control, pointerEvent); return; }
    if (control.kind === 'knob') {
      this.hand = control.id;
      knobDragTravel(pointerEvent, element, { minimum: control.min!, maximum: control.max!, step: control.step }, place(control, panel.values[control.id]), (fraction) => this.turn(control, fraction), () => this.drop());
    } else if (control.kind === 'fader') {
      // The cap stays under the finger: its way is the way of the track.
      pointerEvent.preventDefault();
      element.setPointerCapture(pointerEvent.pointerId);
      this.hand = control.id;
      const way = Math.max(40, element.querySelector('.tp-track')!.getBoundingClientRect().height), startVertical = pointerEvent.clientY, startFraction = place(control, panel.values[control.id]);
      const onMove = (moveEvent: PointerEvent) => { if (moveEvent.pointerId === pointerEvent.pointerId) this.turn(control, startFraction + (startVertical - moveEvent.clientY) / way); };
      const up = (moveEvent: PointerEvent) => { if (moveEvent.pointerId !== pointerEvent.pointerId) return; element.removeEventListener('pointermove', onMove); element.removeEventListener('lostpointercapture', up); this.drop(); };
      element.addEventListener('pointermove', onMove);
      element.addEventListener('lostpointercapture', up);
    }
  }
  /** The hand is off the fader or the knob. */
  private drop(): void { this.hand = null; if (this.late) this.render(); }

  /** EDIT: a drag moves the control (its corner changes its size) on the squares of the glass. A click picks it. */
  private move(pointerEvent: PointerEvent, element: HTMLElement, control: Control): void {
    pointerEvent.preventDefault();
    element.focus({ preventScroll: true });
    const size = !!(pointerEvent.target as HTMLElement).closest('.tp-size'), glass = element.parentElement!;
    const box = glass.getBoundingClientRect(); // as it is on the screen: the console can scale a rack
    const { cols: columns, rows } = panel.reply, squareWidth = box.width / columns, squareHeight = box.height / rows;
    const to = { x: control.x, y: control.y, w: control.w, h: control.h };
    element.setPointerCapture(pointerEvent.pointerId);
    this.dragging = true;
    const limit = (value: number, lowest: number, highest: number) => Math.min(highest, Math.max(lowest, value));
    const onMove = (moveEvent: PointerEvent) => {
      const acrossSquares = Math.round((moveEvent.clientX - pointerEvent.clientX) / squareWidth), downSquares = Math.round((moveEvent.clientY - pointerEvent.clientY) / squareHeight);
      if (size) { to.w = limit(control.w + acrossSquares, 1, columns - control.x); to.h = limit(control.h + downSquares, 1, rows - control.y); }
      else { to.x = limit(control.x + acrossSquares, 0, columns - control.w); to.y = limit(control.y + downSquares, 0, rows - control.h); }
      element.style.cssText = `${this.at(to)};--tp-v:${element.style.getPropertyValue('--tp-v')}`;
    };
    const up = () => {
      element.removeEventListener('pointermove', onMove); element.removeEventListener('lostpointercapture', up);
      this.dragging = false;
      this.picked = control.id;
      this.movedAt = performance.now();
      if (to.x !== control.x || to.y !== control.y || to.w !== control.w || to.h !== control.h) { Object.assign(control, to); panel.post({ edit: { id: control.id, ...to } }); }
      this.render();
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('lostpointercapture', up);
  }

  /** The mouse wheel: the pages, a knob or a fader. */
  private roll(wheelEvent: WheelEvent): void {
    if ((wheelEvent.target as HTMLElement).closest('.tp-wheel')) { wheelEvent.preventDefault(); this.go(Math.sign(wheelEvent.deltaY)); return; }
    const control = this.of(wheelEvent.target)?.[1];
    if (!control || this.edit || !panel.online || (control.kind !== 'knob' && control.kind !== 'fader')) return;
    wheelEvent.preventDefault();
    this.turn(control, place(control, panel.values[control.id]) + wheelTravel(wheelEvent, { minimum: control.min!, maximum: control.max!, step: control.step }));
  }

  /** The keys: the same work without a pointer. */
  private key(keyEvent: KeyboardEvent): void {
    const direction = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, [number, number]>)[keyEvent.key];
    if ((keyEvent.target as HTMLElement).closest('.tp-wheel')) { if (direction) { keyEvent.preventDefault(); this.go(direction[0] + direction[1]); } return; }
    const control = this.of(keyEvent.target)?.[1];
    if (!control || !panel.online) return;
    const enter = keyEvent.key === 'Enter' || keyEvent.key === ' ';
    if (this.edit) {
      if (enter) { this.picked = control.id; this.render(); }
      else if (keyEvent.key === 'Delete' || keyEvent.key === 'Backspace') { this.picked = null; panel.post({ delete: control.id }); }
      else if (direction) { this.picked = control.id; panel.post({ edit: keyEvent.shiftKey ? { id: control.id, w: control.w + direction[0], h: control.h + direction[1] } : { id: control.id, x: control.x + direction[0], y: control.y + direction[1] } }); }
      else return;
    } else if (enter && control.kind === 'button') { if (!keyEvent.repeat) this.press(control, keyEvent); }
    else if (enter && control.kind === 'selector') this.choose(control);
    else if (direction && (control.kind === 'fader' || control.kind === 'knob')) this.turn(control, place(control, panel.values[control.id]) + ((direction[0] - direction[1]) * control.step!) / (control.max! - control.min!));
    else return;
    keyEvent.preventDefault();
  }

  /** Goes `d` pages on. */
  private go(pageSteps: number): void {
    this.spin += pageSteps * DETENT;
    const to = Math.min(panel.reply.pages.length - 1, Math.max(0, panel.reply.page + pageSteps));
    if (to !== panel.reply.page) panel.post({ page: to });
    this.fit();
  }
  /** Opens the choices of a selector. */
  private choose(control: Control): void {
    const element = this.element.querySelector<HTMLElement>(`[data-tp="${control.id}"]`);
    if (!element) return;
    if (dotMenuOpenFrom(element)) { closeDotMenu(); return; }
    openDotMenu(element, (control.options ?? []).map((option) => ({ value: option, label: option })), String(panel.values[control.id] ?? ''), (choice) => this.set(control, choice), undefined, control.label);
  }

  /** A click on a key, a page or a selector. */
  private click(event: Event): void {
    if (!panel.online) return;
    const target = event.target as HTMLElement;
    const pageText = target.closest<HTMLElement>('[data-tp-page]')?.dataset.tpPage;
    if (pageText !== undefined) {
      if (+pageText !== panel.reply.page) panel.post({ page: +pageText });
      else if (this.edit) openDotKeyboard({ title: 'PAGE NAME', value: this.page.name, maximum: 16, done: (name) => panel.post({ name_page: { page: +pageText, name } }) });
      return;
    }
    const key = target.closest<HTMLElement>('[data-tp-do]'), action = key?.dataset.tpDo;
    if (!key || !action) {
      const hit = this.of(target);
      if (hit && !this.edit && hit[1].kind === 'selector') this.choose(hit[1]);
      else if (!hit && this.edit && target.closest('.tp-glass') && performance.now() - this.movedAt > 100) { this.picked = null; this.render(); }
      return;
    }
    if (action.startsWith('add-')) {
      this.pickNew();
      panel.post({ add: { kind: action.slice(4), x: 1, y: 1 } });
      return;
    }
    const chosen = this.pick;
    switch (action) {
      case 'edit': this.edit = !this.edit; this.render(); return;
      case 'full': void this.element.querySelector('.tp-glass')?.requestFullscreen().catch(() => {}); return;
      case 'new': panel.post({ new_page: '' }); return;
      case 'del':
        if (dotMenuOpenFrom(key)) { closeDotMenu(); return; }
        openDotMenu(key, [{ value: '', label: 'KEEP IT' }, { value: 'y', label: `DELETE ${this.page.name}` }], '', (choice) => { if (choice) panel.post({ delete_page: panel.reply.page }); }, undefined, 'delete the page');
        return;
    }
    if (!chosen) return;
    const ask = (title: string, value: string, mostCharacters: number, done: (typed: string) => Record<string, unknown> | null) =>
      openDotKeyboard({ title, value, maximum: mostCharacters, done: (typed) => { const fields = done(typed); if (fields) panel.post({ edit: { id: chosen.id, ...fields } }); } });
    const askNumber = (limitKey: 'min' | 'max') => ask(limitKey.toUpperCase(), String(chosen[limitKey]), 8, (typed) => (typed.trim() && Number.isFinite(+typed) ? { [limitKey]: +typed } : null));
    switch (action) {
      case 'copy': this.pickNew(); panel.post({ copy: chosen.id }); return;
      case 'delete': this.picked = null; panel.post({ delete: chosen.id }); return;
      case 'momentary': case 'latch': panel.post({ edit: { id: chosen.id, mode: action } }); return;
      case 'name': ask('NAME', chosen.label, 16, (label) => ({ label })); return;
      case 'min': case 'max': askNumber(action); return;
      case 'unit': ask('UNIT', chosen.unit ?? '', 6, (unit) => ({ unit: unit === 'DB' ? 'dB' : unit })); return;
      case 'options': ask('CHOICES: A,B,C', (chosen.options ?? []).join(','), 64, (typed) => ({ options: typed.split(',').map((part) => part.trim()).filter(Boolean) })); return;
      case 'bind': void this.bind(key, chosen); return;
      case 'logic': this.toLogic(chosen); return;
    }
  }

  /** Puts the control on the LOGIC canvas as a block: its event, or (a lamp, a meter) the block that sets it. */
  private toLogic(control: Control): void {
    const shows = control.kind === 'lamp' || control.kind === 'meter';
    blocksToLogic([shows
      ? { type: 'wbs_panel_set', fields: { CONTROL: control.id }, inputs: { V: { shadow: control.kind === 'lamp' ? { type: 'logic_boolean', fields: { BOOL: 'TRUE' } } : { type: 'math_number', fields: { NUM: 0 } } } } }
      : { type: 'wbs_when_panel', fields: { CONTROL: control.id, EDGE: control.kind === 'button' ? 'press' : 'change' } }]);
  }

  /** Picks the parameter that the control drives: a module, then one of its parameters. LOGIC ONLY takes it away. */
  private async bind(anchor: HTMLElement, control: Control): Promise<void> {
    if (dotMenuOpenFrom(anchor)) { closeDotMenu(); return; }
    const all = (await panel.parameters()).filter((parameter) => BINDS[control.kind].includes(parameter.kind));
    const moduleNames = [...new Set(all.map((parameter) => parameter.module))].sort();
    openDotMenu(anchor, [{ value: '', label: 'LOGIC ONLY' }, ...moduleNames.map((moduleName) => ({ value: moduleName, label: moduleName.toUpperCase() }))], '', (moduleName) => {
      if (!moduleName) { panel.post({ edit: { id: control.id, path: null } }); return; }
      const list: DotChoice[] = all.filter((parameter) => parameter.module === moduleName).map((parameter) => ({ value: parameter.path, label: parameter.label, title: parameter.path }));
      // The second list opens from the same place, after this one closed.
      requestAnimationFrame(() => openDotMenu(anchor, list, control.path ?? '', (path) => {
        const parameter = all.find((candidate) => candidate.path === path) as ParameterInformation;
        panel.post({ edit: { id: control.id, path, ...(ranged(control) ? { min: parameter.min, max: parameter.max, step: parameter.step, unit: parameter.unit ?? '' } : {}), ...(parameter.options ? { options: parameter.options } : {}) } });
      }, undefined, moduleName));
    }, undefined, 'what it drives');
  }

  /** Gives the API (Application Programming Interface) call of the control under the pointer. */
  private apiOf(element: Element): ApiTarget | null {
    const control = this.element.contains(element) ? this.of(element)?.[1] : undefined;
    if (!control) return null;
    const button = control.kind === 'button';
    return { module: 'TOUCH PANEL', does: 'Pages of controls that start LOGIC programs', control: control.label, value: String(panel.values[control.id] ?? '--'),
      range: button ? 'down true / false' : ranged(control) ? `${control.min} … ${control.max} ${control.unit ?? ''}` : control.options?.join(' · ') ?? 'true / false', method: 'POST', path: '/api/touchpanel',
      body: button ? { press: { id: control.id, down: true } } : { set: { id: control.id, value: panel.values[control.id] ?? control.min ?? false } }, read: `/api/touchpanel/values → by.${control.id}` };
  }
}
