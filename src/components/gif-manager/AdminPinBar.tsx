'use client';

import { useState } from 'react';
import { Lock, Unlock, LoaderCircle, Check, X } from 'lucide-react';

interface AdminPinBarProps {
  pinRequired: boolean;
  adminPin: string;
  pinVerified: boolean;
  onSavePin: (pin: string) => Promise<boolean>;
  onClearPin: () => void;
}

export function AdminPinBar({
  pinRequired,
  adminPin,
  pinVerified,
  onSavePin,
  onClearPin,
}: AdminPinBarProps) {
  const [inputPin, setInputPin] = useState(adminPin);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!pinRequired) return null;

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputPin.trim();
    if (!trimmed) {
      setError('Masukkan PIN admin terlebih dahulu.');
      return;
    }

    setVerifying(true);
    setError(null);
    const ok = await onSavePin(trimmed);
    setVerifying(false);

    if (!ok) {
      setError('PIN admin salah. Coba lagi.');
    }
  };

  return (
    <div className="mb-4 sm:mb-5 bg-[#292524] border border-[#d97706]/50 rounded-2xl p-3.5 sm:p-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {pinVerified ? (
            <Unlock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <Lock className="w-4 h-4 text-[#fbbf24] shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-semibold text-[#fef3c7]">
              {pinVerified ? 'Mode Admin Aktif' : 'Proteksi Admin PIN Aktif'}
            </p>
            <p className="text-xs text-[#a8a29e]">
              {pinVerified
                ? 'PIN tersimpan di sesi browser ini untuk semua aksi ubah/kirim.'
                : 'Masukkan ADMIN_PIN untuk mengupload, mengubah slot, atau mengirim pesan.'}
            </p>
          </div>
        </div>

        {pinVerified ? (
          <button
            type="button"
            onClick={() => {
              setInputPin('');
              setError(null);
              onClearPin();
            }}
            className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs bg-[#1c1917] hover:bg-[#44403c] border border-[#44403c] px-3.5 py-2 rounded-xl text-[#d6d3d1] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Kunci Kembali
          </button>
        ) : (
          <form onSubmit={handleVerify} className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="password"
              value={inputPin}
              onChange={(e) => {
                setInputPin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Admin PIN..."
              className="flex-1 sm:w-48 min-h-[44px] bg-[#1c1917] border border-[#44403c] focus:border-[#d97706] focus:outline-none rounded-xl px-3 py-2 text-base sm:text-sm text-[#e7e5e4]"
            />
            <button
              type="submit"
              disabled={verifying}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-[#78350f] hover:bg-[#92400e] disabled:opacity-50 text-[#fef3c7] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer shrink-0"
            >
              {verifying ? (
                <LoaderCircle className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Buka
            </button>
          </form>
        )}
      </div>

      {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
    </div>
  );
}
