"""Service-layer tests for the base addon.

Features: F1, F2. Requirements: R1, R2, R3, R4."""

import pytest
from sqlalchemy import select

from app.addons.base import repository, service
from app.addons.base.models import Organization, User
from app.addons.base.models import Role as UserRole
from app.addons.base.schemas import CreateOrganizationRequest
from app.core.errors import Conflict
from app.core.roles import Role
from app.core.security import TokenClaims, decode_access_token, verify_password
from app.core.tenancy import TenantContext


def context(tenant, role: Role = Role.OWNER) -> TenantContext:
    return TenantContext(tenant.organization_id, tenant.users[role], role)


async def test_user_listing_is_scoped_even_on_an_unbound_session(sessions, tenants):
    first, second = tenants
    async with sessions() as session:
        rows = await repository.list_users(session, organization_id=first.organization_id)
        assert {user.user_id for user, _, _ in rows} == set(first.users.values())
        assert {name for _, _, name in rows} == {"Acme"}
        people = await service.list_people(session, context(first))
        assert {person.user_id for person in people} == set(first.users.values())
        assert all(person.organization_id == first.organization_id for person in people)


async def test_identity_contract_ignores_ids_from_another_organization(sessions, tenants):
    first, second = tenants
    async with sessions() as session:
        identity = service.IdentityService(session)
        wanted = [first.users[Role.OWNER], second.users[Role.OWNER]]
        found = await identity.get_users(context(first), wanted)
        assert set(found) == {first.users[Role.OWNER]}
        summary = found[first.users[Role.OWNER]]
        assert (summary.role, summary.is_active, summary.full_name) == (
            Role.OWNER,
            True,
            "Acme owner",
        )


async def test_current_user_reuses_the_identity_check_lookup(sessions, tenants, monkeypatch):
    first, _ = tenants
    lookups = 0
    original = repository.find_user_by_id

    async def counted(*args, **kwargs):
        nonlocal lookups
        lookups += 1
        return await original(*args, **kwargs)

    monkeypatch.setattr(repository, "find_user_by_id", counted)
    async with sessions() as session:
        claims = TokenClaims(first.users[Role.OWNER], first.organization_id, Role.OWNER)
        await service.check_identity(session, claims)
        me = await service.current_user(session, context(first))
    assert me.user_id == first.users[Role.OWNER]
    assert lookups == 1


def signup(**changes) -> CreateOrganizationRequest:
    fields = {
        "organization_name": "Birchwood Supply",
        "full_name": "Ada Birch",
        "email": "ada@birchwood.test",
        "password": "birchwood-password",
    }
    return CreateOrganizationRequest(**(fields | changes))


async def test_creating_an_organization_makes_the_creator_its_owner(sessions, tenants):
    async with sessions() as session:
        token = await service.create_organization(signup(), session)
    claims = decode_access_token(token.access_token)
    assert claims.role == Role.OWNER
    async with sessions() as session:
        rows = await repository.list_users(session, organization_id=claims.organization_id)
        roles = await session.scalars(
            select(UserRole.name).where(UserRole.organization_id == claims.organization_id)
        )
        assert set(roles) == set(service.ROLE_NAMES)
    ((owner, role_name, organization_name),) = rows
    assert (owner.user_id, owner.email, owner.full_name) == (
        claims.user_id,
        "ada@birchwood.test",
        "Ada Birch",
    )
    assert (role_name, organization_name) == ("Owner", "Birchwood Supply")
    assert owner.password_hash.startswith("$argon2id$")
    assert verify_password("birchwood-password", owner.password_hash)


async def test_an_organization_name_is_taken_regardless_of_case(sessions, tenants):
    async with sessions() as session:
        with pytest.raises(Conflict):
            await service.create_organization(signup(organization_name="ACME"), session)
    async with sessions() as session:
        names = await session.scalars(select(Organization.name))
        assert sorted(names) == ["Acme", "Northstar"]


async def test_a_name_taken_during_creation_writes_nothing(sessions, tenants, monkeypatch):
    async def free(*_args, **_kwargs):
        return False

    monkeypatch.setattr(repository, "organization_name_taken", free)
    async with sessions() as session:
        with pytest.raises(Conflict):
            await service.create_organization(signup(organization_name="acme"), session)
    async with sessions() as session:
        assert len(list(await session.scalars(select(UserRole.role_id)))) == 2 * len(Role)
        assert len(list(await session.scalars(select(User.user_id)))) == 2 * len(Role)
