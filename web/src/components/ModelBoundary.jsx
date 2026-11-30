import React from 'react';

/**
 * Tanpa ini, satu galat saat memuat model 3D (jaringan putus, GLB rusak, WebGL tidak ada) membuat SELURUH halaman kosong.
 * Sekarang hanya area avatar yang menampilkan pesan + tombol coba lagi; fitur lain tetap jalan.
 */
export default class ModelBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null, attempt: 0 }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('[SignBridge] model 3D gagal:', error); }
  retry = () => this.setState(s => ({ error: null, attempt: s.attempt + 1 }));
  render() {
    if (this.state.error) {
      const msg = String(this.state.error?.message || this.state.error || '').slice(0, 160);
      return (
        <div role="alert" style={{ display: 'grid', gap: 10, justifyItems: 'center', padding: 16, textAlign: 'center' }}>
          <strong>Model tangan 3D gagal dimuat.</strong>
          <span style={{ fontSize: 13, opacity: .85 }}>{msg || 'Periksa sinyal, lalu coba lagi.'}</span>
          <button type="button" className="sb-btn sb-btn--secondary sb-btn--compact" onClick={this.retry}>Coba muat ulang</button>
        </div>
      );
    }
    return <React.Fragment key={this.state.attempt}>{this.props.children}</React.Fragment>;
  }
}
