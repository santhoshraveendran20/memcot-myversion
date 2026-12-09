-- MemCOT Business setup (Version 7 design): rules as versioned decision trees of rule and action nodes.
-- Safe to run again: it removes the tables of the two earlier designs, then creates the bs_ tables only if missing.

USE memcot;

-- ==================== Remove the earlier designs ====================

DROP TABLE IF EXISTS tree_steps;
DROP TABLE IF EXISTS tree_outcomes;
DROP TABLE IF EXISTS decision_trees;
DROP TABLE IF EXISTS tree_versions;
DROP TABLE IF EXISTS source_columns;
DROP TABLE IF EXISTS rule_functions;
DROP TABLE IF EXISTS rule_operators;
DROP TABLE IF EXISTS rule_sources;
DROP TABLE IF EXISTS rule_fields;
DROP TABLE IF EXISTS rules;
DROP TABLE IF EXISTS rule_versions;

-- ==================== Catalog tables (fixed lists the trees can use) ====================

-- Data sources a rule node can look up. table_name is the reference table behind it (NULL = not connected yet).
CREATE TABLE IF NOT EXISTS bs_sources (
  source_key VARCHAR(20) PRIMARY KEY,
  name VARCHAR(60) NOT NULL,
  id_label VARCHAR(40) NOT NULL,
  flag_value VARCHAR(30) NULL,
  table_name VARCHAR(60) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  description VARCHAR(200) NULL
);

-- Fields of a record found in a source, and the real column behind each one.
CREATE TABLE IF NOT EXISTS bs_source_fields (
  source_key VARCHAR(20) NOT NULL,
  field_key VARCHAR(30) NOT NULL,
  label VARCHAR(60) NOT NULL,
  db_column VARCHAR(60) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  PRIMARY KEY (source_key, field_key),
  CONSTRAINT fk_bs_source_fields_source FOREIGN KEY (source_key) REFERENCES bs_sources (source_key)
);

