import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { sections } from './import-discipline-classifications.mjs';

const read = path => JSON.parse(readFileSync(path, 'utf8'));
const transcriptions = read('data/private/materials/questions-transcribed.json');
const exams = read('data/private/materials/exams-validated.json');
const syllabus = read('data/curation/study-topics.json');
const norm = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[⟦⟧]/g, '').toLowerCase().replace(/\s+/g, ' ');
const names = { portugues:'Português', matematica:'Matemática', informatica:'Informática', raciocinio_logico:'Raciocínio Lógico', direito_penal:'Direito Penal', direito_processual_penal:'Direito Processual Penal', direito_processual_civil:'Direito Processual Civil', direito_constitucional:'Direito Constitucional', direito_administrativo:'Direito Administrativo', normas_corregedoria:'Normas da Corregedoria', atualidades:'Atualidades', atualidades_pcd:'Atualidades e Direitos das Pessoas com Deficiência' };
// Rules identify explicit concepts in the question, never in distractors or a whole PDF page.
// They deliberately leave ambiguous questions unclassified at topic level.
const patterns = {
 'pt-interpretacao':'conclui-se|de acordo com o texto|informacoes do texto|ideia central|sentido do texto|ponto de vista|considerando.{0,30}(texto|falas)|afirma.{0,30}texto|interpretacao',
 'pt-ponto-de-vista':'ponto de vista|opiniao do autor', 'pt-coesao':'relacao de (causa|sentido)|relacoes de sentido|coesao|referente|refere-se|substitui.{0,20}termo',
 'pt-significacao':'sentido (da|de|do)|sentido contextual|significado|expressao.{0,30}sentido', 'pt-sinonimos':'sinonim|equivalente.{0,20}sentido', 'pt-antonimos':'antonim|opoe-se|sentido contrario',
 'pt-sentido-proprio':'sentido proprio|sentido literal', 'pt-sentido-figurado':'sentido figurado|conotativ',
 'pt-substantivos':'substantivo', 'pt-adjetivos':'adjetivo', 'pt-pronomes':'pronome|pronominal', 'pt-verbos':'verbo|verbal|conjugacao|tempo.{0,15}modo', 'pt-adverbios':'adverbio', 'pt-preposicoes':'preposicao', 'pt-conjuncoes':'conjuncao|conjuncional',
 'pt-concordancia-verbal':'concordancia verbal|concordancia.{0,25}verbo', 'pt-concordancia-nominal':'concordancia nominal', 'pt-regencia-verbal':'regencia verbal', 'pt-regencia-nominal':'regencia nominal', 'pt-colocacao-pronominal':'colocacao.{0,15}pronom', 'pt-crase':'crase|acento.{0,15}grave', 'pt-pontuacao':'pontuacao|virgula|dois.pontos|ponto.e.virgula',
 'penal-293-305':'falsidade|falsificacao|documento falso|falso documento|atestado.{0,15}falso|art\\.?.{0,5}(29[3-9]|30[0-5])',
 'penal-307-308':'falsa identidade|identidade.{0,20}falsa', 'penal-311-a':'certame.{0,20}interesse publico|fraude.{0,30}certame',
 'penal-312-317':'peculato|concussao|corrupcao passiva|excesso de exacao', 'penal-319-333':'prevaricacao|corrupcao ativa|desacato|resistencia|desobediencia|condescendencia|advocacia administrativa|abandono de funcao',
 'penal-336-337':'inutilizacao de edital|subtracao.{0,30}documento', 'penal-339-347':'denunciacao caluniosa|falso testemunho|fraude processual|falsa.{0,15}comunicacao|coacao.{0,20}processo', 'penal-357-359':'exploracao de prestigio|desobediencia.{0,25}decisao judicial',
 'pp-251-258':'suspeicao|impedimento|ministerio publico', 'pp-261-267':'defensor|acusado.{0,20}defesa', 'pp-274':'funcionario.{0,15}justica', 'pp-351-372':'citacao|citacoes|intimacao|intimacoes',
 'pp-394-497':'procedimento comum|procedimento ordinario|tribunal do juri|jurado|instrucao.{0,20}julgamento|audiencia|sentenca', 'pp-531-538':'procedimento sumario', 'pp-541-548':'restauracao.{0,30}autos|autos.{0,20}extraviados', 'pp-574-667':'recurso|habeas corpus|revisao criminal|apelacao', 'pp-9099':'9[. ]?099|juizado.{0,15}criminal',
 'pc-144-155':'impedimento|suspeicao|auxiliar.{0,15}justica|escrivao', 'pc-188-275':'ato.{0,15}processua|prazo|citacao|citacoes|intimacao|intimacoes|carta precatoria', 'pc-294-311':'tutela provisoria|tutela.{0,20}urgencia|tutela.{0,20}evidencia', 'pc-318-538':'peticao inicial|contestacao|revelia|prova.{0,20}testemunhal|sentenca|cumprimento|audiencia|pericia', 'pc-994-1026':'recurso|apelacao|agravo|embargos de declaracao', 'pc-9099':'9[. ]?099|juizado.{0,15}cive', 'pc-12153':'12[. ]?153|juizado.{0,25}fazenda publica',
 'cf-direitos-individuais':'direitos.{0,25}individuais|artigo 5|art\\. 5|habeas|mandado de|liberdade|direito de propriedade|inviolav', 'cf-direitos-sociais':'direitos sociais|trabalhador', 'cf-nacionalidade':'nacionalidade|brasileiro nato|naturalizado', 'cf-administracao':'administracao publica|concurso publico|cargo publico', 'cf-servidores':'servidor|aposentadoria|remuneracao', 'cf-judiciario':'poder judiciario|orgaos.{0,25}judiciario',
 'adm-10261-1-86':'provimento|posse|exercicio|nomeacao|remocao|reintegracao|reversao|readmissao|substituicao|aproveitamento', 'adm-10261-171-175':'ferias', 'adm-10261-239-323':'deveres|proibic|responsabilidade|penalidade|processo administrativo|sindicancia|demissao|suspensao|repreensao', 'adm-improbidade':'improbidade|8[. ]?429',
 'ncgj-cap2':'correicao|correcional|corregedor permanente', 'ncgj-cap3-1-7':'livro|classificador|escrituracao|oficio de justica', 'ncgj-cap3-8':'tramitacao|movimentacao|autos|carga|vista', 'ncgj-cap3-9-19':'certidao|mandado|oficial de justica|intimacao|carta precatoria', 'ncgj-cap11':'processo eletronico|peticionamento eletronico|sistema informatizado',
 'pcd-1-13':'deficiencia|barreira|acessibilidade|inclusao', 'pcd-34-38':'deficiencia.{0,80}trabalho|trabalho.{0,80}deficiencia',
 'mat-mmc':'multiplo comum', 'mat-mdc':'divisor comum', 'mat-razao':'razao|proporc', 'mat-porcentagem':'porcentagem|percentual|%', 'mat-media-simples':'media aritmetica|media simples', 'mat-media-ponderada':'media ponderada', 'mat-juros':'juros simples', 'mat-sistemas':'x \\+ y|x.{0,8}y.{0,10}z|sistema de equac', 'mat-graficos':'grafico|tabela', 'mat-perimetro':'perimetro', 'mat-area':'area', 'mat-volume':'volume|capacidade.{0,20}reservatorio', 'mat-angulos':'angulo', 'mat-pitagoras':'pitagoras', 'mat-formas':'triangulo|trapezio|retangulo|quadrado|cubico|paralelepipedo|circunferencia',
 'win-pastas':'\\b(pastas?|arquivos?|atalhos?)\\b', 'win-desktop':'area de trabalho|area de transferencia', 'win-menus':'windows.{0,40}menu|sistema operacional',
 'word-estrutura':'word.{0,100}(documento|paragrafo)|documento.{0,70}word|formatacao.{0,50}word', 'word-layout':'word.{0,100}(pagina|quebra|cabecalho)|quebra de pagina', 'word-listas':'word.{0,100}tabela|tabela.{0,100}word', 'word-objetos':'word.{0,100}(objeto|caixa de texto)', 'word-impressao':'word.{0,100}impress',
 'excel-estrutura':'excel|planilha', 'excel-tabelas':'(excel|planilha).{0,100}grafico', 'excel-formulas':'formula|funcao.{0,30}excel|excel.{0,100}funcao', 'excel-impressao':'(excel|planilha).{0,100}impress', 'excel-dados':'excel.{0,100}(classific|orden|dados externos)',
 'info-email':'correio eletronico|e-mail|outlook|gmail', 'info-internet':'\\b(internet|url|navegadores?|sites?|pagina web|hiperlinks?)\\b', 'onedrive':'\\bonedrive\\b', 'teams-chat':'\\bteams\\b',
 'log-diagramas':'diagrama|interseccao|conjunto', 'log-sequencias-numericas':'sequencia numerica|sequencia.{0,30}numero|sequencia.{0,30}algarismo', 'log-sequencias-figurais':'sequencia.{0,40}figura|figura.{0,40}sequencia|sequencia.{0,40}simbolo', 'log-estruturas':'negacao|equivalente|proposicao|afirmacao|afirmativa', 'log-argumentacao':'argumento|premissa', 'log-relacoes':'pessoas|amigos|irmaos|ordem|posicao'
};
const topicById = new Map(syllabus.topics.map(t=>[t.id,t]));
const records=[];
for(const exam of transcriptions.exams){
 const spec=exams.exams.find(e=>e.document_id===exam.document_id&&e.source_sha256===exam.source_sha256&&e.answer_document_id);
 if(!spec)throw Error('Unverified exam source');
 const ranges=sections[spec.code];
 for(const q of exam.questions){
  if(q.status!=='ready')throw Error('Unready transcription');
  const section=[...ranges].reverse().find(r=>q.question_number>=r[0]);
  const subject=names[section[2]], normalized=norm(q.stem), matches=[];
  for(const [topicId,pattern] of Object.entries(patterns)){
   const t=topicById.get(topicId);if(!t)throw Error('Unknown syllabus topic '+topicId);
   if(t.subject!==subject && !(section[2]==='atualidades_pcd'&&t.subject==='Direitos das Pessoas com Deficiência'))continue;
   // A file or shortcut in a Word/Excel question does not establish a Windows topic.
   if(topicId.startsWith('win-')&&!/\bwindows\b|explorador de arquivos|area de trabalho/.test(normalized))continue;
   if(topicId.startsWith('word-')&&!/\bword\b/.test(normalized))continue;
   if(topicId.startsWith('excel-')&&!/\bexcel\b|\bplanilhas?\b/.test(normalized))continue;
   const hit=new RegExp(pattern).exec(normalized);if(!hit)continue;
   matches.push({topicId,evidence:normalized.slice(Math.max(0,hit.index-65),hit.index+hit[0].length+100),method:'explicit_stem_rule_v1'});
  }
  records.push({year:exam.year,number:q.question_number,documentId:exam.document_id,sourceSha256:exam.source_sha256,contentSha256:q.content_sha256,page:q.source_page_number,subject,headingPage:section[1],topics:matches});
 }
}
if(records.length!==500||new Set(records.map(r=>r.documentId+':'+r.number)).size!==500)throw Error('Unexpected corpus size');
const output={version:'radar-corpus-v1',method:'Official section headings; non-exclusive topic matches from explicit question-stem signals. Not a manual review of all topics. Missing matches do not mean that a topic was absent.',transcriptionManifestSha256:createHash('sha256').update(readFileSync('data/private/materials/questions-transcribed.json')).digest('hex'),syllabusVersion:syllabus.version,years:[...new Set(records.map(r=>r.year))],questions:records};
writeFileSync('data/curation/radar-corpus.json',JSON.stringify(output,null,2));
console.log(JSON.stringify({questions:records.length,topicIdentified:records.filter(r=>r.topics.length).length,subjects:[...new Set(records.map(r=>r.subject))],years:output.years}));
