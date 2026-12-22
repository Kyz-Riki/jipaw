'use client';

import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import type { DeviceStatusEntry } from '@/app/api/device-status/route';

interface DeviceStatusMap {
  device_a: DeviceStatusEntry;
  device_b: DeviceStatusEntry;
}

const DEFAULT_DEVICES: DeviceStatusMap = {
  device_a: { deviceId: 'device_a', online: false, lastSeenAt: null, lastEvent: null },
  device_b: { deviceId: 'device_b', online: false, lastSeenAt: null, lastEvent: null },
};

function formatRelativeSeen(iso: string | null): string {
  if (!iso) return 'Belum terhubung';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Tidak diketahui';

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `Aktif ${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `Aktif ${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `Aktif ${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  return `Aktif ${diffDay} hari lalu`;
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

  const cards = [
    { label: 'Device A', sub: 'ESP32-C3 (240×240)', entry: devices.device_a },
    { label: 'Device B', sub: 'ESP32 DevKit (240×280)', entry: devices.device_b },
  ];

  return (
    <div className="mb-6 bg-[#292524] border border-[#44403c] rounded-xl p-3 sm:p-3.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
          {cards.map(({ label, sub, entry }) => (
            <div
              key={entry.deviceId}
              className="flex items-center justify-between gap-3 bg-[#1c1917] border border-[#44403c]/80 rounded-lg px-3 py-2"
            >
              <div className="flex items-center gap-2.5 min-w-0">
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
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#e7e5e4] flex items-center gap-1.5">
                    <span>{label}</span>
                    <span className="text-[10px] font-normal text-[#78716c] truncate">
                      {sub}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#a8a29e]">
                    {entry.online ? (
                      <span className="text-emerald-300 font-medium inline-flex items-center gap-1">
                        <Wifi className="w-3 h-3" />
                        Online sekarang
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <WifiOff className="w-3 h-3 text-[#78716c]" />
                        {tableMissing
                          ? 'Menunggu tabel device_status'
                          : formatRelativeSeen(entry.lastSeenAt)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadStatus()}
          disabled={refreshing}
          title="Perbarui status online ESP32"
          className="self-end sm:self-center inline-flex items-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-2.5 py-2 rounded-lg text-[#a8a29e] hover:text-[#e7e5e4] disabled:opacity-50 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span className="sm:hidden">Cek Status</span>
        </button>
      </div>
    </div>
  );
}
