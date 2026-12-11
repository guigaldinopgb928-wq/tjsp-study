import './load-env.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import mysql from 'mysql2/promise';
import { databaseConfig } from '../lib/database-config.mjs';
import { privatePath, validateDocument } from './material-validation.mjs';

const root=process.cwd();
const manifest=JSON.parse(await readFile(join(root,'data/private/materials/map-library.json'),'utf8'));
if(manifest.version!=='map-library-v1') throw new Error('Invalid map library');
const documents=[];
for(const entry of manifest.documents){
 if(!/^[a-f0-9]{64}$/.test(entry.sha256)) throw new Error('Invalid map hash');
 const document=JSON.parse(await readFile(join(root,`data/private/materials/${entry.sha256}.json`),'utf8'));
 validateDocument(document,await readFile(privatePath(root,document.private_path)));
 if(document.source_type!=='mapa_mental') throw new Error('Invalid map source type');
 documents.push(document);
}
const config=databaseConfig();
const database=process.argv.find(arg=>arg.startsWith('--database='))?.slice(11);
if(database){if(!['tjspstudy_e2e','tjspstudy_test'].includes(database)||!['localhost','127.0.0.1'].includes(config.host))throw new Error('Invalid test database');config.database=database;}
const db=await mysql.createConnection(config);
try{
 await db.beginTransaction();
 for(const d of documents){
  await db.query(`INSERT INTO source_documents(id,title,source_type,source_year,source_filename,license_type,verified_at) VALUES (?,?,'mapa_mental',NULL,?,'uso_privado',UTC_TIMESTAMP(3)) ON DUPLICATE KEY UPDATE title=VALUES(title),source_type=VALUES(source_type)`,[d.id,d.title,d.source_filename]);
  await db.query(`INSERT INTO source_assets(document_id,sha256,private_path,size_bytes,page_count,extraction_version) VALUES (?,?,?,?,?,?) ON DUPLICATE KEY UPDATE document_id=document_id`,[d.id,d.sha256,d.private_path,d.size_bytes,d.page_count,d.extraction_version]);
  for(const p of d.pages) await db.query(`INSERT INTO source_pages(id,document_id,page_number,body_text,text_sha256,text_length,extraction_status,has_visual,rendered_path) VALUES (?,?,?,?,?,?,?,?,NULL) ON DUPLICATE KEY UPDATE body_text=VALUES(body_text),text_sha256=VALUES(text_sha256),text_length=VALUES(text_length),extraction_status=VALUES(extraction_status)`,[p.id,d.id,p.page_number,p.body_text,p.text_sha256,p.text_length,p.extraction_status,p.has_visual?1:0]);
 }
 await db.commit();
 console.log(JSON.stringify({documents:documents.length,pages:documents.reduce((n,d)=>n+d.page_count,0),searchable:documents.reduce((n,d)=>n+d.pages.filter(p=>p.extraction_status==='extraido').length,0)}));
}catch(error){await db.rollback();throw error;}finally{await db.end();}
