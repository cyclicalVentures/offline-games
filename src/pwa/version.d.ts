type Build = { built: number; version: string };
export function numericVersion(version: string): number[] | undefined;
export function compareVersion(a: string, b: string): number;
export function canAdvance(current: Build, next: Build): boolean;
export function versionLabel(version: string, built?: number): string;
