"""Tiny SQL engine for the MySQL / SQL Server / Oracle scanner tests.

Understands just what the scanners send for table data:
  SELECT [TOP n] <cols> FROM <table> [WHERE <col> > <param>] [ORDER BY <col>]
         [LIMIT %s | FETCH FIRST n ROWS ONLY]
Like a real database it returns rows in *storage* order, not key order,
unless the query has ORDER BY - which is what exposes scanners that rely on
an implicit order.
"""
import re

IDENT = r'[`"\[]?([A-Za-z_][\w$]*)[`"\]]?'


class Table:
    def __init__(self, columns, rows, pk=None):
        self.columns = columns   # e.g. ["id", "email", "notes"]
        self.rows = rows         # list of tuples, in "storage" order
        self.pk = pk


def _ident(token):
    m = re.fullmatch(IDENT, token.strip())
    if m:
        return m.group(1)
    m = re.search(r"DBMS_LOB\.SUBSTR\(\s*" + IDENT, token)  # Oracle CLOB
    if m:
        return m.group(1)
    raise AssertionError(f"unexpected select item: {token!r}")


def run_select(sql, tables, params=(), binds=None):
    """Execute a scanner data query; returns (rows, returned_columns)."""
    s = " ".join(sql.split())
    m = re.match(r"SELECT (?:TOP (\d+) )?(.+?) FROM (.+?)(?: WHERE (.+?))?(?: ORDER BY (\S+))?"
                 r"(?: LIMIT %s| FETCH FIRST (\d+) ROWS ONLY)?$", s)
    assert m, f"unexpected SQL: {s}"
    top, cols, table_ref, where, order, fetch = m.groups()
    table = tables[_ident(table_ref.split(".")[-1])]
    cols = [_ident(c) for c in re.split(r",\s*(?![^()]*\))", cols)]
    idx = [table.columns.index(c) for c in cols]
    rows = list(table.rows)
    params = list(params)
    if where:
        wm = re.fullmatch(IDENT + r" > (%s|:\w+)", where.strip())
        assert wm, f"unexpected WHERE: {where}"
        col, ph = wm.groups()
        value = params.pop(0) if ph == "%s" else binds[ph[1:]]
        ci = table.columns.index(col)
        rows = [r for r in rows if r[ci] > value]
    if order:
        oi = table.columns.index(_ident(order))
        rows.sort(key=lambda r: r[oi])
    limit = int(top) if top else int(fetch) if fetch else (params.pop(0) if s.endswith("LIMIT %s") else None)
    if limit is not None:
        rows = rows[:limit]
    return [tuple(r[i] for i in idx) for r in rows]


class Checkpoints:
    """In-memory stand-in for checkpoint_manager."""

    def __init__(self):
        self.saved = {}

    def init_checkpoints(self):
        pass

    def get_checkpoint(self, source, table):
        return self.saved.get((source, table))

    def save_checkpoint(self, source, table, **kw):
        self.saved[(source, table)] = kw
