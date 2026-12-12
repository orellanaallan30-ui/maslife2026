-- ============================================================================
-- Tienda: calculadora de rentabilidad del panel admin.
-- - shop_settings.afecto_iva: la empresa declara IVA (los costos se guardan netos y
--   la ganancia descuenta el IVA de la venta). Se cambia desde el panel.
-- - shop_costos: historial de costos del proveedor, línea a línea, cargado desde
--   facturas o listas de precios (leídas por la IA y revisadas por Rodrigo).
--   Sin políticas RLS: solo la escribe y lee el servidor (service role).
-- ============================================================================

ALTER TABLE public.shop_settings
  ADD COLUMN IF NOT EXISTS afecto_iva boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.shop_costos (
  id                   uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at           timestamptz NOT NULL DEFAULT now(),
  product_id           uuid        REFERENCES public.shop_products(id) ON DELETE SET NULL,
  proveedor            text        NOT NULL DEFAULT '',
  documento            text        NOT NULL DEFAULT '',
  fecha                date,
  descripcion          text        NOT NULL,
  cantidad             numeric     NOT NULL CHECK (cantidad > 0),
  costo_unitario_neto  integer     NOT NULL CHECK (costo_unitario_neto > 0),
  costo_unitario_bruto integer     NOT NULL CHECK (costo_unitario_bruto > 0)
);
CREATE INDEX IF NOT EXISTS shop_costos_producto ON public.shop_costos (product_id, created_at DESC);
ALTER TABLE public.shop_costos ENABLE ROW LEVEL SECURITY;
