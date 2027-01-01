export type Num = number | null;
export type Row = Record<string, Num | Num[] | undefined>;
export type Ts = Record<string, Record<string, number>>;
export interface Day { date: string; data: Record<string, Row>; ts: Ts; updatedAt?: number; updatedBy?: string }
export interface Product { code: string; name: string; cat: string; unit: string; order: number; active: boolean; note?: string; /** as printed on the carton */ barcode?: string; /** SAP material number */ sap?: string; /** descriptions on printed reports that a person matched to this SKU */ alias?: string[]; updatedAt?: number; updatedBy?: string }
export interface User { username: string; name: string; role: 'admin' | 'user'; salt?: string; hash?: string; created?: number; disabled?: boolean; updatedAt?: number }
export interface Cfg { crit: number; rop: number; kpi: number; auditHigh: number; auditMed: number; lead: number; safety: number; /** company logo on reports, a PNG data URL; absent means the built-in one */ logo?: string; /** names printed in the signature boxes */ analyst?: string; supervisor?: string; manager?: string; updatedAt?: number; updatedBy?: string }
export interface DaySum { gi: number; wave: number; load: number; ret: number; dmg: number; grn: number; dep: number; P: number; O: number; neg: number; /** totals of every section, see measures() in calc.ts */ s?: Record<string, number>; sku: Record<string, { gi: number; ret: number; dmg: number; grn: number; P: number }> }
export interface Month {
  month: string; gi: number; wave: number; load: number; ret: number; dmg: number; grn: number; dep: number;
  perSku: Record<string, { gi: number; ret: number; dmg: number; grn: number; P: number }>;
  closePhys: number; closeBook: number; daily: Record<string, DaySum>; days?: number; dates?: string[]; lastDate?: string; updatedAt?: number; updatedBy?: string;
}
export interface Trash { id: number; kind: 'day'; date: string; data: Record<string, Row>; by: string; at: number }
export interface LogRow { id?: number; ts: number; user: string; action: string; detail: string }
/** One reversible change: a single value, one trip inside an array field (i), or a whole field. */
export interface Change { date: string; code: string; f: string; i?: number | null; old: Num | Num[]; val: Num | Num[] }
export interface Hist { changes: Change[]; trash?: Trash }
/** Shared quality records: corrective actions, day sign-offs, ISO answers and certificates, and what the app learned from people. */
export interface Q { id: string; kind: 'capa' | 'close' | 'iso' | 'cert' | 'learn' | 'fix'; updatedAt?: number; updatedBy?: string; deleted?: boolean }
export interface Capa extends Q { kind: 'capa'; title: string; why: string; act: string; prevent: string; sec: string; owner?: string; due: string; opened: string; done?: string; /** what must not come back */ watch?: { kind: string; code?: string } }
export interface Close extends Q { kind: 'close'; date: string; at: number; by: string; gates: string[]; failed: string[] }
export interface IsoAnswer extends Q { kind: 'iso'; a: 'yes' | 'part' | 'no' | 'na'; note?: string }
export interface Cert extends Q { kind: 'cert'; std: string; edition: string; no: string; body: string; accreditor?: string; scope?: string; issued: string; expires: string; lastAudit?: string }
/** An error that was corrected, kept for the daily report. */
export interface Fix extends Q { kind: 'fix'; date: string; code: string; what: string; size: number; cause: string; text: string; prevent: string; auto: boolean; by: string; at: number; changes: Change[] }
export interface Learn extends Q { kind: 'learn'; ok: number; no: number }
