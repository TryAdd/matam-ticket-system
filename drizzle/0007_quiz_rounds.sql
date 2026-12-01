CREATE TABLE quiz_rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  questions TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  winner_ticket_id INTEGER REFERENCES tickets(id)
);
--> statement-breakpoint
CREATE TABLE quiz_progress (
  round_id INTEGER NOT NULL REFERENCES quiz_rounds(id),
  ticket_id INTEGER NOT NULL REFERENCES tickets(id),
  correct_count INTEGER NOT NULL,
  PRIMARY KEY (round_id, ticket_id)
);
