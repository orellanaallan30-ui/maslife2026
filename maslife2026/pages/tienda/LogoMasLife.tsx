import React from 'react';

// Logo de la tienda basado en el logo oficial de Mas Life (cruz, figura con los brazos
// en alto, estetoscopio y corazón), con los mismos colores: dice "TIENDA Mas Life".
// En SVG se ve nítido en cualquier tamaño y pesa casi nada; la versión "clara" es
// para fondos oscuros.

const AZUL = '#1AAEE5';
const NARANJA = '#F5A21B';

export const LogoMasLife: React.FC<{ alto?: number; claro?: boolean; className?: string }> = ({ alto = 40, claro = false, className }) => {
  const azul = claro ? '#FFFFFF' : AZUL;
  return (
    <svg viewBox="0 0 430 120" height={alto} width={(alto * 430) / 120} className={className} role="img" aria-label="Mas Life Tienda">
      {/* Cruz */}
      <rect x="6" y="52" width="40" height="13" rx="3.5" fill={azul} />
      <rect x="19.5" y="38.5" width="13" height="40" rx="3.5" fill={azul} />
      {/* Figura: anillo naranja, cabeza azul, brazos en alto */}
      <path d="M82 42 A16 16 0 1 1 100 42" fill="none" stroke={NARANJA} strokeWidth="7" strokeLinecap="round" />
      <circle cx="91" cy="28" r="8" fill={azul} />
      <path d="M88 60 C80 50 66 40 56 30" fill="none" stroke={azul} strokeWidth="6.5" strokeLinecap="round" />
      <path d="M94 60 C104 50 116 40 128 30" fill="none" stroke={NARANJA} strokeWidth="6.5" strokeLinecap="round" />
      <path d="M85 56 L89 112 L91 56 Z" fill={azul} />
      <path d="M91 56 L91 112 L97 56 Z" fill={NARANJA} />
      {/* Estetoscopio */}
      <path d="M62 84 C64 104 84 112 102 110 C114 109 124 104 130 96" fill="none" stroke={azul} strokeWidth="4" strokeLinecap="round" />
      <circle cx="62" cy="80" r="5.5" fill="none" stroke={azul} strokeWidth="3.5" />
      {/* Texto */}
      <text x="150" y="44" fontFamily="Manrope, system-ui, sans-serif" fontSize="19" fontWeight="800" letterSpacing="7" fill={NARANJA}>TIENDA</text>
      <text x="146" y="100" fontFamily="Fraunces, Georgia, serif" fontSize="60" fontWeight="600" fill={azul}>Mas Life</text>
      {/* Corazón */}
      <path d="M400 38 C400 30 390 28 387 35 C384 28 374 30 374 38 C374 46 387 53 387 53 C387 53 400 46 400 38 Z" fill={NARANJA} />
    </svg>
  );
};
