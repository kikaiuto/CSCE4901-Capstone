"""The demo seed runs through each addon's data/demo.py and is idempotent."""

import uuid
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app.addons.accounting.models import ChartOfAccounts
from app.addons.base.models import Organization, Role, User
from app.addons.inventory.models import Product
from app.addons.procurement.models import Supplier
from app.addons.sales.models import Customer
from app.core.modules.loading import import_seeds
from app.core.seeding import demo_tenants, seed_demo

NORTHSTAR = uuid.UUID("6fd03a14-80fd-5476-a84e-ae0c2c0c6e4d")
CEDAR = uuid.UUID("d3d1a2ca-f45e-5da5-8ef8-3486edc3fe4a")
EXPECTED = {"base": 16, "accounting": 20, "inventory": 28, "procurement": 6, "sales": 20}
OWNERS = ((NORTHSTAR, "owner@northstar.example.test"), (CEDAR, "owner@cedar.example.test"))
OWNER_PASSWORD = "Sector7-demo-owner-2026!"


async def test_demo_tenant_ids_are_pinned():
    assert [tenant.organization_id for tenant in demo_tenants()] == [NORTHSTAR, CEDAR]


async def test_every_seeding_addon_contributes_through_its_manifest():
    assert [addon for addon, _ in import_seeds()] == list(EXPECTED)


async def test_seed_fills_both_tenants_once(sessions):
    async with sessions() as session:
        assert await seed_demo(session, import_seeds()) == EXPECTED
    async with sessions() as session:
        assert await seed_demo(session, import_seeds()) == {addon: 0 for addon in EXPECTED}
    async with sessions() as session:
        for model, expected in (
            (Organization, 2),
            (Role, 12),
            (User, 2),
            (ChartOfAccounts, 20),
            (Product, 24),
            (Supplier, 6),
            (Customer, 20),
        ):
            assert await session.scalar(select(func.count()).select_from(model)) == expected
        product = await session.scalar(
            select(Product).where(Product.organization_id == NORTHSTAR, Product.sku == "LAP-01")
        )
        asset = await session.get(ChartOfAccounts, product.asset_account_id)
        assert (asset.organization_id, asset.account_code) == (NORTHSTAR, "1200")


@pytest.mark.parametrize("role_name", ["Owner", "Sales"])
async def test_seed_keeps_rows_that_exist_under_another_id(sessions, password_hash, role_name):
    role_id, user_id = uuid.uuid4(), uuid.uuid4()
    async with sessions() as session:
        session.add(Organization(organization_id=NORTHSTAR, name="Northstar Electronics Demo"))
        session.add(Role(role_id=role_id, organization_id=NORTHSTAR, name=role_name))
        await session.flush()
        session.add(
            User(
                user_id=user_id,
                organization_id=NORTHSTAR,
                role_id=role_id,
                email=OWNERS[0][1],
                password_hash=password_hash,
                full_name="Existing owner",
                is_active=False,
            )
        )
        await session.commit()
    async with sessions() as session:
        added = await seed_demo(session, import_seeds())
    assert added["base"] == EXPECTED["base"] - 3
    async with sessions() as session:
        owners = await session.scalars(
            select(Role).where(Role.organization_id == NORTHSTAR, Role.name == "Owner")
        )
        assert len(list(owners)) == 1
        user = await session.get(User, user_id)
        assert (user.role_id, user.password_hash, user.full_name, user.is_active) == (
            role_id,
            password_hash,
            "Existing owner",
            False,
        )


async def test_seeded_owners_can_sign_in_to_their_own_organization(client, sessions):
    async with sessions() as session:
        await seed_demo(session, import_seeds())
    for index, (organization_id, email) in enumerate(OWNERS):
        payload = {
            "organization_id": str(organization_id),
            "email": email,
            "password": OWNER_PASSWORD,
        }
        response = await client.post("/api/base/auth/login", json=payload)
        assert response.status_code == 200
        headers = {"Authorization": f"Bearer {response.json()['access_token']}"}
        me = await client.get("/api/base/auth/me", headers=headers)
        assert me.status_code == 200
        assert me.json()["organization_id"] == str(organization_id)
        assert me.json()["email"] == email
        assert me.json()["role"] == "owner"

        foreign_tenant = demo_tenants()[1 - index]
        foreign_product = foreign_tenant.id_for("product", "LAP-01")
        product = await client.get(f"/api/inventory/products/{foreign_product}", headers=headers)
        assert product.status_code == 404
        wrong_tenant = await client.post(
            "/api/base/auth/login",
            json=payload | {"organization_id": str(foreign_tenant.organization_id)},
        )
        assert wrong_tenant.status_code == 401


@pytest.mark.parametrize(
    ("environment", "database_url"),
    [
        ("production", "postgresql+asyncpg://localhost/sector7"),
        ("local", "postgresql+asyncpg://remote.example.test/sector7"),
        ("local", "postgresql+asyncpg://localhost/sector7_test"),
        ("local", "sqlite+aiosqlite://"),
    ],
)
def test_seed_command_refuses_non_local_targets(monkeypatch, environment, database_url):
    from scripts import seed

    settings = SimpleNamespace(environment=environment, database_url=database_url)
    monkeypatch.setattr(seed, "get_settings", lambda: settings)
    with pytest.raises(RuntimeError, match="Refusing to seed"):
        seed.validate_local_database()
