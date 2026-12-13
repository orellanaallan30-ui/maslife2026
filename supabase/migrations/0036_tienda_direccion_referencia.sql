-- ============================================================================
-- Tienda: dirección de despacho más completa.
-- - referencia: nota para el repartidor (opcional).
-- - comuna_manual: la persona escribió su comuna porque no estaba en la lista.
-- - lat / lng: punto marcado en el mapa (opcional), para ubicar la casa.
-- Solo agrega columnas: los pedidos anteriores quedan igual.
-- ============================================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS referencia    text,
  ADD COLUMN IF NOT EXISTS comuna_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS lat           double precision,
  ADD COLUMN IF NOT EXISTS lng           double precision;
