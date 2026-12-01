import React from 'react';
import { X } from 'lucide-react';
import { VERIFIED_WORD_LIST, signPhotoUrl } from '../lib/signGallery.js';

const SIBI_URL = 'https://pkplk.kemendikdasmen.go.id/sibi/';

/**
 * Keterangan keterbatasan kosakata.
 *  variant="table"   : Teman Dengar  -> tabel 9 kata terverifikasi.
 *  variant="gallery" : Teman Tuli    -> 9 foto isyarat dengan nama kata.
 */
export default function VocabularyDialog({ variant, onClose }) {
  const count = VERIFIED_WORD_LIST.length;
  return (
    <div className="sb-overlay" onClick={onClose}>
      <div className="sb-modal sb-modal--wide" role="dialog" aria-modal="true" aria-labelledby="vocab-title" onClick={e => e.stopPropagation()}>
        <div className="sb-modal__head">
          <h2 className="sb-title" id="vocab-title">Tidak semua kosakata ada di web ini</h2>
          <button type="button" className="sb-btn sb-btn--secondary sb-btn--icon" onClick={onClose} aria-label="Tutup"><X size={20} aria-hidden="true" /></button>
        </div>
        <p className="sb-callout">
          Tidak semua kosakata SIBI dapat dimasukkan karena belum memungkinkan dikerjakan pada tahap pengembangan ini.
          Saat ini hanya <strong>{count} kata</strong> yang sudah dicocokkan dengan SIBI di web resmi Kementerian
          (<a className="sb-link" href={SIBI_URL} target="_blank" rel="noopener noreferrer">pkplk.kemendikdasmen.go.id/sibi</a>).
          Kata lain ditandai belum tersedia, dan tidak ditebak.
        </p>

        {variant === 'gallery' ? (
          <ul className="sb-gallery" aria-label={`Foto isyarat ${count} kata terverifikasi`}>
            {VERIFIED_WORD_LIST.map(word => (
              <li key={word}>
                <figure className="sb-gallery__item">
                  <img src={signPhotoUrl(word)} alt={`Foto isyarat SIBI untuk kata "${word}"`} loading="lazy" decoding="async" />
                  <figcaption>{word}</figcaption>
                </figure>
              </li>
            ))}
          </ul>
        ) : (
          <div className="sb-tablewrap">
            <table className="sb-table">
              <caption className="sb-note">{count} kata terverifikasi</caption>
              <thead><tr><th scope="col">No</th><th scope="col">Kata</th><th scope="col">Status</th></tr></thead>
              <tbody>
                {VERIFIED_WORD_LIST.map((word, i) => (
                  <tr key={word}><td>{i + 1}</td><th scope="row">{word}</th><td>Terverifikasi SIBI · pose statis</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sb-note">Isyarat yang bergantung pada gerakan belum dapat dijamin; peragaan dan pengenalan saat ini berupa satu pose per kata.</p>
      </div>
    </div>
  );
}
