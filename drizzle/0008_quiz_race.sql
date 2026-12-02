ALTER TABLE quiz_rounds ADD COLUMN winner_limit INTEGER;
--> statement-breakpoint
ALTER TABLE quiz_progress ADD COLUMN advanced_at INTEGER;
--> statement-breakpoint
CREATE TABLE quiz_race_winners (
  round_id INTEGER NOT NULL REFERENCES quiz_rounds(id),
  ticket_id INTEGER NOT NULL REFERENCES tickets(id),
  place INTEGER NOT NULL,
  PRIMARY KEY (round_id, ticket_id),
  UNIQUE (round_id, place)
);
