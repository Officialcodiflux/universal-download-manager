import { validUrl } from './http.mjs';
import { stat } from 'node:fs/promises';

export function queueName(value='Default') {
  if (typeof value!=='string' || !value.trim() || value.length>48 || /[\x00-\x1f]/.test(value))
    throw new Error('Enter a queue name of 1–48 characters.');
  return value.trim();
}

function csvFields(line) {
  const fields=[];
  let field='', quoted=false;
  for(let i=0;i<line.length;i++){
    if(line[i]==='"'){
      if(quoted && line[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    } else if(line[i]===',' && !quoted){fields.push(field.trim());field='';}
    else field+=line[i];
  }
  if(quoted) throw new Error('Incomplete CSV field. Use one record per line.');
  return [...fields,field.trim()];
}

export function importLinks(text,csv,existing=[]) {
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  let column=0;
  if (csv && lines.length) {
    const header=csvFields(lines[0]).findIndex(v=>/^(?:url|link|address)$/i.test(v));
    if(header>=0){column=header;lines.shift();}
  }
  const seen=new Set(existing);
  const urls=[];
  for(const [index,line] of lines.entries()) {
    let url;
    try {url=validUrl(csv?csvFields(line)[column]:line);}
    catch {throw new Error('Invalid link in record '+(index+1)+'. Nothing imported.');}
    if(!seen.has(url)){seen.add(url);urls.push(url);}
  }
  if(urls.length>500) throw new Error('Import up to 500 distinct links at a time.');
  return {urls,duplicates:lines.length-urls.length};
}

export async function queueReport(downloads){
  const rows=[], seen=new Set();
  for(const d of downloads) {
    if (d.handoff) continue;
    let status=d.status;
    if(status==='complete'){
      try {
        const file=await stat(d.path);
        if(!file.isFile()) status='missing';
        else if(!d.kind && !d.outputFormat && Number.isSafeInteger(d.total) && file.size!==d.total) status='size mismatch';
      } catch (error) {status=error.code==='ENOENT'?'missing':'unreadable';}
    }
    const duplicate=Boolean(d.url && seen.has(d.url));
    if(d.url)seen.add(d.url);
    rows.push({queue:d.queue || 'Default',name:d.filename,status,duplicate,bytes:d.downloaded,total:d.total});
  }
  const counts={duplicates:rows.filter(row=>row.duplicate).length};
  for (const row of rows) counts[row.status]=(counts[row.status]||0)+1;
  return {counts,rows};
}