-- Fields of the GPO file row (after column mapping) that conditions and actions can use.
CREATE TABLE IF NOT EXISTS bs_file_fields (
  field_key VARCHAR(30) PRIMARY KEY,
  label VARCHAR(60) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

-- Operations a condition can use. operands = 1 for "is empty" / "is not empty".
CREATE TABLE IF NOT EXISTS bs_operators (
  op_key VARCHAR(20) PRIMARY KEY,
  label VARCHAR(60) NOT NULL,
  operands TINYINT NOT NULL DEFAULT 2,
  uses_pct TINYINT(1) NOT NULL DEFAULT 0,
  hint VARCHAR(200) NULL,
  sort_order INT NOT NULL DEFAULT 0
);

-- Values the Class of Trade tree compares. is_source = a source that gives its own Class of Trade.
CREATE TABLE IF NOT EXISTS bs_cot_values (
  value_key VARCHAR(20) PRIMARY KEY,
  label VARCHAR(80) NOT NULL,
  short_label VARCHAR(40) NOT NULL,
  is_source TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0
);

-- The MemCOT Class of Trade list.
CREATE TABLE IF NOT EXISTS bs_cot_classes (
  class_name VARCHAR(100) PRIMARY KEY,
  sort_order INT NOT NULL DEFAULT 0
);

-- ==================== Rule tables ====================

-- One row per version. Only one Draft and one Published at a time (the two unique locks).
CREATE TABLE IF NOT EXISTS bs_versions (
  version_id INT AUTO_INCREMENT PRIMARY KEY,
  version_no INT NULL,
  status ENUM('Draft', 'Published', 'Retired') NOT NULL DEFAULT 'Draft',
  note VARCHAR(200) NULL,
  created_by VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_by VARCHAR(255) NULL,
  published_at DATETIME NULL,
  draft_lock TINYINT GENERATED ALWAYS AS (IF(status = 'Draft', 1, NULL)) STORED,
  published_lock TINYINT GENERATED ALWAYS AS (IF(status = 'Published', 1, NULL)) STORED,
  UNIQUE KEY uq_bs_versions_no (version_no),
  UNIQUE KEY uq_bs_versions_one_draft (draft_lock),
  UNIQUE KEY uq_bs_versions_one_published (published_lock)
);

-- Each version has one match tree and one Class of Trade tree.
CREATE TABLE IF NOT EXISTS bs_trees (
  tree_id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  tree_type ENUM('match', 'cot') NOT NULL,
  name VARCHAR(100) NOT NULL,
  root_node VARCHAR(20) NULL,
  UNIQUE KEY uq_bs_trees_version_type (version_id, tree_type),
  CONSTRAINT fk_bs_trees_version FOREIGN KEY (version_id) REFERENCES bs_versions (version_id) ON DELETE CASCADE
);

-- Results a route can end in: built-in ones and any the business adds (e.g. Create new member).
CREATE TABLE IF NOT EXISTS bs_outcomes (
  outcome_id INT AUTO_INCREMENT PRIMARY KEY,
  tree_id INT NOT NULL,
  outcome_key VARCHAR(30) NOT NULL,
  name VARCHAR(40) NOT NULL,
  color ENUM('ok', 'warn', 'err', 'info', 'neutral') NOT NULL,
  kind ENUM('auto', 'person', 'notfound') NOT NULL,
  description VARCHAR(200) NULL,
  is_builtin TINYINT(1) NOT NULL DEFAULT 0,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_bs_outcomes_key (tree_id, outcome_key),
  CONSTRAINT fk_bs_outcomes_tree FOREIGN KEY (tree_id) REFERENCES bs_trees (tree_id) ON DELETE CASCADE
);

-- One row per node. Rule nodes look up a source and check branches; action nodes change values on the record.
CREATE TABLE IF NOT EXISTS bs_nodes (
  node_id INT AUTO_INCREMENT PRIMARY KEY,
  tree_id INT NOT NULL,
  node_key VARCHAR(20) NOT NULL,
  node_type ENUM('rule', 'action') NOT NULL,
  name VARCHAR(60) NOT NULL,
  source_key VARCHAR(20) NULL,
  multi_mode ENUM('first', 'outcome') NULL,
  multi_outcome VARCHAR(30) NULL,
  note VARCHAR(300) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  UNIQUE KEY uq_bs_nodes_key (tree_id, node_key),
  CONSTRAINT fk_bs_nodes_tree FOREIGN KEY (tree_id) REFERENCES bs_trees (tree_id) ON DELETE CASCADE,
  CONSTRAINT fk_bs_nodes_source FOREIGN KEY (source_key) REFERENCES bs_sources (source_key)
);

-- Routes out of a node: a rule's branches (checked by position) and its Otherwise, or an action's Then.
CREATE TABLE IF NOT EXISTS bs_branches (
  branch_id INT AUTO_INCREMENT PRIMARY KEY,
  node_id INT NOT NULL,
  branch_key VARCHAR(20) NOT NULL,
  branch_kind ENUM('branch', 'otherwise', 'then') NOT NULL,
  position INT NOT NULL,
  name VARCHAR(50) NOT NULL,
  logic ENUM('all', 'any') NOT NULL DEFAULT 'all',
  target_type ENUM('node', 'jump', 'out', 'empty') NOT NULL DEFAULT 'empty',
  target_key VARCHAR(30) NULL,
  UNIQUE KEY uq_bs_branches_key (node_id, branch_key),
  CONSTRAINT fk_bs_branches_node FOREIGN KEY (node_id) REFERENCES bs_nodes (node_id) ON DELETE CASCADE
);

-- Conditions of a branch. A side is a GPO file field, the record found, a record matched earlier, a value, or a Class of Trade value.
CREATE TABLE IF NOT EXISTS bs_conditions (
  condition_id INT AUTO_INCREMENT PRIMARY KEY,
  branch_id INT NOT NULL,
  position INT NOT NULL,
  left_side ENUM('file', 'rec', 'matched', 'value', 'cot') NOT NULL,
  left_source VARCHAR(20) NULL,
  left_field VARCHAR(30) NULL,
  left_value VARCHAR(200) NULL,
  operator VARCHAR(20) NOT NULL,
  pct DECIMAL(5,2) NULL,
  right_side ENUM('file', 'rec', 'matched', 'value', 'cot') NULL,
  right_source VARCHAR(20) NULL,
  right_field VARCHAR(30) NULL,
  right_value VARCHAR(200) NULL,
  CONSTRAINT ck_bs_conditions_pct CHECK (pct IS NULL OR pct BETWEEN 0 AND 100),
  CONSTRAINT fk_bs_conditions_branch FOREIGN KEY (branch_id) REFERENCES bs_branches (branch_id) ON DELETE CASCADE,
  CONSTRAINT fk_bs_conditions_operator FOREIGN KEY (operator) REFERENCES bs_operators (op_key)
);

-- Changes an action node makes: set a field to a value, a file field, a matched record's field or a Class of Trade value.
CREATE TABLE IF NOT EXISTS bs_actions (
  action_id INT AUTO_INCREMENT PRIMARY KEY,
  node_id INT NOT NULL,
  position INT NOT NULL,
  field VARCHAR(30) NULL,
  from_side ENUM('file', 'matched', 'value', 'cot') NOT NULL,
  from_source VARCHAR(20) NULL,
  from_field VARCHAR(30) NULL,
  from_value VARCHAR(200) NULL,
  CONSTRAINT fk_bs_actions_node FOREIGN KEY (node_id) REFERENCES bs_nodes (node_id) ON DELETE CASCADE
);

-- Class of Trade value mapping per version: a source's own value -> the MemCOT Class of Trade.
CREATE TABLE IF NOT EXISTS bs_cot_value_map (
  map_id INT AUTO_INCREMENT PRIMARY KEY,
  version_id INT NOT NULL,
  source_key VARCHAR(20) NOT NULL,
  from_value VARCHAR(100) NOT NULL,
  to_value VARCHAR(100) NOT NULL,
  UNIQUE KEY uq_bs_cot_value_map (version_id, source_key, from_value),
  CONSTRAINT fk_bs_cot_value_map_version FOREIGN KEY (version_id) REFERENCES bs_versions (version_id) ON DELETE CASCADE,
  CONSTRAINT fk_bs_cot_value_map_source FOREIGN KEY (source_key) REFERENCES bs_cot_values (value_key),
  CONSTRAINT fk_bs_cot_value_map_class FOREIGN KEY (to_value) REFERENCES bs_cot_classes (class_name)
);

-- What happens when an analyst changes the Class of Trade, per version.
CREATE TABLE IF NOT EXISTS bs_cot_settings (
  version_id INT PRIMARY KEY,
  reason_required TINYINT(1) NOT NULL DEFAULT 1,
  approval_required TINYINT(1) NOT NULL DEFAULT 1,
  CONSTRAINT fk_bs_cot_settings_version FOREIGN KEY (version_id) REFERENCES bs_versions (version_id) ON DELETE CASCADE
);

-- ==================== Catalog data ====================

INSERT IGNORE INTO bs_sources (source_key, name, id_label, flag_value, table_name, is_active, sort_order, description) VALUES
  ('hin', 'HIBCC · HIN', 'HIN', 'Inactive', 'GPO_HIN', 1, 1, 'HIN registry, internal copy'),
  ('rodb', 'Model N (RODB)', 'Customer ID', NULL, NULL, 1, 2, 'Model N customer database; table to be confirmed'),
  ('dea', 'DEA registry', 'DEA number', 'Expired', 'GPO_DEA', 1, 3, 'DEA registry, internal copy'),
  ('b340', 'HRSA · 340B', '340B ID', 'Terminated', 'GPO_HRSA', 1, 4, '340B registry, internal copy');

INSERT IGNORE INTO bs_source_fields (source_key, field_key, label, db_column, sort_order) VALUES
  ('hin', 'id', 'HIN', 'HIN', 1),
  ('hin', 'name', 'Name', 'NAME', 2),
  ('hin', 'street', 'Street', 'STREET', 3),
  ('hin', 'city', 'City', 'CITY', 4),
  ('hin', 'state', 'State', 'STATE', 5),
  ('hin', 'zip', 'ZIP code', 'POSTAL_CODE', 6),
  ('hin', 'cot', 'Class of Trade', 'COT', 7),
  ('hin', 'status', 'Status', 'STATUS', 8),
  ('rodb', 'id', 'Customer ID', NULL, 1),
  ('rodb', 'name', 'Name', NULL, 2),
  ('rodb', 'street', 'Street', NULL, 3),
  ('rodb', 'city', 'City', NULL, 4),
  ('rodb', 'state', 'State', NULL, 5),
  ('rodb', 'zip', 'ZIP code', NULL, 6),
  ('rodb', 'cot', 'Class of Trade', NULL, 7),
  ('rodb', 'status', 'Status', NULL, 8),
  ('dea', 'id', 'DEA number', 'DEA', 1),
  ('dea', 'name', 'Name', 'NAME', 2),
  ('dea', 'street', 'Street', 'STREET', 3),
  ('dea', 'city', 'City', 'CITY', 4),
  ('dea', 'state', 'State', 'STATE', 5),
  ('dea', 'zip', 'ZIP code', 'POSTAL_CODE', 6),
  ('dea', 'cot', 'Class of Trade', 'COT', 7),
  ('dea', 'status', 'Status', NULL, 8),
  ('b340', 'id', '340B ID', 'HRSA', 1),
  ('b340', 'name', 'Name', 'NAME', 2),
  ('b340', 'street', 'Street', 'STREET', 3),
  ('b340', 'city', 'City', 'CITY', 4),
  ('b340', 'state', 'State', 'STATE', 5),
  ('b340', 'zip', 'ZIP code', 'POSTAL_CODE', 6),
  ('b340', 'cot', 'Class of Trade', NULL, 7),
  ('b340', 'status', 'Status', 'STATUS', 8);

INSERT IGNORE INTO bs_file_fields (field_key, label, sort_order) VALUES
  ('cid', 'Customer ID', 1),
  ('hin', 'HIN', 2),
  ('dea', 'DEA number', 3),
  ('b340', '340B ID', 4),
  ('name', 'Customer name', 5),
  ('parent_name', 'Parent name', 6),
  ('customer_type', 'Customer type', 7),
  ('status', 'Status', 8),
  ('street', 'Street', 9),
  ('city', 'City', 10),
  ('state', 'State', 11),
  ('zip', 'ZIP code', 12),
  ('st_street', 'Sold-to street', 13),
  ('st_city', 'Sold-to city', 14),
  ('st_state', 'Sold-to state', 15),
  ('st_zip', 'Sold-to ZIP', 16),
  ('cot', 'Class of Trade', 17),
  ('phone', 'Phone', 18),
  ('gln', 'GLN', 19),
  ('start', 'Start date', 20),
  ('end', 'End date', 21),
  ('pid', 'Parent ID', 22),
  ('flag', 'Parent flag', 23);

INSERT IGNORE INTO bs_operators (op_key, label, operands, uses_pct, hint, sort_order) VALUES
  ('eq', 'equals', 2, 0, 'Ignores case, spaces and punctuation.', 1),
  ('ne', 'does not equal', 2, 0, NULL, 2),
  ('sim', 'is similar to', 2, 1, 'Allows small differences, e.g. Svcs and Services.', 3),
  ('addr', 'is the same address as', 2, 1, 'Treats Street and St, Avenue and Ave as the same.', 4),
  ('contains', 'contains', 2, 0, NULL, 5),
  ('starts', 'starts with', 2, 0, NULL, 6),
  ('in', 'is one of', 2, 0, 'Separate the values with commas.', 7),
  ('empty', 'is empty', 1, 0, NULL, 8),
  ('notempty', 'is not empty', 1, 0, NULL, 9),
  ('gt', 'is more than', 2, 0, NULL, 10),
  ('lt', 'is less than', 2, 0, NULL, 11),
  ('before', 'is before', 2, 0, 'Dates as MM/DD/YYYY.', 12),
  ('after', 'is after', 2, 0, 'Dates as MM/DD/YYYY.', 13);

INSERT IGNORE INTO bs_cot_values (value_key, label, short_label, is_source, sort_order) VALUES
  ('file', 'Class of Trade in the GPO file', 'GPO file COT', 1, 1),
  ('hibcc', 'Class of Trade in HIBCC', 'HIBCC COT', 1, 2),
  ('dea', 'Class of Trade in DEA', 'DEA COT', 1, 3),
  ('mn', 'Class of Trade in Model N', 'Model N COT', 1, 4),
  ('top', 'Most common value', 'Most common COT', 0, 5),
  ('agree', 'Number of sources that agree on it', 'Sources agreeing', 0, 6),
  ('count', 'Number of sources with a value', 'Sources with a value', 0, 7),
  ('tie', 'Tie for most common (Yes or No)', 'Tie', 0, 8);

INSERT IGNORE INTO bs_cot_classes (class_name, sort_order) VALUES
  ('Acute Care Hosp', 1),
  ('Clinic Dispensary', 2),
  ('Contracted Pharmacy', 3),
  ('Group Purchasing Organization', 4),
  ('Hospital', 5),
  ('Inpatient Facility', 6),
  ('Institutional Hospital', 7),
  ('Managed Care Organization', 8),
  ('Medical Center', 9),
  ('Medical Practice', 10),
  ('Multi-Specialty Clinic', 11),
  ('Non - Pharmacy Disp', 12),
  ('Outpatient Dispensary', 13),
  ('Outpatient Pharmacy', 14),
  ('Pharmacy', 15),
  ('Physician Clinic', 16);

-- ==================== Version 1: the Version 7 sample trees ====================

SET @seed = (SELECT IF(COUNT(*) = 0, 1, 0) FROM bs_versions);

INSERT INTO bs_versions (version_no, status, note, created_by, published_by, published_at)
SELECT 1, 'Published', 'Version 7 sample trees', 'mohammed.muzammil@srmtech.com', 'mohammed.muzammil@srmtech.com', NOW()
FROM DUAL WHERE @seed = 1;

SET @v1 = (SELECT version_id FROM bs_versions WHERE version_no = 1);

-- Member match tree
INSERT INTO bs_trees (version_id, tree_type, name, root_node) SELECT @v1, 'match', 'Member match', 'n1' FROM DUAL WHERE @seed = 1;
SET @t = (SELECT tree_id FROM bs_trees WHERE version_id = @v1 AND tree_type = 'match');
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'accept', 'Accept the match', 'ok', 'auto', 'The match is used without anyone checking it.', 1, 1 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'review', 'Send to review', 'warn', 'person', 'A person decides in the review table.', 1, 2 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'nomatch', 'No match', 'err', 'notfound', 'Flagged Not found for the analyst.', 1, 3 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'o_new', 'Create new member', 'info', 'person', 'Sent to the Model N team to create the member.', 0, 4 FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n1', 'rule', 'HIN in HIBCC', 'hin', 'outcome', 'review', NULL, 1 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n1');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'HIN and name match', 'all', 'node', 'n2' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'hin', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'name', NULL, 'sim', 80, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'HIN matches, name differs', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'hin', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 3, 'No HIN match', 'all', 'node', 'n3' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n2', 'rule', 'Confirm in Model N', 'rodb', 'outcome', 'review', NULL, 2 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n2');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'Customer ID and name match', 'all', 'node', 'n7' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'cid', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'name', NULL, 'sim', 80, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'Same name and address', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'name', NULL, 'sim', 90, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'street', NULL, 'addr', 85, 'rec', NULL, 'street', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 3, 'Not in Model N', 'all', 'out', 'o_new' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n7', 'action', 'Fill in from Model N', NULL, NULL, NULL, NULL, 3 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n7');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'then', 'then', 1, 'Then', 'all', 'out', 'accept' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value) SELECT @n, 1, 'cot', 'matched', 'rodb', 'cot', NULL FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n3', 'rule', 'DEA in DEA registry', 'dea', 'outcome', 'review', NULL, 4 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n3');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'Licence expired', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'dea', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'rec', NULL, 'status', NULL, 'eq', NULL, 'value', NULL, NULL, 'Expired' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'DEA and address match', 'all', 'jump', 'n2' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'dea', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'street', NULL, 'addr', 85, 'rec', NULL, 'street', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 3, 'No DEA match', 'all', 'node', 'n5' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n5', 'rule', '340B in HRSA', 'b340', 'outcome', 'review', NULL, 5 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n5');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, '340B ID and name match', 'all', 'jump', 'n2' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'b340', NULL, 'eq', NULL, 'rec', NULL, 'id', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'name', NULL, 'sim', 85, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 2, 'No 340B match', 'all', 'node', 'n6' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'n6', 'rule', 'Name and address in HIBCC', 'hin', 'outcome', 'review', NULL, 6 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'n6');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'Name, street and ZIP match', 'all', 'jump', 'n2' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'name', NULL, 'sim', 90, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'street', NULL, 'addr', 85, 'rec', NULL, 'street', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 3, 'file', NULL, 'zip', NULL, 'eq', NULL, 'rec', NULL, 'zip', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'Name and city only', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'file', NULL, 'name', NULL, 'sim', 85, 'rec', NULL, 'name', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'file', NULL, 'city', NULL, 'sim', 90, 'rec', NULL, 'city', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 3, 'Nothing close', 'all', 'out', 'o_new' FROM DUAL WHERE @seed = 1;

