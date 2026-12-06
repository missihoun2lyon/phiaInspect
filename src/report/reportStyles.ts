/** Feuille de style du rapport, reprise du prototype et réglée pour l'impression A4. */
export const REPORT_CSS = `
:root{--navy-900:#17147A;--navy-800:#1C1894;--blue-600:#3836C2;--sky-100:#EAEAFB;--muted:#5A5B79;--line:#DADBEA;
  --green:#1B8A57;--orange:#D98A06;--red:#C62828}
@page{size:A4;margin:16mm 14mm 22mm}
*{box-sizing:border-box}
html,body{margin:0;background:#fff}
body{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif;color:#111C2D;font-size:10.5pt;line-height:1.45;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1,h2,h3,p{margin:0}
.nw{white-space:nowrap}
.rp-cover{min-height:245mm;display:flex;flex-direction:column;break-after:page;page-break-after:always}
.rp-top{display:flex;justify-content:space-between;gap:20px;align-items:flex-start}
.rp-logo img{height:64px;display:block}
.rp-logo small{display:block;font-size:9pt;color:var(--muted);margin-top:4px}
.rp-to{text-align:right;font-size:10pt}
.rp-refs{margin-top:22px;font-size:10pt}
.rp-title{margin-top:60mm;border-left:8px solid var(--navy-900);padding-left:22px}
.rp-title h1{font-size:28pt;line-height:1.12;color:var(--navy-900)}
.rp-title p{font-size:13pt;color:var(--muted);margin-top:10px}
.rp-meta{margin-top:auto;display:grid;grid-template-columns:1fr 1fr;gap:0 30px}
.rp-meta div{padding:8px 0;border-top:1px solid var(--line)}
.rp-meta dt{font-size:9pt;color:var(--muted)}
.rp-meta dd{margin:0;font-weight:600;font-size:11pt}
.rp-stamp{margin-top:18px;border:1.5px solid var(--orange);color:#8A4B00;background:#FFF8EA;padding:8px 12px;border-radius:6px;font-size:10pt;font-weight:600}
.rp-legal{margin-top:16px;font-size:8pt;color:var(--muted);border-top:1px solid var(--line);padding-top:8px}
.rp-section{break-before:page;page-break-before:always}
.rp-section.flow{break-before:auto;page-break-before:auto;margin-top:9mm}
.rp-section > h2{font-size:14pt;color:var(--navy-900);padding-bottom:6px;border-bottom:2.5px solid var(--navy-900);margin-bottom:12px;break-after:avoid}
.rp-section > h2 span{color:var(--blue-600);margin-right:8px}
.rp-section h3{font-size:11pt;color:var(--navy-800);margin:14px 0 6px;break-after:avoid}
.rp-section p{margin:0 0 8px;white-space:pre-line}
.rp-terms{columns:2;column-gap:28px;font-size:9.5pt}
.rp-termfig{margin:6px 0 10px;text-align:center;break-inside:avoid}
.rp-termfig img{max-width:100%;max-height:100mm;object-fit:contain}
.rp-termfig + .rp-terms{break-inside:avoid}
.rp-t{width:100%;border-collapse:collapse;font-size:8.6pt;margin:6px 0 10px}
.rp-t thead{display:table-header-group}
.rp-t tr{break-inside:avoid;page-break-inside:avoid}
.rp-t th{background:var(--navy-900);color:#fff;text-align:left;padding:5px 6px;font-weight:600}
.rp-t td{padding:5px 6px;border-bottom:1px solid #D9E1EC;vertical-align:top}
.rp-t tr:nth-child(even) td{background:#F6F9FC}
.rp-t .num{text-align:right}
.rp-t .ctr{text-align:center}
.rp-t .fam td{background:var(--sky-100);font-weight:700;color:var(--navy-900)}
.rp-sev{display:inline-block;padding:1px 7px;border-radius:4px;font-weight:700;color:#fff;white-space:nowrap}
.rp-sev.vert{background:var(--green)}.rp-sev.orange{background:var(--orange)}.rp-sev.rouge{background:var(--red)}.rp-sev.aq{background:#7C8AA0}
.rp-kv{display:grid;grid-template-columns:160px 1fr;margin:0}
.rp-kv > *{padding:5px 8px;border-bottom:1px solid #D9E1EC;margin:0}
.rp-kv dt{color:var(--muted)}
.rp-kv dd{font-weight:600}
.rp-small{font-size:8.6pt;color:var(--muted)}
.rp-concl{border:1.5px solid var(--navy-900);border-radius:4px;padding:12px 14px;min-height:100px;break-inside:avoid}
.rp-draft{border:1.5px dashed var(--orange);background:#FFF8EA;color:#8A4B00;padding:8px 12px;border-radius:4px;font-weight:600;margin-bottom:10px}
.rp-sign{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:22px;break-inside:avoid}
.rp-sign div{border-top:1px solid #111C2D;padding-top:6px;min-height:60px}
.rp-photos{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.rp-photos figure{margin:0;border:1px solid #D9E1EC;border-radius:4px;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
.rp-photos img{width:100%;height:62mm;object-fit:cover;display:block;background:#EEF2F7}
.rp-photos figcaption{padding:6px 8px;font-size:8.6pt}
`;
