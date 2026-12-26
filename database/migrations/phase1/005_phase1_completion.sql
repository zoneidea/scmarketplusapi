-- Additive, repeatable migration for MariaDB 10.4+; run after 002-004.
ALTER TABLE phase1_audit
 ADD COLUMN IF NOT EXISTS before_encrypted MEDIUMTEXT NULL,
 ADD COLUMN IF NOT EXISTS after_encrypted MEDIUMTEXT NULL,
 ADD COLUMN IF NOT EXISTS method VARCHAR(8) NULL,
 ADD COLUMN IF NOT EXISTS route VARCHAR(96) NULL,
 ADD COLUMN IF NOT EXISTS channel VARCHAR(32) NULL,
 ADD COLUMN IF NOT EXISTS source_ip VARCHAR(45) NULL;
CREATE TABLE IF NOT EXISTS phase1_email_challenges (
 member_id INT PRIMARY KEY,
 email_hash BINARY(32) NOT NULL,
 token_hash BINARY(32) NOT NULL UNIQUE,
 expires_at DATETIME NOT NULL
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS phase1_rate_limits (
 bucket_hash BINARY(32) PRIMARY KEY,
 window_start DATETIME NOT NULL,
 attempts INT UNSIGNED NOT NULL,
 KEY expired_window (window_start)
) ENGINE=InnoDB;
