import React from 'react';
import SignStage from './SignStage.jsx';

// Model tangan 3D untuk kata -> isyarat. Hanya bergerak saat teks diterjemahkan (tidak mengikuti kamera).
export default function Hand3D({ player, caption }) {
  return <SignStage player={player} caption={caption} height={380} />;
}
