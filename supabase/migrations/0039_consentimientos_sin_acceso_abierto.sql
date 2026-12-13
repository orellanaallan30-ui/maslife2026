-- ============================================================================
-- 0039 — Consentimientos: sin lectura ni firma abierta para anónimos
-- Antes cualquier visitante podía listar los consentimientos pendientes y
-- marcarlos como aceptados. Ahora el paciente solo accede al suyo por su
-- enlace, vía get_consent_public / accept_consent_public (0038).
-- Aplicar DESPUÉS de publicar el cliente que usa esas funciones.
-- ============================================================================

DROP POLICY IF EXISTS consent_patient_read   ON public.informed_consents;
DROP POLICY IF EXISTS consent_patient_accept ON public.informed_consents;
REVOKE ALL ON public.informed_consents FROM anon;
