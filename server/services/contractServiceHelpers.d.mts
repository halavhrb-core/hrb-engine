export interface SupportCalendar { workingDays: number[]; startMinute: number; endMinute: number; targetMinutes: number; holidays: string[] }
export function epochMs(value: unknown): number | null;
export function validDay(value: unknown): boolean;
export function validCalendar(p: SupportCalendar): boolean;
export function workDeadline(createdMs: unknown, p: SupportCalendar): number | null;
export function supportTiming(createdMs: unknown, nowMs: unknown, p: SupportCalendar): {deadlineMs:number|null;state:"UNVERIFIED"|"DUE_OR_OVERDUE"|"DUE_WITHIN_1H_CLOCK"|"WITHIN_TARGET"};
export function deviceHeartbeat(linked:boolean, trustState:string|null, lastSeen:unknown, nowMs:unknown, freshnessMinutes:number): {state:"UNLINKED"|"REVOKED"|"UNVERIFIED"|"RECENT_HEARTBEAT"|"STALE_HEARTBEAT";lastSeenMs:number|null;liveConnectionVerified:false};
export function parseHalalas(value:unknown): bigint|null;
export function decimalHalalas(value:bigint): string;
export interface OpeningLine {accountCode:string;debit:string;credit:string}
export interface OpeningAccount {id:number;code:string;name:string;type:string}
export function previewOpeningBalances(lines:OpeningLine[], accounts:OpeningAccount[]): {valid:boolean;currency:"SAR";totalDebit:string;totalCredit:string;difference:string;lines:Array<{row:number;accountCode:string;accountId:number|null;accountName:string|null;debit:string|null;credit:string|null}>;errors:Array<{row:number|null;code:string}>;posted:false};
