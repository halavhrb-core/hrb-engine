"""Strict conversion of the four or five HRB n8n system-column CSV exports.

The CSV exporter does not encode column types or distinguish NULL from an
unquoted empty string. Explicitly quoted empty strings are retained. The JSON
file preserves system fields as exported except for parsing positive integer IDs.
"""
import argparse
import datetime
import hashlib
import json
import os
import re
from pathlib import Path

SCHEMA = {
    "HRB_Development_Log": "ticket area priority summary acceptance version sha event proof checks".split(),
    "HRB_Dev_Proof": "area ticket sha version build suite artifact total passed failed skipped report checks scope reference".split(),
    "HRB_Dev_Docs": "key area ticket sha state priority fingerprint document verify nextStep recordedBy".split(),
    "HRB_Dev_Runs": "run day origin daily ceiling state changed total passed pending details".split(),
}
COUNTS = dict(zip(SCHEMA, [22, 3, 13, 6]))
# Verified against the source UI for both pages of the 22-row export.
NUMERIC_LOG_FIELDS = frozenset({'priority','version','checks'})
LOG_NULLS = {'priority':11,'summary':11,'acceptance':11,'version':8,'checks':3}
CELL = re.compile(r'(?:"((?:[^"]|"")*)"|([^,"\r\n]*))(,|\r\n|\n|\r|\Z)')
TS = re.compile(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z')
DIGITS = re.compile(r'(?:0|[1-9][0-9]*)')

def require(value, code):
    if not value:
        raise ValueError(code)

def records(text):
    require('\0' not in text and text, 'INVALID_CSV')
    pos, row = 0, []
    while pos < len(text):
        m = CELL.match(text, pos)
        require(m, 'MALFORMED_CSV')
        quoted, bare, ending = m.groups()
        row.append(quoted.replace('""','"') if quoted is not None else (bare or None))
        pos = m.end()
        if ending == ',' and pos == len(text):
            row.append(None)
        if ending != ',' or pos == len(text):
            yield row
            row = []

def number(value):
    require(value and DIGITS.fullmatch(value) and len(value) <= 16, 'INVALID_INTEGER')
    n = int(value)
    require(n <= 9007199254740991, 'UNSAFE_INTEGER')
    return n

def timestamp(value):
    require(value and TS.fullmatch(value), 'INVALID_TIMESTAMP')
    try:
        return datetime.datetime.fromisoformat(value)
    except ValueError:
        raise ValueError('INVALID_TIMESTAMP') from None

PARITY='HRB_Release_Parity'
PARITY_SCHEMA='app project repo branch head deployed version deployment domain build artifact fileHash receipt suite state sourceCount reference source'.split()
def convert(directory, counts=COUNTS, numeric_log_fields=NUMERIC_LOG_FIELDS):
    directory = Path(directory)
    schema={**SCHEMA,PARITY:PARITY_SCHEMA} if PARITY in counts else SCHEMA
    require(set(counts)==set(schema) and all(type(n) is int and n>0 for n in counts.values()),'EXPECTED_COUNTS_REQUIRED')
    require(set(numeric_log_fields)<={'priority','version','checks'},'NUMERIC_FIELD_UNKNOWN')
    tables, report = [], {}
    for name, keys in schema.items():
        path = directory/(name+'.csv')
        require(path.is_file() and not path.is_symlink(), 'MISSING_TABLE')
        raw = path.read_bytes()
        parsed = records(raw.decode('utf-8-sig'))
        header = ['id',*keys,'createdAt','updatedAt']
        require(next(parsed,None)==header,'COLUMN_SCHEMA_MISMATCH')
        rows,seen=[],set()
        numeric = numeric_log_fields if name=='HRB_Development_Log' else ()
        for fields in parsed:
            require(len(fields)==len(header),'COLUMN_COUNT_MISMATCH')
            row = dict(zip(header, fields))
            ident = number(row['id'])
            require(ident>0 and ident not in seen,'INVALID_OR_DUPLICATE_ID')
            seen.add(ident)
            row['id'] = ident
            require(timestamp(row['createdAt'])<=timestamp(row['updatedAt']),'INVERTED_TIMESTAMP')
            for k in numeric:
                if row[k] is not None:
                    row[k]=number(row[k])
            rows.append(row)
        require(len(rows)==counts[name], 'ROW_COUNT_MISMATCH')
        if counts==COUNTS or counts=={**COUNTS,PARITY:4}:
            expected=LOG_NULLS if name=='HRB_Development_Log' else {'source':2,'build':1} if name==PARITY else {}
            require(all(sum(r[k] is None for r in rows)==expected.get(k,0) for k in keys),'SOURCE_NULL_COUNT_MISMATCH')
        columns=[{'name':k,'type':'number' if k in numeric else 'string'} for k in keys]
        tables.append({'name':name,'columns':columns,'rows':rows})
        report[name]={'csv_sha256':hashlib.sha256(raw).hexdigest(),'rows':len(rows),
                      'unquoted_blank_cells':sum(row[k] is None for row in rows for k in keys)}
    return tables, report

def write_file(target,tables):
    data = (json.dumps(tables,ensure_ascii=False,separators=(',',':'))+'\n').encode()
    fd = os.open(target, os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
    try:
        with os.fdopen(fd,'wb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        require(Path(target).read_bytes()==data,'FILE_CHECK_FAILED')
    except Exception:
        Path(target).unlink(missing_ok=True)
        raise
    return hashlib.sha256(data).hexdigest()

def main():
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('directory',type=Path)
    cli.add_argument('output',type=Path)
    cli.add_argument('--counts',type=Path,help='JSON file with an exact count for each table')
    cli.add_argument('--numeric-log-fields',nargs='*',default=sorted(NUMERIC_LOG_FIELDS))
    cli.add_argument('--parity',action='store_true',help='Include the 30-node export release table')
    args=cli.parse_args()
    try:
        counts=json.loads(args.counts.read_bytes()) if args.counts else COUNTS
        if args.parity and not args.counts: counts={**COUNTS,PARITY:4}
        require(args.parity==(PARITY in counts),'PARITY_EXPORT_REQUIRED')
        tables,report=convert(args.directory,counts,args.numeric_log_fields)
        sha=write_file(args.output,tables)
        print(json.dumps({'tables':report,'sha256':sha,'numeric_log_fields':args.numeric_log_fields,
           'unquoted_blank_policy':'null','quoted_empty_policy':'empty string'},indent=2))
    except Exception as exc:
        reason=str(exc) if isinstance(exc,ValueError) and re.fullmatch('[A-Z_]+',str(exc)) else type(exc).__name__
        raise SystemExit('CSV_CONVERSION_BLOCKED '+reason) from None

if __name__=='__main__':
    main()
