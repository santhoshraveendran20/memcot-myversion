import os
import re
from contextlib import contextmanager
from typing import Literal

import pymysql
from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from pymysql.cursors import DictCursor

SUPER_ADMIN = "Super Admin"
EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[a-z]{2,}$")

UserStatus = Literal["Active", "Inactive"]


# ---------- Request bodies ----------

class Body(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class UserCreate(Body):
    name: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=3, max_length=255)
    role_id: int


class UserUpdate(Body):
    name: str = Field(min_length=2, max_length=100)
    role_id: int
    status: UserStatus


class RoleCreate(Body):
    name: str = Field(min_length=1, max_length=40)
    description: str = Field(min_length=5, max_length=200)


class RoleUpdate(RoleCreate):
    pass


class PermissionItem(Body):
    area: str
    action: str


class RolePermissionsUpdate(Body):
    permissions: list[PermissionItem]


# ---------- Database ----------

@contextmanager
def db_cursor():
    try:
        conn = pymysql.connect(
            host=os.getenv("DB_HOST", "localhost"),
            port=int(os.getenv("DB_PORT", "3306")),
            user=os.getenv("DB_USER", "root"),
            password=os.getenv("DB_PASSWORD", ""),
            database=os.getenv("DB_NAME", "memcot"),
            charset="utf8mb4",
            cursorclass=DictCursor,
            autocommit=False,
        )
    except pymysql.MySQLError:
        raise HTTPException(503, "Can't reach the database. Check the DB settings in .env.")
    try:
        with conn.cursor() as cur:
            yield cur
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


# ---------- Current user and permission checks ----------

def load_permissions(cur, role_id):
    cur.execute(
        """SELECT p.area, p.action FROM role_permissions rp
           JOIN permissions p ON p.permission_id = rp.permission_id
           WHERE rp.role_id = %s""",
        (role_id,),
    )
    return {(row["area"], row["action"]) for row in cur.fetchall()}


# Until Microsoft sign-in is added, the caller's email comes in the X-User-Email header.
def current_user(x_user_email: str | None = Header(default=None)):
    if not x_user_email:
        raise HTTPException(401, "Send the signed-in user's email in the X-User-Email header.")
    with db_cursor() as cur:
        cur.execute(
            """SELECT u.user_id, u.name, u.email, u.status, u.role_id, r.name AS role_name
               FROM users u JOIN roles r ON r.role_id = u.role_id WHERE u.email = %s""",
            (x_user_email.strip().lower(),),
        )
        user = cur.fetchone()
        if not user:
            raise HTTPException(401, "This email isn't a MemCOT user. Ask an admin to add you.")
        if user["status"] != "Active":
            raise HTTPException(403, "Your MemCOT account is inactive. Ask an admin to activate it.")
        user["permissions"] = load_permissions(cur, user["role_id"])
    return user


def can(user, area, action):
    return user["role_name"] == SUPER_ADMIN or (area, action) in user["permissions"]


def require(area, action):
    def checker(user=Depends(current_user)):
        if not can(user, area, action):
            raise HTTPException(403, f"Your role can't do this. It needs {action} in {area}.")
        return user
    return checker


admin_viewer = require("Admin", "View")
admin_manager = require("Admin", "Manage")


def start_session(user):
    with db_cursor() as cur:
        cur.execute("UPDATE users SET last_sign_in = NOW() WHERE user_id = %s", (user["user_id"],))
    return me(user)


def me(user):
    with db_cursor() as cur:
        cur.execute("SELECT area, action FROM permissions ORDER BY area_order, action_order")
        catalog = cur.fetchall()
    granted = [p for p in catalog if can(user, p["area"], p["action"])]
    return {
        "user_id": user["user_id"],
        "user_code": f"USR{user['user_id']}",
        "name": user["name"],
        "email": user["email"],
        "role_id": user["role_id"],
        "role_name": user["role_name"],
        "permissions": granted,
    }


# ---------- Users ----------

USER_SELECT = """SELECT u.user_id, u.name, u.email, u.role_id, r.name AS role_name, u.status,
                        u.last_sign_in, u.created_at, u.updated_at
                 FROM users u JOIN roles r ON r.role_id = u.role_id"""


def user_out(row):
    return {"user_code": f"USR{row['user_id']}", **row}


def fetch_user(cur, user_id):
    cur.execute(f"{USER_SELECT} WHERE u.user_id = %s", (user_id,))
    row = cur.fetchone()
    if not row:
        raise HTTPException(404, "User not found.")
    return user_out(row)


