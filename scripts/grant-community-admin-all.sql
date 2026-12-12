-- Run in the intended environment. Rerun after adding a community.
BEGIN;

DO $grant$
DECLARE
    entra_tenant_id constant text := '9972baa6-9591-43d7-8b13-59da8e6f1a72';
    -- Verified Entra object ID for sreedharan@ol-ga.com.
    entra_object_id constant text := '12cb9c4b-2756-4084-9298-0ad4ebb0a06a';
    subject_hash constant text := encode(sha256(convert_to(entra_object_id, 'UTF8')), 'hex');
    principal_id text;
    principal_status text;
    grant_count integer;
BEGIN
    IF current_database() NOT IN ('olga_connect_dev', 'olga_connect_prod') THEN
        RAISE EXCEPTION 'Connect to olga_connect_dev or olga_connect_prod';
    END IF;

    INSERT INTO iam.admin_principal (
        admin_principal_id, identity_provider, provider_tenant_id, provider_subject_hash, display_name, status
    ) VALUES (
        'adm_' || replace(gen_random_uuid()::text, '-', ''),
        'ENTRA', entra_tenant_id, subject_hash, 'Ol-ga Technologies', 'ACTIVE'
    ) ON CONFLICT (identity_provider, provider_tenant_id, provider_subject_hash) DO NOTHING;

    SELECT p.admin_principal_id, p.status INTO STRICT principal_id, principal_status
    FROM iam.admin_principal AS p
    WHERE p.identity_provider = 'ENTRA' AND p.provider_tenant_id = entra_tenant_id
      AND p.provider_subject_hash = subject_hash
    FOR UPDATE;

    IF principal_status <> 'ACTIVE' THEN
        RAISE EXCEPTION 'The existing admin principal is inactive';
    END IF;

    INSERT INTO iam.admin_community_access (
        admin_principal_id, community_id, role_code, status, granted_at
    )
    SELECT principal_id, c.community_id, 'Olga.CommunityAdmin', 'ACTIVE', now()
    FROM core.community AS c
    WHERE c.status = 'ACTIVE' AND NOT EXISTS (
        SELECT 1 FROM iam.admin_community_access AS g
        WHERE g.admin_principal_id = principal_id AND g.community_id = c.community_id
          AND g.role_code = 'Olga.CommunityAdmin' AND g.status = 'ACTIVE' AND g.revoked_at IS NULL
          AND (g.expires_at IS NULL OR g.expires_at > now())
    );

    GET DIAGNOSTICS grant_count = ROW_COUNT;
    RAISE NOTICE '%: added % community grants for sreedharan@ol-ga.com', current_database(), grant_count;
END;
$grant$;

COMMIT;
