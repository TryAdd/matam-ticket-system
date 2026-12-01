CREATE TABLE questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt TEXT NOT NULL,
  kind TEXT NOT NULL,
  correct_answer TEXT NOT NULL,
  ends_at INTEGER NOT NULL,
  winner_ticket_id INTEGER REFERENCES tickets(id),
  won_at INTEGER
);
