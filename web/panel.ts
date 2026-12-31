/*! Copyright (c) 2016 Tony Kuzub, contributor and maintainer (i@like.audio). Licensed under the Apache License, Version 2.0 (http://www.apache.org/licenses/LICENSE-2.0). Ward-Beck Systems is a trademark (Ward-Beck.com - Ward-Beck.ca). */
/**
 * The face's state of the TOUCH PANEL BUILDER: the pages, the page shown and the live values, as the Tap keeps them
 * (this repository's rust/, /api/touchpanel).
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
export interface ParameterInformation { path: string; label: string; module: string; kind: string; min?: number; max?: number; unit?: string; step?: number; options?: string[]; two_presses?: string }

/** Gives the state without a Tap: one empty page. */
const fresh = (): Panel => ({ rev: 0, page: 0, pages: [{ name: 'MAIN', controls: [] }], cols: 24, rows: 14 });

/** The panel's state on the face. Why: one state for the whole rack. */
class PanelState {
  reply: Panel = fresh();
  /** The value of each control, by its id. */
  values: Record<string, unknown> = {};
  online = false;
  private pageListeners = new Set<() => void>();
  private valueListeners = new Set<() => void>();
  private errorListeners = new Set<(message: string) => void>();
  private shape = '';
  private timer = new ShownTimer(200, () => void this.poll());
  private ticks = 0;
  private busy = false;
  private queue: Record<string, unknown>[] = [];
  private sending = false;
  /** The number of POSTs so far, and the `rev` of the last answer to one. Why: the console's shared reads can be older
   *  than a POST. An older answer does not count: without this, a control that was moved jumps back for a moment. */
  private posts = 0;
  private revision = 0;

  /** Adds a listener for a change of the pages. */
  onChange(listener: () => void): void { this.pageListeners.add(listener); }
  /** Adds a listener for new values. */
  onValues(listener: () => void): void { this.valueListeners.add(listener); }
  /** Adds a listener for a refusal of the Tap. */
  onError(listener: (message: string) => void): void { this.errorListeners.add(listener); }
  /** Polls only while `el` shows. */
  watch(element: Element): void { this.timer.watch(element); }

  /** Reads the values five times each second, and the pages each second. */
  private async poll(): Promise<void> {
    if (this.busy || this.sending) return;
    this.busy = true;
    const posts = this.posts;
    try {
      if (!this.online || this.ticks++ % 5 === 0) { const reply = await this.get('/api/touchpanel'); if (posts === this.posts && reply.rev >= this.revision) this.take(reply); }
      const values = await this.get('/api/touchpanel/values?look=1');
      if (posts === this.posts && values.rev >= this.revision) { this.values = values.by ?? {}; this.valueListeners.forEach((listener) => listener()); }
    } catch {
      if (this.online) { this.online = false; this.revision = 0; this.reply = fresh(); this.values = {}; this.shape = ''; this.pageListeners.forEach((listener) => listener()); }
    } finally { this.busy = false; }
  }
  /** Gets JSON (JavaScript Object Notation) from the Tap. It throws on an HTTP (HyperText Transfer Protocol) error. */
  private async get(path: string): Promise<any> {
    const response = await fetch(DAEMON + path, { cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return response.json();
  }
  /** Keeps a reply and tells the listeners when the pages changed. */
  private take(reply: Panel): void {
    if (!Array.isArray(reply?.pages)) throw new Error('not a panel');
    const text = JSON.stringify({ ...reply, rev: 0 }), was = this.online;
    this.online = true;
    this.rowOf(null); // reads the two-press marks before the first press needs them
    if (text === this.shape && was) return;
    this.shape = text; this.reply = reply;
    this.pageListeners.forEach((listener) => listener());
  }

  /** Sends one action after the others. A newer value of the same control takes the place of one that still waits. */
  post(body: Record<string, unknown>): void {
    if (!this.online) return;
    this.posts++;
    const id = (action?: Record<string, unknown>) => (action?.set as { id?: string } | undefined)?.id;
    const last = this.queue.at(-1);
    if (id(body) && id(last) === id(body)) this.queue[this.queue.length - 1] = body;
    else this.queue.push(body);
    if (!this.sending) void this.send();
  }
  /** Empties the queue. */
  private async send(): Promise<void> {
    this.sending = true;
    for (let action = this.queue.shift(); action; action = this.queue.shift()) {
      try {
        const response = await fetch(`${DAEMON}/api/touchpanel`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) });
        const reply = await response.json();
        if (response.ok) { this.revision = reply.rev; this.take(reply); }
        else this.errorListeners.forEach((listener) => listener(String(reply.error ?? response.status)));
      } catch { this.errorListeners.forEach((listener) => listener('TAP DID NOT ANSWER')); }
    }
    this.sending = false;
  }

  /** Reads the parameters of the Tap, without the panel's own. Why: the BIND lists. */
  async parameters(): Promise<ParameterInformation[]> {
    const reply = await this.get('/api/params').catch(() => ({ params: [] }));
    const list = ((reply.params ?? []) as ParameterInformation[]).filter((parameter) => parameter.module !== 'touchpanel');
    this.marked = new Map(list.filter((parameter) => typeof parameter.two_presses === 'string').map((parameter) => [parameter.path, parameter.two_presses as string]));
    return list;
  }

  /**
   * The parameters that take two presses while a show is ON AIR, with their row of the Tap's table (XTM (Ward-Beck XTM
   * console) issue 400). Null until they were read. Why: a button that drives one asks before it posts.
   */
  marked: Map<string, string> | null = null;
  private markedAskedAt = 0;
  /** Gives the row of the table for a parameter path, or undefined. Reads the marks one time, and again after a minute. */
  rowOf(path: string | null | undefined): string | undefined {
    if (Date.now() - this.markedAskedAt > 60_000) { this.markedAskedAt = Date.now(); void this.parameters(); }
    return path ? this.marked?.get(path) : undefined;
  }
}

/** The one panel state. */
export const panel = new PanelState();
