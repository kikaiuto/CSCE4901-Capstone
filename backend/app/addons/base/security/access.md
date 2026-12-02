# Base endpoint access

The six application roles live in `core/roles.py`. Policies are declared in
`base/permissions.py` and enforced by `RBACGuard` on the server.

| Action | Owner | Admin | Sales | Inventory | Purchasing | Accounting |
| --- | --- | --- | --- | --- | --- | --- |
| Read current identity | Yes | Yes | Yes | Yes | Yes | Yes |
| List organization users | Yes | Yes | No | No | No | No |

Login is public and checks credentials for the supplied organization.

Creating an organization is public too, because the person creating it has no
account yet. One transaction creates the organization, its six roles, and the
creator's user with the Owner role, then returns that owner's access token. An
organization name already in use, compared without case, is refused with 409.
The same email may exist in another organization, so creation never reveals
whether it does. Passwords must be 12 to 128 characters; no other rule applies.
The new organization gets no chart of accounts yet.

Inviting users and changing roles have no endpoints yet.
