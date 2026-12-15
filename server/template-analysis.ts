import {PDFDocument, PDFTextField, PDFName} from 'pdf-lib';
import {badRequest} from './errors.js';
import PizZip from 'pizzip';
import {xmlUnescape,applyDocxEditor,inspectDocxTemplate,inspectPdfTemplate,sourceChecksum} from './template-render.js';
import {recognizeImportFields} from './template-import-fields.js';
import type {DocumentType,PdfFieldPlacement,TemplateEditorSnapshot} from '../src/contract-types.js';

export async function analyzeSource(content:Buffer,fileName:string,type:DocumentType,prepare=false){
  let snapshot:TemplateEditorSnapshot;
  let source=content;
  if(/\.docx$/i.test(fileName))snapshot=inspectDocxTemplate(content);
  else if(/\.pdf$/i.test(fileName)){
    snapshot=await inspectPdfTemplate(content);
    const pdf=await PDFDocument.load(content,{updateMetadata:false});
    if(pdf.catalog.has(PDFName.of('AcroForm'))){
      if(pdf.catalog.lookup(PDFName.of('AcroForm'))?.toString().includes('/XFA'))throw badRequest('Use a standard AcroForm or a static, blank PDF instead of XFA.');
      const form=pdf.getForm();
      if(form.hasXFA())throw badRequest('Use a standard AcroForm or a static, blank PDF instead of XFA.');
      const pages=pdf.getPages();
      const widgets:PdfFieldPlacement[]=[];
      for(const field of form.getFields()){
        if(!(field instanceof PDFTextField)){
          snapshot.warnings!.push('Only text inputs can be mapped. Other form controls will be frozen at their original appearance.');
          continue;
        }
        if(field.getText()?.trim())throw badRequest('This form contains filled text fields. Export a blank copy first to avoid keeping original client data.');
        for(const widget of field.acroField.getWidgets()){
          const page=pages.find(p=>p.ref===widget.P())??pages.find(p=>p.node.Annots()?.asArray().some(ref=>pdf.context.lookup(ref)===widget.dict));
          if(!page)throw badRequest('A PDF input has no identifiable page. Use a blank static PDF.');
          const box=page.getCropBox(),r=widget.getRectangle();
          const a=r.x-box.x,b=r.y-box.y,w=r.width,h=r.height;
          const angle=(page.getRotation().angle%360+360)%360;
          const [x,y,width,height]=angle===90?[b,box.width-a-w,h,w]:angle===180?[box.width-a-w,box.height-b-h,w,h]:angle===270?[box.height-b-h,a,h,w]:[a,b,w,h];
          if(x<0||y<0||height<4||width<4||width+x>(angle%180?box.height:box.width)||height+y>(angle%180?box.width:box.height)){
            snapshot.warnings!.push('An input outside the visible page needs manual positioning.');continue;
          }
          widgets.push({field:field.getName(),page:pages.indexOf(page)+1,x,y,width,height,fontSize:Math.min(11,Math.max(4,Math.floor(height*.65))),align:'left'});
          if(widgets.length>500)throw badRequest('This form has more than 500 text positions.');
        }
      }
      snapshot.formInputs=widgets;
      snapshot.warnings=[...new Set([...snapshot.warnings!,'Form controls become static when saved. Only selected text positions will receive document values.'])];
      if(prepare){
        try{form.flatten();source=Buffer.from(await pdf.save());}
        catch{throw badRequest('Cannot safely flatten this form. Export a blank static PDF first.');}
      }
    }
    if(!snapshot.formInputs?.length)snapshot.warnings!.push('No accessible text inputs. Use the position editor for blank PDFs. Static text and scanned pages cannot be replaced automatically.');
  }else throw badRequest('Choose a DOCX or PDF file.');
  return {snapshot:recognizeImportFields(snapshot,type),checksum:sourceChecksum(content),source};
}

// Review pointers stay with the working draft only. Read the edited XML, including
// headers, notes and properties that are not directly editable in the text panel.
export function checkOriginalText(content:Buffer,type:DocumentType,draft:TemplateEditorSnapshot){
  const base=recognizeImportFields(inspectDocxTemplate(content),type);
  const source=new Map(base.regions?.map(r=>[r.id,r.text]));
  const normalize=(s:string)=>s.trim().toLowerCase().replace(/\s+/g,' ');
  const candidates=new Map<string,string>();
  for(const {id,start,end} of draft.originalChecks??[]){
    const value=source.get(id)?.slice(start,end);
    if(value&&value.trim().length>=3)candidates.set(normalize(value),value);
  }
  const zip=new PizZip(applyDocxEditor(content,draft));
  const remaining=new Set<string>();
  for(const part of Object.values(zip.files)){
    if(part.dir||!/^(?:word\/(?:document|header\d*|footer\d*|footnotes|endnotes|comments)|docProps\/(?:core|custom|app))\.xml$/i.test(part.name))continue;
    const text=normalize(xmlUnescape(part.asText().replace(/<\/w:p>/g,' ').replace(/<[^>]*>/g,'').replace(/\{[a-z][a-z0-9_]*\}/gi,' ')));
    for(const [key,value] of candidates)if(text.includes(key))remaining.add(value+' · '+part.name);
  }
  return [...remaining];
}
