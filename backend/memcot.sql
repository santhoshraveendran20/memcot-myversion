-- MemCOT database: users, roles and permissions. Safe to run again (no duplicates).

CREATE DATABASE IF NOT EXISTS memcot CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE memcot;

CREATE TABLE IF NOT EXISTS roles (
  role_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(40) NOT NULL,
  description VARCHAR(200) NOT NULL,
  is_system TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_roles_name (name)
);

CREATE TABLE IF NOT EXISTS users (
  user_id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL,
  role_id INT NOT NULL,
  status ENUM('Active', 'Inactive') NOT NULL DEFAULT 'Active',
  last_sign_in DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_users_email (email),
  KEY ix_users_role (role_id),
  CONSTRAINT fk_users_role FOREIGN KEY (role_id) REFERENCES roles (role_id)
) AUTO_INCREMENT = 101;

-- Every area + action pair that can be switched on in the permission matrix.
CREATE TABLE IF NOT EXISTS permissions (
  permission_id INT AUTO_INCREMENT PRIMARY KEY,
  area VARCHAR(50) NOT NULL,
  action VARCHAR(30) NOT NULL,
  area_order INT NOT NULL,
  action_order INT NOT NULL,
  UNIQUE KEY uq_permissions_area_action (area, action)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  role_id INT NOT NULL,
  permission_id INT NOT NULL,
  PRIMARY KEY (role_id, permission_id),
  CONSTRAINT fk_rp_role FOREIGN KEY (role_id) REFERENCES roles (role_id) ON DELETE CASCADE,
  CONSTRAINT fk_rp_permission FOREIGN KEY (permission_id) REFERENCES permissions (permission_id) ON DELETE CASCADE
);

-- ---------- Seed data (Version 4 roles and permissions) ----------

INSERT IGNORE INTO roles (name, description, is_system) VALUES
  ('Super Admin', 'Full access, including System configuration (IT Admin).', 1),
  ('Admin', 'Manages users, roles and Business setup. Can view every batch.', 1),
  ('Analyst', 'Uploads rosters, runs checks, decides matches and proposes overrides.', 1),
  ('Reviewer/Approver', 'Approves overrides and signs off batches before export.', 1);

INSERT IGNORE INTO permissions (area, action, area_order, action_order) VALUES
  ('Dashboard', 'View', 1, 1),
  ('Validation', 'View', 2, 1),
  ('Validation', 'Run', 2, 2),
  ('Validation', 'Review/Approve', 2, 3),
  ('Approvals', 'View', 3, 1),
  ('Approvals', 'Review/Approve', 3, 3),
  ('Roster maintenance', 'View', 4, 1),
  ('Roster maintenance', 'Run', 4, 2),
  ('Roster maintenance', 'Review/Approve', 4, 3),
  ('Audit logs', 'View', 5, 1),
  ('Admin', 'View', 6, 1),
  ('Admin', 'Manage', 6, 4),
  ('System configuration', 'View', 7, 1),
  ('System configuration', 'Manage', 7, 4);

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM roles r JOIN permissions p
WHERE r.name = 'Super Admin';

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM roles r JOIN permissions p
WHERE r.name = 'Admin' AND NOT (p.area = 'System configuration' AND p.action = 'Manage');

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM roles r JOIN permissions p
WHERE r.name = 'Analyst' AND (p.area, p.action) IN (
  ('Dashboard', 'View'), ('Validation', 'View'), ('Validation', 'Run'),
  ('Roster maintenance', 'View'), ('Roster maintenance', 'Run'), ('Audit logs', 'View'));

INSERT IGNORE INTO role_permissions (role_id, permission_id)
SELECT r.role_id, p.permission_id FROM roles r JOIN permissions p
WHERE r.name = 'Reviewer/Approver' AND (p.area, p.action) IN (
  ('Dashboard', 'View'), ('Validation', 'View'), ('Validation', 'Review/Approve'),
  ('Approvals', 'View'), ('Approvals', 'Review/Approve'),
  ('Roster maintenance', 'View'), ('Roster maintenance', 'Review/Approve'), ('Audit logs', 'View'));

INSERT IGNORE INTO users (name, email, role_id, status, last_sign_in, created_at)
SELECT s.name, s.email, r.role_id, s.status, s.last_sign_in, '2026-10-01 00:00:00'
FROM (
  SELECT 1 AS seq, 'Mohammed Muzammil' AS name, 'mohammed.muzammil@srmtech.com' AS email, 'Super Admin' AS role, 'Active' AS status, CAST(NULL AS DATETIME) AS last_sign_in
  UNION ALL SELECT 2, 'Naman Mehta', 'naman.mehta@srmtech.com', 'Super Admin', 'Active', CAST(NULL AS DATETIME)
) s
JOIN roles r ON r.name = s.role
ORDER BY s.seq;
