-- La resolución SEREMI deja de ser obligatoria para publicar suplementos
-- (decisión de Rodrigo; el código ya no la exige en puedePublicar).
alter table public.shop_products drop constraint if exists shop_products_suplemento_resolucion;
