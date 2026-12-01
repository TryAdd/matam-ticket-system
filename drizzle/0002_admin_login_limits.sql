CREATE TABLE admin_login_limits (
  client_key TEXT PRIMARY KEY NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);

--> statement-breakpoint
CREATE INDEX admin_login_limits_expiry_idx ON admin_login_limits (expires_at);
