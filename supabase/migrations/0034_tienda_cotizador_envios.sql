-- ============================================================================
-- Tienda: cotizador de envíos del panel admin (salida desde Ovalle).
-- - shop_settings.tarifas_envio: tabla Starken / Blue Express por zona y tramo de
--   peso que Rodrigo copia de sus cotizadores web. La valida el servidor
--   (api/_lib/envioCotizador.ts). Solo para calcular costos y márgenes: no cambia
--   lo que paga el cliente (eso sigue en tarifas_region).
-- - shop_products.peso_gramos: peso de una unidad, para elegir el tramo.
-- ============================================================================

ALTER TABLE public.shop_settings
  ADD COLUMN IF NOT EXISTS tarifas_envio jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.shop_products
  ADD COLUMN IF NOT EXISTS peso_gramos integer CHECK (peso_gramos IS NULL OR (peso_gramos > 0 AND peso_gramos <= 30000));