def find_role_for_user(cur, role_id):
    cur.execute("SELECT role_id, name FROM roles WHERE role_id = %s", (role_id,))
    role = cur.fetchone()
    if not role:
        raise HTTPException(422, "Choose a valid role.")
    return role


def list_users(search=None, role_id=None, status=None):
    where, params = [], []
    if search and search.strip():
        like = f"%{search.strip()}%"
        where.append("(u.name LIKE %s OR u.email LIKE %s)")
        params += [like, like]
    if role_id:
        where.append("u.role_id = %s")
        params.append(role_id)
    if status:
        where.append("u.status = %s")
        params.append(status)
    sql = USER_SELECT + (" WHERE " + " AND ".join(where) if where else "")
    sql += " ORDER BY u.created_at DESC, u.user_id ASC"
    with db_cursor() as cur:
        cur.execute(sql, params)
        users = [user_out(row) for row in cur.fetchall()]
        cur.execute("SELECT COUNT(*) AS total, COALESCE(SUM(status = 'Active'), 0) AS active FROM users")
        counts = cur.fetchone()
    total, active = int(counts["total"]), int(counts["active"])
    return {"summary": {"total": total, "active": active, "inactive": total - active}, "users": users}


def get_user(user_id):
    with db_cursor() as cur:
        return fetch_user(cur, user_id)


def create_user(data: UserCreate, actor):
    email = data.email.lower()
    if not EMAIL_RE.match(email):
        raise HTTPException(422, "Enter an email in the format name@company.com.")
    with db_cursor() as cur:
        role = find_role_for_user(cur, data.role_id)
        if role["name"] == SUPER_ADMIN and actor["role_name"] != SUPER_ADMIN:
            raise HTTPException(403, "Only a Super Admin can give the Super Admin role.")
        cur.execute("SELECT 1 FROM users WHERE email = %s", (email,))
        if cur.fetchone():
            raise HTTPException(409, "A user with this email already exists.")
        cur.execute(
            "INSERT INTO users (name, email, role_id, status) VALUES (%s, %s, %s, 'Active')",
            (data.name, email, data.role_id),
        )
        user = fetch_user(cur, cur.lastrowid)
    return user


def update_user(user_id, data: UserUpdate, actor):
    with db_cursor() as cur:
        before = fetch_user(cur, user_id)
        new_role = find_role_for_user(cur, data.role_id)
        is_self = before["user_id"] == actor["user_id"]
        role_changed = data.role_id != before["role_id"]
        status_changed = data.status != before["status"]

        if is_self and role_changed:
            raise HTTPException(403, "You can't change your own role.")
        if is_self and status_changed:
            raise HTTPException(403, "You can't deactivate your own account.")
        touches_super_admin = SUPER_ADMIN in (before["role_name"], new_role["name"])
        if touches_super_admin and actor["role_name"] != SUPER_ADMIN:
            raise HTTPException(403, "Only a Super Admin can manage Super Admin accounts.")

        cur.execute(
            "UPDATE users SET name = %s, role_id = %s, status = %s WHERE user_id = %s",
            (data.name, data.role_id, data.status, user_id),
        )
        after = fetch_user(cur, user_id)
    return after


# ---------- Roles ----------

ROLE_SELECT = """SELECT r.role_id, r.name, r.description, r.is_system, r.created_at, r.updated_at,
                        COUNT(u.user_id) AS user_count,
                        COALESCE(SUM(u.status = 'Active'), 0) AS active_user_count
                 FROM roles r LEFT JOIN users u ON u.role_id = r.role_id"""


def role_out(row):
    return {
        **row,
        "is_system": bool(row["is_system"]),
        "is_locked": row["name"] == SUPER_ADMIN,
        "user_count": int(row["user_count"]),
        "active_user_count": int(row["active_user_count"]),
    }


def fetch_role(cur, role_id):
    cur.execute(f"{ROLE_SELECT} WHERE r.role_id = %s GROUP BY r.role_id", (role_id,))
    row = cur.fetchone()
    if not row:
        raise HTTPException(404, "Role not found.")
    return role_out(row)


def ensure_unique_role_name(cur, name, except_id=None):
    cur.execute("SELECT role_id FROM roles WHERE name = %s AND role_id <> %s", (name, except_id or 0))
    if cur.fetchone():
        raise HTTPException(409, "A role with this name already exists.")


