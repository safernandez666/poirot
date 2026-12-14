import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Dashboard API modules (secret_masking, safe_regex, ...) and scanner modules
for sub in ("dashboard/api", "hawk-scanner"):
    path = os.path.join(ROOT, sub)
    if path not in sys.path:
        sys.path.insert(0, path)
