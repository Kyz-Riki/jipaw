'use client';

import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { DeviceStatusEntry } from '@/app/api/device-status/route';
import { DEVICE_LIST } from '@/lib/devices';

interface DeviceStatusMap {
  device_a: DeviceStatusEntry;
  device_b: DeviceStatusEntry;
}

const DEFAULT_DEVICES: DeviceStatusMap = {
  device_a: { deviceId: 'device_a', online: false, lastSeenAt: null, lastEvent: null },
  device_b: { deviceId: 'device_b', online: false, lastSeenAt: null, lastEvent: null },
};

function formatRelativeSeen(iso: string | null): string {
  if (!iso) return 'Offline';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Offline';

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} hr lalu`;
}

export function DeviceStatusBar() {
  const [devices, setDevices] = useState<DeviceStatusMap>(DEFAULT_DEVICES);
  const [tableMissing, setTableMissing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const loadStatus = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch('/api/device-status', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        devices?: DeviceStatusMap;
        tableMissing?: boolean;
      };
      if (json.devices) setDevices(json.devices);
      setTableMissing(Boolean(json.tableMissing));
    } catch {
      // Abaikan error sementara agar bar status tidak mengganggu halaman utama
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch('/api/device-status', { cache: 'no-store' });
        if (!res.ok || cancelled) return;
        const json = (await res.json()) as {
          devices?: DeviceStatusMap;
          tableMissing?: boolean;
        };
        if (cancelled) return;
        if (json.devices) setDevices(json.devices);
        setTableMissing(Boolean(json.tableMissing));
      } catch {
        // Silent poll failure
      }
    };

    void poll();
    const interval = setInterval(() => {
      void poll();
    }, 20_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  return (
    <section
      aria-label="Status online perangkat"
      className="mb-4 sm:mb-5 bg-[#292524] border border-[#44403c] rounded-2xl p-3"
    >
      <div className="flex items-center justify-between gap-2 mb-2 px-0.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#a8a29e]">
          Status Perangkat
        </span>
        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={refreshing}
          className="inline-flex items-center gap-1 text-[11px] text-[#a8a29e] hover:text-[#fef3c7] active:scale-95 disabled:opacity-50 cursor-pointer py-0.5 px-1.5 rounded-md"
        >
          <RefreshCw className={`w-3 h-3 ${refreshing ? 'animate-spin' : ''}`} />
          <span>Perbarui</span>
        </button>
      </div>

      {/* 2 kolom berdampingan bahkan di layar HP kecil */}
      <div className="grid grid-cols-2 gap-2">
        {DEVICE_LIST.map((profile) => {
          const entry = devices[profile.id];
          return (
            <div
              key={profile.id}
              className={`rounded-xl px-3 py-2.5 border transition-colors ${
                entry.online
                  ? 'bg-emerald-950/25 border-emerald-700/50'
                  : 'bg-[#1c1917] border-[#44403c]/80'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    {entry.online && (
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    )}
                    <span
                      className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                        entry.online
                          ? 'bg-emerald-400'
                          : entry.lastSeenAt
                            ? 'bg-amber-400/80'
                            : 'bg-[#57534e]'
                      }`}
                    />
                  </span>
                  <span className="text-sm font-bold text-[#fef3c7] truncate">
                    {profile.owner}
                  </span>
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#292524] text-[#a8a29e] shrink-0">
                  {profile.code === 'Device A' ? 'Dev A' : 'Dev B'}
                </span>
              </div>

              <div className="mt-1 flex items-center justify-between gap-1 text-[11px]">
                {entry.online ? (
                  <span className="text-emerald-300 font-medium inline-flex items-center gap-1 truncate">
                    <Wifi className="w-3 h-3 shrink-0" />
                    Online
                  </span>
                ) : (
                  <span className="text-[#a8a29e] inline-flex items-center gap-1 truncate">
                    <WifiOff className="w-3 h-3 text-[#78716c] shrink-0" />
                    {tableMissing
                      ? 'Perlu setup SQL'
                      : formatRelativeSeen(entry.lastSeenAt)}
                  </span>
                )}
                <span className="hidden sm:inline text-[10px] text-[#78716c] shrink-0">
                  {profile.screenLabel}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
