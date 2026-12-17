import csv
import json
import unittest
import tempfile
from pathlib import Path
from csv_import import convert, SCHEMA, PARITY, PARITY_SCHEMA, records, write_file

class TestCSV(unittest.TestCase):
    def setUp(self):
        workspace=tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.root=Path(workspace.name)
        self.counts={name:2 for name in SCHEMA}
        self.log=self.root/'HRB_Development_Log.csv'
        for name,keys in SCHEMA.items():
            with (self.root/(name+'.csv')).open('w',encoding='utf-8-sig',newline='') as f:
                out=csv.writer(f,lineterminator='\r\n')
                out.writerow(['id',*keys,'createdAt','updatedAt'])
                for ident in [11,4]:
                    values={k:'123' for k in keys}
                    values[keys[0]]='نص بالعربية\r\n"قيمة", 1\n  '
                    if name=='HRB_Development_Log':
                        values['summary']=None
                    date='2026-12-17T00:00:00.000Z'
                    out.writerow([ident,*values.values(),date,date])

    def test_csv_quoted_empty_and_null(self):
        self.assertEqual(list(records('a,"",,"a,b","""",\r\n')),[['a','',None,'a,b','"',None]])
        for raw in ['"bad','a,"x"trailing,b','a"b','a,\0']:
            with self.assertRaises(ValueError):
                list(records(raw))

    def test_typed_id_and_multiline_text_retained(self):
        data,report=convert(self.root,self.counts)
        self.assertEqual([row['id'] for row in data[0]['rows']],[11,4])
        self.assertEqual(data[0]['rows'][0]['ticket'],'نص بالعربية\r\n"قيمة", 1\n  ')
        self.assertEqual(data[0]['rows'][0]['priority'],123)
        self.assertEqual(data[1]['rows'][1]['total'],'123')
        self.assertIsNone(data[0]['rows'][0]['summary'])
        self.assertEqual(report['HRB_Development_Log']['unquoted_blank_cells'],2)
        self.assertEqual(data[0]['rows'][0]['version'],123)
        self.assertEqual(data[0]['rows'][0]['checks'],123)

    def test_missing_file_counts_header_and_id_rejected(self):
        with self.assertRaisesRegex(ValueError,'ROW_COUNT_MISMATCH'):
            convert(self.root)
        original=self.log.read_bytes()
        for a,b,reason in [(b'id,ticket',b'id,id','COLUMN_SCHEMA'),(b'\r\n4,',b'\r\n11,','DUPLICATE_ID'),
                           (b'\r\n4,',b'\r\n-1,','INVALID_INTEGER'),(b'2026-12-',b'2026-17-','INVALID_TIMESTAMP'),
                           (b'\r\n4,',b'\r\n4,,','COLUMN_COUNT')]:
            self.log.write_bytes(original.replace(a,b))
            with self.assertRaisesRegex(ValueError,reason):
                convert(self.root,self.counts)
        self.log.unlink()
        with self.assertRaisesRegex(ValueError,'MISSING_TABLE'):
            convert(self.root,self.counts)

    def test_optional_release_table_retains_source_dates_and_nulls(self):
        counts={**self.counts,PARITY:1}
        with self.assertRaisesRegex(ValueError,'MISSING_TABLE'):
            convert(self.root,counts)
        path=self.root/(PARITY+'.csv')
        born='2026-12-16T23:24:56.123Z'
        updated='2026-12-17T01:02:03.345Z'
        with path.open('w',encoding='utf8',newline='') as f:
            w=csv.writer(f)
            w.writerow(['id',*PARITY_SCHEMA,'createdAt','updatedAt'])
            w.writerow([7,*['11' if k!='source' else None for k in PARITY_SCHEMA],born,updated])
        tables,report=convert(self.root,counts)
        self.assertEqual(len(tables),5)
        row=tables[-1]['rows'][0]
        self.assertEqual((row['version'],row['createdAt'],row['updatedAt']),('11',born,updated))
        self.assertIsNone(row['source'])
        self.assertEqual(report[PARITY]['unquoted_blank_cells'],1)
        self.assertEqual(len(convert(self.root,self.counts)[0]),4)
        path.write_bytes(path.read_bytes().replace(born.encode(),b'2030-01-01T00:00:00.000Z'))
        with self.assertRaisesRegex(ValueError,'INVERTED_TIMESTAMP'):
            convert(self.root,counts)

    def test_private_write_never_overwrites(self):
        data,_=convert(self.root,self.counts)
        path=self.root/'tables.json'
        write_file(path,data)
        self.assertEqual(json.loads(path.read_bytes()),data)
        self.assertEqual(path.stat().st_mode&0o777,0o600)
        with self.assertRaises(FileExistsError):
            write_file(path,[])

if __name__=='__main__':
    unittest.main()
