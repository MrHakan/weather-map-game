import type { CloudBaseMethod } from '../sim/cloudBase';

export type Role = 'pilot' | 'mariner' | 'public';
export const ROLES: Role[] = ['pilot', 'mariner', 'public'];

export interface RoleUnits {
  speed: 'kt' | 'kmh';
  beaufort: boolean;
  height: 'ft' | 'm';
  distance: 'nm' | 'km';
}

export const ROLE_UNITS: Record<Role, RoleUnits> = {
  pilot: { speed: 'kt', beaufort: false, height: 'ft', distance: 'nm' },
  mariner: { speed: 'kt', beaufort: true, height: 'm', distance: 'nm' },
  public: { speed: 'kmh', beaufort: false, height: 'm', distance: 'km' },
};

/** Proposal from the plan: pilots see both cloud-base formulas, everyone else PHAK. */
export function defaultCloudBase(role: Role | null): CloudBaseMethod {
  return role === 'pilot' ? 'both' : 'phak';
}
