"""Archive the explicitly supplied PDF map collection without changing the exam index."""
from pathlib import Path
import argparse, importlib.util, json

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('private_pdf', ROOT / 'scripts/extract-private-materials.py')
archive = importlib.util.module_from_spec(spec)
spec.loader.exec_module(archive)
FILES = {
    'matematica.pdf': ('Matemática — coleção de mapas', 'Matemática'),
    'portugues_avancado.pdf': ('Português avançado — coleção de mapas', 'Português'),
    'portugues_basico.pdf': ('Português básico — coleção de mapas', 'Português'),
    'download_fNUsA (1).pdf': ('Morfologia — aula do Prof. Marquinho', 'Português'),
    'M178_dos_crimes_contra_a_fe_publica.pdf': ('Crimes contra a fé pública — M178', 'Direito Penal'),
    'M067_virgula.pdf': ('Vírgula — M067', 'Português'),
    'M002_substantivo_comum.pdf': ('Substantivo comum — M002', 'Português'),
    'M001_morfologia.pdf': ('Morfologia — M001', 'Português'),
    'direitos_das_pessoas_com_deficiencia.pdf': ('Direitos das pessoas com deficiência — coleção de mapas', 'Direitos das Pessoas com Deficiência'),
    'normas_da_corregedoria.pdf': ('Normas da Corregedoria — coleção de mapas', 'Normas da Corregedoria'),
    'direito_processual_civil.pdf': ('Direito Processual Civil — coleção de mapas', 'Direito Processual Civil'),
    'direito_administrativo.pdf': ('Direito Administrativo — coleção de mapas', 'Direito Administrativo'),
    'direito_constitucional.pdf': ('Direito Constitucional — coleção de mapas', 'Direito Constitucional'),
    'direito_processual_penal.pdf': ('Direito Processual Penal — coleção de mapas', 'Direito Processual Penal'),
    'direito_penal.pdf': ('Direito Penal — coleção de mapas', 'Direito Penal'),
    'informatica.pdf': ('Informática — coleção de mapas', 'Informática'),
    'raciocinio_logico.pdf': ('Raciocínio Lógico — coleção de mapas', 'Raciocínio Lógico'),
}
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', required=True, type=Path)
    options = parser.parse_args()
    documents=[]
    for filename, (title, discipline) in FILES.items():
        document=archive.process_pdf((str(options.source / filename), str(ROOT), None))
        document.update(title=title, source_type='mapa_mental', discipline=discipline, source_year=None)
        if filename == 'download_fNUsA (1).pdf':
            if document['sha256'] != 'ec94f63de32ead8dbf357c82db3fab6ef65ced7d922e881be48590f45869facb':
                raise ValueError('The visually reviewed morphology slides changed')
            # Transcribed from all five rendered source pages, including the diagram.
            reviewed = {
                1: 'MORFOLOGIA\nPROF. MARQUINHO',
                2: 'VARIÁVEIS\n1 SUBSTANTIVO\n2 ARTIGO\n3 ADJETIVO\n4 NUMERAL\n5 PRONOME\n6 VERBO\nINVARIÁVEIS\n7 ADVÉRBIO\n8 PREPOSIÇÃO\n9 CONJUNÇÃO\n10 INTERJEIÇÃO',
                3: 'Substantivo é variável e dá nome às coisas.',
                4: 'Análise sintática substantivo é núcleo:\nsujeito\nobjeto direto\nobjeto indireto\ncomplemento nominal\nadjunto adverbial\nadjunto adnominal\naposto',
                5: 'Diagrama da página: SUBSTANTIVO no centro, conectado por linhas a PRONOME, NUMERAL, ADJETIVO e ARTIGO. As linhas não têm rótulo.',
            }
            for page in document['pages']:
                text=reviewed[page['page_number']]
                page.update(body_text=text, text_sha256=archive.digest(text.encode()), text_length=len(text), extraction_status='extraido')
            document['extraction_version']='private-pdf-v1-visual-review'
            document['visual_review']={'date':'2026-10-27','pages':[1,2,3,4,5],'method':'rendered-page-transcription','reviewer':'assistant'}
        (ROOT / 'data/private/materials' / f"{document['sha256']}.json").write_text(json.dumps(document,ensure_ascii=False),encoding='utf8')
        documents.append({key:value for key,value in document.items() if key!='pages'})
        print(json.dumps({'file':filename,'pages':document['page_count'],'text_pages':sum(p['extraction_status']=='extraido' for p in document['pages'])},ensure_ascii=False),flush=True)
    result={'version':'map-library-v1','documents':documents}
    (ROOT / 'data/private/materials/map-library.json').write_text(json.dumps(result,ensure_ascii=False,indent=2),encoding='utf8')
    print(json.dumps({'documents':len(documents),'pages':sum(d['page_count'] for d in documents)}))
if __name__=='__main__': main()
