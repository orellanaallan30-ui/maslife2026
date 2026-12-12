import React from 'react';

// Ilustración de un frasco de suplemento con el nombre del producto en la etiqueta.
// Se usa mientras el producto no tiene foto: es un dibujo (no simula una foto real del
// envase), pero deja la tienda ordenada y reconocible. Cuando Rodrigo sube la foto,
// la foto reemplaza a la ilustración.

type Paleta = { tapa: string; frasco: string; etiqueta: string; texto: string };

const PALETAS: Array<{ re: RegExp; p: Paleta }> = [
  { re: /magnesio|hepta/i, p: { tapa: '#0B4F5C', frasco: '#F4FAF9', etiqueta: '#CFE8E4', texto: '#0B4F5C' } },
  { re: /omega/i, p: { tapa: '#B45309', frasco: '#FFF8EC', etiqueta: '#FDE7C2', texto: '#7C3A06' } },
  { re: /vitamina|vit\.? ?c/i, p: { tapa: '#E8731C', frasco: '#FFF6EE', etiqueta: '#FFD9B8', texto: '#9A3F07' } },
  { re: /melena|ashwa/i, p: { tapa: '#6B4F3A', frasco: '#FBF6F0', etiqueta: '#EADBC9', texto: '#4A3526' } },
  { re: /biotic|probi/i, p: { tapa: '#3F7D4E', frasco: '#F3FAF4', etiqueta: '#CFEBD6', texto: '#245533' } },
  { re: /root|raíz|raiz/i, p: { tapa: '#7A4B2A', frasco: '#FBF5EF', etiqueta: '#E8D3BF', texto: '#4E2E17' } },
];
const PALETA_BASE: Paleta = { tapa: '#0B4F5C', frasco: '#F7FBFA', etiqueta: '#E6F2F1', texto: '#0B4F5C' };

/** Nombre corto para la etiqueta: sin la marca ni los detalles después de "·". */
export function nombreEtiqueta(nombre: string): string[] {
  const corto = nombre.split('·')[0].trim();
  const palabras = corto.split(/\s+/);
  const lineas: string[] = [];
  let actual = '';
  for (const w of palabras) {
    if ((actual + ' ' + w).trim().length > 12 && actual) { lineas.push(actual); actual = w; } else actual = (actual + ' ' + w).trim();
  }
  if (actual) lineas.push(actual);
  return lineas.slice(0, 3);
}

export const Frasco: React.FC<{ nombre: string; className?: string; marca?: string }> = ({ nombre, className, marca = 'FNL' }) => {
  const p = PALETAS.find(x => x.re.test(nombre))?.p || PALETA_BASE;
  const lineas = nombreEtiqueta(nombre);
  // El texto se achica para que la palabra más larga quepa en la etiqueta (≈130 px útiles).
  const larga = Math.max(...lineas.map(l => l.length), 1);
  const fs = Math.min(23, Math.floor(130 / (larga * 0.56)));
  const paso = fs + 4;
  const y0 = 230 - ((lineas.length - 1) * paso) / 2;
  return (
    <svg viewBox="0 0 300 380" className={className} role="img" aria-label={nombre}>
      <ellipse cx="150" cy="360" rx="92" ry="10" fill="#0F172A" opacity="0.08" />
      <rect x="98" y="28" width="104" height="52" rx="12" fill={p.tapa} />
      <rect x="98" y="62" width="104" height="8" fill="#000" opacity="0.08" />
      <rect x="70" y="76" width="160" height="282" rx="34" fill={p.frasco} stroke="#0F172A" strokeOpacity="0.08" strokeWidth="3" />
      <rect x="80" y="96" width="9" height="230" rx="4.5" fill="#fff" opacity="0.6" />
      <rect x="70" y="150" width="160" height="150" fill={p.etiqueta} />
      <text x="150" y="178" textAnchor="middle" fontFamily="Manrope, system-ui, sans-serif" fontSize="13" fontWeight="800" letterSpacing="3" fill={p.texto} opacity="0.7">{marca}</text>
      {lineas.map((l, i) => (
        <text key={i} x="150" y={y0 + i * paso} textAnchor="middle" fontFamily="Montserrat, Arial, sans-serif" fontSize={fs} fontWeight="800" fill={p.texto}>{l}</text>
      ))}
      <g opacity="0.9">
        <rect x="214" y="318" width="46" height="20" rx="10" fill={p.tapa} transform="rotate(-18 237 328)" />
        <rect x="236" y="320" width="23" height="20" rx="10" fill="#fff" opacity="0.6" transform="rotate(-18 237 328)" />
      </g>
    </svg>
  );
};
