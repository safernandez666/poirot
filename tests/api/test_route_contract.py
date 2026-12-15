"""Route contract: every /api route keeps its methods and access level, and
every GET answers the same status code for an admin.

Guards refactors that move endpoints around (e.g. splitting api.py into
blueprints): a route dropped, renamed, left without its require_role, or a
handler broken by a missing import shows up here.

Regenerate after an intentional API change:
    POIROT_UPDATE_ROUTE_CONTRACT=1 pytest tests/api/test_route_contract.py
and review the diff of route_contract.json.
"""
import json
import os

import pytest

pytestmark = pytest.mark.api

GOLDEN = os.path.join(os.path.dirname(__file__), "route_contract.json")

# GETs with side effects or that need external services; their access level
# is still checked, only the admin smoke call is skipped.
SMOKE_SKIP = {
    "/api/scanner/stream",          # long-lived SSE stream
    "/api/sources/health",          # probes configured data sources
    "/api/config/sources/health",
    "/api/thehive/sync",
}


def _access(view):
    """'public', 'auth' or 'role:<a,b>' from the decorator chain."""
    import auth_middleware
    auth_code = auth_middleware.require_auth(lambda: None).__code__
    seen, stack, found_auth, roles = set(), [view], False, None
    while stack:
        fn = stack.pop()
        if id(fn) in seen or not callable(fn):
            continue
        seen.add(id(fn))
        code = getattr(fn, "__code__", None)
        if code is auth_code:
            found_auth = True
        if code is not None and "roles" in code.co_freevars:
            roles = fn.__closure__[code.co_freevars.index("roles")].cell_contents
        stack.extend(c.cell_contents for c in (getattr(fn, "__closure__", None) or ())
                     if callable(getattr(c, "cell_contents", None)))
        if getattr(fn, "__wrapped__", None):
            stack.append(fn.__wrapped__)
    if roles:
        return "role:" + ",".join(sorted(roles))
    return "auth" if found_auth else "public"


def _path(rule):
    path = rule.rule
    for arg in rule.arguments:
        path = path.replace(f"<{arg}>", "x").replace(f"<int:{arg}>", "1").replace(f"<path:{arg}>", "x")
    return path


def _contract(api_module, as_role):
    app = api_module.app
    admin = as_role("admin")
    contract = {}
    for rule in sorted(app.url_map.iter_rules(), key=lambda r: r.rule):
        if not rule.rule.startswith("/api/"):
            continue
        for method in sorted(rule.methods - {"HEAD", "OPTIONS"}):
            entry = {"access": _access(app.view_functions[rule.endpoint])}
            if method == "GET" and rule.rule not in SMOKE_SKIP:
                entry["admin_get_status"] = admin.get(_path(rule)).status_code
            contract[f"{method} {rule.rule}"] = entry
    return contract


def test_route_contract(api_module, as_role):
    current = _contract(api_module, as_role)
    if os.environ.get("POIROT_UPDATE_ROUTE_CONTRACT") or not os.path.exists(GOLDEN):
        with open(GOLDEN, "w") as f:
            json.dump(current, f, indent=1, sort_keys=True)
            f.write("\n")
        pytest.skip("route_contract.json regenerated; review and commit it")
    with open(GOLDEN) as f:
        golden = json.load(f)
    assert sorted(current) == sorted(golden), "routes added/removed"
    diff = {k: (golden[k], current[k]) for k in golden if golden[k] != current[k]}
    assert not diff, json.dumps(diff, indent=1)
    assert not [k for k, v in current.items() if v.get("admin_get_status") == 500], "GET returned 500"
