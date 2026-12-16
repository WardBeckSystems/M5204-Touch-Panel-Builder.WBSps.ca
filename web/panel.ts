/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The face's state of the TOUCH PANEL BUILDER: the pages, the page shown and the live values, as the Tap keeps them
 * (this repo's rust/, /api/touchpanel).
 *
 * Why a separate file: index.ts draws the panel and handles the hands; this file holds the state, the poll and the
 * POSTs. The POSTs go one after the other, so that a release never arrives before its press.
 *
 * Used by: index.ts.
 */
import { ShownTimer } from '../../src/modules/visible-loop';
import { tapBase } from '../../src/core/tap-base';

/** The Tap's address. */
const DAEMON = tapBase();

/** The kinds of control, in the order of the ADD keys. */
export const KINDS = ['button', 'fader', 'knob', 'meter', 'lamp', 'selector'] as const;
export type Kind = (typeof KINDS)[number];
/** One control, as the Tap keeps it. `id` never changes; a LOGIC block names the control by it. `path`: the parameter that it shows and drives. */
export interface Control {
  id: string; kind: Kind; label: string; x: number; y: number; w: number; h: number; path: string | null;
  mode?: 'momentary' | 'latch'; min?: number; max?: number; step?: number; unit?: string; options?: string[];
}
/** One page of the panel. */
export interface Page { name: string; controls: Control[] }
/** The reply of GET /api/touchpanel. `rev` increases at each change. */
export interface Panel { rev: number; page: number; pages: Page[]; cols: number; rows: number }
/** One parameter of GET /api/params. Why: the BIND lists. */
export interface ParamInfo { path: string; label: string; module: string; kind: string; min?: number; max?: number; unit?: string; step?: number; options?: string[] }

/** Gives the state without a Tap: one empty page. */
const fresh = (): Panel => ({ rev: 0, page: 0, pages: [{ name: 'MAIN', controls: [] }], cols: 24, rows: 14 });

/** The panel's state on the face. Why: one state for the whole rack. */
class PanelState {
  d: Panel = fresh();
  /** The value of each control, by its id. */
  v: Record<string, unknown> = {};
  online = false;
  private onPages = new Set<() => void>();
  private onVals = new Set<() => void>();
  private onErr = new Set<(m: string) => void>();
  private shape = '';
  private timer = new ShownTimer(200, () => void this.poll());
  private ticks = 0;
  private busy = false;
  private queue: Record<string, unknown>[] = [];
  private sending = false;
  /** The number of POSTs so far, and the `rev` of the last answer to one. Why: the console's shared reads can be older
   *  than a POST. An older answer does not count: without this, a control that was moved jumps back for a moment. */
  private posts = 0;
  private rev = 0;

  /** Adds a listener for a change of the pages. */
  onChange(cb: () => void): void { this.onPages.add(cb); }
  /** Adds a listener for new values. */
  onValues(cb: () => void): void { this.onVals.add(cb); }
  /** Adds a listener for a refusal of the Tap. */
  onError(cb: (m: string) => void): void { this.onErr.add(cb); }
  /** Polls only while `el` shows. */
  watch(el: Element): void { this.timer.watch(el); }

  /** Reads the values five times each second, and the pages each second. */
  private async poll(): Promise<void> {
    if (this.busy || this.sending) return;
    this.busy = true;
    const posts = this.posts;
    try {
      if (!this.online || this.ticks++ % 5 === 0) { const d = await this.get('/api/touchpanel'); if (posts === this.posts && d.rev >= this.rev) this.take(d); }
      const v = await this.get('/api/touchpanel/values?look=1');
      if (posts === this.posts && v.rev >= this.rev) { this.v = v.by ?? {}; this.onVals.forEach((f) => f()); }
    } catch {
      if (this.online) { this.online = false; this.rev = 0; this.d = fresh(); this.v = {}; this.shape = ''; this.onPages.forEach((f) => f()); }
    } finally { this.busy = false; }
  }
  /** Gets JSON from the Tap. It throws on an HTTP error. */
  private async get(path: string): Promise<any> {
    const r = await fetch(DAEMON + path, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }
  /** Keeps a reply and tells the listeners when the pages changed. */
  private take(d: Panel): void {
    if (!Array.isArray(d?.pages)) throw new Error('not a panel');
    const s = JSON.stringify({ ...d, rev: 0 }), was = this.online;
    this.online = true;
    if (s === this.shape && was) return;
    this.shape = s; this.d = d;
    this.onPages.forEach((f) => f());
  }

  /** Sends one action after the others. A newer value of the same control takes the place of one that still waits. */
  post(body: Record<string, unknown>): void {
    if (!this.online) return;
    this.posts++;
    const id = (b?: Record<string, unknown>) => (b?.set as { id?: string } | undefined)?.id;
    const last = this.queue.at(-1);
    if (id(body) && id(last) === id(body)) this.queue[this.queue.length - 1] = body;
    else this.queue.push(body);
    if (!this.sending) void this.send();
  }
  /** Empties the queue. */
  private async send(): Promise<void> {
    this.sending = true;
    for (let b = this.queue.shift(); b; b = this.queue.shift()) {
      try {
        const r = await fetch(`${DAEMON}/api/touchpanel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
        const j = await r.json();
        if (r.ok) { this.rev = j.rev; this.take(j); }
        else this.onErr.forEach((f) => f(String(j.error ?? r.status)));
      } catch { this.onErr.forEach((f) => f('TAP DID NOT ANSWER')); }
    }
    this.sending = false;
  }

  /** Reads the parameters of the Tap, without the panel's own. Why: the BIND lists. */
  async params(): Promise<ParamInfo[]> {
    const r = await this.get('/api/params').catch(() => ({ params: [] }));
    return ((r.params ?? []) as ParamInfo[]).filter((p) => p.module !== 'touchpanel');
  }
}

/** The one panel state. */
export const panel = new PanelState();
