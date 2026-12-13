-- ============================================================================
-- 0037 — Packs con stock según sus componentes
-- Un pack no tiene stock propio: su stock es el menor de sus componentes
-- (dividido por la cantidad que lleva de cada uno). Al venderse un pack se
-- descuentan los componentes, y cualquier cambio de stock de un componente
-- recalcula sus packs (agotado ↔ publicado con el mismo umbral de la tienda).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.shop_pack_items (
  pack_sku       text    NOT NULL REFERENCES public.shop_products(sku) ON UPDATE CASCADE ON DELETE CASCADE,
  componente_sku text    NOT NULL REFERENCES public.shop_products(sku) ON UPDATE CASCADE ON DELETE RESTRICT,
  cantidad       integer NOT NULL DEFAULT 1 CHECK (cantidad BETWEEN 1 AND 10),
  PRIMARY KEY (pack_sku, componente_sku),
  CHECK (pack_sku <> componente_sku)
);
ALTER TABLE public.shop_pack_items ENABLE ROW LEVEL SECURITY; -- sin políticas: solo el servidor
REVOKE ALL ON public.shop_pack_items FROM anon, authenticated;

-- Recalcula el stock y el estado de los packs (todos o los que contienen p_sku).
CREATE OR REPLACE FUNCTION public.shop_recalcular_packs(p_sku text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  umbral integer;
BEGIN
  SELECT coalesce(umbral_stock, 5) INTO umbral FROM public.shop_settings WHERE id;
  UPDATE public.shop_products p
     SET stock = c.disponible,
         estado = CASE
           WHEN p.estado = 'publicado' AND c.disponible < coalesce(umbral, 5) THEN 'agotado'
           WHEN p.estado = 'agotado'   AND c.disponible >= coalesce(umbral, 5) THEN 'publicado'
           ELSE p.estado END,
         updated_at = now()
    FROM (SELECT i.pack_sku, min(floor(coalesce(cp.stock, 0)::numeric / i.cantidad))::integer AS disponible
            FROM public.shop_pack_items i
            JOIN public.shop_products cp ON cp.sku = i.componente_sku
           WHERE p_sku IS NULL OR i.pack_sku IN (SELECT pack_sku FROM public.shop_pack_items WHERE componente_sku = p_sku)
           GROUP BY i.pack_sku) c
   WHERE p.sku = c.pack_sku
     AND (p.stock IS DISTINCT FROM c.disponible OR p.estado IN ('publicado', 'agotado'));
END;
$$;
REVOKE ALL ON FUNCTION public.shop_recalcular_packs(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_recalcular_packs(text) TO service_role;

-- Cambia el stock de un componente → se recalculan sus packs.
CREATE OR REPLACE FUNCTION public.shop_packs_tras_stock()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.shop_pack_items WHERE componente_sku = NEW.sku) THEN
    PERFORM public.shop_recalcular_packs(NEW.sku);
  END IF;
  RETURN NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.shop_packs_tras_stock() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS shop_packs_tras_stock ON public.shop_products;
CREATE TRIGGER shop_packs_tras_stock
  AFTER UPDATE OF stock ON public.shop_products
  FOR EACH ROW
  WHEN (OLD.stock IS DISTINCT FROM NEW.stock AND pg_trigger_depth() < 1)
  EXECUTE FUNCTION public.shop_packs_tras_stock();

-- Venta pagada: descuenta productos sueltos y, por cada pack, sus componentes.
CREATE OR REPLACE FUNCTION public.shop_descontar_stock(p_order uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  umbral integer;
BEGIN
  UPDATE public.orders
     SET stock_descontado_at = now()
   WHERE id = p_order AND tipo = 'tienda' AND status = 'pagado' AND stock_descontado_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  SELECT umbral_stock INTO umbral FROM public.shop_settings WHERE id;

  UPDATE public.shop_products p
     SET stock = greatest(p.stock - d.cantidad, 0),
         estado = CASE WHEN p.estado = 'publicado' AND p.stock - d.cantidad < coalesce(umbral, 5)
                       THEN 'agotado' ELSE p.estado END,
         updated_at = now()
    FROM (
      SELECT x.sku, sum(x.cantidad)::integer AS cantidad FROM (
        -- productos sueltos (lo que no es pack)
        SELECT pr.sku, oi.cantidad
          FROM public.order_items oi JOIN public.shop_products pr ON pr.id = oi.product_id
         WHERE oi.order_id = p_order
           AND NOT EXISTS (SELECT 1 FROM public.shop_pack_items k WHERE k.pack_sku = pr.sku)
        UNION ALL
        -- componentes de cada pack vendido
        SELECT k.componente_sku, oi.cantidad * k.cantidad
          FROM public.order_items oi
          JOIN public.shop_products pr ON pr.id = oi.product_id
          JOIN public.shop_pack_items k ON k.pack_sku = pr.sku
         WHERE oi.order_id = p_order
      ) x GROUP BY x.sku
    ) d
   WHERE p.sku = d.sku AND p.origen = 'propio';

  -- Los packs quedan con el stock que permiten sus componentes.
  PERFORM public.shop_recalcular_packs(NULL);

  UPDATE public.orders o
     SET despacho_estado = 'por_despachar'
   WHERE o.id = p_order AND EXISTS (
     SELECT 1 FROM public.order_items i JOIN public.shop_products p ON p.id = i.product_id
      WHERE i.order_id = p_order AND p.origen = 'propio');

  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.shop_descontar_stock(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.shop_descontar_stock(uuid) TO service_role;

-- Composición de los packs actuales (solo los que existen en la tabla).
INSERT INTO public.shop_pack_items (pack_sku, componente_sku, cantidad)
SELECT v.pack, v.comp, v.cant
  FROM (VALUES
    ('MLP-PACK-ENFOQUE',  'MLP-NFL-MELENA',   1),
    ('MLP-PACK-ENFOQUE',  'MLP-NFL-MGCIT',    1),
    ('MLP-PACK-DESCANSO', 'MLP-NFL-MELASH',   1),
    ('MLP-PACK-DESCANSO', 'MLP-NFL-MGBIS',    1),
    ('MLP-PACK-RECUP',    'MLP-NFL-MGTRIPLE', 1),
    ('MLP-PACK-RECUP',    'MLP-NFL-OMEGA150', 1),
    ('MLP-PACK-DEFENSAS', 'MLP-NFL-VITC',     1),
    ('MLP-PACK-DEFENSAS', 'MLP-NFL-OREGANO',  1),
    ('MLP-PACK-MGCIT2',   'MLP-NFL-MGCIT',    2)
  ) AS v(pack, comp, cant)
 WHERE EXISTS (SELECT 1 FROM public.shop_products WHERE sku = v.pack)
   AND EXISTS (SELECT 1 FROM public.shop_products WHERE sku = v.comp)
ON CONFLICT DO NOTHING;

SELECT public.shop_recalcular_packs(NULL);
