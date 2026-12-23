-- Every seller account has a client space (owner, 2026-12-23): shops opened before 2026-12-21
-- had only their seller space, so the app offered no « Boutique » for them. Same grant as a new
-- shop gets at sign-up; an account that already has a client space keeps it.
INSERT INTO identity.user_role_assignments
  (user_id, role_id, actor_type, scope_type, granted_reason)
SELECT DISTINCT seller.user_id, role.id, role.actor_type, role.assignment_scope_type,
  'Client space for an existing seller account'
FROM identity.user_role_assignments AS seller
JOIN identity.roles AS seller_role ON seller_role.id = seller.role_id
  AND seller_role.code = 'SELLER_OWNER'
JOIN identity.users AS account ON account.id = seller.user_id AND account.status = 'ACTIVE'
CROSS JOIN identity.roles AS role
WHERE seller.revoked_at IS NULL
  AND role.code = 'CUSTOMER' AND role.status = 'ACTIVE' AND role.is_system
  AND NOT EXISTS (
    SELECT 1 FROM identity.user_role_assignments AS client
    WHERE client.user_id = seller.user_id AND client.actor_type = 'customer')
ON CONFLICT DO NOTHING;
