-- ============================================================================
-- 0038 — Cierre de funciones y permisos expuestos (revisor de seguridad Supabase)
-- Todo es compatible con la app actual: no cambia lo que ve ni hace ningún
-- usuario legítimo. El retiro de las políticas abiertas de consentimientos va
-- aparte (0039), después de publicar el cliente que usa las funciones nuevas.
-- ============================================================================

-- 1) auto_confirm_new_user: el registro de profesionales la llama sin sesión
--    justo después de signUp. Ahora solo confirma cuentas creadas hace menos
--    de 15 minutos: ya no sirve para confirmar cuentas antiguas sin verificar.
CREATE OR REPLACE FUNCTION public.auto_confirm_new_user(user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE auth.users
     SET email_confirmed_at = now(),
         updated_at = now()
   WHERE id = user_id
     AND email_confirmed_at IS NULL
     AND created_at > now() - interval '15 minutes';
END;
$$;
REVOKE ALL ON FUNCTION public.auto_confirm_new_user(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.auto_confirm_new_user(uuid) TO anon, authenticated;

-- 2) Funciones internas: solo las usan otras funciones o pg_cron (que corren
--    como dueño), nunca la app. Se quitan de la API pública.
REVOKE ALL ON FUNCTION public.pause_expired_trials() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.notify_pro_of_routine(uuid, text, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.routine_patient_discharged(uuid) FROM public, anon, authenticated;

-- 3) Consentimiento informado: el paciente lo lee y lo firma por su enlace
--    (/consent/<id>) a través de estas funciones, que solo tocan ESE registro.
CREATE OR REPLACE FUNCTION public.get_consent_public(p_id uuid)
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT json_build_object(
    'id', c.id, 'patient_id', c.patient_id, 'patient_name', c.patient_name,
    'professional_id', c.professional_id, 'template_version', c.template_version,
    'sent_at', c.sent_at, 'expires_at', c.expires_at, 'status', c.status,
    'accepted_at', c.accepted_at, 'consent_text', c.consent_text,
    'verification_code', c.verification_code)
    FROM public.informed_consents c
   WHERE c.id = p_id
     AND ((c.status = 'PENDING' AND c.expires_at > now())
       OR (c.status IN ('ACCEPTED', 'REJECTED') AND c.accepted_at > now() - interval '2 hours'));
$$;
REVOKE ALL ON FUNCTION public.get_consent_public(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.get_consent_public(uuid) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.accept_consent_public(p_id uuid, p_ip text, p_device text, p_signature text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_ip inet;
BEGIN
  IF p_signature IS NULL OR length(p_signature) < 50 OR length(p_signature) > 2000000 THEN
    RETURN false;
  END IF;
  BEGIN v_ip := nullif(trim(p_ip), '')::inet; EXCEPTION WHEN others THEN v_ip := NULL; END;
  UPDATE public.informed_consents
     SET status = 'ACCEPTED', accepted_at = now(), checkbox_checked = true,
         ip_address = v_ip,
         device_info = left(coalesce(p_device, ''), 200),
         patient_signature_b64 = p_signature
   WHERE id = p_id AND status = 'PENDING' AND expires_at > now();
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.accept_consent_public(uuid, text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.accept_consent_public(uuid, text, text, text) TO anon, authenticated;

-- 4) search_path fijo en el guardián del historial SOAP.
ALTER FUNCTION public.soap_versions_guard() SET search_path = public, pg_temp;

-- 5) Tablas sin ninguna política para visitantes anónimos: RLS ya les devuelve
--    cero filas; además se les quita el permiso (y dejan de verse en GraphQL).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'box_assignments','boxes','center_audit','center_cash_closings','center_members','center_payments','centers',
    'feedback','order_items','orders','patient_access_tokens','pro_notifications',
    'routine_completions','routine_evidence','routine_messages','routine_sessions',
    'shop_costos','shop_customers','shop_products','shop_settings','shop_pack_items',
    'soap_versions','study_progress','study_users','webhook_events']
  LOOP
    IF to_regclass('public.' || t) IS NOT NULL THEN
      EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    END IF;
  END LOOP;
END $$;
-- Solo pueden insertar (aceptación de consentimiento y registro a charlas).
REVOKE SELECT, UPDATE, DELETE ON public.audit_logs FROM anon;
REVOKE SELECT, UPDATE, DELETE ON public.charla_registrations FROM anon;

-- 6) La app usa la API REST, no GraphQL: se apaga el endpoint GraphQL.
DROP EXTENSION IF EXISTS pg_graphql;