def list_roles():
    with db_cursor() as cur:
        cur.execute(f"{ROLE_SELECT} GROUP BY r.role_id ORDER BY r.is_system DESC, r.role_id ASC")
        return [role_out(row) for row in cur.fetchall()]


def get_role(role_id):
    with db_cursor() as cur:
        return fetch_role(cur, role_id)


def create_role(data: RoleCreate):
    with db_cursor() as cur:
        ensure_unique_role_name(cur, data.name)
        cur.execute(
            "INSERT INTO roles (name, description, is_system) VALUES (%s, %s, 0)",
            (data.name, data.description),
        )
        role_id = cur.lastrowid
        # New roles start with view-only access in every area.
        cur.execute(
            """INSERT INTO role_permissions (role_id, permission_id)
               SELECT %s, permission_id FROM permissions WHERE action = 'View'""",
            (role_id,),
        )
        role = fetch_role(cur, role_id)
    return role


def update_role(role_id, data: RoleUpdate):
    with db_cursor() as cur:
        role = fetch_role(cur, role_id)
        if role["is_locked"]:
            raise HTTPException(403, "Super Admin always has full access and can't be edited.")
        if role["is_system"] and data.name != role["name"]:
            raise HTTPException(400, "Built-in role names can't be changed.")
        ensure_unique_role_name(cur, data.name, except_id=role_id)
        cur.execute(
            "UPDATE roles SET name = %s, description = %s WHERE role_id = %s",
            (data.name, data.description, role_id),
        )
        after = fetch_role(cur, role_id)
    return after


def delete_role(role_id):
    with db_cursor() as cur:
        role = fetch_role(cur, role_id)
        if role["is_system"]:
            raise HTTPException(400, "Built-in roles can be edited but not deleted.")
        count = role["user_count"]
        if count:
            people = f"{count} user has" if count == 1 else f"{count} users have"
            raise HTTPException(409, f"{people} this role. Give them another role first.")
        cur.execute("DELETE FROM roles WHERE role_id = %s", (role_id,))
    return {"deleted": True, "role_id": role_id}


# ---------- Role permissions ----------

def permission_catalog(cur):
    cur.execute(
        "SELECT permission_id, area, action, area_order, action_order FROM permissions "
        "ORDER BY area_order, action_order"
    )
    return cur.fetchall()


def build_matrix(role, catalog, granted):
    actions = sorted({(p["action_order"], p["action"]) for p in catalog})
    action_names = [name for _, name in actions]
    areas = []
    for p in catalog:
        if not areas or areas[-1]["area"] != p["area"]:
            areas.append({"area": p["area"], "options": {}})
        areas[-1]["options"][p["action"]] = p
    return {
        "role_id": role["role_id"],
        "role_name": role["name"],
        "is_locked": role["is_locked"],
        "actions": action_names,
        "areas": [
            {
                "area": a["area"],
                "permissions": [
                    {
                        "action": name,
                        "applicable": name in a["options"],
                        "granted": name in a["options"] and (role["is_locked"] or (a["area"], name) in granted),
                    }
                    for name in action_names
                ],
            }
            for a in areas
        ],
    }


def get_role_permissions(role_id):
    with db_cursor() as cur:
        role = fetch_role(cur, role_id)
        return build_matrix(role, permission_catalog(cur), load_permissions(cur, role_id))


def update_role_permissions(role_id, data: RolePermissionsUpdate):
    with db_cursor() as cur:
        role = fetch_role(cur, role_id)
        if role["is_locked"]:
            raise HTTPException(403, "Super Admin always has full access and can't be edited.")
        catalog = permission_catalog(cur)
        ids = {(p["area"], p["action"]): p["permission_id"] for p in catalog}

        wanted = set()
        for item in data.permissions:
            if (item.area, item.action) not in ids:
                raise HTTPException(422, f"{item.action} doesn't apply to {item.area}.")
            wanted.add((item.area, item.action))
        # Any action in an area needs View in that area too.
        wanted |= {(area, "View") for area, _ in wanted}

        cur.execute("DELETE FROM role_permissions WHERE role_id = %s", (role_id,))
        if wanted:
            cur.executemany(
                "INSERT INTO role_permissions (role_id, permission_id) VALUES (%s, %s)",
                [(role_id, ids[key]) for key in wanted],
            )
        return build_matrix(role, catalog, wanted)
