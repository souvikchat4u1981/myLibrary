"""Convert PostgreSQL plain SQL dump (INSERT statements) into seed_data.json for Expo SQLite."""

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DUMP_PATH = ROOT / "Db Backup" / "dump-library-202611282303.sql"
OUT_PATH = Path(__file__).resolve().parents[1] / "assets" / "seed_data.json"

TABLES = {
    "book_shelfs": ["shelf_id", "shelf_name", "parent_shelf_id", "user_id", "shelf_image"],
    "books": [
        "book_id", "book_name", "shelf_id", "author", "publication", "format",
        "description", "language", "price", "genere", "publishing_year", "image",
        "isbn", "purchase_date", "book_name_in_english", "copy", "digital_file_name"
    ],
    "borrow": ["borrow_id", "borrow_by", "book_id", "borrow_date", "return_date", "is_return", "comment"],
    "configurations": ["config_id", "config_name", "config_value"],
    "reading_log": ["reading_id", "book_id", "reading_date", "status", "notes"],
}

INSERT_RE = re.compile(r"^INSERT INTO public\.(\w+)\s+VALUES\s*\((.*)\);\s*$", re.DOTALL)


def parse_sql_values(values_str: str) -> list:
    """Parse comma-separated SQL literal values inside VALUES (...)."""
    result = []
    i = 0
    n = len(values_str)
    while i < n:
        while i < n and values_str[i] in " \t\r\n":
            i += 1
        if i >= n:
            break
        if values_str[i] == "'":
            # Quoted string
            i += 1
            buf = []
            while i < n:
                ch = values_str[i]
                if ch == "'":
                    if i + 1 < n and values_str[i + 1] == "'":
                        buf.append("'")
                        i += 2
                    else:
                        i += 1
                        break
                else:
                    buf.append(ch)
                    i += 1
            result.append("".join(buf))
        else:
            # Unquoted token (NULL, number, true/false)
            start = i
            while i < n and values_str[i] != ",":
                i += 1
            token = values_str[start:i].strip()
            if token.upper() == "NULL":
                result.append(None)
            elif token.lower() == "true":
                result.append(1)
            elif token.lower() == "false":
                result.append(0)
            else:
                try:
                    result.append(int(token) if "." not in token else float(token))
                except ValueError:
                    result.append(token)
        # Skip comma
        while i < n and values_str[i] in " \t\r\n":
            i += 1
        if i < n and values_str[i] == ",":
            i += 1
    return result


def iter_statements(text: str):
    """Yield complete SQL statements, respecting single-quoted strings and -- comments."""
    buf = []
    in_quote = False
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        # Skip SQL line comments when outside quotes
        if not in_quote and ch == "-" and i + 1 < n and text[i + 1] == "-":
            while i < n and text[i] != "\n":
                i += 1
            continue
        buf.append(ch)
        if ch == "'":
            if in_quote and i + 1 < n and text[i + 1] == "'":
                buf.append("'")
                i += 2
                continue
            in_quote = not in_quote
        elif ch == ";" and not in_quote:
            stmt = "".join(buf).strip()
            buf = []
            if stmt:
                yield stmt
        i += 1


def main():
    if not DUMP_PATH.exists():
        raise FileNotFoundError(f"Dump not found: {DUMP_PATH}")

    text = DUMP_PATH.read_text(encoding="utf-8")
    data = {table: [] for table in TABLES}

    for stmt in iter_statements(text):
        # Strip leading comment lines if any
        lines = [ln for ln in stmt.splitlines() if not ln.strip().startswith("--")]
        clean = "\n".join(lines).strip()
        m = INSERT_RE.match(clean)
        if not m:
            continue
        table, values_str = m.group(1), m.group(2)
        if table not in TABLES:
            continue
        cols = TABLES[table]
        vals = parse_sql_values(values_str)
        if len(vals) != len(cols):
            raise ValueError(f"Column count mismatch in {table}: expected {len(cols)}, got {len(vals)} -> {vals}")
        data[table].append(dict(zip(cols, vals)))

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    OUT_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    for table, rows in data.items():
        print(f"{table}: {len(rows)} rows")
    print(f"Wrote {OUT_PATH} ({OUT_PATH.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
