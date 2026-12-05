"""RBAC permissions for the Home dashboard.

Features: F14.
Requirements: R24.

Each dashboard endpoint uses role-based access control (RBAC)
to restrict access to authorized users within their organization.
"""

from app.core.rbac import RBACGuard
from app.core.roles import Role

# --------------------------------------------------
# INVENTORY DASHBOARD PERMISSIONS
# --------------------------------------------------

# Matches the Inventory product-read access policy.
# Review this policy with the team before merging.

READ_INVENTORY_DASHBOARD = RBACGuard(
    Role.OWNER,
    Role.ADMIN,
    Role.SALES,
    Role.INVENTORY,
    Role.PURCHASING,
)


# --------------------------------------------------
# SALES DASHBOARD PERMISSIONS
# --------------------------------------------------

# Matches the existing Sales read-access policy.
# Inventory-only and Purchasing-only roles are excluded.

READ_SALES_DASHBOARD = RBACGuard(
    Role.OWNER,
    Role.ADMIN,
    Role.SALES,
    Role.ACCOUNTING,
)
