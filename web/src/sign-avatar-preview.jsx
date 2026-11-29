import React from 'react';
import { createRoot } from 'react-dom/client';
import SignAvatar from './components/SignAvatar.jsx';

function PreviewPage() {
  return (
    <main style={{ minHeight: '100vh', boxSizing: 'border-box', padding: 24, background: '#0f172a', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <header style={{ maxWidth: 1200, margin: '0 auto 18px' }}>
        <div style={{ color: '#93c5fd', fontSize: 12, letterSpacing: 2, textTransform: 'uppercase' }}>SignBridge · Temporary Preview</div>
        <h1 style={{ margin: '8px 0', fontSize: 28 }}>Anatomical Hand Avatar</h1>
        <p style={{ margin: 0, color: '#94a3b8' }}>GLB preview · textured skinned meshes · orbit controls · skeleton debug</p>
      </header>
      <section style={{ maxWidth: 1200, height: 'min(76vh, 780px)', minHeight: 500, margin: '0 auto', border: '1px solid #334155', borderRadius: 18, overflow: 'hidden' }}>
        <SignAvatar debug height="100%" />
      </section>
      <p style={{ maxWidth: 1200, margin: '14px auto 0', color: '#94a3b8', fontSize: 13 }}>Drag untuk memutar · scroll untuk zoom · panel debug menunjukkan kecocokan nama joint dengan boneMap.json.</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<PreviewPage />);
