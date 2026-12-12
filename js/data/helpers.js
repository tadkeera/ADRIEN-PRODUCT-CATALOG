import { state } from '../core/store.js';

export function activeTeam() {
  return state.team.filter((m) => m.active !== false && !m.isSupervisor);
}
