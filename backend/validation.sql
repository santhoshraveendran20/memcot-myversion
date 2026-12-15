-- MemCOT validation: ad hoc roster runs, their results, and the catalog settings the engine reads.
-- Run after memcot.sql and business_setup.sql. Safe to run again.

USE memcot;

-- ==================== Catalog columns the engine needs (added only if missing) ====================

-- GPO file field that holds each source's own ID (e.g. HIBCC -> hin).
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_sources ADD COLUMN file_field VARCHAR(30) NULL AFTER table_name', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_sources' AND column_name = 'file_field');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- required = every row needs it; id = every row needs at least one of these.
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_file_fields ADD COLUMN requirement ENUM(''optional'', ''required'', ''id'') NOT NULL DEFAULT ''optional''', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_file_fields' AND column_name = 'requirement');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Clean-up applied to the value before checks.
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_file_fields ADD COLUMN cleanup ENUM(''trim'', ''upper'', ''zip5'', ''date'', ''none'') NOT NULL DEFAULT ''trim''', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_file_fields' AND column_name = 'cleanup');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Other column names a GPO file may use for the field (comma separated), for automatic mapping.
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_file_fields ADD COLUMN headers VARCHAR(300) NULL', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_file_fields' AND column_name = 'headers');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- The data source a Class of Trade value comes from (NULL = the GPO file).
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_cot_values ADD COLUMN source_key VARCHAR(20) NULL', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_cot_values' AND column_name = 'source_key');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- Which source wins when two values are tied for most common (1 = first).
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_cot_values ADD COLUMN tie_rank INT NULL', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_cot_values' AND column_name = 'tie_rank');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- MemCOT fields added from Business setup (is_custom = 1). A removed field gets is_active = 0, so older batches still export it.
SET @sql = (SELECT IF(COUNT(*) = 0, 'ALTER TABLE bs_file_fields
    ADD COLUMN is_custom TINYINT(1) NOT NULL DEFAULT 0 AFTER headers,
    ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER is_custom,
    ADD COLUMN created_by VARCHAR(255) NULL AFTER is_active,
    ADD COLUMN created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER created_by,
    ADD COLUMN updated_by VARCHAR(255) NULL AFTER created_at,
    ADD COLUMN updated_at DATETIME NULL ON UPDATE CURRENT_TIMESTAMP AFTER updated_by', 'DO 0')
            FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'bs_file_fields' AND column_name = 'is_custom');
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ==================== Catalog data ====================

UPDATE bs_sources SET file_field = CASE source_key WHEN 'hin' THEN 'hin' WHEN 'dea' THEN 'dea' WHEN 'b340' THEN 'b340' WHEN 'rodb' THEN 'cid' END
WHERE source_key IN ('hin', 'dea', 'b340', 'rodb');

UPDATE bs_sources SET table_name = 'MN_MEMBER', description = 'Model N members (MN_MEMBER) with their HIN and DEA (MN_ORGANIZATION_ID) and eligibility'
WHERE source_key = 'rodb';

INSERT IGNORE INTO bs_source_fields (source_key, field_key, label, db_column, sort_order) VALUES
  ('rodb', 'hin', 'HIN', NULL, 9),
  ('rodb', 'dea', 'DEA number', NULL, 10),
  ('rodb', 'start', 'Eligible from', NULL, 11),
  ('rodb', 'end', 'Eligible to', NULL, 12);

UPDATE bs_source_fields SET db_column = CASE field_key
    WHEN 'id' THEN 'MEMBER_NAME' WHEN 'name' THEN 'MEMBER_GRP_NAME' WHEN 'hin' THEN 'MN_ORGANIZATION_ID.HIN'
    WHEN 'dea' THEN 'MN_ORGANIZATION_ID.DEA' WHEN 'start' THEN 'MN_CF_ELIGIBLE_CUSTOMER.START_DATE'
    WHEN 'end' THEN 'MN_CF_ELIGIBLE_CUSTOMER.END_DATE' WHEN 'status' THEN 'MN_CF_ELIGIBLE_CUSTOMER (dates)' END
WHERE source_key = 'rodb';

INSERT IGNORE INTO bs_file_fields (field_key, label, sort_order) VALUES
  ('gp', 'Grandparent ID', 24),
  ('gpn', 'Grandparent name', 25),
  ('description', 'Description', 26),
  ('comments', 'Comments', 27);

UPDATE bs_file_fields SET
  requirement = CASE WHEN field_key IN ('name', 'street', 'city', 'state', 'zip') THEN 'required'
                     WHEN field_key IN ('hin', 'dea', 'b340') THEN 'id' ELSE 'optional' END,
  cleanup = CASE WHEN field_key IN ('zip', 'st_zip') THEN 'zip5'
                 WHEN field_key IN ('start', 'end') THEN 'date'
                 WHEN field_key IN ('hin', 'dea', 'b340', 'state', 'st_state') THEN 'upper' ELSE 'trim' END,
  headers = CASE field_key
    WHEN 'cid' THEN 'Child,Customer Number,Customer No,Member ID'
    WHEN 'hin' THEN 'HIN Number,HIN ID'
    WHEN 'dea' THEN 'DEA,DEA No,DEA ID'
    WHEN 'b340' THEN 'HRSA,340B,340B Number,HRSA ID'
    WHEN 'name' THEN 'Name,Account Name,Member Name,Facility Name'
    WHEN 'street' THEN 'Address,Address 1,Address Line 1,Street Address'
    WHEN 'zip' THEN 'Postal Code,Zip,Zip Code,Postcode'
    WHEN 'st_street' THEN 'Sold To Street,Sold To Address'
    WHEN 'st_city' THEN 'Sold To City'
    WHEN 'st_state' THEN 'Sold To State'
    WHEN 'st_zip' THEN 'Sold To Postal Code,Sold To Zip'
    WHEN 'cot' THEN 'COT'
    WHEN 'phone' THEN 'Primary Telephone,Telephone,Phone Number'
    WHEN 'gln' THEN 'GLN Number'
    WHEN 'start' THEN 'Start Date,Effective Date'
    WHEN 'end' THEN 'End Date,Expiration Date'
    WHEN 'pid' THEN 'Parent,Parent Customer ID'
    WHEN 'flag' THEN 'Parent Flag'
    WHEN 'gp' THEN 'GParent,Grand Parent'
    WHEN 'gpn' THEN 'Grand Parent Name'
    ELSE headers END
WHERE field_key IN ('cid', 'hin', 'dea', 'b340', 'name', 'street', 'city', 'state', 'zip', 'st_street', 'st_city', 'st_state', 'st_zip',
                    'cot', 'phone', 'gln', 'start', 'end', 'pid', 'flag', 'gp', 'gpn');

UPDATE bs_cot_values SET
  source_key = CASE value_key WHEN 'hibcc' THEN 'hin' WHEN 'dea' THEN 'dea' WHEN 'mn' THEN 'rodb' ELSE NULL END,
  tie_rank = CASE value_key WHEN 'mn' THEN 1 WHEN 'hibcc' THEN 2 WHEN 'dea' THEN 3 WHEN 'file' THEN 4 ELSE NULL END
WHERE value_key IN ('file', 'hibcc', 'dea', 'mn');

-- ==================== Abbreviations and aliases (System configuration) ====================

-- Words replaced before names, addresses and cities are compared. An empty to_word removes the word.
CREATE TABLE IF NOT EXISTS cfg_aliases (
  alias_id INT AUTO_INCREMENT PRIMARY KEY,
  alias_type ENUM('Name', 'Entity suffix', 'Address', 'City') NOT NULL,
  from_word VARCHAR(60) NOT NULL,
  to_word VARCHAR(60) NOT NULL DEFAULT '',
  UNIQUE KEY uq_cfg_aliases (alias_type, from_word)
);

INSERT IGNORE INTO cfg_aliases (alias_type, from_word, to_word) VALUES
  ('Address', 'street', 'st'), ('Address', 'avenue', 'ave'), ('Address', 'av', 'ave'), ('Address', 'road', 'rd'),
  ('Address', 'drive', 'dr'), ('Address', 'boulevard', 'blvd'), ('Address', 'lane', 'ln'), ('Address', 'suite', 'ste'),
  ('Address', 'north', 'n'), ('Address', 'south', 's'), ('Address', 'east', 'e'), ('Address', 'west', 'w'), ('Address', 'saint', 'st'),
  ('Name', 'hosp', 'hospital'), ('Name', 'ctr', 'center'), ('Name', 'centre', 'center'), ('Name', 'med', 'medical'),
  ('Name', 'svcs', 'services'), ('Name', 'hlth', 'health'), ('Name', 'cnty', 'county'), ('Name', 'dept', 'department'),
  ('Name', 'univ', 'university'), ('Name', 'harbour', 'harbor'), ('Name', 'mtn', 'mountain'),
  ('Entity suffix', 'inc', ''), ('Entity suffix', 'incorporated', ''), ('Entity suffix', 'llc', ''), ('Entity suffix', 'corp', ''), ('Entity suffix', 'co', ''),
  ('City', 'ft', 'fort'), ('City', 'mt', 'mount'), ('City', 'st', 'saint');

-- ==================== Column mapping per GPO (Business setup) ====================

-- GPOs with a saved column mapping. A GPO is added when its first mapping is saved.
CREATE TABLE IF NOT EXISTS vb_gpos (
  gpo_name VARCHAR(60) PRIMARY KEY,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0
);

-- One row per mapped column: the column in the GPO's file (header) and the MemCOT field it fills (target).
-- header_key is the column name in lower case without spaces or symbols, used to match file columns.
CREATE TABLE IF NOT EXISTS vb_gpo_mappings (
  gpo_name VARCHAR(60) NOT NULL,
  header_key VARCHAR(120) NOT NULL,
  header VARCHAR(120) NOT NULL,
  target VARCHAR(30) NOT NULL,
  updated_by VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (gpo_name, header_key),
  UNIQUE KEY uq_vb_gpo_mappings_target (gpo_name, target),
  CONSTRAINT fk_vb_gpo_mappings_gpo FOREIGN KEY (gpo_name) REFERENCES vb_gpos (gpo_name) ON DELETE CASCADE,
  CONSTRAINT fk_vb_gpo_mappings_field FOREIGN KEY (target) REFERENCES bs_file_fields (field_key) ON DELETE CASCADE
);

-- ==================== Validation runs ====================

-- One row per uploaded file. A rerun copies the file into a new run, so every run keeps its own results.
CREATE TABLE IF NOT EXISTS val_runs (
  run_id INT AUTO_INCREMENT PRIMARY KEY,
  file_name VARCHAR(255) NOT NULL,
  gpo VARCHAR(60) NULL,
  validation_type ENUM('Member', 'Relationship') NOT NULL DEFAULT 'Member',
  run_mode ENUM('Validate all', 'Step by step') NOT NULL DEFAULT 'Validate all',
  run_type ENUM('Ad hoc', 'Scheduled') NOT NULL DEFAULT 'Ad hoc',
  status ENUM('Uploaded', 'Mapped', 'Running', 'Done', 'Failed') NOT NULL DEFAULT 'Uploaded',
  file_columns JSON NOT NULL,
  mapping JSON NULL,
  version_id INT NULL,
  version_no INT NULL,
  total_rows INT NOT NULL DEFAULT 0,
  ready_rows INT NOT NULL DEFAULT 0,
  skipped_rows INT NOT NULL DEFAULT 0,
  processed_rows INT NOT NULL DEFAULT 0,
  error_rows INT NOT NULL DEFAULT 0,
  rerun_of INT NULL,
  error VARCHAR(500) NULL,
  created_by VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_by VARCHAR(255) NULL,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  KEY ix_val_runs_created (created_at),
  CONSTRAINT fk_val_runs_version FOREIGN KEY (version_id) REFERENCES bs_versions (version_id) ON DELETE SET NULL,
  CONSTRAINT fk_val_runs_rerun FOREIGN KEY (rerun_of) REFERENCES val_runs (run_id) ON DELETE SET NULL
);

-- Existing databases: add validation_type / run_mode once. Safe to re-run (checks before altering).
SET @ddl := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'val_runs' AND COLUMN_NAME = 'validation_type') = 0,
  "ALTER TABLE val_runs ADD COLUMN validation_type ENUM('Member', 'Relationship') NOT NULL DEFAULT 'Member' AFTER gpo",
  "SELECT 'validation_type already present'");
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'val_runs' AND COLUMN_NAME = 'run_mode') = 0,
  "ALTER TABLE val_runs ADD COLUMN run_mode ENUM('Validate all', 'Step by step') NOT NULL DEFAULT 'Validate all' AFTER validation_type",
  "SELECT 'run_mode already present'");
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

