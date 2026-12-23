export type DeviceKey = 'device_a' | 'device_b';
export type DeviceTargetKey = 'all' | DeviceKey;

export interface DeviceProfile {
  id: DeviceKey;
  owner: string;
  code: string;
  displayName: string;
  board: string;
  screenLabel: string;
  width: number;
  height: number;
}

export const DEVICE_PROFILES: Record<DeviceKey, DeviceProfile> = {
  device_a: {
    id: 'device_a',
    owner: 'Riki',
    code: 'Device A',
    displayName: 'Riki (Device A)',
    board: 'ESP32-C3',
    screenLabel: '240×240',
    width: 240,
    height: 240,
  },
  device_b: {
    id: 'device_b',
    owner: 'Ziva',
    code: 'Device B',
    displayName: 'Ziva (Device B)',
    board: 'ESP32 DevKit',
    screenLabel: '240×280',
    width: 240,
    height: 280,
  },
};

export const DEVICE_LIST: DeviceProfile[] = [
  DEVICE_PROFILES.device_a,
  DEVICE_PROFILES.device_b,
];

export function getDeviceProfile(id: DeviceKey): DeviceProfile {
  return DEVICE_PROFILES[id];
}

export function getDeviceOwnerName(id: DeviceKey): string {
  return DEVICE_PROFILES[id].owner;
}

export function getTargetDisplayLabel(target: DeviceTargetKey): string {
  if (target === 'device_a') return DEVICE_PROFILES.device_a.displayName;
  if (target === 'device_b') return DEVICE_PROFILES.device_b.displayName;
  return `${DEVICE_PROFILES.device_a.owner} & ${DEVICE_PROFILES.device_b.owner} (Semua)`;
}

export function getTargetShortLabel(target: DeviceTargetKey): string {
  if (target === 'device_a') return DEVICE_PROFILES.device_a.owner;
  if (target === 'device_b') return DEVICE_PROFILES.device_b.owner;
  return `${DEVICE_PROFILES.device_a.owner} & ${DEVICE_PROFILES.device_b.owner}`;
}
