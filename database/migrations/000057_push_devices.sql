-- Phone notifications (Expo push service). Each token belongs to the sign-in (session family)
-- that registered it: signing out on that phone, revoking it from another device, or its expiry
-- stops that phone's notifications. A token moves to whoever signs in last on the phone.
CREATE TABLE identity.push_devices (
  token text COLLATE "C" PRIMARY KEY
    CHECK (token ~ '^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  user_id uuid NOT NULL,
  session_family_id uuid NOT NULL,
  platform text COLLATE "C" NOT NULL CHECK (platform IN ('ios', 'android')),
  locale text COLLATE "C" NOT NULL CHECK (locale IN ('fr', 'ar', 'en')),
  registered_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (session_family_id, user_id)
    REFERENCES identity.session_families (id, user_id) ON DELETE CASCADE
);
CREATE INDEX push_devices_user_idx ON identity.push_devices (user_id);
CREATE INDEX push_devices_family_idx ON identity.push_devices (session_family_id);
