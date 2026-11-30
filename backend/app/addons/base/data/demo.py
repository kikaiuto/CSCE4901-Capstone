from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.base import repository
from app.addons.base.models import Organization, Role, User
from app.core.roles import Role as AppRole
from app.core.security import hash_password
from app.core.seeding import DemoTenant, add_missing

ROLES = tuple(role.value.title() for role in AppRole)
DEMO_PASSWORD = "Sector7-demo-owner-2026!"


def owner_email(tenant: DemoTenant) -> str:
    return f"owner@{tenant.name.split()[0].lower()}.example.test"


async def seed(session: AsyncSession, tenant: DemoTenant) -> int:
    added = await add_missing(
        session,
        Organization,
        [{"organization_id": tenant.organization_id, "name": tenant.name}],
    )
    added += await add_missing(
        session,
        Role,
        [
            {
                "role_id": tenant.id_for("role", role),
                "organization_id": tenant.organization_id,
                "name": role,
            }
            for role in ROLES
        ],
    )
    owner_role_id = await repository.get_role_id(
        session, organization_id=tenant.organization_id, name=AppRole.OWNER.value.title()
    )
    added += await add_missing(
        session,
        User,
        [
            {
                "user_id": tenant.id_for("user", "owner"),
                "organization_id": tenant.organization_id,
                "role_id": owner_role_id,
                "email": owner_email(tenant),
                "password_hash": hash_password(DEMO_PASSWORD),
                "full_name": f"{tenant.name} Owner",
                "is_active": True,
            }
        ],
    )
    return added
