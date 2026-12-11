import {readdir,readFile,writeFile} from 'node:fs/promises';
import {join,relative,basename} from 'node:path';
import {createHash} from 'node:crypto';
const root=process.cwd(), assets={};
const transcription=JSON.parse(await readFile('data/private/materials/questions-transcribed.json','utf8'));
const referencedFigures=new Set(transcription.exams.flatMap(exam=>exam.questions.flatMap(question=>question.figures.map(figure=>figure.private_path))));
async function visit(directory){for(const item of await readdir(directory,{withFileTypes:true})){const path=join(directory,item.name);if(item.isDirectory())await visit(path);else if(/\.(pdf|png)$/i.test(item.name)||(relative(root,directory).replaceAll('\\','/')==='data/private/flashcard-downloads'&&item.name==='TJSP_4000_Flashcards_Pacote_Completo.zip')){const bytes=await readFile(path);const sha256=createHash('sha256').update(bytes).digest('hex');assets[relative(root,path).replaceAll('\\','/')]={sha256,size:bytes.length,blobPath:`materials/${sha256}/${basename(path)}`};}}}
await visit(join(root,'data/private'));
for(const path of Object.keys(assets))if(path.startsWith('data/private/question-figures/')&&!referencedFigures.has(path))delete assets[path];
await writeFile(join(root,'data/curation/private-assets-manifest.json'),JSON.stringify(assets,null,2)+'\n');
console.log(JSON.stringify({files:Object.keys(assets).length,bytes:Object.values(assets).reduce((n,a)=>n+a.size,0)}));
