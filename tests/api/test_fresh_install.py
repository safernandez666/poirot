import pytest

pytestmark = pytest.mark.api


@pytest.mark.parametrize("url", [
    "/api/dashboard/overview",
    "/api/alerts?min_confidence=0.5",
    "/api/stats",
    "/api/alerts/export",
])
def test_endpoints_work_before_the_first_scan(as_role, url):
    # The API creates the DB on a fresh install; it used to lack the
    # confidence column until the scanner ran, making these return 500.
    assert as_role("viewer").get(url).status_code == 200
