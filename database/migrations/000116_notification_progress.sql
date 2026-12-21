-- Keep successful notification channels when another provider fails on the same event.
ALTER TABLE platform.outbox_events
  ADD COLUMN notification_progress jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(notification_progress) = 'object');
