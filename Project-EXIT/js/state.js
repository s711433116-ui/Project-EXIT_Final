import { createWorld } from './map.js';
import { createPatrols } from './patrols.js';
import { createCaches } from './scavenge.js';

export function createInitialState() {
  const world = createWorld();
  return {
    tiles: world.tiles,
    player: { ...world.start },
    extraction: { ...world.extraction },
    hp: 100,
    maxHp: 100,
    inventory: { intel: 0, water: 0, medkit: 0, food:0, ammo:0, scrap:0 },
    capacity: 9, equipment:{armor:0,medical:0}, dynamicQuest:null, settled:false,
    turns: 0,
    remainingTime: 300,
    baseResources: 12,
    missionComplete: false,
    hazardShield: 0,
    usedEvents: [],
    resolvedEvents: 0,
    enemiesDefeated: 0,
    sideMission: null,
    combat: null,
    patrols: createPatrols(),
    caches: createCaches(),
    status: 'playing',
    logs: ['進入廢棄設施。任務：回收資料晶片，抵達撤離點。'],
  };
}

export function addLog(state, message) {
  state.logs.unshift(message);
  state.logs = state.logs.slice(0, 16);
}

export function snapshotGameState(state) {
  // Only coarse, game-specific state is transmitted to the optional local backend.
  return {
    player_hp: state.hp,
    inventory: { ...state.inventory },
    location: { ...state.player },
    mission_progress: state.inventory.intel >= 1 ? 'intel_collected' : 'searching_intel',
    remaining_time: state.remainingTime,
    base_resources: state.baseResources,
    turns: state.turns,
    hazard_shield: state.hazardShield,
    used_events: [...state.usedEvents],
    status: state.status,
    enemies_defeated: state.enemiesDefeated,
    side_mission: state.sideMission ? {
      id: state.sideMission.id,
      title: state.sideMission.title,
      progress: state.sideMission.progress,
      target: state.sideMission.target,
      completed: state.sideMission.completed,
      claimed: state.sideMission.claimed,
    } : null,
    in_combat: Boolean(state.combat?.active),
    capacity: state.capacity,
    history_summary: state.historySummary || {runs:0,successes:0},
  };
}