SET @ddl := IF(
  (SELECT COUNT(*) FROM information_schema.COLUMNS
   WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'val_runs' AND COLUMN_NAME = 'run_type') = 0,
  "ALTER TABLE val_runs ADD COLUMN run_type ENUM('Ad hoc', 'Scheduled') NOT NULL DEFAULT 'Ad hoc' AFTER run_mode",
  "SELECT 'run_type already present'");
PREPARE stmt FROM @ddl; EXECUTE stmt; DEALLOCATE PREPARE stmt;

-- One row per record in the file: the values as uploaded, as mapped, and what the rules decided.
CREATE TABLE IF NOT EXISTS val_rows (
  row_id BIGINT AUTO_INCREMENT PRIMARY KEY,
  run_id INT NOT NULL,
  row_no INT NOT NULL,
  raw_data JSON NOT NULL,
  input_data JSON NULL,
  status ENUM('Pending', 'Skipped', 'Done', 'Error') NOT NULL DEFAULT 'Pending',
  skip_reason VARCHAR(300) NULL,
  match_outcome VARCHAR(30) NULL,
  match_kind ENUM('auto', 'person', 'notfound') NULL,
  cot_outcome VARCHAR(30) NULL,
  cot_kind ENUM('auto', 'person', 'notfound') NULL,
  cot_value VARCHAR(100) NULL,
  record_data JSON NULL,
  matched JSON NULL,
  trace JSON NULL,
  error VARCHAR(500) NULL,
  UNIQUE KEY uq_val_rows_run_row (run_id, row_no),
  KEY ix_val_rows_status (run_id, status),
  KEY ix_val_rows_match (run_id, match_outcome),
  KEY ix_val_rows_cot (run_id, cot_outcome),
  CONSTRAINT fk_val_rows_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE
);

