"""Extract individual questions from the received vector PDFs, retaining source coordinates.

Requires PyMuPDF. Does not call AI or change a database. Uncertain records are
quarantined; the source answer-key manifest is never inferred or modified.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1] / 'work/pdf-tools'))
import pymupdf as fitz

PRIVATE = ROOT / 'data/private/materials'
TARGET = PRIVATE / 'questions-transcribed.json'
Q = re.compile(r'^(\d{2,3})\.\s*(.*)$')
OPTION = re.compile(r'^\(([A-E])\)\s*(.*)$')
PASSAGE = re.compile(r'(?:Leia|Para responder|O enunciado).{0,250}?quest[õo]es.{0,55}?(\d{1,3})\s+(a|e)\s+(\d{1,3})', re.I|re.S)
HEADINGS = re.compile(r'^(?:L[ÍI]NGUA PORTUGUESA|CONHECIMENTOS (?:GERAIS|ESPEC[ÍI]FICOS)|MATEM[ÁA]TICA|INFORM[ÁA]TICA|RACIOC[ÍI]NIO L[ÓO]GICO|ATUALIDADES|NO[ÇC][ÕO]ES DE DIREITO|DIREITO (?:PENAL|PROCESSUAL PENAL|CIVIL|PROCESSUAL CIVIL|CONSTITUCIONAL|ADMINISTRATIVO)|R\s*A\s*S\s*C\s*U\s*N\s*H\s*O)$', re.I)

def digest(value):
    return hashlib.sha256(value if isinstance(value, bytes) else value.encode('utf8')).hexdigest()

def clean(value):
    value = value.replace('\xad\n', '').replace('\xad', '').replace('\x00', '').replace('\ufeff', '')
    value = re.sub(r'(\w)-\n(?=[a-záéíóúâêôãõç])', r'\1', value)
    value = value.replace('-\n-', '-')
    value = re.sub(r'[ \t]+', ' ', value)
    return re.sub(r' *\n *', '\n', value).strip()

def regions(page, year, number):
    width,height=page.rect.width,page.rect.height
    mid=width/2
    top,bottom=22,height-34
    if year==2014 and number==3:
        return [(22,48,width-22,359),(22,359,mid-2,bottom),(mid+2,359,width-22,bottom)]
    if year==2014 and number==6:
        return [(22,0,width-22,218),(22,218,mid-2,bottom),(mid+2,218,width-22,bottom)]
    if year==2014 and number==14:
        return [(22,0,mid-2,413),(mid+2,0,width-22,413),(22,413,width-22,bottom)]
    if year==2021 and number==25:
        return [(22,top,width-22,bottom)]
    # Page 2014 includes questions very near the top, unlike the other booklets.
    if year==2014:top=0
    return [(22,top,mid-2,bottom),(mid+2,top,width-22,bottom)]

def page_lines(page, year, number):
    result=[]
    strokes=[d['rect'] for d in page.get_drawings() if d['rect'].height<0.2 and d['rect'].width>8]
    for col,box in enumerate(regions(page,year,number)):
        data=page.get_text('rawdict',clip=fitz.Rect(box),flags=fitz.TEXTFLAGS_RAWDICT & ~fitz.TEXT_PRESERVE_IMAGES)
        lines=[]
        for block in data['blocks']:
            if 'lines' not in block:continue
            for line in block['lines']:
                original=''.join(''.join(c['c'] for c in s['chars']) for s in line['spans'])
                text=original.strip()
                if not text:continue
                if HEADINGS.fullmatch(text) or re.search(r'(?:TJSP|tjsp)\d{4}\s*/',text) or 'Confidencial até' in text:continue
                pieces=[]
                for span in line['spans']:
                    value=''.join(c['c'] for c in span['chars'])
                    is_label=bool(re.fullmatch(r'\s*(?:\d{2,3}\.|\([A-E]\))\s*',value))
                    marked='';active=False
                    for char in span['chars']:
                        x0,y0,x1,y1=char['bbox'];cx=(x0+x1)/2
                        highlighted=not is_label and not char['c'].isspace() and (bool(span['flags']&16) or any(r.x0<=cx<=r.x1 and y1-4<=r.y0<=y1+1 for r in strokes))
                        if highlighted!=active:marked+='⟦' if highlighted else '⟧';active=highlighted
                        marked+=char['c']
                    if active:marked+='⟧'
                    pieces.append(marked)
                text=''.join(pieces)
                # Printed answer blanks are represented by whitespace and a rule.
                if any(line['bbox'][1]<=r.y0<=line['bbox'][3] and r.x0<line['bbox'][2] and r.x1>line['bbox'][0] for r in strokes):
                    text=re.sub(r'[ \u2003\u2002]{4,}',' ____ ',text)
                text=text.strip()
                lines.append({'text':text,'page':number,'column':col,'bbox':[round(x,3) for x in line['bbox']]})
        # Numeric labels and their prose can be separate text objects at the same y.
        lines.sort(key=lambda x:(round(x['bbox'][1]/2)*2,x['bbox'][0]))
        merged=[]
        for line in lines:
            if merged and abs(merged[-1]['bbox'][1]-line['bbox'][1])<2 and line['bbox'][0]>=merged[-1]['bbox'][2]-1:
                old=merged[-1];old['text']+=' '+line['text'];old['bbox']=[min(old['bbox'][0],line['bbox'][0]),min(old['bbox'][1],line['bbox'][1]),max(old['bbox'][2],line['bbox'][2]),max(old['bbox'][3],line['bbox'][3])]
            else:merged.append(line)
        result.extend(line for line in merged if not HEADINGS.fullmatch(line['text'].replace('⟦','').replace('⟧','')) and line['text'].replace('⟦','').replace('⟧','')!='CONHECIMENTOS EM DIREITO')
    return result

def text(lines):return clean('\n'.join(line['text'] for line in lines))
def plain(value):return value.replace('⟦','').replace('⟧','')

def text_outside_figures(lines, figures, placement):
    selected=[f for f in figures if f['placement']==placement]
    def inside(line):
        box=fitz.Rect(line['bbox'])
        return any(line['page']==f['page_number'] and (box & fitz.Rect(f['bbox'])).get_area()>box.get_area()*0.85 for f in selected)
    return text([line for line in lines if not inside(line)])

def source_regions(lines, all_lines, pdf, year):
    regions_found=[]
    for page,col in dict.fromkeys((x['page'],x['column']) for x in lines):
        part=[x for x in lines if x['page']==page and x['column']==col]
        box=regions(pdf[page-1],year,page)[col]
        start=max(box[1],part[0]['bbox'][1]-1)
        end=box[3]
        after=part[-1]['stream_index']+1
        if after<len(all_lines) and (all_lines[after]['page'],all_lines[after]['column'])==(page,col):end=all_lines[after]['bbox'][1]-1
        regions_found.append({'page':page,'column':col,'bbox':[box[0],start,box[2],max(start+1,end)]})
    return regions_found

def visual_rects(page):
    rects=[]
    for item in page.get_image_info():
        rect=fitz.Rect(item['bbox'])
        if rect.width>5 and rect.height>5:rects.append(rect)
    for rect in page.cluster_drawings(x_tolerance=7,y_tolerance=7):
        if rect.width<4 or rect.height<4 or rect.get_area()<45:continue
        if rect.height>page.rect.height*.6 and rect.width<10:continue
        rects.append(rect)
    # Image overlays and vectors from the same diagram become one crop.
    merged=[]
    for r in rects:
        for existing in merged:
            expanded=existing+(-4,-4,4,4)
            if expanded.intersects(r):existing.include_rect(r);break
        else:merged.append(fitz.Rect(r))
    return merged

def render_figures(question,pdf,document,all_lines,year):
    figures=[];seen=set();visual_cache={}
    groups=[('enunciado',question['stem_lines'])]+[(f'alternativa {letter}',ls) for letter,ls in question['option_lines'].items()]+[(f'texto de apoio {i+1}',ls) for i,ls in enumerate(question['passage_lines'])]
    for placement,lines in groups:
        if not lines:continue
        for area in source_regions(lines,all_lines,pdf,year):
            page=pdf[area['page']-1];region=fitz.Rect(area['bbox'])
            if area['page'] not in visual_cache:visual_cache[area['page']]=visual_rects(page)
            visuals=visual_cache[area['page']]
            matching=[]
            for r in visuals:
                center=fitz.Point((r.x0+r.x1)/2,(r.y0+r.y1)/2)
                if center in region and r.y0>=region.y0-4 and r.y1<=region.y1+5:
                    matching.append(r)
            # Keep separate alternatives separate, but combine adjacent elements of one figure.
            clusters=[]
            for r in matching:
                for c in clusters:
                    if (c+(-18,-10,18,10)).intersects(r):c.include_rect(r);break
                else:clusters.append(fitz.Rect(r))
            for r in sorted(clusters,key=lambda r:(round(r.y0/15),r.x0)):
                crop=(r+(-12,-12,12,12)) & region
                if crop.height<8 or crop.width<8:continue
                key=(area['page'],tuple(round(x,1) for x in crop))
                if key in seen:continue
                seen.add(key)
                png=page.get_pixmap(matrix=fitz.Matrix(2,2),clip=crop,alpha=False).tobytes('png')
                sha=digest(png);relative=f'data/private/question-figures/{sha}.png';target=ROOT/relative;target.parent.mkdir(parents=True,exist_ok=True)
                if not target.exists():target.write_bytes(png)
                figures.append({'private_path':relative,'sha256':sha,'page_number':area['page'],'caption':f'Figura do {placement}' if placement=='enunciado' else f'Figura da {placement}' if placement.startswith('alternativa') else f'Figura do {placement}','placement':placement,'bbox':[round(x,3) for x in crop],'size_bytes':len(png)})
    return figures

def extract(document, spec):
    pdf=fitz.open(ROOT/document['private_path'])
    lines=[]
    for number,page in enumerate(pdf,1):
        if number==1:continue
        lines.extend(page_lines(page,spec['year'],number))
    for i,line in enumerate(lines):line['stream_index']=i
    starts=[]
    for i,line in enumerate(lines):
        match=Q.match(line['text'])
        if match and 1<=int(match[1])<=spec['count']:
            # A true label sits at the left edge of its reading region.
            box=regions(pdf[line['page']-1],spec['year'],line['page'])[line['column']]
            if line['bbox'][0]-box[0]<25:starts.append((i,int(match[1])))
    numbers=[n for _,n in starts]
    shared=[];chunks={}
    # Include text preceding question 1: often the main reading passage.
    previous=0
    for pos,(start,n) in enumerate(starts):
        end=starts[pos+1][0] if pos+1<len(starts) else len(lines)
        chunks.setdefault(n,[]).append(lines[start:end])
    candidates=[lines[:starts[0][0]]] if starts else []
    for n,groups in chunks.items():
        if len(groups)!=1:continue
        chunk=groups[0]
        # Shared texts are located after the last option, before the next label.
        option_positions=[i for i,line in enumerate(chunk) if OPTION.match(line['text'])]
        start_search=option_positions[-1]+1 if option_positions else 1
        for i in range(start_search,len(chunk)):
            snippet=plain(' '.join(x['text'] for x in chunk[i:i+5]))
            if re.match(r'^(?:Leia|Para responder|O enunciado|Observe a planilha)\b',plain(chunk[i]['text']),re.I) and PASSAGE.search(snippet):
                candidates.append(chunk[i:]);chunks[n]=[chunk[:i]];break
    for candidate in candidates:
        match=PASSAGE.search(plain(' '.join(l['text'] for l in candidate[:7])))
        if match:
            first,last=int(match[1]),int(match[3]);targets=list(range(first,last+1)) if match[2].lower()=='a' else [first,last]
            shared.append({'targets':targets,'lines':candidate})
    result=[]
    for n in range(1,spec['count']+1):
        reasons=[];groups=chunks.get(n,[])
        if len(groups)!=1:
            result.append({'question_number':n,'status':'quarantine','reasons':['missing_or_duplicate_question_label']});continue
        chunk=groups[0]
        opts=[(i,OPTION.match(line['text'])) for i,line in enumerate(chunk) if OPTION.match(line['text'])]
        if [m[1] for _,m in opts]!=list('ABCDE'):reasons.append('not_exactly_five_ordered_options')
        options={};option_ranges={}
        for j,(i,m) in enumerate(opts):
            last=opts[j+1][0] if j+1<len(opts) else len(chunk)
            option_lines=[{**chunk[i],'text':m[2]}]+chunk[i+1:last]
            options[m[1]]=text(option_lines)
            option_ranges[m[1]]=option_lines
            if not options[m[1]]:reasons.append('empty_option_'+m[1])
        head_end=opts[0][0] if opts else len(chunk)
        stem_lines=[{**chunk[0],'text':Q.match(chunk[0]['text'])[2]}]+chunk[1:head_end]
        passages=[p for p in shared if n in p['targets']]
        stem=text(stem_lines)
        if len(stem)<8:reasons.append('short_stem')
        if re.search(r'\(cid:|\ufffd|\x00',stem+' '.join(options.values())):reasons.append('unmapped_character')
        result.append({'question_number':n,'status':'quarantine' if reasons else 'structured','reasons':reasons,'stem':stem,'options':options,'passages':[text(p['lines']) for p in passages],
          'source_page_number':chunk[0]['page'],'source_lines':chunk,'stem_lines':stem_lines,'option_lines':option_ranges,'passage_lines':[p['lines'] for p in passages]})
    for question in result:
        if 'stem_lines' not in question:continue
        question['figures']=render_figures(question,pdf,document,lines,spec['year'])
        question['stem']=text_outside_figures(question['stem_lines'],question['figures'],'enunciado')
        question['passages']=[text_outside_figures(ls,question['figures'],f'texto de apoio {i+1}') for i,ls in enumerate(question['passage_lines'])]
        question['options']={letter:text_outside_figures(ls,question['figures'],f'alternativa {letter}') for letter,ls in question['option_lines'].items()}
        for letter,option in question['options'].items():
            if not option and any(f['placement']==f'alternativa {letter}' for f in question['figures']):
                question['options'][letter]=f'Figura da alternativa {letter}.'
                if 'empty_option_'+letter in question['reasons']:question['reasons'].remove('empty_option_'+letter)
        question['status']='quarantine' if question['reasons'] else 'structured'
    return result,pdf

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--inspect',action='store_true');args=parser.parse_args()
    index=json.loads((PRIVATE/'index.json').read_text('utf8'))
    validated=json.loads((PRIVATE/'exams-validated.json').read_text('utf8'))
    overrides=json.loads((ROOT/'data/curation/question-transcription-overrides.json').read_text('utf8'))
    output={'version':'question-transcriptions-v1','exams':[]}
    for spec in validated['exams']:
        if not spec['answer_document_id']:continue
        doc=next(d for d in index['documents'] if d['id']==spec['document_id'])
        questions,pdf=extract(doc,spec)
        for question in questions:
            question['source_regions']=[
                {'page_number':page,'column':col,'bbox':[min(l['bbox'][0] for l in group),min(l['bbox'][1] for l in group),max(l['bbox'][2] for l in group),max(l['bbox'][3] for l in group)]}
                for page,col in dict.fromkeys((l['page'],l['column']) for l in question.get('source_lines',[]))
                for group in [[l for l in question['source_lines'] if (l['page'],l['column'])==(page,col)]]]
            match=next((o for o in overrides['questions'] if (o['year'],o['number'])==(spec['year'],question['question_number'])),None)
            if match:
                assert match['source_sha256']==doc['sha256'] and match['page']==question['source_page_number'], 'Stale visual override'
                if 'stem' in match:question['stem']=match['stem']
                for old,new in match.get('replace',[]):
                    assert old in question['stem'], f"Override text missing: {spec['year']}/{question['question_number']}: {old}"
                    question['stem']=question['stem'].replace(old,new)
                question['options'].update(match.get('options',{}))
                if match.get('remove_figures'):question['figures']=[]
                if match.get('remove_option_figures'):question['figures']=[f for f in question['figures'] if not f['placement'].startswith('alternativa')]
                if match.get('remove_small_figures'):question['figures']=[f for f in question['figures'] if f['bbox'][3]-f['bbox'][1]>45]
                question['manual_override']=match
                question['reasons']=[r for r in question['reasons'] if not (r.startswith('empty_option_') and question['options'].get(r[-1]))]
            question['status']='quarantine' if question['reasons'] else 'ready'
            question['validation']={'method':'pdf_coordinates_and_structural_checks','visual_review':'targeted_figures_and_notation','emphasis':'⟦ ⟧ preserve bold/underlined source text; ____ represents printed blanks','all_questions_manually_reviewed':False}
            question['content_sha256']=digest(json.dumps({'stem':question['stem'],'passages':question['passages'],'options':question['options'],'figures':[f['sha256'] for f in question['figures']]},ensure_ascii=False,separators=(',',':')))
        pdf.close()
        output['exams'].append({'year':spec['year'],'document_id':doc['id'],'source_sha256':doc['sha256'],'questions':questions})
        print(json.dumps({'year':spec['year'],'ready':sum(q['status']=='ready' for q in questions),'quarantine':[{'number':q['question_number'],'reasons':q['reasons']} for q in questions if q['status']!='ready']}),flush=True)
    TARGET.write_text(json.dumps(output,ensure_ascii=False,indent=2),'utf8')

if __name__=='__main__':main()
