// The industrial branch alone must never dispatch a ship. Replaced by
// the physical mining and freight controller at integration.
import type { AutomationPlan, AutomationStatus, RejectCode } from '../shared';
import type { AutomationJob, Hull, State } from './state';

export type MovementState = never;
export function validateMovement(_state: State, _hull: Hull, _plan: Exclude<AutomationPlan, {kind:'industry'}>): RejectCode | null {
  return 'unsupported';
}
export function movementView(_state: State, _hull: Hull, _job: AutomationJob) {
  return { runnable: false, status: 'waiting' as AutomationStatus, progress: 0, modules: [] as number[] };
}
export function runMovement(_state: State, _hull: Hull, _job: AutomationJob) {}
export function stopMovement(_state: State, _hull: Hull, _job: AutomationJob) {}