-- Class of Trade tree
INSERT INTO bs_trees (version_id, tree_type, name, root_node) SELECT @v1, 'cot', 'Class of Trade', 'c1' FROM DUAL WHERE @seed = 1;
SET @t = (SELECT tree_id FROM bs_trees WHERE version_id = @v1 AND tree_type = 'cot');
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'assign', 'Assign automatically', 'ok', 'auto', 'The Class of Trade is set without anyone checking it.', 1, 1 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'review', 'Send to review', 'warn', 'person', 'An analyst picks the Class of Trade, starting from the suggestion.', 1, 2 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'none', 'No Class of Trade', 'err', 'notfound', 'No source has a value. The analyst enters one.', 1, 3 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_outcomes (tree_id, outcome_key, name, color, kind, description, is_builtin, sort_order) SELECT @t, 'o_appr', 'Needs approval', 'info', 'person', 'A Reviewer/Approver signs it off before export.', 0, 4 FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'c1', 'rule', 'Do the sources agree?', NULL, 'first', NULL, NULL, 1 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'c1');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'Three or more agree', 'all', 'node', 'a1' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'agree', NULL, 'gt', NULL, 'value', NULL, NULL, '2' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'Model N and HIBCC agree', 'all', 'jump', 'a1' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'mn', NULL, 'notempty', NULL, NULL, NULL, NULL, NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'cot', NULL, 'mn', NULL, 'eq', NULL, 'cot', NULL, 'hibcc', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b3', 'branch', 3, 'Two agree, no tie', 'all', 'node', 'a2' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b3');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'agree', NULL, 'gt', NULL, 'value', NULL, NULL, '1' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'cot', NULL, 'tie', NULL, 'eq', NULL, 'value', NULL, NULL, 'No' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 4, 'No agreement', 'all', 'node', 'c2' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'a1', 'action', 'Use the agreed value', NULL, NULL, NULL, NULL, 2 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'a1');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'then', 'then', 1, 'Then', 'all', 'node', 'c3' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value) SELECT @n, 1, 'cot', 'cot', NULL, 'top', NULL FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'c3', 'rule', 'Different from the file?', NULL, 'first', NULL, NULL, 3 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'c3');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'File has another value', 'all', 'out', 'o_appr' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'file', NULL, 'notempty', NULL, NULL, NULL, NULL, NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 2, 'cot', NULL, 'file', NULL, 'ne', NULL, 'cot', NULL, 'top', NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 2, 'Same as the file', 'all', 'out', 'assign' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'a2', 'action', 'Suggest the agreed value', NULL, NULL, NULL, 'Two sources agree. Check the others before accepting.', 4 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'a2');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'then', 'then', 1, 'Then', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value) SELECT @n, 1, 'cot', 'cot', NULL, 'top', NULL FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'c2', 'rule', 'Is there any value?', NULL, 'first', NULL, NULL, 5 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'c2');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b1', 'branch', 1, 'Model N has a value', 'all', 'node', 'a3' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b1');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'mn', NULL, 'notempty', NULL, NULL, NULL, NULL, NULL FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'b2', 'branch', 2, 'Another source has one', 'all', 'node', 'a4' FROM DUAL WHERE @seed = 1;
SET @b = (SELECT branch_id FROM bs_branches WHERE node_id = @n AND branch_key = 'b2');
INSERT INTO bs_conditions (branch_id, position, left_side, left_source, left_field, left_value, operator, pct, right_side, right_source, right_field, right_value) SELECT @b, 1, 'cot', NULL, 'count', NULL, 'gt', NULL, 'value', NULL, NULL, '0' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'other', 'otherwise', 3, 'No values', 'all', 'out', 'none' FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'a3', 'action', 'Suggest the Model N value', NULL, NULL, NULL, NULL, 6 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'a3');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'then', 'then', 1, 'Then', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value) SELECT @n, 1, 'cot', 'cot', NULL, 'mn', NULL FROM DUAL WHERE @seed = 1;

