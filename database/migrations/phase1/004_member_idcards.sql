CREATE TABLE IF NOT EXISTS phase1_member_write_lock (
  lock_id INT PRIMARY KEY
) ENGINE=InnoDB;
INSERT IGNORE INTO phase1_member_write_lock VALUES (1);
