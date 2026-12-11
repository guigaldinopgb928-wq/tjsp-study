import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import ts from 'typescript';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
export function loadRetrieval(path=resolve(root,'lib/server/study-retrieval.ts')) {
 const output={exports:{}};
 const code=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('module','exports',code)(output,output.exports);
 return output.exports;
}
export function readLocalStudyPages() {
 const folder=resolve(root,'data/private/materials');const rows=[];
 for(const name of readdirSync(folder).filter(name=>name.endsWith('.json'))) {
  const document=JSON.parse(readFileSync(resolve(folder,name),'utf8'));
  const type=document.source_type??(name==='edital-02-2026.json'?'edital':null);
  if(!['apostila','mapa_mental','prova','edital'].includes(type)||!Array.isArray(document.pages))continue;
  for(const page of document.pages)rows.push({...page,document_id:document.id,title:document.title,source_type:type,extraction_status:page.extraction_status??'extraido'});
 }
 return rows;
}
const basics='af8ab21c-d682-582f-bb2e-070645d91c78';
const specifics='67cde96e-e8dd-5731-a8eb-3203cac00860';
const topical=(id,first,last,title)=>source=>(source.documentId===id&&source.page>=first&&source.page<=last)||title.test(source.title);
// Each case requires both a relevant document/section and subject matter in the excerpt.
// These checks evaluate retrieval only, not whether a generated answer is pedagogically correct.
export const cases=[
 {id:'portugues',question:'Quando eu coloco aquele acento no a? Estou falando de crase.',source:topical(basics,46,115,/Português|Vírgula/),terms:[/crase/,/preposi|artigo/]},
 {id:'matematica',question:'Como calculo 20 por cento de 200?',source:topical(basics,116,165,/Matemática/),terms:[/porcent|percent|por cento/]},
 {id:'logica',question:'Como negar uma condicional se P então Q?',source:topical(basics,166,200,/Raciocínio/),terms:[/condicional/,/nega|fals|verdade/]},
 {id:'informatica',question:'RAM e SSD são a mesma coisa?',source:topical(basics,201,256,/Informática/),terms:[/ram/,/ssd|armazen|memoria/]},
 {id:'penal',question:'Qual a diferença entre falsidade ideológica e falsificação de documento?',source:topical(specifics,6,47,/Direito Penal|fé pública/),terms:[/ideologica/,/falsifica|documento/]},
 {id:'processo_penal',question:'No CPP quantos jurados compõem o Conselho de Sentença?',source:topical(specifics,48,109,/Processual Penal/),terms:[/conselho de sentenca/,/7|sete/]},
 {id:'constitucional',question:'Na CF o que são direitos sociais?',source:topical(specifics,110,136,/Constitucional/),terms:[/direitos sociais/,/educacao|saude|trabalho/]},
 {id:'administrativo',question:'Improbidade por enriquecimento ilícito é igual a prejuízo ao erário?',source:topical(specifics,137,190,/Administrativo/),terms:[/enriquecimento/,/ilicito|erario/]},
 {id:'processo_civil',question:'No CPC como diferenciar impedimento e suspeição do juiz?',source:topical(specifics,191,289,/Processual Civil/),terms:[/impedimento/,/suspeicao/]},
 {id:'corregedoria',question:'Correição ordinária e extraordinária: o que muda?',source:topical(specifics,290,341,/Corregedoria/),terms:[/correi/,/ordinaria/]},
 {id:'pcd',question:'Na LBI o que é uma residência inclusiva?',source:topical(specifics,342,350,/deficiência/),terms:[/residencia/,/inclusiva/]},
 {id:'atualidades',question:'Quais temas de atualidades constam no conteúdo programático do edital?',source:s=>s.sourceType==='edital',terms:[/atualidades/,/acontecimento|fato|noticia|politic|social/]},
 {id:'redacao',question:'Como a redação será avaliada segundo o edital?',source:s=>s.sourceType==='edital',terms:[/redacao/,/avali|criterio|tema|estrutura/]},
 {id:'edital',question:'No edital qual a duração da prova objetiva e redação?',source:s=>s.sourceType==='edital',terms:[/prova/,/duracao|horas/]},
 {id:'continuacao',question:'Pode explicar de outro jeito, com uma frase mais fácil?',history:['Como funciona a crase?','Não entendi ainda'],source:topical(basics,46,115,/Português/),terms:[/crase/,/preposi|artigo/]},
];
export function evaluateRetrieval(retrieval=loadRetrieval()) {
 const corpus=retrieval.indexStudyPages(readLocalStudyPages());
 const results=cases.map(item=>{
  const sources=retrieval.rankStudySources(corpus,item.question,item.history??[]);
  const relevant=source=>item.source(source)&&item.terms.every(term=>term.test(retrieval.normalizeStudyText(source.excerpt)));
  return {id:item.id,passed:sources.slice(0,3).some(relevant),relevantRank:sources.findIndex(relevant)+1,
   returned:sources.length,topSources:sources.slice(0,3).map(s=>({title:s.title,page:s.page}))};
 });
 return {checks:results.length,passed:results.filter(r=>r.passed).length,results};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 const report=evaluateRetrieval();console.log(JSON.stringify(report,null,2));
 if(report.passed!==report.checks)process.exitCode=1;
}
