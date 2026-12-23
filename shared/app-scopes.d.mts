export type AppScope = 'business' | 'farm' | 'office' | 'ledger' | 'house' | 'sawti';
export const apps: Readonly<Record<AppScope, string>>;
export function originOf(scope: AppScope): string;
export function selectScope(scope: AppScope, env?: Record<string, string | undefined>, required?: boolean): AppScope;
export const summaryPath: string;
export const sessionPath: string;
export const logoutPath: string;
