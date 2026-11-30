import asyncio

from sqlalchemy.engine import make_url

from app.addons.base.data.demo import DEMO_PASSWORD, owner_email
from app.core.config import get_settings
from app.core.db import get_engine, get_session_factory
from app.core.modules.loading import import_models, import_seeds
from app.core.seeding import demo_tenants, seed_demo

LOCAL_HOSTS = frozenset({"postgres", "localhost", "127.0.0.1"})


def validate_local_database() -> None:
    settings = get_settings()
    url = make_url(settings.database_url)
    if (
        settings.environment.lower() != "local"
        or url.database != "sector7"
        or url.host not in LOCAL_HOSTS
        or not url.drivername.startswith("postgresql+")
    ):
        raise RuntimeError(
            "Refusing to seed: expected local PostgreSQL 'sector7' database. "
            "Never run this demo seeder against staging, production, or sector7_test."
        )


async def main() -> None:
    validate_local_database()
    import_models()
    async with get_session_factory()() as session:
        added = await seed_demo(session, import_seeds())
    await get_engine().dispose()
    for tenant in demo_tenants():
        print(f"{tenant.name}: {tenant.organization_id}")
        print(f"  Owner email: {owner_email(tenant)}")
    for addon, count in added.items():
        print(f"  {addon}: {count} new row(s)")
    print(f"New local demo owners use password: {DEMO_PASSWORD}")
    print("Existing accounts and passwords are preserved.")
    print("No journal postings, inventory movements, or sales history were created.")


if __name__ == "__main__":
    asyncio.run(main())
