"""Make the modules shared with the scanner importable (import this first).

Modules shared with the scanner (safe_regex, log_sanitizer,
notification_manager, thehive_integration, email templates, scanner_link)
live only in hawk-scanner/. In the image they are copied to /app/scanner; in
a source checkout they are at ../../hawk-scanner. Appended, so dashboard
modules win on name clashes.
"""
import os
import sys


def _add_shared_modules_path():
    here = os.path.dirname(os.path.abspath(__file__))
    for candidate in (os.environ.get('POIROT_SCANNER_DIR'),
                      os.path.join(here, 'scanner'),
                      os.path.join(here, '..', '..', 'hawk-scanner')):
        if candidate and os.path.isfile(os.path.join(candidate, 'safe_regex.py')):
            path = os.path.abspath(candidate)
            if path not in sys.path:
                sys.path.append(path)
            return path
    raise ImportError('Shared scanner modules not found; set POIROT_SCANNER_DIR')


SHARED_MODULES_DIR = _add_shared_modules_path()
