import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import type {ServerResponse} from 'node:http';
import {ZipFile} from 'yazl';
import {withTransaction,type Pool} from './db.js';
import {notFound,conflict} from './errors.js';
import {todayMY} from '../src/core.js';

function segment(value:string){
  return Array.from(value.normalize('NFKC').replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-')).slice(0,52).join('').replace(/[. ]+$/,'')||'Unnamed';
}

interface Entry {path:string;id:string;doc:string;size:number;signed:boolean}
export async function supplierPackage(pool:Pool,id:string,history:boolean){
  return withTransaction(pool,async client=>{
    const supplier=(await client.query('SELECT supplier_code,company_name FROM supplier WHERE id=$1 AND deleted_at IS NULL',[id])).rows[0];
    if(!supplier)throw notFound('Supplier not found.');
    const docs=(await client.query(`SELECT c.id,c.reference_code ref,c.document_type kind,c.status,c.current_signed_file_id currentFile,
      p.name project_name,p.id project_id FROM contract c LEFT JOIN project p ON c.project_id=p.id
      WHERE c.supplier_id=$1 AND c.deleted_at IS NULL ORDER BY p.name,c.reference_code`,[id])).rows;
    const entries:Entry[]=[];
    const inventory=[];
    const groups=new Map<string,string>();
    for(const doc of docs){
      if(doc.project_id&&!groups.has(doc.project_id))groups.set(doc.project_id,'Project '+String(groups.size+1).padStart(2,'0')+' - '+segment(doc.project_name));
      const root=[groups.get(doc.project_id)??'No project',doc.kind.toUpperCase(),segment(doc.ref)].join('/');
      const generated=(await client.query(`SELECT v.ordinal,a.kind,a.id,length(a.content) bytes FROM contract_version v
        JOIN document_artifact a ON a.contract_id=v.contract_id AND (a.id=v.pdf_artifact_id OR a.id=v.docx_artifact_id)
        WHERE v.contract_id=$1 ORDER BY v.ordinal,a.kind`,[doc.id])).rows;
      const copies=(await client.query(`SELECT sf.id,sf.ordinal,sf.size_bytes,v.ordinal source FROM contract_signed_file sf
        JOIN contract_version v ON sf.source_version_id=v.id AND sf.contract_id=v.contract_id
        WHERE sf.contract_id=$1 ORDER BY sf.ordinal`,[doc.id])).rows;
      const start=entries.length;
      for(const g of generated)entries.push({doc:doc.id,id:g.id,signed:false,size:g.bytes,
        path:root+'/Generated/'+segment(doc.ref)+'_v'+g.ordinal+'.'+(g.kind==='docx'?'docx':'pdf')});
      for(const c of copies){
        const current=c.id===doc.currentFile;
        if(!current&&!history)continue;
        const folder=current?(doc.status==='signed'?'Signed':'Awaiting confirmation'):'Replaced copies';
        entries.push({doc:doc.id,id:c.id,signed:true,size:c.size_bytes,
          path:root+'/'+folder+'/'+segment(doc.ref)+'_v'+c.source+'_copy'+c.ordinal+'.pdf'});
      }
      inventory.push({reference:doc.ref,type:doc.kind,project:doc.project_name,status:doc.status,
        signedCopy:doc.currentFile?(doc.status==='signed'?'confirmed':'awaiting confirmation'):'missing',
        files:entries.slice(start).map(e=>e.path)});
    }
    const totalBytes=entries.reduce((n,e)=>n+e.size,0);
    const summary={files:entries.length,documents:docs.length,signedCopies:entries.filter(e=>e.signed).length,totalBytes,
      emptyDocuments:inventory.filter(d=>!d.files.length).length};
    const day=todayMY();
    return {entries,summary,name:'Documents-'+segment(supplier.company_name)+'-'+day+'.zip',
      manifest:Buffer.from(JSON.stringify({company:supplier.company_name,exportedOn:day,includeReplacedCopies:history,summary,documents:inventory},null,2))};
  });
}

export async function downloadSupplierPackage(pool:Pool,response:ServerResponse,id:string,history:boolean){
  const plan=await supplierPackage(pool,id,history);
  if(!plan.entries.length)throw conflict('No saved files for this supplier yet.');
  const zip=new ZipFile();
  response.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'private, no-store',
    'Content-Disposition':`attachment; filename="Supplier-documents.zip"; filename*=UTF-8''${encodeURIComponent(plan.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`});
  zip.on('error',err=>response.destroy(err));
  const done=pipeline(zip.outputStream,response);
  for(const entry of plan.entries){
    zip.addReadStreamLazy(entry.path,{size:entry.size,compress:false},cb=>{
      if(response.destroyed)return;
      const table=entry.signed?'contract_signed_file':'document_artifact';
      void pool.query(`SELECT a.content FROM ${table} a JOIN contract c ON a.contract_id=c.id
        WHERE a.id=$1 AND c.id=$2 AND c.supplier_id=$3 AND c.deleted_at IS NULL
          ${entry.signed&&!history?'AND c.current_signed_file_id=a.id':''}`,[entry.id,entry.doc,id])
        .then(result=>{
          const bytes=result.rows[0]?.content;
          if(!bytes||bytes.length!==entry.size)throw new Error('A document changed during export. Retry the download.');
          if(!response.destroyed)cb(null,Readable.from([bytes]));
        }).catch(err=>response.destroy(err));
    });
  }
  zip.addBuffer(plan.manifest,'manifest.json');
  zip.end();
  await done;
}
