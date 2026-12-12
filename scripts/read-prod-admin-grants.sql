-- Run against olga_connect_prod. Copy the grants_json value into the dev script.
SELECT COALESCE(jsonb_agg(to_jsonb(grant_row) ORDER BY grant_row.community_id), '[]'::jsonb) AS grants_json
FROM (
    SELECT g.community_id,
           CASE WHEN bool_or(g.expires_at IS NULL) THEN NULL ELSE max(g.expires_at) END AS expires_at
    FROM iam.admin_principal AS p
    JOIN iam.admin_community_access AS g USING (admin_principal_id)
    JOIN core.community AS c USING (community_id)
    WHERE current_database() = 'olga_connect_prod'
      AND p.identity_provider = 'ENTRA'
      AND p.provider_tenant_id = '9972baa6-9591-43d7-8b13-59da8e6f1a72'
      AND p.provider_subject_hash = encode(sha256(convert_to('12cb9c4b-2756-4084-9298-0ad4ebb0a06a', 'UTF8')), 'hex')
      AND p.status = 'ACTIVE'
      AND g.role_code = 'Olga.CommunityAdmin'
      AND g.status = 'ACTIVE'
      AND g.revoked_at IS NULL
      AND (g.expires_at IS NULL OR g.expires_at > now())
      AND c.status = 'ACTIVE'
    GROUP BY g.community_id
) AS grant_row;