-- A person's changes on top of the rules: Class of Trade and Outcome per record, change history, comments,
-- and the batch audit log. The API also creates these on first use.
CREATE TABLE IF NOT EXISTS val_row_edits (
   run_id INT NOT NULL,
   row_no INT NOT NULL,
   cot_overridden TINYINT(1) NOT NULL DEFAULT 0,
   cot_override VARCHAR(100) NULL,
   outcome_override VARCHAR(20) NULL,
   updated_by VARCHAR(255) NOT NULL,
   updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
   PRIMARY KEY (run_id, row_no),
   CONSTRAINT fk_val_row_edits_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE);

CREATE TABLE IF NOT EXISTS val_row_history (
   history_id BIGINT AUTO_INCREMENT PRIMARY KEY,
   run_id INT NOT NULL,
   row_no INT NOT NULL,
   change_text VARCHAR(500) NOT NULL,
   changed_by VARCHAR(255) NOT NULL,
   changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   KEY ix_val_row_history_row (run_id, row_no),
   CONSTRAINT fk_val_row_history_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE);

CREATE TABLE IF NOT EXISTS val_row_comments (
   comment_id BIGINT AUTO_INCREMENT PRIMARY KEY,
   run_id INT NOT NULL,
   row_no INT NOT NULL,
   author_email VARCHAR(255) NOT NULL,
   author_name VARCHAR(255) NOT NULL,
   body TEXT NOT NULL,
   created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   edited_at DATETIME NULL,
   KEY ix_val_row_comments_row (run_id, row_no),
   CONSTRAINT fk_val_row_comments_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE);

CREATE TABLE IF NOT EXISTS val_audit (
   audit_id BIGINT AUTO_INCREMENT PRIMARY KEY,
   run_id INT NULL,
   at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
   user_email VARCHAR(255) NULL,
   user_name VARCHAR(255) NOT NULL,
   action VARCHAR(60) NOT NULL,
   result VARCHAR(20) NOT NULL DEFAULT 'Success',
   details VARCHAR(1000) NOT NULL DEFAULT '',
   KEY ix_val_audit_run (run_id, at),
   CONSTRAINT fk_val_audit_run FOREIGN KEY (run_id) REFERENCES val_runs (run_id) ON DELETE CASCADE);
