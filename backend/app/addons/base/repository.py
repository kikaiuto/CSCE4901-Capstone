"""Tenant-scoped user lookups for the base addon."""

from collections.abc import Collection, Sequence
from uuid import UUID

from sqlalchemy import Select, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.addons.base.models import Organization, Role, User
from app.core.tenancy import bind_session

ORGANIZATION_NAME_INDEX = "uq_organizations_name"

UserRow = tuple[User, str, str]
"""A user with its role name and its organization name."""


def _users_with_roles() -> Select:
    return (
        select(User, Role.name, Organization.name)
        .join(
            Role,
            (User.organization_id == Role.organization_id) & (User.role_id == Role.role_id),
        )
        .join(Organization, Organization.organization_id == User.organization_id)
    )


async def list_users(
    session: AsyncSession, *, organization_id: UUID, user_ids: Collection[UUID] | None = None
) -> list[UserRow]:
    statement = (
        _users_with_roles().where(User.organization_id == organization_id).order_by(User.email)
    )
    if user_ids is not None:
        statement = statement.where(User.user_id.in_(user_ids))
    return [(row[0], row[1], row[2]) for row in (await session.execute(statement)).all()]


async def find_user_for_login(
    session: AsyncSession, *, organization_id: UUID, email: str
) -> UserRow | None:
    # Older records predate email normalization in the User model.
    stmt = (
        _users_with_roles()
        .where(User.organization_id == organization_id, func.lower(User.email) == email)
        .limit(2)
    )
    rows = (await session.execute(stmt)).all()
    if len(rows) != 1:
        # Case-only duplicates need administrative cleanup, not an arbitrary match.
        return None
    user, role_name, organization_name = rows[0]
    return user, role_name, organization_name


async def find_user_by_id(
    session: AsyncSession, *, organization_id: UUID, user_id: UUID
) -> UserRow | None:
    stmt = _users_with_roles().where(
        User.organization_id == organization_id, User.user_id == user_id
    )
    row = (await session.execute(stmt)).one_or_none()
    return (row[0], row[1], row[2]) if row else None


async def organization_name_taken(session: AsyncSession, name: str) -> bool:
    stmt = select(Organization.organization_id).where(func.lower(Organization.name) == name.lower())
    return (await session.execute(stmt.limit(1))).first() is not None


async def create_organization(
    session: AsyncSession,
    *,
    name: str,
    role_names: Sequence[str],
    owner_role: str,
    email: str,
    full_name: str,
    password_hash: str,
) -> User:
    organization = Organization(name=name)
    session.add(organization)
    await session.flush()
    bind_session(session, organization.organization_id)
    roles = {role_name: Role(name=role_name) for role_name in role_names}
    session.add_all(roles.values())
    await session.flush()
    owner = User(
        role_id=roles[owner_role].role_id,
        email=email,
        full_name=full_name,
        password_hash=password_hash,
    )
    session.add(owner)
    await session.flush()
    return owner
