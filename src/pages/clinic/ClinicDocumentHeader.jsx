// Shared letterhead used by the clinic's printable documents.
export default function ClinicDocumentHeader() {
  return <header style={{ display: 'flex', gap: 14, alignItems: 'flex-start', color: '#1e2a78', fontFamily: 'Arial, sans-serif' }}>
    <svg width="50" height="50" viewBox="0 0 100 100" aria-hidden="true" style={{ flexShrink: 0 }}>
      <rect x="40" y="20" width="20" height="60" fill="#d42a3a" /><rect x="20" y="40" width="60" height="20" fill="#d42a3a" />
      <path d="M10 80 Q 50 60 90 80" stroke="#1e2a78" strokeWidth="8" fill="none" strokeLinecap="round" />
    </svg>
    <div style={{ flex: 1, minWidth: 0 }}>
      <h1 style={{ fontFamily: 'Georgia, serif', fontSize: '24pt', lineHeight: 1, fontWeight: 700 }}>METRO DENTAL CLINIC</h1>
      <p style={{ fontSize: '10pt', fontStyle: 'italic', color: '#555', margin: '3px 0 10px' }}>(Dental Implant &amp; Root Canal Treatment Centre)</p>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', gap: 10, alignItems: 'center', fontSize: '8pt', lineHeight: 1.3 }}>
        <div><strong>MYLAPORE</strong><p>No. 127, Kutchery Road, Chennai - 04.</p><p>Near E-1 Mylapore Police Station, Bus Stop</p><strong>☎ 91766 24722</strong></div>
        <div style={{ border: '2px solid #1e2a78', borderRadius: '50%', width: 70, height: 70, display: 'grid', placeItems: 'center', textAlign: 'center', fontSize: '7pt', fontWeight: 700 }}>22 Years of<br />Dental Service</div>
        <div style={{ textAlign: 'right' }}><strong>KODAMBAKKAM</strong><p>A-2, Metro Flats, No. 16/8, Vellalar Street,</p><p>Chennai - 24. (Near Best Hospital)</p><strong>☎ 91768 24722</strong></div>
      </div>
    </div>
  </header>
}
