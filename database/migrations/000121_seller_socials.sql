-- The shop's social accounts on its page (owner, 2026-12-22, mockup QYEpA5EKA5b5BuHSmGPcxy
-- approved): only the account names, never a free link; each one shows only once filled in.
ALTER TABLE sellers.sellers
  ADD COLUMN instagram text COLLATE "C" CHECK (instagram IS NULL OR instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  ADD COLUMN facebook text COLLATE "C" CHECK (facebook IS NULL OR facebook ~ '^[A-Za-z0-9.]{5,80}$'),
  ADD COLUMN tiktok text COLLATE "C" CHECK (tiktok IS NULL OR tiktok ~ '^[A-Za-z0-9._]{2,24}$');
