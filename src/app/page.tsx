'use client';

import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Upload, Image as ImageIcon } from 'lucide-react';

interface GifItem {
  id: string;
  file_name: string;
  public_url: string;
  slot: number | null;
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<number>(1);
  const [uploading, setUploading] = useState(false);
  const [gifs, setGifs] = useState<GifItem[]>([]);

  const fetchGifs = async () => {
    const { data } = await supabase
      .from('gifs')
      .select('*')
      .order('created_at', { ascending: false });
    if (data) setGifs(data);
  };

  useEffect(() => {
    fetchGifs();
  }, []);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('slot', selectedSlot.toString());

    try {
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      if (res.ok) {
        setFile(null);
        fetchGifs();
      } else {
        const err = await res.json();
        alert(err.error);
      }
    } finally {
      setUploading(false);
    }
  };

  const assignSlot = async (gifId: string, slot: number) => {
    const res = await fetch('/api/set-slot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gifId, slot }),
    });

    if (res.ok) fetchGifs();
  };

  return (
    <main className="min-h-screen bg-[#1c1917] text-[#e7e5e4] p-6 max-w-4xl mx-auto">
      <h1 className="text-2xl font-bold mb-6">ESP32 GIF Manager (Multi Slot)</h1>

      {/* Upload Section */}
      <form onSubmit={handleUpload} className="bg-[#292524] p-6 rounded-xl border border-[#44403c] mb-8 space-y-4">
        <div>
          <label className="block text-sm mb-2">Pilih Target Slot ESP32:</label>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="slot"
                value={1}
                checked={selectedSlot === 1}
                onChange={() => setSelectedSlot(1)}
              />
              <span>Jadikan GIF 1</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="slot"
                value={2}
                checked={selectedSlot === 2}
                onChange={() => setSelectedSlot(2)}
              />
              <span>Jadikan GIF 2</span>
            </label>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <input
            type="file"
            accept="image/gif"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            className="text-sm text-[#a8a29e]"
          />
          <button
            type="submit"
            disabled={!file || uploading}
            className="bg-[#78350f] hover:bg-[#92400e] text-[#fef3c7] px-4 py-2 rounded-lg text-sm font-medium"
          >
            {uploading ? 'Uploading...' : 'Upload GIF'}
          </button>
        </div>
      </form>

      {/* GIF Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {gifs.map((gif) => (
          <div key={gif.id} className="bg-[#292524] border border-[#44403c] p-4 rounded-xl flex gap-4 items-center">
            <img src={gif.public_url} alt={gif.file_name} className="w-20 h-20 object-cover rounded-lg" />
            <div className="flex-1 space-y-2">
              <p className="text-xs text-[#a8a29e] truncate">{gif.file_name}</p>
              {gif.slot && (
                <span className="inline-block bg-[#d97706] text-black text-xs px-2 py-0.5 rounded font-bold">
                  Aktif di GIF {gif.slot}
                </span>
              )}
              <div className="flex gap-2">
                <button
                  onClick={() => assignSlot(gif.id, 1)}
                  className="text-xs bg-[#44403c] hover:bg-[#57534e] px-2 py-1 rounded"
                >
                  Set GIF 1
                </button>
                <button
                  onClick={() => assignSlot(gif.id, 2)}
                  className="text-xs bg-[#44403c] hover:bg-[#57534e] px-2 py-1 rounded"
                >
                  Set GIF 2
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}