import React, { useState } from 'react';
import SignStage from './SignStage.jsx';

export default function Hand3D({ player, caption }) {
  const [lost, setLost] = useState(false);
  // Konteks WebGL hilang (umumnya memori GPU HP habis): lempar galat agar ModelBoundary menampilkan pesan + tombol coba lagi.
  if (lost) throw new Error('WebGL hilang (memori grafis perangkat habis). Tutup tab lain lalu coba lagi.');
  return <SignStage player={player} caption={caption} height={380} onLost={() => setLost(true)} />;
}
