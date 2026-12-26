CREATE TABLE IF NOT EXISTS phase1_verified_emails (
  member_id INT PRIMARY KEY,
  email_hash BINARY(32) NOT NULL UNIQUE,
  verified_at DATETIME NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS phase1_credentials (
  member_id INT PRIMARY KEY,
  password_hash VARCHAR(255) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS phase1_reset_challenges (
  member_id INT PRIMARY KEY,
  token_hash BINARY(32) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL
) ENGINE=InnoDB;
