import type {Report} from './management';
import {dateLabel} from './core';

export async function reportWorkbook(report:Report){
  const module=await import('exceljs');
  const {Workbook}=(module.default??module) as typeof import('exceljs');
  const book=new Workbook();
  const summary=book.addWorksheet('Summary');
  summary.columns=[{width:30},{width:76}];
  const caption=summary.addRow(['NDA Tracker','Management report']);
  caption.height=30;
  summary.addRow(['As of (Malaysia)',dateLabel(report.today)]);
  summary.addRow(['Scope',report.scope]);
  report.metrics.forEach(metric=>summary.addRow([metric.label,metric.value+'  ·  '+metric.detail]));
  summary.addRow(['Counting rules',report.footnote]);
  summary.eachRow(row=>{
    row.alignment={vertical:'middle',wrapText:true};
    row.height=Math.max(24,18*Math.ceil(String(row.getCell(2).value).length/55));
    row.getCell(1).font={bold:true};
  });
  const style=(row:import('exceljs').Row)=>{
    row.height=27;
    row.eachCell(cell=>{
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF263237'}};
      cell.font={bold:true,color:{argb:'FFFFFFFF'}};
    });
  };
  style(caption);
  for(const section of report.sections){
    const sheet=book.addWorksheet(section.title,{views:[{state:'frozen',ySplit:1}]});
    const head=sheet.addRow(section.columns);
    style(head);
    section.columns.forEach((column,i)=>{sheet.getColumn(i+1).width=['Days left','Signed','Days waiting','Sent','Expires','Follow-up'].includes(column)?17:36;});
    sheet.autoFilter={from:{row:1,column:1},to:{row:1,column:section.columns.length}};
    for(const values of section.rows){
      const row=sheet.addRow(values);
      row.alignment={vertical:'top',wrapText:true};
      row.height=Math.min(400,Math.max(30,...values.map(value=>18*Math.ceil(String(value).length/24))));
    }
  }
  return new Uint8Array(await book.xlsx.writeBuffer());
}

export function downloadReport(data:Uint8Array,today:string,type:'xlsx'|'pdf'){
  const blob=new Blob([Uint8Array.from(data).buffer],{type:type==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);
  link.download='Management-report-'+today+'.'+type;
  document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
