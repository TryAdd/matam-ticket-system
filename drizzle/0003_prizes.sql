CREATE TABLE prizes (
  ticket_id INTEGER PRIMARY KEY REFERENCES tickets(id),
  barcode TEXT NOT NULL UNIQUE,
  redeemed_at INTEGER
);
--> statement-breakpoint
CREATE INDEX tickets_session ON tickets(request_id, issued_at);