INSERT INTO bs_nodes (tree_id, node_key, node_type, name, source_key, multi_mode, multi_outcome, note, sort_order) SELECT @t, 'a4', 'action', 'Suggest the most common value', NULL, NULL, NULL, NULL, 7 FROM DUAL WHERE @seed = 1;
SET @n = (SELECT node_id FROM bs_nodes WHERE tree_id = @t AND node_key = 'a4');
INSERT INTO bs_branches (node_id, branch_key, branch_kind, position, name, logic, target_type, target_key) SELECT @n, 'then', 'then', 1, 'Then', 'all', 'out', 'review' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_actions (node_id, position, field, from_side, from_source, from_field, from_value) SELECT @n, 1, 'cot', 'cot', NULL, 'top', NULL FROM DUAL WHERE @seed = 1;

-- Class of Trade settings and value mapping
INSERT INTO bs_cot_settings (version_id, reason_required, approval_required) SELECT @v1, 1, 1 FROM DUAL WHERE @seed = 1;
INSERT INTO bs_cot_value_map (version_id, source_key, from_value, to_value) SELECT @v1, 'hibcc', 'Contracted Pharmacy', 'Pharmacy' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_cot_value_map (version_id, source_key, from_value, to_value) SELECT @v1, 'dea', 'Hospital/Clinic', 'Hospital' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_cot_value_map (version_id, source_key, from_value, to_value) SELECT @v1, 'mn', 'Acute Care Hosp', 'Hospital' FROM DUAL WHERE @seed = 1;
INSERT INTO bs_cot_value_map (version_id, source_key, from_value, to_value) SELECT @v1, 'mn', 'Outpatient Pharmacy', 'Pharmacy' FROM DUAL WHERE @seed = 1;
