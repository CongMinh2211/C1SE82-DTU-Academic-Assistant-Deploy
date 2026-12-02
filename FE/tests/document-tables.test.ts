import test from 'node:test';
import assert from 'node:assert/strict';
import {documentTables,excelRecords} from '../lib/document-tables';
test('Markdown và TSV giữ phần dẫn, ghi chú và ô trống',()=>{
 const blocks=documentTables('Mở đầu\n| Môn | Lớp |\n| --- | --- |\n| MGT 403 | Q |\n| CHI 116 | |\nGhi chú\nA\tB\n1\t2\n3\t4');
 assert.deepEqual(blocks[0],{text:'Mở đầu'});
 assert.deepEqual(blocks[1],{headers:['Môn','Lớp'],rows:[['MGT 403','Q'],['CHI 116','']]});
 assert.deepEqual(blocks[2],{text:'Ghi chú'});
 assert.deepEqual(blocks[3],{headers:['A','B'],rows:[['1','2'],['3','4']]});
});
test('Không đoán bảng; hàng thiếu cột và dấu pipe escape được giữ',()=>{
 assert.deepEqual(documentTables('Nội dung | minh họa'),[{text:'Nội dung | minh họa'}]);
 assert.deepEqual(documentTables('A | B\n--- | ---\n1 | 2\n3 | 4 | 5')[1],{text:'3 | 4 | 5'});
 assert.deepEqual(documentTables('A\tB\n1\t2'),[{text:'A\tB\n1\t2'}]);
 assert.deepEqual(documentTables('A | B\n--- | ---\nx \\| y | z')[0],{headers:['A','B'],rows:[['x | y','z']]});
});
test('Excel giữ đúng số hàng và giá trị, chuẩn hóa tọa độ cột',()=>{
 const records=excelRecords('[Sheet DL | Hàng 2] Môn (A2): MGT 403 | Lớp (B2): Q\n[Sheet DL | Hàng 3] Môn (A3): CHI 116 | Lớp (B3): A');
 assert.equal(records.length,2);
 assert.deepEqual(records[1].fields,[{label:'Môn',value:'CHI 116'},{label:'Lớp',value:'A'}]);
 assert.equal(records[1].row,'3');
});
