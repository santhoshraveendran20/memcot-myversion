from fastapi import APIRouter, Depends, Query

from admin_management import utils

router = APIRouter()


@router.post("/auth/session", tags=["Auth"])
def start_session(user=Depends(utils.current_user)):
    return utils.start_session(user)


@router.get("/auth/me", tags=["Auth"])
def read_me(user=Depends(utils.current_user)):
    return utils.me(user)


@router.get("/users", tags=["Users"])
def list_users(
    search: str | None = None,
    role_id: int | None = None,
    user_status: utils.UserStatus | None = Query(default=None, alias="status"),
    user=Depends(utils.admin_viewer),
):
    return utils.list_users(search, role_id, user_status)


@router.get("/users/{user_id}", tags=["Users"])
def get_user(user_id: int, user=Depends(utils.admin_viewer)):
    return utils.get_user(user_id)


@router.post("/users", status_code=201, tags=["Users"])
def create_user(body: utils.UserCreate, user=Depends(utils.admin_manager)):
    return utils.create_user(body, user)


@router.put("/users/{user_id}", tags=["Users"])
def update_user(user_id: int, body: utils.UserUpdate, user=Depends(utils.admin_manager)):
    return utils.update_user(user_id, body, user)


@router.get("/roles", tags=["Roles"])
def list_roles(user=Depends(utils.admin_viewer)):
    return utils.list_roles()


@router.get("/roles/{role_id}", tags=["Roles"])
def get_role(role_id: int, user=Depends(utils.admin_viewer)):
    return utils.get_role(role_id)


@router.post("/roles", status_code=201, tags=["Roles"])
def create_role(body: utils.RoleCreate, user=Depends(utils.admin_manager)):
    return utils.create_role(body)


@router.put("/roles/{role_id}", tags=["Roles"])
def update_role(role_id: int, body: utils.RoleUpdate, user=Depends(utils.admin_manager)):
    return utils.update_role(role_id, body)


@router.delete("/roles/{role_id}", tags=["Roles"])
def delete_role(role_id: int, user=Depends(utils.admin_manager)):
    return utils.delete_role(role_id)


@router.get("/roles/{role_id}/permissions", tags=["Roles"])
def get_role_permissions(role_id: int, user=Depends(utils.admin_viewer)):
    return utils.get_role_permissions(role_id)


@router.put("/roles/{role_id}/permissions", tags=["Roles"])
def update_role_permissions(role_id: int, body: utils.RolePermissionsUpdate, user=Depends(utils.admin_manager)):
    return utils.update_role_permissions(role_id, body)
