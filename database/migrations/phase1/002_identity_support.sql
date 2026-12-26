CREATE TABLE IF NOT EXISTS phase1_sessions (
  token_hash BINARY(32) PRIMARY KEY,
  actor_kind ENUM('member','system') NOT NULL,
  actor_id INT NOT NULL,
  expires_at DATETIME NOT NULL,
  UNIQUE KEY actor_session (actor_kind, actor_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS phase1_audit (
  event_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id CHAR(36) NOT NULL,
  action VARCHAR(32) NOT NULL,
  actor_kind ENUM('member','system','anonymous') NOT NULL,
  actor_id INT NULL,
  outcome ENUM('applied','denied','failed') NOT NULL,
  created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  KEY request_event (request_id)
) ENGINE=InnoDB;
